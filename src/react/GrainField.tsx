import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { defaultFieldOptions, renderField } from '../core/field';
import type { FieldOptions } from '../core/field';

const BLEED = 0.05;

export interface GrainFieldProps extends Partial<FieldOptions> {
  /** Pixel scale for still renders (defaults to DPR capped at 1.5). */
  resolution?: number;
  animatedResolution?: number;
  animatedFps?: number;
  className?: string;
  style?: CSSProperties;
}

export function GrainField({ resolution, animatedResolution = 0.35, animatedFps = 15, className, style, ...field }: GrainFieldProps): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  const o: FieldOptions = { ...defaultFieldOptions, ...field };
  const { look, scale, angle, warp, seed, speed, heat, mirror } = o;

  useEffect(() => {
    const canvas = ref.current;

    if (!canvas) {
      return;
    }

    const moving = speed > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, clock = 0, prev = 0, last = -Infinity, inView = true, dirty = true;

    const render = () => {
      const k = moving ? animatedResolution : (resolution ?? Math.min(devicePixelRatio || 1, 1.5));
      const w = Math.max(1, Math.round(canvas.clientWidth * k));
      const h = Math.max(1, Math.round(canvas.clientHeight * k));

      if (canvas.width !== w) {
        canvas.width = w;
      }

      if (canvas.height !== h) {
        canvas.height = h;
      }

      renderField(canvas, { look, scale, angle, warp, seed, speed, heat, mirror }, clock * speed, BLEED);
    };

    const tick = (now: number) => {
      raf = 0;

      if (moving && prev) {
        clock += Math.min(now - prev, 100) / 1000;
      }

      prev = now;

      if (dirty || (moving && now - last >= 1000 / animatedFps - 1)) {
        render();
        last = now;
        dirty = false;
      }

      if (moving) {
        schedule();
      }
    };

    const schedule = () => {
      if (!raf && inView && !document.hidden) {
        raf = requestAnimationFrame(tick);
      }
    };

    const invalidate = () => {
      dirty = true;
      schedule();
    };

    const resume = () => {
      prev = 0;
      schedule();
    };

    const ro = new ResizeObserver(invalidate);
    ro.observe(canvas);

    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      resume();
    });

    io.observe(canvas);
    document.addEventListener('visibilitychange', resume);
    invalidate();

    return () => {
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', resume);
      cancelAnimationFrame(raf);
    };
  }, [look, scale, angle, warp, seed, speed, heat, mirror, resolution, animatedResolution, animatedFps]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{
        position: 'absolute',
        left: `${-BLEED * 100}%`,
        top: `${-BLEED * 100}%`,
        width: `${100 + 2 * BLEED * 100}%`,
        height: `${100 + 2 * BLEED * 100}%`,
        display: 'block',
        ...style,
      }}
    />
  );
}
