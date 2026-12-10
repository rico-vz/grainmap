import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    palettes: 'src/palettes.ts',
  },
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  dts: true,
  clean: true,
});
