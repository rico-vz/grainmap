export type SourceInput = string | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap;

export interface GrainSource {
  readonly width: number;
  readonly height: number;
  readonly animated: boolean;
  poll(now: number): TexImageSource | null;
  dispose(): void;
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;
const ANIMATABLE = /^image\/(gif|webp|png|apng|avif)$/;

function once(el: TexImageSource, width: number, height: number, dispose = () => {}): GrainSource {
  let sent = false;

  return {
    width,
    height,
    animated: false,
    poll() {
      if (sent) {
        return null;
      }

      sent = true;

      return el;
    },
    dispose,
  };
}

function live(el: HTMLCanvasElement | OffscreenCanvas): GrainSource {
  return {
    get width() { return el.width; },
    get height() { return el.height; },
    animated: true,
    poll: () => el,
    dispose() {},
  };
}

function fromVideo(video: HTMLVideoElement, owned: boolean, revoke?: string): GrainSource {
  let lastTime = -1;

  return {
    get width() { return video.videoWidth; },
    get height() { return video.videoHeight; },
    animated: true,
    poll() {
      if (video.readyState < 2 || video.currentTime === lastTime) {
        return null;
      }

      lastTime = video.currentTime;

      return video;
    },
    dispose() {
      if (owned) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }

      if (revoke) {
        URL.revokeObjectURL(revoke);
      }
    },
  };
}

async function openVideo(url: string, signal: AbortSignal, revoke?: string): Promise<GrainSource> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.src = url;
  const source = fromVideo(video, true, revoke);
  signal.addEventListener('abort', () => source.dispose());
  const loaded = Promise.withResolvers<void>();
  video.addEventListener('loadeddata', () => loaded.resolve(), { once: true });
  video.addEventListener('error', () => loaded.reject(new Error(`Could not load video ${url}`)), { once: true });
  await loaded.promise;
  video.play().catch(() => {});

  return source;
}

async function openImage(url: string, revoke?: string): Promise<GrainSource> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();

  // SVGs without intrinsic dimensions default to 300x150 in browsers.
  return once(img, img.naturalWidth || 300, img.naturalHeight || 150, () => revoke && URL.revokeObjectURL(revoke));
}

// Browsers clamp GIF frame delays of 10 ms or less up to 100 ms.
const frameDelayMs = (durationUs: number | null) => (durationUs && durationUs > 10_000 ? durationUs / 1000 : 100);

function openAnimated(decoder: ImageDecoder, frameCount: number, width: number, height: number): GrainSource {
  let index = 0;
  let current: VideoFrame | null = null;
  let fresh = false;
  let due = 0;
  let pending = false;
  let disposed = false;

  const step = (now: number) => {
    pending = true;
    decoder.decode({ frameIndex: index }).then(({ image }) => {
      pending = false;

      if (disposed) {
        return image.close();
      }

      current?.close();
      current = image;
      fresh = true;
      due = now + frameDelayMs(image.duration);
      index = (index + 1) % frameCount;
    }, () => { pending = false; });
  };

  return {
    width,
    height,
    animated: true,
    poll(now) {
      if (!pending && now >= due) {
        step(now);
      }

      if (!fresh) {
        return null;
      }

      fresh = false;

      return current;
    },
    dispose() {
      disposed = true;
      current?.close();
      decoder.close();
    },
  };
}

const isOffscreenCanvas = (input: string | OffscreenCanvas): input is OffscreenCanvas =>
  typeof OffscreenCanvas !== 'undefined' && input instanceof OffscreenCanvas;

export async function openSource(input: SourceInput, signal: AbortSignal): Promise<GrainSource> {
  if (input instanceof HTMLVideoElement) {
    return fromVideo(input, false);
  }

  if (input instanceof HTMLImageElement) {
    if (!input.complete) {
      await input.decode();
    }

    return once(input, input.naturalWidth, input.naturalHeight);
  }

  if (input instanceof ImageBitmap) {
    return once(input, input.width, input.height);
  }

  if (input instanceof HTMLCanvasElement || isOffscreenCanvas(input)) {
    return live(input);
  }

  if (VIDEO_EXT.test(input)) {
    return openVideo(input, signal);
  }

  if (typeof ImageDecoder === 'undefined') {
    return openImage(input);
  }

  const blob = await (await fetch(input, { signal })).blob();
  const objectUrl = URL.createObjectURL(blob);

  if (blob.type.startsWith('video/')) {
    return openVideo(objectUrl, signal, objectUrl);
  }

  if (ANIMATABLE.test(blob.type) && (await ImageDecoder.isTypeSupported(blob.type))) {
    const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });

    try {
      await Promise.all([decoder.tracks.ready, decoder.completed]);
      const frames = decoder.tracks.selectedTrack?.frameCount ?? 1;

      if (frames > 1) {
        const { image } = await decoder.decode({ frameIndex: 0 });
        const { displayWidth, displayHeight } = image;
        image.close();
        URL.revokeObjectURL(objectUrl);

        return openAnimated(decoder, frames, displayWidth, displayHeight);
      }
    } catch {
      // Fall back to <img> below for the first frame if ImageDecoder fails.
    }

    decoder.close();
  }

  return openImage(objectUrl, objectUrl);
}
