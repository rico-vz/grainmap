import { BLOB_STRIDE, BLOBS, CONTOUR_LOOKS, DASH_STRIDE, defaultFieldOptions, fieldPeriod, isContourLook, STREAKS, warpOrbit, writeArches, writeBlobs, writeDashes, writeFrames } from './field';
import type { FieldOptions } from './field';
import { GRAIN_RATE, GRAIN_TILE, grainJump, grainNoise, grainTexelPx } from './filmGrain';
import { required } from './required';
import type { GrainSource } from './media';
import { buildLut, defaultMapOptions, RAMP_SIZE } from './mapping';
import type { MapOptions } from './mapping';
import type { Preset } from './preset';
import { BLUR, CROSSFADE, FIELD, LUMA, MAP, VERTEX } from './shaders';

export type Fit = 'cover' | 'contain' | 'fill';

export interface RendererOptions extends MapOptions {
  field: FieldOptions;
  fit: Fit;
  /** Max frame rate while animating (0 uses the display rate). */
  fps: number;
  dpr: number;
  adaptive: boolean;
}

export const defaultRendererOptions: RendererOptions = {
  ...defaultMapOptions,
  field: defaultFieldOptions,
  fit: 'cover',
  fps: 60,
  dpr: 2,
  adaptive: true,
};

export type SourceKind = 'field' | 'still' | 'animated';

export function presetOptions(preset: Preset, overrides: Partial<RendererOptions> = {}): Partial<RendererOptions> {
  return { ...defaultMapOptions, ...preset.map, ...overrides, field: { ...defaultFieldOptions, ...preset.field, ...overrides.field } };
}

interface Program {
  prog: WebGLProgram;
  fs: WebGLShader | null;
  stamp: number;
  locs: Map<string, WebGLUniformLocation | null>;
}

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
  rg: boolean;
}

const FIELD_ROWS = 512;

const FIELD_PAD = 2;

const KEYS = 64;

const SHOWN = 0, SCRATCH = 1, KEY = 2;

type OptionValue = string | number | boolean | ReadonlyArray<string | number>;

type Vec = readonly [number, number] | readonly [number, number, number] | readonly [number, number, number, number];

function sameValue(a: OptionValue, b: OptionValue): boolean {
  if (a === b) {
    return true;
  }

  if (!Array.isArray(a) || !Array.isArray(b)) {
    return false;
  }

  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function everyKey<T>(a: T, test: (key: Extract<keyof T, string>) => boolean): boolean {
  for (const key in a) {
    if (!test(key)) {
      return false;
    }
  }

  return true;
}

function sameOptions(a: RendererOptions, b: RendererOptions): boolean {
  return everyKey(a, (key) =>
    key === 'field'
      ? a.field === b.field || everyKey(a.field, (k) => sameValue(a.field[k], b.field[k]))
      : sameValue(a[key], b[key]),
  );
}

/** Returns the shortest exact loop duration in seconds, or undefined if it does not loop cleanly. */
export function seamlessDuration(o: RendererOptions, sourceKind: SourceKind): number | undefined {
  if (sourceKind === 'animated') {
    return undefined;
  }

  const drift = o.speed !== 0 ? 2 / Math.abs(o.speed) : 0;
  const field = sourceKind === 'field' && o.field.speed !== 0 ? fieldPeriod(o.field.look) / Math.abs(o.field.speed) : 0;

  if (!drift || !field) {
    return drift || field || undefined;
  }

  const [long, short] = drift > field ? [drift, field] : [field, drift];

  for (let n = 1; n <= 4; n++) {
    const ratio = (long * n) / short;

    if (Math.abs(ratio - Math.round(ratio)) < 0.01) {
      return long * n;
    }
  }

  return undefined;
}

const TIMER_QUERY = { TIME_ELAPSED_EXT: 0x88_bf, GPU_DISJOINT_EXT: 0x8f_bb } as const;

export class GrainMapRenderer {
  readonly canvas: HTMLCanvasElement;
  #o: RendererOptions;
  #gl: WebGL2RenderingContext;
  #vs!: WebGLShader;
  #programs = new Map<string, Program>();
  #parallel: KHR_parallel_shader_compile | null = null;
  #timer: typeof TIMER_QUERY | null = null;
  #halfFloat = false;
  #lutKey = '';
  #table = new Float32Array(2 * STREAKS * DASH_STRIDE);
  #frames = new Float32Array(12);

  // Texture units: 1 = LUT, 2 = source, 3 = noise, 4 = next keyframe. Unit 0 stays active between calls.
  #srcTex!: WebGLTexture;
  #lutTex!: WebGLTexture;
  #noiseTex!: WebGLTexture;

  #source: GrainSource | null = null;
  #srcW = 1;
  #srcH = 1;
  #srcUploaded = false;
  #wantMips = false;
  #mipsReady = false;
  #stillFrame: TexImageSource | null = null;
  #frameNo = 0;

  #stamp = 1;
  #planned = 0;
  #mode = 0;
  #heat: Program | null = null;
  #blur: Program | null = null;
  #fade: Program | null = null;
  #map!: Program;
  #targets: Array<Target | undefined> = [];
  #lw = 1;
  #lh = 1;
  #pad = 0;
  #sigma = 0;
  #fitX = 1;
  #fitY = 1;
  #heatStamp = 0;
  #heatFrame = 0;
  #heatPos = 0;
  #keys: Array<number> = [];
  #keySlots = [KEY, KEY + 1, KEY + 2];
  #keyRows = 0;
  #keyStamp = 0;

  #quality = 1;
  #query: WebGLQuery | null = null;
  #gpuMs = 0;
  #samples = 0;

  #raf = 0;
  #clock = 0;
  #prevNow = 0;
  #lastDraw = -Infinity;
  #dirty = true;
  #inView = true;
  #reduced: MediaQueryList;
  #lost = false;
  #destroyed = false;
  #cleanup: Array<() => void> = [];

  constructor(canvas: HTMLCanvasElement, options: Partial<RendererOptions> = {}) {
    this.canvas = canvas;
    this.#o = { ...defaultRendererOptions, ...options };

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });

    if (!gl) {
      throw new Error('WebGL2 is not available');
    }

    this.#gl = gl;
    this.#init();

    this.#reduced = matchMedia('(prefers-reduced-motion: reduce)');

    const io = new IntersectionObserver(([e]) => {
      this.#inView = e.isIntersecting;
      this.#resume();
    });

    io.observe(canvas);
    const ro = new ResizeObserver(() => this.#resize());
    ro.observe(canvas);
    const onVisibility = () => this.#resume();
    const onMotion = () => this.#invalidate();

    const onLost = (e: Event) => {
      e.preventDefault();
      this.#lost = true;
      cancelAnimationFrame(this.#raf);
      this.#raf = 0;
    };

    const onRestored = () => {
      this.#lost = false;
      this.#targets = [];
      this.#programs.clear();
      this.#query = null;
      this.#lutKey = '';
      this.#init();
      this.#srcUploaded = false;

      if (this.#stillFrame) {
        this.#upload(this.#stillFrame);
      }

      this.#invalidate();
    };

    document.addEventListener('visibilitychange', onVisibility);
    this.#reduced.addEventListener('change', onMotion);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    this.#cleanup.push(
      () => io.disconnect(),
      () => ro.disconnect(),
      () => document.removeEventListener('visibilitychange', onVisibility),
      () => this.#reduced.removeEventListener('change', onMotion),
      () => canvas.removeEventListener('webglcontextlost', onLost),
      () => canvas.removeEventListener('webglcontextrestored', onRestored),
    );
    this.#resize();
  }

  get options(): Readonly<RendererOptions> {
    return this.#o;
  }

  set(options: Partial<RendererOptions>): void {
    const next = { ...this.#o, ...options };

    if (sameOptions(next, this.#o)) {
      return;
    }

    this.#o = next;

    if (!next.adaptive) {
      this.#quality = 1;
    }

    this.#resize();
  }

  /** Sets the media source, or `null` to render the built-in field. Callers must dispose sources themselves. */
  setSource(source: GrainSource | null): void {
    this.#source = source;
    this.#srcUploaded = false;
    this.#stillFrame = null;
    this.#invalidate();
  }

  /** Current animation time in seconds. */
  get time(): number {
    return this.#clock;
  }

  toBlob(type = 'image/png', quality?: number): Promise<Blob> {
    this.#draw(true);
    const { promise, resolve, reject } = Promise.withResolvers<Blob>();
    // toBlob captures the buffer right away before the browser composites and clears it.
    this.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas encode failed'))), type, quality);

    return promise;
  }

  get sourceKind(): SourceKind {
    return !this.#source ? 'field' : this.#source.animated ? 'animated' : 'still';
  }

  destroy(): void {
    this.#destroyed = true;
    cancelAnimationFrame(this.#raf);

    for (const fn of this.#cleanup) {
      fn();
    }

    const gl = this.#gl;
    this.#free(() => false);
    gl.deleteTexture(this.#srcTex);
    gl.deleteTexture(this.#lutTex);
    gl.deleteTexture(this.#noiseTex);
    gl.deleteQuery(this.#query);

    for (const p of this.#programs.values()) {
      gl.deleteShader(p.fs);
      gl.deleteProgram(p.prog);
    }

    gl.deleteShader(this.#vs);
  }

  #init(): void {
    const gl = this.#gl;
    this.#vs = required(gl.createShader(gl.VERTEX_SHADER), 'Vertex shader');
    gl.shaderSource(this.#vs, VERTEX);
    gl.compileShader(this.#vs);
    this.#parallel = gl.getExtension('KHR_parallel_shader_compile');
    this.#timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') === null ? null : TIMER_QUERY;
    this.#halfFloat = !!gl.getExtension('EXT_color_buffer_float');
    gl.bindVertexArray(gl.createVertexArray());
    gl.activeTexture(gl.TEXTURE1);
    this.#lutTex = this.#texture();
    gl.activeTexture(gl.TEXTURE2);
    this.#srcTex = this.#texture();
    gl.activeTexture(gl.TEXTURE3);
    this.#noiseTex = this.#texture();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, GRAIN_TILE, GRAIN_TILE, 0, gl.RED, gl.UNSIGNED_BYTE, grainNoise());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  #texture(): WebGLTexture {
    const gl = this.#gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    return tex;
  }

  // Compiles asynchronously. Check #ready before drawing.
  #program(body: string, defines: ReadonlyArray<string | false> = []): Program {
    const gl = this.#gl;
    const src = `#version 300 es\n${defines.map((d) => (d ? `#define ${d}\n` : '')).join('')}${body}`;
    let p = this.#programs.get(src);

    if (!p) {
      const fs = required(gl.createShader(gl.FRAGMENT_SHADER), 'Fragment shader');
      gl.shaderSource(fs, src);
      gl.compileShader(fs);
      const prog = gl.createProgram();
      gl.attachShader(prog, this.#vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      this.#programs.set(src, (p = { prog, fs, stamp: 0, locs: new Map() }));
    }

    return p;
  }

  #ready(p: Program | null, wait: boolean): boolean {
    if (!p?.fs) {
      return true;
    }

    const gl = this.#gl;

    if (!wait && this.#parallel && !gl.getProgramParameter(p.prog, this.#parallel.COMPLETION_STATUS_KHR)) {
      return false;
    }

    if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(p.fs)}${gl.getProgramInfoLog(p.prog)}`);
    }

    gl.deleteShader(p.fs);
    p.fs = null;

    return true;
  }

  #u(p: Program, name: string): WebGLUniformLocation | null {
    let loc = p.locs.get(name);

    if (loc === undefined) {
      p.locs.set(name, (loc = this.#gl.getUniformLocation(p.prog, name)));
    }

    return loc;
  }

  #send(p: Program, vectors: Record<string, Vec>, scalars?: Record<string, number>): void {
    const gl = this.#gl;

    for (const name in vectors) {
      const v = vectors[name], loc = this.#u(p, name);

      if (v.length === 2) {
        gl.uniform2f(loc, v[0], v[1]);
      }
      else if (v.length === 3) {
        gl.uniform3f(loc, v[0], v[1], v[2]);
      }
      else {
        gl.uniform4f(loc, v[0], v[1], v[2], v[3]);
      }
    }

    if (scalars) {
      for (const name in scalars) {
        gl.uniform1f(this.#u(p, name), scalars[name]);
      }
    }
  }

  #use(p: Program): boolean {
    this.#gl.useProgram(p.prog);
    const stale = p.stamp !== this.#stamp;
    p.stamp = this.#stamp;

    return stale;
  }

  #existing(i: number): Target {
    return required(this.#targets[i], `Heat target ${i}`);
  }

  // Binds target `i` using 16-bit floats when supported to avoid banding across multiple bands.
  #target(i: number): Target {
    const gl = this.#gl;
    const w = this.#lw + 2 * this.#pad, h = this.#lh + 2 * this.#pad, rg = this.#mode > 0;
    const t = (this.#targets[i] ??= { tex: this.#texture(), fbo: gl.createFramebuffer(), w: 0, h: 0, rg });
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);

    while (t.w !== w || t.h !== h || t.rg !== rg) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);

      if (this.#halfFloat) {
        gl.texImage2D(gl.TEXTURE_2D, 0, rg ? gl.RG16F : gl.R16F, w, h, 0, rg ? gl.RG : gl.RED, gl.HALF_FLOAT, null);
      }
      else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }

      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);

      if (this.#halfFloat && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        this.#halfFloat = false;
      }
      else {
        t.w = w;
        t.h = h;
        t.rg = rg;
      }
    }

    gl.viewport(0, 0, w, h);

    return t;
  }

  #free(keep: (role: number) => boolean): void {
    const gl = this.#gl;
    this.#targets.forEach((t, i) => {
      if (!t || keep(i)) {
        return;
      }

      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
      this.#targets[i] = undefined;
    });
  }

  #mips(): void {
    const gl = this.#gl;

    if (this.#wantMips && !this.#mipsReady) {
      gl.generateMipmap(gl.TEXTURE_2D);
      this.#mipsReady = true;
    }

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.#mipsReady ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  }

  #upload(frame: TexImageSource): void {
    const gl = this.#gl;
    const w = this.#source?.width || 1, h = this.#source?.height || 1;
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    this.#mipsReady = false;
    this.#mips();
    gl.activeTexture(gl.TEXTURE0);

    if (!this.#srcUploaded || w !== this.#srcW || h !== this.#srcH) {
      this.#stamp++;
    }

    this.#srcW = w;
    this.#srcH = h;
    this.#srcUploaded = true;
    this.#frameNo++;

    if (this.#source && !this.#source.animated) {
      this.#stillFrame = frame;
    }
  }

  get #dpr(): number {
    return Math.min(devicePixelRatio || 1, this.#o.dpr) * this.#quality;
  }

  get #moving(): boolean {
    const o = this.#o;

    return !this.#reduced.matches && (o.speed !== 0 || (o.grain > 0 && !o.staticGrain) || (!this.#source && o.field.speed !== 0));
  }

  #resize(): void {
    const dpr = this.#dpr;
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));

    if (w !== this.canvas.width || h !== this.canvas.height) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    this.#invalidate();
  }

  #invalidate(): void {
    this.#stamp++;
    this.#dirty = true;
    this.#kick();
  }

  #resume(): void {
    this.#prevNow = 0;
    this.#kick();
  }

  #kick(): void {
    if (!this.#raf && !this.#destroyed && !this.#lost && this.#inView && !document.hidden) {
      this.#raf = requestAnimationFrame(this.#tick);
    }
  }

  #tick = (now: number): void => {
    this.#raf = 0;

    if (this.#destroyed || this.#lost || !this.#inView || document.hidden) {
      return;
    }

    const moving = this.#moving;

    if (moving && this.#prevNow) {
      this.#clock += Math.min(now - this.#prevNow, 100) / 1000;
    }

    this.#prevNow = now;
    const frame = this.#source?.poll(now);

    if (frame) {
      this.#upload(frame);
      this.#dirty = true;
    }

    const gap = this.#o.fps > 0 ? 1000 / this.#o.fps : 0;

    if (this.#dirty || (moving && now - this.#lastDraw >= gap - 1)) {
      // Keep dirty if shaders are still compiling so the next frame retries.
      this.#dirty = !this.#draw(false);

      if (!this.#dirty) {
        this.#lastDraw = Math.max(this.#lastDraw + gap, now - gap);
      }
    }

    if (moving || this.#dirty || this.#source?.animated || (this.#source && !this.#srcUploaded)) {
      this.#kick();
    }
  };

  #govern(ms: number): void {
    const n = ++this.#samples;
    this.#gpuMs += (ms - this.#gpuMs) / Math.min(n, 8);

    if (n < 8) {
      return;
    }

    const load = (this.#gpuMs * (this.#o.fps || 60)) / 1000;

    if (load < 0.8 && (load > 0.3 || this.#quality === 1)) {
      return;
    }

    const quality = Math.min(1, Math.max(0.5, Math.round(8 * this.#quality * Math.sqrt(0.5 / load)) / 8));
    this.#samples = 0;

    if (quality === this.#quality) {
      return;
    }

    this.#quality = quality;
    this.#resize();
  }

  #plan(): void {
    const gl = this.#gl;
    const o = this.#o;
    const f = o.field;
    const { width: w, height: h } = this.canvas;
    const hasSrc = !!this.#source && this.#srcUploaded;
    const sigmaPx = o.blur * this.#dpr;
    const blurred = sigmaPx > 0.3;
    let scale = hasSrc ? 1 : Math.min(0.5, FIELD_ROWS / Math.min(f.scale, 1) / h);

    // Downscale so blur sigma fits the 13-tap kernel (~3 texels), with a 48 px floor.
    if (blurred) {
      scale = Math.min(scale, Math.max(3 / sigmaPx, 48 / Math.min(w, h)));
    }

    this.#sigma = blurred ? sigmaPx * scale : 0;
    this.#lw = Math.max(1, Math.round(w * scale));
    this.#lh = Math.max(1, Math.round(h * scale));
    this.#mode = !hasSrc ? 0 : blurred ? 1 : 2;
    this.#pad = hasSrc ? 0 : FIELD_PAD + Math.ceil(2 * this.#sigma);
    const keyed = !hasSrc && f.speed !== 0;
    this.#free((role) => (role >= KEY ? keyed : this.#mode < 2 && (role === SHOWN || blurred)));

    const k = isContourLook(f.look) ? CONTOUR_LOOKS[f.look] : null;
    this.#heat = this.#mode === 2
      ? null
      : hasSrc
        ? this.#program(LUMA)
        : this.#program(FIELD, [
            !!f.warp && 'WARP',
            k ? 'CONTOUR' : !!BLOBS[f.look] && `BLOBS ${BLOBS[f.look]}`,
            f.look === 'ribbons' && 'SUM',
            k?.form === 'streaks' && 'STREAK',
            !!k?.glow[0] && 'GLOW',
            !!k && f.mirror && k.mirror[0] > 0 && 'MIRROR',
          ]);
    this.#blur = blurred ? this.#program(BLUR) : null;
    this.#fade = keyed ? this.#program(CROSSFADE) : null;
    this.#map = this.#program(MAP, [
      `SRC ${this.#mode}`,
      scale < 1 && 'CUBIC',
      hasSrc && o.amount < 1 && 'MIX',
      o.calm > 0 && 'CALM',
      (o.speed !== 0 || o.phase !== 0) && 'FADE',
      o.grain > 0 && 'GRAIN',
    ]);

    const lutKey = o.fringe + o.palette.join();

    if (lutKey !== this.#lutKey) {
      this.#lutKey = lutKey;
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, RAMP_SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildLut(o.palette, o.fringe, RAMP_SIZE));
      gl.activeTexture(gl.TEXTURE0);
    }

    this.#wantMips = this.#mode === 1 && scale < 1;

    if (hasSrc) {
      gl.activeTexture(gl.TEXTURE2);
      this.#mips();
      gl.activeTexture(gl.TEXTURE0);
    }

    if (o.fit === 'fill') {
      this.#fitX = this.#fitY = 1;
    }
    else {
      const ratio = w / h / (this.#srcW / this.#srcH);
      const cover = o.fit === 'cover';
      this.#fitX = ratio < 1 === cover ? ratio : 1;
      this.#fitY = ratio < 1 === cover ? 1 : 1 / ratio;
    }

    this.#planned = this.#stamp;
  }

  #draw(exact: boolean): boolean {
    if (this.#lost) {
      return true;
    }

    const gl = this.#gl;
    const o = this.#o;
    const timer = !exact && o.adaptive ? this.#timer : null;

    if (timer && this.#query && gl.getQueryParameter(this.#query, gl.QUERY_RESULT_AVAILABLE)) {
      const ms = gl.getQueryParameter(this.#query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(this.#query);
      this.#query = null;

      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        this.#govern(ms);
      }
    }

    if (this.#planned !== this.#stamp) {
      this.#plan();
    }

    const stamp = this.#stamp;
    const heat = this.#heat, blur = this.#blur, fade = this.#fade, map = this.#map;

    if (!this.#ready(map, exact) || !this.#ready(heat, exact) || !this.#ready(blur, exact) || !this.#ready(fade, exact)) {
      return false;
    }

    const timed = timer && !this.#query && (this.#query = gl.createQuery());

    if (timed) {
      gl.beginQuery(timer.TIME_ELAPSED_EXT, timed);
    }

    const { width: w, height: h } = this.canvas;
    const clock = this.#clock;

    if (heat) {
      const pos = this.#mode ? 0 : (clock * o.field.speed) / fieldPeriod(o.field.look);

      if (fade && !exact && !this.#reduced.matches) {
        this.#keyframes(pos);
        this.#blurShown();
        this.#heatStamp = 0;
      } else if (this.#heatStamp !== stamp || this.#heatFrame !== this.#frameNo || this.#heatPos !== pos) {
        if (this.#mode) {
          this.#target(SHOWN);

          if (this.#use(heat)) {
            gl.uniform1i(this.#u(heat, 'uSrc'), 2);
            this.#send(heat, { uInvSize: [1 / this.#lw, 1 / this.#lh], uFit: [this.#fitX, this.#fitY] });
          }

          gl.drawArrays(gl.TRIANGLES, 0, 3);
        } else {
          this.#field(SHOWN, pos, 0, 1);
        }

        this.#blurShown();
        this.#heatStamp = stamp;
        this.#heatFrame = this.#frameNo;
        this.#heatPos = pos;
      }

      gl.bindTexture(gl.TEXTURE_2D, this.#existing(SHOWN).tex);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);

    if (this.#use(map)) {
      gl.uniform1i(this.#u(map, 'uLut'), 1);
      gl.uniform1i(this.#u(map, 'uSrc'), 2);
      gl.uniform1i(this.#u(map, 'uNoise'), 3);
      this.#send(
        map,
        {
          uLumSize: [this.#lw, this.#lh, 1 / (this.#lw + 2 * this.#pad), 1 / (this.#lh + 2 * this.#pad)],
          uInvSize: [1 / w, 1 / h],
          uFit: [this.#fitX, this.#fitY],
          uGrain: [0.02 * o.grain, 0.085 * o.grain],
          uCalm: [o.calm, 1 / Math.max(o.calmSize, 1e-3)],
        },
        { uLumPad: this.#pad, uFadeEnd: Math.min(0.5 / o.bands, 0.15), uAmount: o.amount },
      );
    }

    const phase = o.phase + clock * o.speed;
    gl.uniform4f(this.#u(map, 'uRamp'), o.levels[0], 1 / Math.max(o.levels[1] - o.levels[0], 1e-4), o.bands, phase - 2 * Math.floor(phase / 2));
    const [jx, jy] = grainJump(o.staticGrain ? 0 : Math.floor(clock * GRAIN_RATE));
    gl.uniform3f(this.#u(map, 'uNoiseAt'), jx / GRAIN_TILE, jy / GRAIN_TILE, 1 / (GRAIN_TILE * grainTexelPx(this.#dpr, o.grainSize)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (timed) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
    }

    return true;
  }

  #keyframes(pos: number): void {
    const gl = this.#gl;
    const keys = this.#keys, slots = this.#keySlots;
    const f = this.#o.field;
    const step = Math.sign(f.speed) / (f.look === 'orbs' ? 2 * KEYS : KEYS);
    let t = (pos - keys[0]) / step;

    if (this.#keyStamp !== this.#stamp || !(t >= 0 && t <= 2)) {
      this.#keyStamp = this.#stamp;
      this.#field(slots[0], pos, 0, 1);
      keys.length = 0;
      keys[0] = pos;
      t = 0;
    } else if (keys.length < 2) {
      keys[1] = keys[0] + step;
      this.#field(slots[1], keys[1], 0, 1);
    } else if (t >= 1) {
      if (this.#keyRows < 1) {
        this.#field(slots[2], keys[2], this.#keyRows, 1);
      }

      slots.push(required(slots.shift(), 'Keyframe slot'));
      keys.shift();
      t--;
    }

    if (keys.length === 2) {
      keys[2] = keys[1] + step;
      this.#keyRows = 0;
    }

    const rows = Math.min(1, t / 0.75);

    if (keys.length > 2 && rows > this.#keyRows) {
      this.#field(slots[2], keys[2], this.#keyRows, rows);
      this.#keyRows = rows;
    }

    const fade = required(this.#fade, 'Cross-fade program');
    this.#target(SHOWN);

    if (this.#use(fade)) {
      gl.uniform1i(this.#u(fade, 'uB'), 4);
    }

    gl.uniform1f(this.#u(fade, 'uT'), keys.length > 1 ? t : 0);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.#existing(slots[keys.length > 1 ? 1 : 0]).tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#existing(slots[0]).tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #blurShown(): void {
    const blur = this.#blur;

    if (!blur) {
      return;
    }

    const gl = this.#gl;
    const shown = this.#existing(SHOWN);
    const step = Math.max(1, this.#sigma / 3);
    const scratch = this.#target(SCRATCH);

    if (this.#use(blur)) {
      const s = this.#sigma / step;
      const weights = this.#table;
      let sum = -1;

      for (let i = 0; i < 7; i++) {
        sum += 2 * (weights[i] = Math.exp((-i * i) / (2 * s * s)));
      }

      for (let i = 0; i < 7; i++) {
        weights[i] /= sum;
      }

      gl.uniform1fv(this.#u(blur, 'uW'), weights, 0, 7);
      this.#send(blur, { uInvSize: [1 / shown.w, 1 / shown.h] });
    }

    gl.bindTexture(gl.TEXTURE_2D, shown.tex);
    gl.uniform2f(this.#u(blur, 'uDir'), step / shown.w, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shown.fbo);
    gl.bindTexture(gl.TEXTURE_2D, scratch.tex);
    gl.uniform2f(this.#u(blur, 'uDir'), 0, step / shown.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #field(i: number, pos: number, from: number, to: number): void {
    const gl = this.#gl;
    const f = this.#o.field;
    const p = required(this.#heat, 'Heat program');
    const table = this.#table;
    const target = this.#target(i);
    const aspect = this.canvas.width / this.canvas.height;
    const cycle = pos - Math.floor(pos);
    const k = isContourLook(f.look) ? CONTOUR_LOOKS[f.look] : null;

    if (this.#use(p)) {
      const r = (f.angle * Math.PI) / 180, c = Math.cos(r) / f.scale, s = Math.sin(r) / f.scale;
      this.#send(
        p,
        {
          uView: [this.#lw / 2 + this.#pad, this.#lh / 2 + this.#pad, aspect / this.#lw, 1 / this.#lh],
          uRot: [c, -s, s, c],
          ...(k && { uRing: k.ring, uEnvelope: k.envelope, uGlow: k.glow }),
        },
        { uHeat: f.heat, ...(k && { uGain: k.gain, uFloor: k.floor, uRepeat: k.streak[2], uMirror: k.mirror[0] }) },
      );
    }

    if (f.warp) {
      const [ox, oy] = warpOrbit(cycle);
      gl.uniform4f(this.#u(p, 'uWarp'), f.warp, f.seed * 13.7, ox, oy);
    }

    const blobCount = BLOBS[f.look];

    if (k) {
      const frames = this.#frames;
      writeFrames(k, f, aspect, cycle, frames);
      gl.uniform4fv(this.#u(p, 'uFrame'), frames, 0, 8);
      gl.uniform4fv(this.#u(p, 'uEdge'), frames, 8, 4);

      if (k.form === 'streaks') {
        writeDashes(k, frames[9], table, 0);
        writeDashes(k, frames[11], table, STREAKS * DASH_STRIDE);
        gl.uniform3fv(this.#u(p, 'uDash'), table);
      }
    } else if (blobCount) {
      writeBlobs(f, aspect, cycle, table);
      gl.uniform4fv(this.#u(p, 'uBlob'), table, 0, blobCount * BLOB_STRIDE);
    } else {
      writeArches(f, aspect, cycle, table);
      gl.uniform4fv(this.#u(p, 'uArch'), table, 0, 8);
    }

    const y0 = Math.round(from * target.h), y1 = Math.round(to * target.h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y0, target.w, y1 - y0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }
}
