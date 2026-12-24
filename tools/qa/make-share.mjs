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
const TITLE = 'visibility: visible !important; position: fixed; left: 6%; translate: 0 -50%; line-height: 1 !important;';

const PAGES = {
  story: {
    path: '/?debug=1',
    // a desktop window, for the evening sky above the peaks; its upper part becomes the picture
    view: { width: 1440, height: 900 }, crop: { left: 0, top: 0, width: 1440, height: 756 },
    css: `.slot { transition: none !important; } .slot canvas, .shade { visibility: visible !important; }
      .shade { background: linear-gradient(90deg, rgba(18, 21, 28, 0.78) 25%, transparent 80%) !important; }
      .hero h1 { ${TITLE} top: 378px; font-size: 124px; }`,
    ready: `window.__s?.live && !__s.loading && __e.terrain?.getMap().areTilesLoaded()`,
  },
  crystals: {
    path: '/crystals/',
    view: { width: 1200, height: 630 }, crop: { left: 0, top: 0, width: 1200, height: 630 },
    css: `.map canvas { visibility: visible !important; }
      .panel { visibility: visible !important; inset: 0 !important; width: auto !important; border: 0 !important; border-radius: 0 !important; background: linear-gradient(90deg, rgba(18,21,28,.86) 30%, transparent 62%) !important; }
      .panel h1 { ${TITLE} top: 315px; max-width: 5em; font-size: 103px !important; }`,
    ready: `document.querySelector('.map.ready')`,
  },
};

let bad = 0;
mkdirSync(out, { recursive: true });
const b = await launch(PAGES.story.view, { reducedMotion: true });
try {
  await b.send('Network.setBlockedURLs', { urls: ['*peaks.geojson*'] }); // the names of peaks are too small here
  for (const [name, { path, view, crop, css, ready }] of Object.entries(PAGES)) {
    await b.setView(view);
    for (const lang of ['en', 'de', 'it']) {
      await b.goto(`${base}/${lang}${path}`);
      await b.until('document.readyState === "complete"', 30000);
      const ok = await b.until(ready, 30000); // the map frames itself beside the panel as readers see it
      await b.ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(`body * { visibility: hidden !important; } ${css}`)}; document.head.append(s); })()`);
      await sleep(5000); // fades of look and tiles
      const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
      const picture = await sharp(Buffer.from(data, 'base64')).extract(crop).resize(1200, 630).png().toBuffer();
      let quality = 88, file;
      do { quality -= 4; file = await sharp(picture).jpeg({ quality, mozjpeg: true }).toBuffer(); } while (file.length > MAX && quality > 40);
      if (ok === null || file.length > MAX) bad++;
      writeFileSync(join(out, `${name}-${lang}.jpg`), file);
      console.log(`${ok === null ? 'FAIL' : 'ok  '}  ${name}-${lang}.jpg  ${(file.length / 1e3).toFixed(0)} KB  quality ${quality}`);
    }
  }
} finally {
  await b.close();
}
process.exit(bad ? 1 : 0);
