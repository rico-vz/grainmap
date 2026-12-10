import { grainNoise } from './filmGrain';

export type FieldLook = 'rings' | 'arcs' | 'ribbons' | 'edges' | 'orbs' | ContourLookName;

export const FIELD_LOOKS: ReadonlyArray<FieldLook> = ['rings', 'arcs', 'ribbons', 'edges', 'orbs', 'contour-arcs', 'contour-streaks', 'contour-sweep', 'contour-bands'];

export interface FieldOptions {
  look: FieldLook;
  scale: number;
  angle: number;
  warp: number;
  seed: number;
  /** Loop speed multiplier. 1 plays one loop per `fieldPeriod`, and 0 freezes it. */
  speed: number;
  heat: number;
  mirror: boolean;
}

export const defaultFieldOptions: FieldOptions = {
  look: 'contour-arcs',
  scale: 1,
  angle: 0,
  warp: 0,
  seed: 0,
  speed: 1,
  heat: 1,
  mirror: true,
};

export interface ContourLook {
  form: 'rings' | 'streaks';
  turn: number;
  period: number;
  gain: number;
  ring: readonly [centre: number, stretch: number, count: number, power: number];
  envelope: readonly [spread: number, falloff: number, taper: number, offset: number];
  floor: number;
  glow: readonly [strength: number, spread: number, taper: number];
  streak: readonly [lane: number, scatter: number, repeat: number];
  streakSize: readonly [minLength: number, maxLength: number, minThickness: number, maxThickness: number];
  sway: readonly [along: number, across: number];
  mirror: readonly [weight: number, reach: number, offset: number, turn: number];
}

export type ContourLookName = 'contour-arcs' | 'contour-streaks' | 'contour-sweep' | 'contour-bands';

export const STREAKS = 10;

const NO_STREAK = { streak: [0, 0, 1], streakSize: [1, 1, 1, 1], sway: [0, 0] } as const;
const NO_RING = { ring: [1, 1, 0, 1], envelope: [1, 1, 0, 0], floor: 0 } as const;

export const CONTOUR_LOOKS: Record<ContourLookName, ContourLook> = {
  'contour-arcs': {
    form: 'rings',
    turn: 180,
    period: 5.25,
    gain: 0.72,
    ring: [0.5, 1, 6.9, 0.7],
    envelope: [0.3, 2.4, 1.02, 0],
    floor: 0,
    glow: [0.47, 0.155, 0.62],
    mirror: [0.78, 0.03, 0.5, 0],
    ...NO_STREAK,
  },
  'contour-streaks': {
    form: 'streaks',
    turn: -18,
    period: 4,
    gain: 1,
    glow: [0.16, 0.3, 0.2],
    streak: [0.08, 0.09, 2.4],
    streakSize: [0.12, 0.3, 0.036, 0.07],
    sway: [0.04, 0.006],
    mirror: [0.9, 0, 0.5, 0],
    ...NO_RING,
  },
  'contour-sweep': {
    form: 'rings',
    turn: -16,
    period: 9,
    gain: 0.95,
    ring: [-0.13, 1, 0.78, 1],
    envelope: [0.34, 7, 0.5, 0],
    floor: 0.56,
    glow: [0, 1, 0],
    mirror: [0.95, 0.22, 0.3, -22],
    ...NO_STREAK,
  },
  'contour-bands': {
    form: 'rings',
    turn: 0,
    period: 7,
    gain: 0.8,
    ring: [-1.5, 1, 10.5, 1],
    envelope: [0.27, 4, 0, 0],
    floor: 0.28,
    glow: [0, 1, 0],
    mirror: [1, 0, 0.5, 0],
    ...NO_STREAK,
  },
};

export const isContourLook = (look: FieldLook): look is ContourLookName => look in CONTOUR_LOOKS;

const BLOB_ARCH_PERIOD = 6;

export function fieldPeriod(look: FieldLook): number {
  return isContourLook(look) ? CONTOUR_LOOKS[look].period : BLOB_ARCH_PERIOD;
}

export function writeFrames(k: ContourLook, o: FieldOptions, aspect: number, cycle: number, out: Float32Array): void {

  for (let s = 0; s < 2; s++) {
    const a = ((k.turn + o.angle + s * (180 + k.mirror[3])) * Math.PI) / 180;
    const dx = Math.sin(a), dy = Math.cos(a);
    const edge = Math.min(0.5 / Math.max(Math.abs(dy), 1e-3), (0.5 * aspect) / Math.max(Math.abs(dx), 1e-3));
    out[4 * s] = dy / o.scale;
    out[4 * s + 1] = out[4 * s + 2] = -dx / o.scale;
    out[4 * s + 3] = -dy / o.scale;
    out[8 + 2 * s] = (edge + s * k.mirror[1]) / o.scale;
    out[9 + 2 * s] = cycle + s * k.mirror[2];
  }
}

const TAU = 2 * Math.PI;

const WARP_ORBIT = 0.25;

export function warpOrbit(cycle: number): [number, number] {
  return [WARP_ORBIT * Math.cos(TAU * cycle), WARP_ORBIT * Math.sin(TAU * cycle)];
}

function mix32(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7f_eb_35_2d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x84_6c_a6_8b);
  x ^= x >>> 16;

  return x >>> 0;
}

function hash(x: number, y: number): number {
  return (mix32(Math.floor(x) ^ mix32((Math.floor(y) + 0x9e_37_79_b9) | 0)) >>> 8) / 16_777_216;
}

export const DASH_STRIDE = 6;

export function writeDashes(k: ContourLook, cycle: number, out: Float32Array, at: number): void {
  const [lane, scatter, repeat] = k.streak;
  const [l0, l1, t0, t1] = k.streakSize;

  for (let i = 0; i < STREAKS; i++) {
    const b = at + i * DASH_STRIDE;
    const len = l0 + (l1 - l0) * hash(i, 3), th = t0 + (t1 - t0) * hash(i, 4);
    out[b] = (repeat * (i + 0.6 * hash(i, 1))) / STREAKS + k.sway[0] * Math.sin(TAU * (cycle + hash(i, 5)));
    out[b + 1] = lane + scatter * (2 * hash(i, 2) - 1) + k.sway[1] * Math.sin(TAU * (cycle + hash(i, 8)));
    out[b + 2] = 0.15 * (hash(i, 6) - 0.5);
    out[b + 3] = 1 / (len * len);
    out[b + 4] = 1 / (th * th);
    out[b + 5] = 0.55 + 0.5 * hash(i, 7);
  }
}

export const BLOB_STRIDE = 8;

export const BLOBS: Readonly<Partial<Record<FieldLook, number>>> = { rings: 2, ribbons: 4, orbs: 7 };

export function writeBlobs(o: FieldOptions, aspect: number, cycle: number, out: Float32Array): void {
  const phase = TAU * cycle, breathe = 1 + 0.08 * Math.sin(phase);

  const put = (i: number, cx: number, cy: number, weight: number, angle: number, rx: number, ry: number) => {
    const c = Math.cos(angle), s = Math.sin(angle), b = i * BLOB_STRIDE;
    out[b] = cx;
    out[b + 1] = cy;
    out[b + 2] = weight;
    out[b + 4] = c / rx;
    out[b + 5] = -s / rx;
    out[b + 6] = s / ry;
    out[b + 7] = c / ry;
  };

  if (o.look === 'rings') {
    const cx = 0.5 * aspect + 0.12, cy = 0.62;
    put(0, cx, cy, 1, 0.6, 0.5 * breathe, 0.36 * breathe);
    put(1, -cx, -cy, 0.9, 0.5, 0.46 / breathe, 0.33 / breathe);
  } else if (o.look === 'ribbons') {
    for (let i = 0; i < 4; i++) {
      const cx = (i - 1.5) * 0.38 + 0.12 * Math.sin(phase + i * 1.7), cy = (i - 1.5) * 0.3 + 0.05 * Math.cos(phase + i);
      put(i, cx, cy, 0.6 + 0.4 * hash(i, o.seed), 0.55, 0.7 + 0.3 * hash(o.seed, i), 0.09);
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const cx = (hash(i, o.seed + 1) - 0.5) * aspect * 1.15 + 0.04 * Math.sin(phase + i * 2.1);
      const cy = (hash(o.seed + 2, i) - 0.5) * 1.15 + 0.04 * Math.cos(phase + i);
      const r = (0.06 + 0.08 * hash(i * 3, o.seed)) * breathe;
      put(i, cx, cy, 1, i, r * 1.8, r);
    }
  }
}

export function writeArches(o: FieldOptions, aspect: number, cycle: number, out: Float32Array): void {
  const breathe = 1 + 0.08 * Math.sin(TAU * cycle);
  out.set(
    o.look === 'arcs'
      ? [0.9, 1.1, 0, 1 / (0.34 * breathe), breathe / 0.26, 0.8, 0.8 / (aspect * aspect)]
      : [0.6, 0.6, 0.25 * aspect, 1 / (0.24 * breathe), breathe / 0.22, 0.9, 0],
  );
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);

  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

function fbm(x: number, y: number): number {
  let s = 0, a = 0.5;

  for (let i = 0; i < 3; i++) {
    s += a * vnoise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 17.1;
    a *= 0.5;
  }

  return s / 0.875;
}

const CPU_ROWS = 256;

const WARP_STEP = 4;

const CUT = 12;

function nodeCoords(gw: number, m: ReadonlyArray<number>, o: FieldOptions, cycle: number, ca: Float32Array, cb: Float32Array): void {
  const gh = ca.length / gw;

  for (let j = 0, n = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++, n++) {
      ca[n] = m[0] + m[1] * i + m[2] * j;
      cb[n] = m[3] + m[4] * i + m[5] * j;
    }
  }

  if (!o.warp) {
    return;
  }

  const ww = Math.floor((gw - 1) / WARP_STEP) + 2, wh = Math.floor((gh - 1) / WARP_STEP) + 2;
  const wa = new Float32Array(ww * wh), wb = new Float32Array(ww * wh);
  const [ox, oy] = warpOrbit(cycle);

  for (let j = 0, n = 0; j < wh; j++) {
    for (let i = 0; i < ww; i++, n++) {
      const qx = (m[0] + (m[1] * i + m[2] * j) * WARP_STEP) * 1.6 + o.seed * 13.7 + ox;
      const qy = (m[3] + (m[4] * i + m[5] * j) * WARP_STEP) * 1.6 + o.seed * 13.7 + oy;
      wa[n] = o.warp * (fbm(qx, qy) - 0.5);
      wb[n] = o.warp * (fbm(qx + 5.2, qy + 1.3) - 0.5);
    }
  }

  for (let j = 0, n = 0; j < gh; j++) {
    const wj = Math.floor(j / WARP_STEP), ty = j / WARP_STEP - wj;

    for (let i = 0; i < gw; i++, n++) {
      const wi = Math.floor(i / WARP_STEP), tx = i / WARP_STEP - wi, k = wj * ww + wi;
      ca[n] += (wa[k] * (1 - tx) + wa[k + 1] * tx) * (1 - ty) + (wa[k + ww] * (1 - tx) + wa[k + ww + 1] * tx) * ty;
      cb[n] += (wb[k] * (1 - tx) + wb[k + 1] * tx) * (1 - ty) + (wb[k + ww] * (1 - tx) + wb[k + ww + 1] * tx) * ty;
    }
  }
}

function contourHeat(k: ContourLook, cycle: number, dashes: Float32Array, weight: number, ca: Float32Array, cb: Float32Array, grid: Float32Array): void {
  const [glow, glowSpread, glowTaper] = k.glow;
  const [spread, falloff, taper, offset] = k.envelope;
  const [centre, stretch, count, power] = k.ring;
  const repeat = k.streak[2];
  const streaks = k.form === 'streaks';
  const cut = CUT ** (1 / falloff);
  const gd = 1 / (glowSpread * glowSpread), gu = glowTaper * glowTaper * gd;
  const ed = 1 / (spread * spread), eu = taper * taper * ed;

  for (let n = 0; n < grid.length; n++) {
    const u = ca[n], e = cb[n], depth = e > 0 ? e : 0;
    let heat = 0, body = 0;

    if (glow) {
      const q = depth * depth * gd + u * u * gu;

      if (q < cut) {
        heat = glow * Math.exp(-(q ** falloff));
      }
    }

    if (streaks) {
      let h = 0;

      for (let b = 0; b < dashes.length; b += DASH_STRIDE) {
        let du = u - dashes[b];
        du -= repeat * Math.floor(du / repeat + 0.5);
        const de = e - dashes[b + 1] - dashes[b + 2] * du;
        const q = du * du * dashes[b + 3] + de * de * dashes[b + 4];

        if (q < CUT) {
          h += dashes[b + 5] * Math.exp(-q);
        }
      }

      body = 1 - Math.exp(-2.4 * h);
    } else {
      const d = depth - offset, q = d * d * ed + u * u * eu;

      if (q < cut) {
        const su = u * stretch, se = e - centre;
        const r = Math.sqrt(su * su + se * se) / Math.abs(centre);
        const wave = 0.5 + 0.5 * Math.cos(TAU * (count * (power === 1 ? r : r ** power) - cycle));
        body = Math.exp(-(q ** falloff)) * (k.floor + (1 - k.floor) * wave);
      }
    }

    heat = weight * (heat + (1 - heat) * k.gain * body);

    if (heat > grid[n]) {
      grid[n] = heat;
    }
  }
}

function blobArchHeat(o: FieldOptions, aspect: number, cycle: number, ca: Float32Array, cb: Float32Array, grid: Float32Array): void {
  const table = new Float32Array((BLOBS[o.look] ?? 1) * BLOB_STRIDE);

  if (!BLOBS[o.look]) {
    writeArches(o, aspect, cycle, table);
    const [topCurve, botCurve, shift, topReach, botReach, botWeight, side] = table;

    for (let n = 0; n < grid.length; n++) {
      const x = ca[n], y = cb[n], xt = x - shift, xb = x + shift;
      const top = Math.max(0.5 - y + topCurve * xt * xt, 0) * topReach;
      const bot = Math.max(y + 0.5 + botCurve * xb * xb, 0) * botReach;
      grid[n] = Math.max(Math.exp(-top * top), botWeight * Math.exp(-bot * bot)) * Math.exp(-x * x * side);
    }

    return;
  }

  writeBlobs(o, aspect, cycle, table);
  const sum = o.look === 'ribbons';

  for (let n = 0; n < grid.length; n++) {
    const x = ca[n], y = cb[n];
    let h = 0;

    for (let b = 0; b < table.length; b += BLOB_STRIDE) {
      const vx = x - table[b], vy = y - table[b + 1];
      const dx = table[b + 4] * vx + table[b + 5] * vy, dy = table[b + 6] * vx + table[b + 7] * vy;
      const q = dx * dx + dy * dy;

      if (q < CUT) {
        const v = table[b + 2] * Math.exp(-q);
        h = sum ? h + v : Math.max(h, v);
      }
    }

    grid[n] = sum ? 1 - Math.exp(-1.3 * h) : h;
  }
}

export function renderField(canvas: HTMLCanvasElement, o: FieldOptions, t: number = 0, bleed: number = 0): void {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d');

  if (!ctx || !w || !h) {
    return;
  }

  const aspect = w / h;
  const eh = h / (1 + 2 * bleed);
  const cycle = t / fieldPeriod(o.look);
  const rows = isContourLook(o.look) && CONTOUR_LOOKS[o.look].form === 'streaks' ? CPU_ROWS / 2 : CPU_ROWS;
  const step = Math.max(1, Math.floor((eh * Math.min(o.scale, 1)) / rows));
  const pad = step > 1 ? 1 : 0;
  const gw = Math.floor((w - 1) / step) + 1 + 3 * pad, gh = Math.floor((h - 1) / step) + 1 + 3 * pad;
  const grid = new Float32Array(gw * gh), ca = new Float32Array(gw * gh), cb = new Float32Array(gw * gh);
  const d = step / eh, x0 = (0.5 - 0.5 * w) / eh - pad * d, y0 = (0.5 * h - 0.5) / eh + pad * d;

  if (isContourLook(o.look)) {
    const k = CONTOUR_LOOKS[o.look];
    const f = new Float32Array(12), dashes = new Float32Array(STREAKS * DASH_STRIDE);
    writeFrames(k, o, aspect, cycle, f);

    for (let s = 0; s < (o.mirror ? 2 : 1); s++) {
      const ux = f[4 * s], uy = f[4 * s + 1], ex = f[4 * s + 2], ey = f[4 * s + 3];
      nodeCoords(gw, [ux * x0 + uy * y0, ux * d, -uy * d, f[8 + 2 * s] + ex * x0 + ey * y0, ex * d, -ey * d], o, cycle, ca, cb);

      if (k.form === 'streaks') {
        writeDashes(k, f[9 + 2 * s], dashes, 0);
      }

      contourHeat(k, f[9 + 2 * s], dashes, s ? k.mirror[0] : 1, ca, cb, grid);
    }
  } else {
    const r = (o.angle * Math.PI) / 180, cr = Math.cos(r) / o.scale, sr = Math.sin(r) / o.scale;
    nodeCoords(gw, [cr * x0 - sr * y0, cr * d, sr * d, sr * x0 + cr * y0, sr * d, -cr * d], o, cycle, ca, cb);
    blobArchHeat(o, aspect, cycle, ca, cb, grid);
  }

  const img = ctx.createImageData(w, h);
  const px = new Uint32Array(img.data.buffer);
  const gain = 255 * o.heat;
  const noise = grainNoise();
  let at = Math.floor(Math.random() * noise.length);

  const grey = (heat: number) => {
    const v = Math.min(255, Math.max(0, heat * gain + noise[at++ & (noise.length - 1)] / 256)) | 0;

    return 0xff_00_00_00 | (v * 0x1_01_01);
  };

  if (step === 1) {
    for (let n = 0; n < px.length; n++) {
      px[n] = grey(grid[n]);
    }
  } else {
    const cw = new Float32Array(step * 4);

    for (let s = 0; s < step; s++) {
      const x = s / step;
      cw[4 * s] = (((2 - x) * x - 1) * x) / 2;
      cw[4 * s + 1] = ((3 * x - 5) * x * x + 2) / 2;
      cw[4 * s + 2] = (((4 - 3 * x) * x + 1) * x) / 2;
      cw[4 * s + 3] = ((x - 1) * x * x) / 2;
    }

    const row = new Float32Array(gw);

    for (let j = 0, n = 0; j < h; j++) {
      const c = (j % step) * 4, g = Math.floor(j / step) * gw;

      for (let i = 0; i < gw; i++) {
        row[i] = cw[c] * grid[g + i] + cw[c + 1] * grid[g + gw + i] + cw[c + 2] * grid[g + 2 * gw + i] + cw[c + 3] * grid[g + 3 * gw + i];
      }

      for (let i = 0, b = 0; i < w; b++) {
        for (let s = 0; s < 4 * step && i < w; s += 4, i++) {
          px[n++] = grey(cw[s] * row[b] + cw[s + 1] * row[b + 1] + cw[s + 2] * row[b + 2] + cw[s + 3] * row[b + 3]);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}
