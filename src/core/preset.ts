import type { FieldOptions } from './field';
import type { MapOptions, Palette } from './mapping';

export interface Preset {
  label: string;
  map: Partial<MapOptions>;
  field?: Partial<FieldOptions>;
  forImage?: boolean;
  accent?: string;
}

export type PresetOverrides = Partial<Omit<Preset, 'map' | 'field'>> & { map?: Partial<MapOptions>; field?: Partial<FieldOptions> };

export function definePreset(preset: Preset): Preset {
  return preset;
}

export function extendPreset(base: Preset, overrides: PresetOverrides): Preset {
  const merged: Preset = { ...base, ...overrides, map: { ...base.map, ...overrides.map } };

  if (base.field || overrides.field) {
    merged.field = { ...base.field, ...overrides.field };
  }

  return merged;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function definePalette(stops: ReadonlyArray<string>): Palette {
  if (stops.length < 2) {
    throw new TypeError('A palette needs at least two stops');
  }

  const bad = stops.find((s) => !HEX.test(s));

  if (bad !== undefined) {
    throw new TypeError(`Palette stop "${bad}" is not a #rgb or #rrggbb colour`);
  }

  return stops;
}
