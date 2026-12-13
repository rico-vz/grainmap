import { defineConfig } from 'tsdown';

// Minifiers skip shader template strings, so strip comments and extra whitespace here.
const PUNCTUATION = /\s*([-+*/%^=<>!&|?:,;(){}])\s*/g;

const trimShaders = {
  name: 'grainmap:trim-shaders',
  transform(code: string, id: string) {
    if (!id.endsWith('shaders.ts')) {return;}

    const trimmed = code.replaceAll(/\/\* glsl \*\/ `([^`]*)`/g, (_, body: string) => {
      let out = '';

      for (const raw of body.split('\n')) {
        const line = raw.replace(/\/\/.*$/, '').trim();

        if (!line) {continue;}

        const directive = line.startsWith('#') || line.startsWith('$');

        if (out && (directive || !/[;{}]$/.test(out) || out.slice(out.lastIndexOf('\n') + 1).startsWith('#'))) {out += '\n';}

        out += directive ? line : line.replaceAll(PUNCTUATION, '$1');
      }

      return '`' + out + '`';
    });

    return { code: trimmed, map: null };
  },
};

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    react: 'src/react.ts',
    element: 'src/element.ts',
    presets: 'src/presets.ts',
    palettes: 'src/palettes.ts',
  },
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  dts: true,
  clean: true,
  plugins: [trimShaders],
  inputOptions: {
    onLog(level, log, handler) {
      if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.id?.endsWith('react.ts')) {return;}

      handler(level, log);
    },
  },
});
