import { useEffect, useId, useMemo, useRef } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { Grain } from './Grain';
import { buildLut, CALM, defaultMapOptions, LUT_SIZE, mapLuma } from '../core/mapping';
import type { MapOptions } from '../core/mapping';
import type { Preset } from '../core/preset';

export interface GrainMapProps extends Partial<MapOptions> {
  preset?: Preset;
  children?: ReactNode;
  overlay?: ReactNode;
  fps?: number;
  className?: string;
  style?: CSSProperties;
}

type Tables = [r: string, g: string, b: string];

function tables(lut: Uint8Array, o: Pick<MapOptions, 'bands' | 'fringe' | 'levels' | 'phase' | 'speed'>): Tables {
  const r: Array<string> = [], g: Array<string> = [], b: Array<string> = [];

  for (let i = 0; i < LUT_SIZE; i++) {
    const x = mapLuma(i / (LUT_SIZE - 1), o) * (LUT_SIZE - 1);
    const j = Math.min(Math.floor(x), LUT_SIZE - 2);
    const f = x - j;
    const c = (k: number) => ((lut[j * 4 + k] * (1 - f) + lut[(j + 1) * 4 + k] * f) / 255).toFixed(4);
    r.push(c(0));
    g.push(c(1));
    b.push(c(2));
  }

  return [r.join(' '), g.join(' '), b.join(' ')];
}

function calmGradient(calm: number, size: number): string {
  const rx = ((CALM.outer * size) / CALM.xScale) * 100;
  const ry = CALM.outer * size * 100;
  const stops: Array<string> = [];

  for (let i = 0; i <= 8; i++) {
    const s = i / 8;
    const pos = ((CALM.inner + (CALM.outer - CALM.inner) * s) / CALM.outer) * 100;
    stops.push(`rgb(0 0 0 / ${(calm * (1 - s * s * (3 - 2 * s))).toFixed(3)}) ${pos.toFixed(1)}%`);
  }

  return `radial-gradient(${rx.toFixed(1)}% ${ry.toFixed(1)}% at 50% 50%, ${stops.join(', ')})`;
}

export function GrainMap({ preset, children, overlay, fps = 30, className, style, ...props }: GrainMapProps): ReactElement {
  const { palette, bands, fringe, levels, phase, speed, blur, grain, grainSize, staticGrain, amount, calm, calmSize }: MapOptions = {
    ...defaultMapOptions,
    ...preset?.map,
    ...props,
  };

  const id = `gm${useId().replaceAll(/[^\w-]/g, '')}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const funcRefs = useRef<Array<SVGElement | null>>([]);
  const paletteKey = palette.join();
  const [lo, hi] = levels;
  const lut = useMemo(() => buildLut(paletteKey.split(',')), [paletteKey]);
  const initial = useMemo(() => tables(lut, { bands, fringe, levels: [lo, hi], phase, speed }), [lut, bands, fringe, lo, hi, phase, speed]);

  useEffect(() => {
    const root = rootRef.current;

    if (!speed || !root || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let raf = 0, prev = 0, last = -Infinity, clock = 0, inView = true;

    const tick = (now: number) => {
      raf = 0;

      if (prev) {
        clock += Math.min(now - prev, 100) / 1000;
      }

      prev = now;

      if (now - last >= 1000 / fps - 1) {
        last = now;
        const t = tables(lut, { bands, fringe, levels: [lo, hi], phase: phase + clock * speed, speed });
        funcRefs.current.forEach((el, i) => el?.setAttribute('tableValues', t[i]));
      }

      schedule();
    };

    const schedule = () => {
      if (!raf && inView && !document.hidden) {
        raf = requestAnimationFrame(tick);
      }
    };

    const resume = () => {
      prev = 0;
      schedule();
    };

    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      resume();
    });

    io.observe(root);
    document.addEventListener('visibilitychange', resume);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', resume);
    };
  }, [lut, bands, fringe, lo, hi, phase, speed, fps]);

  return (
    <div ref={rootRef} className={className} style={{ position: 'relative', isolation: 'isolate', overflow: 'hidden', ...style }}>
      <svg aria-hidden width="0" height="0" style={{ position: 'absolute' }}>
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          {blur > 0 && <feGaussianBlur in="SourceGraphic" stdDeviation={blur} edgeMode="duplicate" result="blurred" />}
          <feColorMatrix
            in={blur > 0 ? 'blurred' : 'SourceGraphic'}
            type="matrix"
            values=".2126 .7152 .0722 0 0  .2126 .7152 .0722 0 0  .2126 .7152 .0722 0 0  0 0 0 1 0"
            result="luma"
          />
          <feComponentTransfer in="luma" result="mapped">
            <feFuncR ref={(el) => { funcRefs.current[0] = el; }} type="table" tableValues={initial[0]} />
            <feFuncG ref={(el) => { funcRefs.current[1] = el; }} type="table" tableValues={initial[1]} />
            <feFuncB ref={(el) => { funcRefs.current[2] = el; }} type="table" tableValues={initial[2]} />
          </feComponentTransfer>
          {amount < 1 && <feComposite in="mapped" in2="SourceGraphic" operator="arithmetic" k2={amount} k3={1 - amount} />}
        </filter>
      </svg>
      <div style={{ position: 'relative', width: '100%', height: '100%', filter: `url(#${id})` }}>
        {children}
        {calm > 0 && <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: calmGradient(calm, calmSize) }} />}
      </div>
      <Grain amount={grain} size={grainSize} still={staticGrain} />
      {overlay !== undefined && <div style={{ position: 'absolute', inset: 0 }}>{overlay}</div>}
    </div>
  );
}
