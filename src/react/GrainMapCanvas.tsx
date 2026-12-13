import { useEffect, useImperativeHandle, useRef } from 'react';
import type { CSSProperties, ReactElement, ReactNode, Ref } from 'react';
import { openSource } from '../core/media';
import type { SourceInput, GrainSource } from '../core/media';
import { defaultMapOptions } from '../core/mapping';
import type { MapOptions } from '../core/mapping';
import { defaultFieldOptions } from '../core/field';
import type { FieldOptions } from '../core/field';
import type { Preset } from '../core/preset';
import { GrainMapRenderer } from '../core/renderer';
import type { Fit, RendererOptions } from '../core/renderer';

export interface GrainMapCanvasHandle {
  toBlob(type?: string, quality?: number): Promise<Blob>;
  readonly renderer: GrainMapRenderer | null;
}

export interface GrainMapCanvasProps extends Partial<MapOptions> {
  preset?: Preset;
  src?: SourceInput;
  field?: Partial<FieldOptions>;
  fit?: Fit;
  fps?: number;
  dpr?: number;
  adaptive?: boolean;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<GrainMapCanvasHandle>;
  onError?: (cause: unknown) => void;
}

export function GrainMapCanvas({ preset, src, field, fit, fps, dpr, adaptive, children, className, style, ref, onError, ...map }: GrainMapCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GrainMapRenderer | null>(null);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const options: Partial<RendererOptions> = { ...defaultMapOptions, ...preset?.map, ...map };

  if (fit) {
    options.fit = fit;
  }

  if (fps !== undefined) {
    options.fps = fps;
  }

  if (dpr) {
    options.dpr = dpr;
  }

  if (adaptive !== undefined) {
    options.adaptive = adaptive;
  }

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    let r: GrainMapRenderer;

    try {
      r = new GrainMapRenderer(canvas);
    } catch (error) {
      onErrorRef.current?.(error);

      return;
    }

    rendererRef.current = r;

    return () => {
      r.destroy();
      rendererRef.current = null;
    };
  }, []);

  // oxlint-disable-next-line @nkzw/require-use-effect-arguments
  useEffect(() => {
    rendererRef.current?.set({ ...options, field: { ...defaultFieldOptions, ...preset?.field, ...field } });
  });

  useEffect(() => {
    const renderer = rendererRef.current;

    if (!renderer) {
      return;
    }

    if (src === undefined) {
      renderer.setSource(null);

      return;
    }

    const ac = new AbortController();
    let opened: GrainSource | undefined;
    openSource(src, ac.signal).then(
      (s) => {
        if (ac.signal.aborted) {
          return s.dispose();
        }

        opened = s;
        renderer.setSource(s);
      },
      (error: unknown) => !ac.signal.aborted && onErrorRef.current?.(error),
    );

    return () => {
      ac.abort();
      renderer.setSource(null);
      opened?.dispose();
    };
  }, [src]);

  useImperativeHandle(ref, () => ({
    toBlob: (type, quality) => {
      const renderer = rendererRef.current;

      return renderer ? renderer.toBlob(type, quality) : Promise.reject(new Error('Renderer not ready'));
    },
    get renderer() {
      return rendererRef.current;
    },
  }), []);

  return (
    <div className={className} style={{ position: 'relative', overflow: 'hidden', ...style }}>
      <canvas ref={canvasRef} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
      {children !== undefined && <div style={{ position: 'relative', height: '100%' }}>{children}</div>}
    </div>
  );
}
