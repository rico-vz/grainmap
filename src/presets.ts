import type { Preset } from './core/preset';
import {
  coralRings,
  indigoDawn,
  lavenderRings,
  logoCyan,
  oliveCoral,
  prism,
  rainbowRing,
  ribbonPrism,
  roseChrome,
  spectrum,
  violetLime,
  violetSage,
  wrappedAccents,
} from './palettes';

export type { Preset };

export type WrappedPresetName = 'intro' | 'minutes' | 'listeningAge' | 'genres' | 'playlists' | 'albums' | 'party' | 'logoGlow' | 'chromeObject';

export const wrapped: Record<WrappedPresetName, Preset> = {
  intro: {
    label: 'Intro',
    map: { palette: violetLime },
    field: { look: 'contour-arcs', scale: 0.72, speed: 0.5, heat: 0.95 },
    accent: wrappedAccents.lavender,
  },
  minutes: {
    label: 'Minutes listened',
    map: { palette: prism },
    field: { look: 'contour-streaks', warp: 0.3 },
    accent: wrappedAccents.lime,
  },
  listeningAge: {
    label: 'Listening age',
    map: { palette: violetLime },
    field: { look: 'contour-arcs' },
    accent: wrappedAccents.lavender,
  },
  genres: {
    label: 'Genres',
    map: { palette: spectrum },
    field: { look: 'contour-sweep' },
    accent: wrappedAccents.coral,
  },
  playlists: {
    label: 'Playlists',
    map: { palette: prism },
    field: { look: 'contour-bands', warp: 0.08 },
    accent: wrappedAccents.lime,
  },
  albums: {
    label: 'Albums',
    map: { palette: violetLime },
    field: { look: 'orbs', scale: 0.75, warp: 0.35, seed: 5, heat: 0.97 },
    accent: wrappedAccents.lavender,
  },
  party: {
    label: 'Wrapped Party',
    map: { palette: prism },
    field: { look: 'contour-arcs' },
    accent: wrappedAccents.lime,
  },
  logoGlow: {
    label: 'Logo glow',
    map: { palette: logoCyan, fringe: 0.22, blur: 15, levels: [0.2, 0.92] },
    forImage: true,
  },
  chromeObject: {
    label: 'Chrome object',
    map: { palette: roseChrome, bands: 2.4, fringe: 0.2, blur: 2, speed: 0.04 },
    forImage: true,
  },
};

export type BandedPresetName = 'coralRings' | 'rainbowRings' | 'oliveRings' | 'lavenderRings' | 'sageArcs' | 'prismEdges' | 'dawnOrbs' | 'prismRibbons';

export const banded: Record<BandedPresetName, Preset> = {
  coralRings: {
    label: 'Banded · Coral rings',
    map: { palette: coralRings, bands: 5, fringe: 0.45, speed: 0.05, calm: 0.95, calmSize: 0.3 },
    field: { look: 'rings', scale: 1.15, warp: 0.45, seed: 2, speed: 0.8 },
    accent: wrappedAccents.coral,
  },
  rainbowRings: {
    label: 'Banded · Rainbow rings',
    map: { palette: rainbowRing, bands: 5.4, fringe: 0.5, speed: 0.06, calm: 0.95, calmSize: 0.3 },
    field: { look: 'rings', scale: 1.2, angle: -12, warp: 0.5, seed: 4, speed: 0.8 },
  },
  oliveRings: {
    label: 'Banded · Olive rings',
    map: { palette: oliveCoral, bands: 5, fringe: 0.4, speed: 0.05, calm: 0.95, calmSize: 0.3 },
    field: { look: 'rings', scale: 1.15, angle: 8, warp: 0.4, seed: 7, speed: 0.8 },
    accent: wrappedAccents.lime,
  },
  lavenderRings: {
    label: 'Banded · Lavender rings',
    map: { palette: lavenderRings, bands: 4.6, fringe: 0.35, speed: 0.05, calm: 0.95, calmSize: 0.3 },
    field: { look: 'rings', scale: 1.15, warp: 0.45, seed: 1, speed: 0.8 },
    accent: wrappedAccents.lavender,
  },
  sageArcs: {
    label: 'Banded · Sage arcs',
    map: { palette: violetSage, bands: 3.6, fringe: 0.3, speed: 0.07, calm: 1, calmSize: 0.3 },
    field: { look: 'arcs', scale: 0.95, warp: 0.12, speed: 1.2 },
  },
  prismEdges: {
    label: 'Banded · Prism edges',
    map: { palette: ribbonPrism, bands: 3, fringe: 0.45, speed: 0.06, calm: 0.95, calmSize: 0.28 },
    field: { look: 'edges', warp: 0.3, seed: 3 },
  },
  dawnOrbs: {
    label: 'Banded · Dawn orbs',
    map: { palette: indigoDawn, bands: 3, fringe: 0.3, speed: 0.06, calm: 1, calmSize: 0.28 },
    field: { look: 'orbs', scale: 1.8, warp: 0.35, seed: 5 },
  },
  prismRibbons: {
    label: 'Banded · Prism ribbons',
    map: { palette: ribbonPrism, bands: 2, fringe: 0.35, speed: 0.05 },
    field: { look: 'ribbons', scale: 1.1, angle: 10, warp: 0.4, seed: 1 },
  },
};

export type PresetId = `wrapped/${WrappedPresetName}` | `banded/${BandedPresetName}`;

function indexPresets(): Record<PresetId, Preset> {
  const all: Record<string, Preset> = {};

  for (const [name, preset] of Object.entries(wrapped)) {
    all[`wrapped/${name}`] = preset;
  }

  for (const [name, preset] of Object.entries(banded)) {
    all[`banded/${name}`] = preset;
  }

  return all;
}

export const allPresets: Record<PresetId, Preset> = /* @__PURE__ */ indexPresets();
