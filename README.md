# Grainmap

[![npm](https://img.shields.io/npm/v/grainmap)](https://www.npmjs.com/package/grainmap)

Grainmap lets you easily use gradient maps and film grain for images, GIFs, video, canvas or built-in looping backgrounds inspired by Spotify Wrapped 2026 using WebGL2 & SVG renderers.

- **Core** (`grainmap`): Standalone WebGL2 renderer (~9 KB brotli).
- **React** (`grainmap/react`): `<GrainMapCanvas>` (WebGL2), `<GrainMap>` (SVG filter for DOM elements), `<GrainField>`, and `<Grain>`.
- **Custom element** (`grainmap/element`): `<grain-map>` for plain HTML, Vue, Svelte, or any framework.
- **Presets** (`grainmap/presets`) and **palettes** (`grainmap/palettes`): Tree-shakeable, so bundlers only keep what you import.

```sh
npm i grainmap
```

## React

```tsx
import { GrainMapCanvas, GrainMap } from 'grainmap/react';
import { wrapped } from 'grainmap/presets';

// WebGL2 canvas use the built-in field, or pass an image/video URL to `src`.
<GrainMapCanvas preset={wrapped.minutes} grain={0.8} style={{ aspectRatio: '9 / 16' }}>
  <h2>You listened to a lot this year</h2>
</GrainMapCanvas>

// SVG filter that applies the effect to any child elems
<GrainMap preset={wrapped.logoGlow}>
  <img src="/logo.png" alt="" />
</GrainMap>
```

## Custom element

```html
<script type="module">
  import { defineGrainMapElement } from "grainmap/element";
  defineGrainMapElement();
</script>

<grain-map preset="wrapped/listeningAge" style="height: 480px"></grain-map>
<grain-map src="/clip.webp" palette="spectrum" blur="8" grain-size="1.2">
  <h2>Overlay content</h2>
</grain-map>
```

Attributes are all the option names in kebab-case (`calm`, `calm-size`, `static-grain`, `look`, `field-speed`, etc.). You can also use `options` directly, which will override attributes.

## Vanilla JS

```ts
import { GrainMapRenderer, openSource, presetOptions } from "grainmap";
import { wrapped } from "grainmap/presets";

const renderer = new GrainMapRenderer(
  canvas,
  presetOptions(wrapped.genres, { grain: 0.8 }),
);
renderer.setSource(
  await openSource("/photo.jpg", new AbortController().signal),
);
```

## Presets and palettes

| Preset group | Includes                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `wrapped`    | `intro`, `minutes`, `listeningAge`, `genres`, `playlists`, `albums`, `party`, plus `logoGlow` and `chromeObject` for images |
| `banded`     | `coralRings`, `rainbowRings`, `oliveRings`, `lavenderRings`, `sageArcs`, `prismEdges`, `dawnOrbs`, `prismRibbons`           |

| Palettes      |                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Wrapped       | `violetLime`, `prism`, `spectrum`                                                                                               |
| Launch        | `logoCyan`, `roseChrome`, `rainbowRing`, `coralRings`, `oliveCoral`, `lavenderRings`, `violetSage`, `indigoDawn`, `ribbonPrism` |
| Editor themes | `catppuccinMocha`, `catppuccinLatte`, `dracula`, `nord`, `gruvbox`, `tokyoNight`, `rosePine`                                    |

## Customizing looks

```ts
import { definePalette, definePreset, extendPreset } from "grainmap";
import { wrapped } from "grainmap/presets";

const sunset = definePalette([
  "#120d14",
  "#5b1f3a",
  "#f2654a",
  "#ffd27a",
  "#fff6e0",
]);
const mine = extendPreset(wrapped.party, {
  label: "Sunset arcs",
  map: { palette: sunset },
  field: { speed: 0.5 },
});
```

| Option                              | Meaning                                                                                                                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `palette`                           | Color stops from dark to bright                                                                                                                                                                                 |
| `bands`                             | How many times the color ramp repeats across the input (1 by default)                                                                                                                                           |
| `fringe`                            | 0 to 1                                                                                                                                                                                                          |
| `levels`                            | Input black and white points                                                                                                                                                                                    |
| `speed`, `phase`                    | Color cycle speed (half-cycles/s) and starting offset                                                                                                                                                           |
| `blur`                              | Input blur in CSS pixels                                                                                                                                                                                        |
| `grain`, `grainSize`, `staticGrain` | Film grain strength, scale, and if its just static not moving grain                                                                                                                                             |
| `calm`, `calmSize`                  | Darkens a band across the middle                                                                                                                                                                                |
| `amount`                            | Blend amount with the original input                                                                                                                                                                            |
| `field`                             | Built-in field settings: `look` (`contour-arcs`, `contour-streaks`, `contour-sweep`, `contour-bands`, `rings`, `arcs`, `ribbons`, `edges`, `orbs`), `scale`, `angle`, `warp`, `seed`, `speed`, `heat`, `mirror` |
| `fit`                               | How the source fits the canvas: `cover` (default), `contain`, or `fill`                                                                                                                                         |
| `fps`                               | Frame rate cap (60 by default, or 0 to match the display)                                                                                                                                                       |
| `dpr`                               | Max device pixel ratio (2 by default)                                                                                                                                                                           |
| `adaptive`                          | On by default. Scales resolution down to half if the GPU falls behind, then recovers when load drops                                                                                                            |

## Browser support

`GrainMapRenderer`, `<GrainMapCanvas>`, and `<grain-map>` require WebGL2, but `<GrainMap>` works in any browser with SVG filters. Animated GIF and WebP files play frame by frame when `ImageDecoder` is available, and fall back to their first frame otherwise. Cross-origin images need CORS headers for WebGL

## License

MIT. Not affiliated with or endorsed by Spotify.
