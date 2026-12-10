import { violetLime } from '../palettes';

export type Palette = ReadonlyArray<string>;

export interface MapOptions {
  palette: Palette;
  /** Ramp half-cycles across the input (1 = standard gradient map). */
  bands: number;
  /** Fringe intensity from 0 to 1. */
  fringe: number;
  /** Input black and white points (0 to 1). */
  levels: readonly [number, number];
  /** Static ramp offset in half-cycles. */
  phase: number;
  /** Ramp cycle speed in half-cycles per second (0 = static). */
  speed: number;
  /** Input blur radius in CSS pixels. */
  blur: number;
  /** Film grain strength (at 1, mid-grey varies by about +-5%). */
  grain: number;
  /** Grain size multiplier (1 equals 0.7 CSS px, clamped to at least 1 device px). */
  grainSize: number;
  staticGrain: boolean;
  amount: number;
  /** Center darkening strength from 0 to 1. */
  calm: number;
  /** Half-height of the calm band as a fraction of element height. */
  calmSize: number;
}

export const CALM = { xScale: 0.45, inner: 0.6, outer: 1.25 } as const;

export const defaultMapOptions: MapOptions = {
  palette: violetLime,
  bands: 1,
  fringe: 0,
  levels: [0, 1],
  phase: 0,
  speed: 0,
  blur: 0,
  grain: 1,
  grainSize: 1,
  staticGrain: false,
  amount: 1,
  calm: 0,
  calmSize: 0.26,
};

export const LUT_SIZE = 256;

export const RAMP_SIZE = 1024;

function fringeCurve(x: number, fringe: number): number {
  const k = 1 + 3 * fringe;

  return x < 0.5 ? 0.5 * Math.pow(2 * x, k) : 1 - 0.5 * Math.pow(2 - 2 * x, k);
}

export function mapLuma(l: number, o: Pick<MapOptions, 'bands' | 'fringe' | 'levels' | 'phase' | 'speed'>): number {
  const [lo, hi] = o.levels;
  const n = Math.min(1, Math.max(0, (l - lo) / Math.max(hi - lo, 1e-4)));
  const t = n * o.bands + o.phase;
  const s = o.speed !== 0 || o.phase !== 0 ? Math.min(1, n / Math.min(0.5 / o.bands, 0.15)) : 1;

  return fringeCurve((1 - Math.abs((((t % 2) + 2) % 2) - 1)) * s * s * (3 - 2 * s), o.fringe);
}

type Vec3 = [number, number, number];

function hexToSrgb(hex: string): Vec3 {
  let h = hex.replace('#', '');

  if (h.length === 3) {
    h = h.replaceAll(/./g, (c) => c + c);
  }

  const v = Number.parseInt(h.slice(0, 6), 16);

  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function srgbToOklab([r, g, b]: Vec3): Vec3 {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToSrgb([L, a, b]: Vec3): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;

  return [
    toGammaClamped(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGammaClamped(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGammaClamped(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const toGammaClamped = (c: number): number => toGamma(Math.min(1, Math.max(0, c)));

export function buildLut(palette: Palette, fringe: number = 0, size: number = LUT_SIZE): Uint8Array<ArrayBuffer> {
  const labs = palette.map((c) => srgbToOklab(hexToSrgb(c)));
  const out = new Uint8Array(size * 4);
  const segs = Math.max(labs.length - 1, 1);

  for (let i = 0; i < size; i++) {
    const x = fringeCurve(i / (size - 1), fringe) * segs;
    const j = Math.min(Math.floor(x), segs - 1);
    const f = x - j;
    const a = labs[j], b = labs[Math.min(j + 1, labs.length - 1)];
    const [r, g, bl] = oklabToSrgb([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    out[i * 4] = Math.round(r * 255);
    out[i * 4 + 1] = Math.round(g * 255);
    out[i * 4 + 2] = Math.round(bl * 255);
    out[i * 4 + 3] = Math.round(255 * Math.pow(4 * luma * (1 - luma), 0.8));
  }

  return out;
}
