#!/usr/bin/env node
/**
 * Still pictures of every chapter, taken from the running build: public/posters/<chapter>-desktop.avif and
 * -phone.avif. The opening's is the first thing a visitor sees; the others stand in where 3D cannot run.
 * Run it on the merged build after every change of a camera, a look or the data, then build again.
 *
 *   node tools/qa/serve.mjs --dist app/dist --port 4343 &
 *   node tools/qa/make-posters.mjs --url http://localhost:4343 --port 9343 [--out app/public/posters]
 *        [--only <chapter id or picture of a close scene>,…] [--profile <folder for the Chrome profile>]
 *
 * The close scenes have pictures of their own (`closeStill` in lib/story/closeSlot.ts), each at one of its cards:
 * `hollow` is the bubble in the lava full of crystals, `hollow-empty` the same bubble when hardly anything grows in it.
 * They are what the scroll shows there, to the pixel.
 * The camera is the chapter's first one, free of cards, names and controls: names are drawn by the live map in the
 * reader's language, and a picture that carried them would show them twice while the map fades in.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, args } from './chrome.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../../app');
const sharp = createRequire(join(app, 'package.json'))('sharp');
const base = (args.url ?? 'http://localhost:4343').replace(/\/+$/, '');
const out = args.out ?? join(app, 'public/posters');
/** The pictures of the close scenes and their cards. Chapters that begin in one of them or in the opening's view need none. */
const INSIDE = {
  dying: 'sea-arrives', sea: 'sea-beside-the-reefs', animal: 'ichthyosaur', grave: 'mud-settles', lava: 'lava-closes', find: 'found',
  hollow: 'your-turn', 'hollow-empty': 'lining-and-analcime',
};
const NONE = ['swimmer', 'find', 'evening'];
/** Brief section 5: at most 180 KB on desktop, 90 KB on a phone. */
const KINDS = {
  desktop: { view: { width: 1440, height: 900, dpr: 4 / 3 }, max: 180e3 },
  phone: { view: { width: 390, height: 844, dpr: 2, touch: true }, max: 90e3 },
};

const ONLY_THE_PICTURE = `(() => {
  const s = document.createElement('style');
  s.textContent = 'body * { visibility: hidden !important; } .slot canvas { visibility: visible !important; } .slot { transition: none !important; }';
  document.head.append(s);
})()`;
const NO_NAMES = `(() => { const m = __e.terrain?.getMap(); if (!m) return;
  for (const l of m.getStyle().layers) if (l.type === 'symbol') m.setLayoutProperty(l.id, 'visibility', 'none'); })()`;

let bad = 0;
mkdirSync(out, { recursive: true });
for (const [kind, { view, max }] of Object.entries(KINDS)) {
  // reduced motion: the opening keeps its first camera, and jumps cut
  const b = await launch(view, { reducedMotion: true });
  try {
    await b.goto(`${base}/en/?debug=1`);
    if (await b.until('window.__story && document.readyState === "complete"', 30000) === null) throw new Error('window.__story is missing');
    await b.until('__s.live', 30000);
    await b.ev(ONLY_THE_PICTURE);
    const chapters = await b.ev(`[...document.querySelectorAll('[data-chapter]')].map((c) => c.dataset.chapter)`);
    for (const id of [...chapters.filter((c) => !NONE.includes(c)), ...Object.keys(INSIDE)]) {
      if (args.only && !args.only.split(',').includes(id)) continue;
      const inside = INSIDE[id];
      const i = inside ? await b.ev(`+[...document.querySelectorAll('[data-chapter]')].findIndex((c) => c.querySelector('[data-beat="${inside}"]'))`) : chapters.indexOf(id);
      if (inside) await b.ev(`(() => { const c = document.querySelector('[data-beat="${inside}"]'); scrollTo(0, c.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(c).scrollMarginTop)); })()`);
      else await b.ev(`__story.goToChapter(${i})`);
      await sleep(600);
      const ready = await b.until(`__s.chapter === ${i} && !__s.ink && !__s.loading && __s.health === 'ok' && ${inside ? "__s.rock === 'live'" : 'true'} && (__s.frame.view === 'globe' || __e.terrain.getMap().areTilesLoaded())`, 30000);
      await b.ev(NO_NAMES);
      await sleep(1800); // fades of look and tiles
      // reduced motion stands in the card's own camera, the scroll passes beside it
      if (inside) { await b.ev('__story.close.frame(__story.sample(scrollY), false)'); await sleep(300); }
      const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
      let quality = 64, file;
      do { quality -= 4; file = await sharp(Buffer.from(data, 'base64')).avif({ quality, effort: 6 }).toBuffer(); } while (file.length > max && quality > 24);
      const ok = ready !== null && file.length <= max;
      if (!ok) bad++;
      writeFileSync(join(out, `${id}-${kind}.avif`), file);
      console.log(`${ok ? 'ok  ' : 'FAIL'}  ${`${id}-${kind}.avif`.padEnd(40)} ${(file.length / 1e3).toFixed(0).padStart(4)} KB  quality ${quality}${ready === null ? '  not everything was loaded' : ''}`);
    }
  } finally {
    await b.close();
  }
}
process.exit(bad ? 1 : 0);
