// @ts-check
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

/** Engine test benches under src/pages/en/dev/ and the labelled stand-in data they can use
 *  (public/data/_sample/) are for development only, and some data files are only the input of a later pipeline
 *  step (docs/04): drop them from the static output. */
const NOT_SERVED = [
  'en/dev/', 'data/_sample/', 'data/globe/plates/', 'data/globe/textures/',
  'data/terrain/glaciers-lia.geojson', 'data/terrain/glaciers-rgi7.geojson',
];
const stripUnserved = {
  name: 'strip-unserved',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const { readdir, rm } = await import('node:fs/promises');
      // the scripts of the test benches stay behind in the common folder, under the names of their pages
      const benches = (await readdir(new URL('src/pages/en/dev/', import.meta.url))).filter((f) => f.endsWith('.astro'));
      const scripts = (await readdir(new URL('_astro/', dir))).filter((f) => benches.some((b) => f.startsWith(`${b}_astro_type_script`)));
      for (const path of [...NOT_SERVED, ...scripts.map((f) => `_astro/${f}`)]) await rm(new URL(path, dir), { recursive: true, force: true });
    },
  },
};

export default defineConfig({
  // link previews and hreflang need absolute addresses
  site: 'https://dolomites.alpacamgr.workers.dev',
  output: 'static',
  devToolbar: { enabled: false },
  integrations: [svelte(), stripUnserved],
  i18n: {
    defaultLocale: 'en',
    locales: ['de', 'it', 'en'],
    routing: { prefixDefaultLocale: true },
  },
  vite: {
    build: { target: 'es2022' },
    // lib/content/paths.ts reads content/, research/ and data/ relative to this folder
    define: { __APP_DIR__: JSON.stringify(fileURLToPath(new URL('.', import.meta.url))) },
    // Data files are served as static assets and never need a reload. Watching them makes Windows
    // hold directory handles, which blocks the pipeline's atomic folder renames (export_tiles.py).
    // Consequence: files added under public/data while the dev server runs are only served after a restart.
    server: { watch: { ignored: ['**/public/data/**'] } },
  },
});
