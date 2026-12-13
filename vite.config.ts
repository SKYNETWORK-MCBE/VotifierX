import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['cjs', 'esm'],
    target: 'es2022',
    // Keep the published file names (index.js / index.mjs / index.d.ts) unchanged.
    fixedExtension: false,
    dts: true,
    clean: true,
    sourcemap: true,
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    singleQuote: true,
    printWidth: 100,
  },
});
