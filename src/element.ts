import { defaultFieldOptions, FIELD_LOOKS } from './core/field';
import type { FieldLook, FieldOptions } from './core/field';
import { openSource } from './core/media';
import type { GrainSource } from './core/media';
import type { Palette } from './core/mapping';
import { defaultRendererOptions, GrainMapRenderer } from './core/renderer';
import type { Fit, RendererOptions } from './core/renderer';
import { palettes } from './palettes';
import type { PaletteName } from './palettes';
import { allPresets } from './presets';
import type { PresetId } from './presets';
import { required } from './core/required';

type NumberKey = 'bands' | 'fringe' | 'phase' | 'speed' | 'blur' | 'grain' | 'grainSize' | 'amount' | 'calm' | 'calmSize' | 'fps' | 'dpr';

type FieldNumberKey = 'scale' | 'angle' | 'warp' | 'seed' | 'heat';

const NUMBER_ATTRS = {
  bands: 'bands',
  fringe: 'fringe',
  phase: 'phase',
  speed: 'speed',
  blur: 'blur',
  grain: 'grain',
  'grain-size': 'grainSize',
  amount: 'amount',
  calm: 'calm',
  'calm-size': 'calmSize',
  fps: 'fps',
  dpr: 'dpr',
} as const satisfies Record<string, NumberKey>;

const FIELD_NUMBER_ATTRS = {
  'field-scale': 'scale',
  'field-angle': 'angle',
  'field-warp': 'warp',
  'field-seed': 'seed',
  'field-heat': 'heat',
} as const satisfies Record<string, FieldNumberKey>;

const OBSERVED: Array<string> = [
  'preset',
  'src',
  'palette',
  'levels',
  'fit',
  'static-grain',
  'adaptive',
  'look',
  'field-speed',
  'field-mirror',
  ...Object.keys(NUMBER_ATTRS),
  ...Object.keys(FIELD_NUMBER_ATTRS),
];

const STYLE = `:host{display:block;position:relative;overflow:hidden;contain:paint}
canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
slot{display:block;position:relative;height:100%}`;

// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const Base: typeof HTMLElement = 'HTMLElement' in globalThis ? HTMLElement : (class {} as typeof HTMLElement);

const isPaletteName = (name: string): name is PaletteName => Object.hasOwn(palettes, name);

const isPresetId = (id: string): id is PresetId => Object.hasOwn(allPresets, id);

const isFieldLook = (look: string): look is FieldLook => FIELD_LOOKS.some((l) => l === look);

export type GrainMapElementOptions = Partial<Omit<RendererOptions, 'field'>> & { field?: Partial<FieldOptions> };

function parsePalette(value: string): Palette | undefined {
  if (isPaletteName(value)) {
    return palettes[value];
  }

  const stops = value.split(',').map((s) => s.trim()).filter(Boolean);

  return stops.length >= 2 ? stops : undefined;
}

export class GrainMapElement extends Base {
  static readonly observedAttributes: Array<string> = OBSERVED;

  #canvas: HTMLCanvasElement | null = null;
  #renderer: GrainMapRenderer | null = null;
  #options: GrainMapElementOptions = {};
  #src: string | null = null;
  #source: GrainSource | null = null;
  #load: AbortController | null = null;

  get renderer(): GrainMapRenderer | null {
    return this.#renderer;
  }

  get options(): GrainMapElementOptions {
    return this.#options;
  }

  set options(value: GrainMapElementOptions) {
    this.#options = value;
    this.#apply();
  }

  connectedCallback(): void {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${STYLE}</style><canvas part="canvas" aria-hidden="true"></canvas><slot></slot>`;
      this.#canvas = root.querySelector('canvas');
    }

    try {
      this.#renderer = new GrainMapRenderer(required(this.#canvas, 'Canvas'), this.#resolve());
    } catch (error) {
      this.#fail(error);

      return;
    }

    this.#src = null;
    this.#loadSource();
  }

  disconnectedCallback(): void {
    this.#load?.abort();
    this.#source?.dispose();
    this.#source = null;
    this.#renderer?.destroy();
    this.#renderer = null;
  }

  attributeChangedCallback(name: string): void {
    if (name === 'src') {
      this.#loadSource();
    }
    else {
      this.#apply();
    }
  }

  #apply(): void {
    this.#renderer?.set(this.#resolve());
  }

  #resolve(): RendererOptions {
    const presetId = this.getAttribute('preset');
    const preset = presetId !== null && isPresetId(presetId) ? allPresets[presetId] : undefined;
    const field: FieldOptions = { ...defaultFieldOptions, ...preset?.field };
    const o: RendererOptions = { ...defaultRendererOptions, ...preset?.map, field };

    for (const [attr, key] of Object.entries(NUMBER_ATTRS)) {
      const v = this.getAttribute(attr);

      if (v !== null && v !== '' && Number.isFinite(+v)) {
        o[key] = +v;
      }
    }

    for (const [attr, key] of Object.entries(FIELD_NUMBER_ATTRS)) {
      const v = this.getAttribute(attr);

      if (v !== null && v !== '' && Number.isFinite(+v)) {
        field[key] = +v;
      }
    }

    const palette = this.getAttribute('palette');
    const parsed = palette ? parsePalette(palette) : undefined;

    if (parsed) {
      o.palette = parsed;
    }

    const levels = this.getAttribute('levels')?.split(',').map(Number);

    if (levels?.length === 2 && levels.every(Number.isFinite)) {
      o.levels = [levels[0], levels[1]];
    }

    const fit = this.getAttribute('fit');

    if (fit === 'cover' || fit === 'contain' || fit === 'fill') {
      o.fit = fit satisfies Fit;
    }

    if (this.hasAttribute('static-grain')) {
      o.staticGrain = this.getAttribute('static-grain') !== 'false';
    }

    if (this.hasAttribute('adaptive')) {
      o.adaptive = this.getAttribute('adaptive') !== 'false';
    }

    const look = this.getAttribute('look');

    if (look && isFieldLook(look)) {
      field.look = look;
    }

    const fieldSpeed = this.getAttribute('field-speed');

    if (fieldSpeed !== null && Number.isFinite(+fieldSpeed)) {
      field.speed = +fieldSpeed;
    }

    if (this.hasAttribute('field-mirror')) {
      field.mirror = this.getAttribute('field-mirror') !== 'false';
    }

    return { ...o, ...this.#options, field: { ...field, ...this.#options.field } };
  }

  #loadSource(): void {
    const src = this.getAttribute('src');

    if (!this.#renderer || src === this.#src) {
      return;
    }

    this.#src = src;
    this.#load?.abort();
    this.#renderer.setSource(null);
    this.#source?.dispose();
    this.#source = null;

    if (!src) {
      return;
    }

    const ac = new AbortController();
    this.#load = ac;
    openSource(src, ac.signal).then(
      (s) => {
        if (ac.signal.aborted || !this.#renderer) {
          return s.dispose();
        }

        this.#source = s;
        this.#renderer.setSource(s);
      },
      (error: unknown) => !ac.signal.aborted && this.#fail(error),
    );
  }

  #fail(cause: unknown): void {
    this.dispatchEvent(new CustomEvent('grainmap-error', { detail: cause, bubbles: true, composed: true }));
  }
}

export function defineGrainMapElement(tag = 'grain-map'): void {
  if (!customElements.get(tag)) {
    customElements.define(tag, GrainMapElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'grain-map': GrainMapElement;
  }
}
