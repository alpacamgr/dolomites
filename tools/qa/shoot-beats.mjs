/**
 * Pictures of every beat of the running build, cards and controls included, plus contact sheets of six.
 *
 *   node tools/qa/shoot-beats.mjs --url http://localhost:4343 --port 9343 --out <folder>
 *        [--size 1440x900] [--lang en] [--part 1/2]   (parts run side by side on their own --port)
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { args, launch, sleep } from './chrome.mjs';

const sharp = createRequire(new URL('../../app/package.json', import.meta.url))('sharp');
const [w, h] = (args.size ?? '1440x900').split('x').map(Number);
const [part, parts] = (args.part ?? '1/1').split('/').map(Number);
const lang = args.lang ?? 'en', out = resolve(args.out);
mkdirSync(out, { recursive: true });
const touch = Math.min(w, h) < 768 && !(w > 900 && h > 500);
const b = await launch({ width: w, height: h, dpr: touch ? 2 : 1, touch }, { port: Number(args.port ?? 9343) });
const files = [];
try {
  await b.goto(`${args.url}/${lang}/?debug=1`);
  await b.until('window.__story && document.readyState === "complete"', 30000);
  await b.ev(`(() => { const s = document.createElement('style'); s.textContent = 'pre { display: none !important; }'; document.head.append(s); })()`);
  const n = await b.ev(`document.querySelectorAll('[data-shot]').length`);
  const from = Math.floor((n * (part - 1)) / parts), to = Math.floor((n * part) / parts);
  for (let i = from; i < to; i++) {
    const id = await b.ev(`(() => { const e = document.querySelectorAll('[data-shot]')[${i}]; const r = e.getBoundingClientRect();
      window.scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight * ${touch ? 0.72 : 0.5}, behavior: 'instant' }); return e.dataset.beat || e.id || 'shot'; })()`);
    await sleep(700);
    const ready = await b.until(`!__s.ink && !__s.loading && (__s.frame.view === "globe" || __e.terrain.getMap().areTilesLoaded())`, 15000);
    await sleep(1800);
    const f = join(out, `${String(i).padStart(2, '0')}-${id}.png`);
    await b.shot(f);
    files.push(f);
    if (ready === null) console.log(`not settled: ${id}`);
  }
} finally { await b.close(); }
const tw = w > h ? 720 : 300, th = Math.round((tw * h) / w), cols = w > h ? 2 : 6;
for (let k = 0; k < files.length; k += 6) {
  const set = files.slice(k, k + 6);
  const tiles = await Promise.all(set.map(async (f, j) => ({ input: await sharp(readFileSync(f)).resize(tw, th).toBuffer(), left: (j % cols) * (tw + 8), top: Math.floor(j / cols) * (th + 8) })));
  const sheet = join(out, `sheet-${part}-${k / 6 + 1}.png`);
  await sharp({ create: { width: cols * (tw + 8), height: Math.ceil(set.length / cols) * (th + 8), channels: 3, background: '#888' } }).composite(tiles).png().toFile(sheet);
  console.log(sheet);
}
