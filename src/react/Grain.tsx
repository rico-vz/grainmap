import { useInsertionEffect, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { injectCss } from './css';
import { GRAIN_RATE, GRAIN_TILE, grainJump, grainNoise, grainTexelPx } from '../core/filmGrain';
import { required } from '../core/required';

let tileUrl: string | undefined;

const subscribeNever = () => () => {};

const noTile = () => undefined;

function grainTile(): string {
  if (tileUrl) {
    return tileUrl;
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GRAIN_TILE;
  const ctx = required(canvas.getContext('2d'), '2D context');
  const img = ctx.createImageData(GRAIN_TILE, GRAIN_TILE);
  const noise = grainNoise();

  for (let i = 0; i < noise.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = noise[i];
    img.data[i * 4 + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  tileUrl = canvas.toDataURL();

  return tileUrl;
}

const FRAMES = 16;
const BLEED = 64;

const CSS = `
@keyframes gm-grain{${Array.from({ length: FRAMES }, (_, n) => {
  const [x, y] = grainJump(n).map((v) => v % BLEED);

  return `${((n / FRAMES) * 100).toFixed(2)}%{transform:translate(calc(var(--gm-texel) * ${-x}),calc(var(--gm-texel) * ${-y}))}`;
}).join('')}}
.gm-grain__tile{position:absolute;inset:calc(var(--gm-texel) * ${-BLEED});animation:gm-grain ${(FRAMES / GRAIN_RATE).toFixed(4)}s steps(1,end) infinite;will-change:transform}
@media (prefers-reduced-motion:reduce){.gm-grain__tile{animation:none}}`;

const SOFT_LIGHT_OPACITY = 0.22;

export interface GrainProps {
  /** Grain intensity (1 matches WebGL `grain: 1`). */
  amount?: number;
  size?: number;
  still?: boolean;
  className?: string;
  style?: CSSProperties;
}

interface TileStyle extends CSSProperties {
  '--gm-texel': string;
}

export function Grain({ amount = 1, size = 1, still = false, className, style }: GrainProps): ReactElement | null {
  // Skip tile generation during SSR. The client populates it after mount.
  const tile = useSyncExternalStore(subscribeNever, grainTile, noTile);
  useInsertionEffect(() => injectCss('grain', CSS), []);

  if (amount <= 0 || !tile) {
    return null;
  }

  const dpr = devicePixelRatio || 1;
  const texel = grainTexelPx(dpr, size) / dpr;
  const tileStyle: TileStyle = { '--gm-texel': `${texel}px`, backgroundImage: `url(${tile})`, backgroundSize: `${GRAIN_TILE * texel}px`, animation: still ? 'none' : undefined };

  return (
    <div
      aria-hidden
      className={className}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        opacity: Math.min(1, amount * SOFT_LIGHT_OPACITY),
        mixBlendMode: 'soft-light',
        ...style,
      }}
    >
      <div className="gm-grain__tile" style={tileStyle} />
    </div>
  );
}
