export const GRAIN_TILE = 256;

let noise: Uint8Array<ArrayBuffer> | undefined;

export function grainNoise(): Uint8Array<ArrayBuffer> {
  if (noise) {
    return noise;
  }

  noise = new Uint8Array(GRAIN_TILE * GRAIN_TILE);

  for (let i = 0; i < noise.length; i++) {
    let x = i + 0x25_45_f4_91;
    x ^= x >>> 16;
    x = Math.imul(x, 0x7f_eb_35_2d);
    x ^= x >>> 15;
    x = Math.imul(x, 0x84_6c_a6_8b);
    x ^= x >>> 16;
    noise[i] = x >>> 24;
  }

  return noise;
}

export const grainTexelPx = (dpr: number, size: number): number => Math.max(1, 0.7 * dpr) * size;

export const GRAIN_RATE = 60;

const fract = (x: number) => x - Math.floor(x);

export function grainJump(n: number): [number, number] {
  return [Math.floor(GRAIN_TILE * fract(0.5 + n * 0.7548776662)), Math.floor(GRAIN_TILE * fract(0.5 + n * 0.569840291))];
}
