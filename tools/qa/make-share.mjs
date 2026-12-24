#!/usr/bin/env node
/**
 * The pictures of the link preview, one per page and language, taken from the running build:
 * public/share/story-<lang>.jpg and crystals-<lang>.jpg, 1200x630. Build again afterwards.
 *
 *   node tools/qa/serve.mjs --dist app/dist --port 4343 &
 *   node tools/qa/make-share.mjs --url http://localhost:4343 --port 9343 [--profile <folder for the Chrome profile>]
 *
 * Only the map and the page's own title, large enough for a chat window that shows the picture 400 px wide.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, args } from './chrome.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../../app');
const sharp = createRequire(join(app, 'package.json'))('sharp');
const base = (args.url ?? 'http://localhost:4343').replace(/\/+$/, '');
const out = join(app, 'public/share');
const MAX = 300e3;

const PAGES = {
  story: {
    path: '/?debug=1',
    css: `.slot { transition: none !important; } .slot canvas, .shade, .hero h1 { visibility: visible !important; }
      .hero-text { padding: 0 64px !important; justify-content: center; } .hero h1 { max-width: 9em; font-size: 104px; }`,
    ready: `window.__s?.live && !__s.loading && __e.terrain?.getMap().areTilesLoaded()`,
  },
  crystals: {
    path: '/crystals/',
    css: `.map canvas { visibility: visible !important; }
      .panel { visibility: visible !important; inset: 0 !important; width: auto !important; border: 0 !important; border-radius: 0 !important; background: linear-gradient(90deg, rgba(18,21,28,.86) 30%, transparent 62%) !important; }
      .top { mask-image: none !important; } .panel h1 { visibility: visible !important; position: fixed; left: 64px; top: 50%; translate: 0 -50%; max-width: 5em; font-size: 96px !important; line-height: 1 !important; }`,
    ready: `document.querySelector('.map.ready')`,
  },
};

let bad = 0;
mkdirSync(out, { recursive: true });
const b = await launch({ width: 1200, height: 630 }, { reducedMotion: true });
try {
  for (const [name, { path, css, ready }] of Object.entries(PAGES)) {
    for (const lang of ['en', 'de', 'it']) {
      await b.goto(`${base}/${lang}${path}`);
      await b.until('document.readyState === "complete"', 30000);
      await b.ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(`body * { visibility: hidden !important; } ${css}`)}; document.head.append(s); })()`);
      const ok = await b.until(ready, 30000);
      await sleep(5000); // fades of look, tiles and names
      const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
      let quality = 88, file;
      do { quality -= 4; file = await sharp(Buffer.from(data, 'base64')).jpeg({ quality, mozjpeg: true }).toBuffer(); } while (file.length > MAX && quality > 40);
      if (ok === null || file.length > MAX) bad++;
      writeFileSync(join(out, `${name}-${lang}.jpg`), file);
      console.log(`${ok === null ? 'FAIL' : 'ok  '}  ${name}-${lang}.jpg  ${(file.length / 1e3).toFixed(0)} KB  quality ${quality}`);
    }
  }
} finally {
  await b.close();
}
process.exit(bad ? 1 : 0);
