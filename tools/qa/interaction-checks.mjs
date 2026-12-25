#!/usr/bin/env node
/**
 * Does a running build behave? Jumps, one-finger scrolling, lost WebGL contexts, the language
 * switch, tap targets, text sizes, overflow, and what happens when files are missing or the phone is turned
 * (docs/ux/2026-12-v2-brief.md section 12). Exits with 1 on a failure.
 *
 *   node tools/qa/serve.mjs --dist app/dist --port 4343 &
 *   node tools/qa/interaction-checks.mjs --url http://localhost:4343 --port 9343 [--only layout,mouse,touch,faults]
 *        [--part 1/3] [--shots <folder>] [--profile <folder for the Chrome profile>]
 *
 * Layout takes two minutes: `--only layout --part 1/3` checks every third size; the parts run side by side, each on
 * its own --port.
 *
 *   layout  nine screen sizes in three languages: the page is as wide as the screen all the way into the hollow, text of
 *           13 px or more, 44 px controls on touch
 *   mouse   1280x720: the ride from the opening, jumps both ways, source notes, language switch, the close scenes, lost
 *           context of both engines and of the hollow, a read from end to end and back without "Loading", the globe with
 *           its map before and after it, the edge line at the find, and a read without a pause at two speeds
 *   touch   390x844: jumps, source notes, a finger on the picture of every chapter, the close scenes, lost context, and a
 *           read without a pause on a phone slowed down four times
 *   faults  a network gap, blocked files, a context lost out of view, credits after a change of view, a turned phone,
 *           time jumps. The network is switched off in the browser, not on the server
 */
import { createRequire } from 'node:module';
import { launch, sleep, args } from './chrome.mjs';

const base = (args.url ?? 'http://localhost:4343').replace(/\/+$/, '');
const only = (args.only ?? 'layout,mouse,touch,faults').split(',');
const LANGS = ['en', 'de', 'it'];
const SIZES = [
  { width: 360, height: 740, dpr: 2, touch: true }, { width: 390, height: 844, dpr: 2, touch: true }, { width: 844, height: 390, dpr: 2, touch: true },
  { width: 820, height: 1180, dpr: 2, touch: true }, { width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 },
  { width: 360, height: 640, dpr: 2, touch: true }, { width: 1024, height: 768 },
];

let failed = 0, passed = 0;
function check(where, what, ok, detail = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${where.padEnd(14)} ${what}${detail === '' ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}

async function open(b, lang, hash = '') {
  await b.goto(`${base}/${lang}/?debug=1${hash}`);
  if (await b.until('window.__story && document.readyState === "complete"', 20000) === null) throw new Error('window.__story is missing: does the page know ?debug=1, and did its script load?');
}

/** Until nothing moves for 300 ms. */
async function settle(b, ms = 9000) {
  const t0 = performance.now();
  let last = '', since = t0;
  while (performance.now() - t0 < ms) {
    const now = await b.ev('__s.ink + "," + scrollY + "," + __n');
    if (now !== last) { last = now; since = performance.now(); } else if (performance.now() - since > 300 && now.startsWith('false')) return;
    await sleep(60);
  }
}

/** Distance of a chapter's title card from its reading position, px. */
const offset = (b, i) => b.ev(`(() => { const c = document.querySelectorAll('[data-chapter]')[${i}].querySelector('[data-shot]');
  return +(c.getBoundingClientRect().top - parseFloat(getComputedStyle(c).scrollMarginTop)).toFixed(1) || 0; })()`); // -0 does not come through the protocol

async function jumps(b, where, count) {
  const off = [];
  const go = async (i) => {
    await b.ev(`__story.goToChapter(${i})`);
    await sleep(100);
    await settle(b);
    const [o, ch] = [await offset(b, i), await b.ev('__s.chapter')];
    if (Math.abs(o) > 2 || ch !== i) off.push(`chapter ${i}: ${o} px off, shows ${ch}`);
  };
  const order = Array.from({ length: count - 1 }, (_, i) => i + 1);
  await go(count - 1); // the longest way first, from a fresh page
  for (const i of order) await go(i);
  for (const i of order.reverse()) await go(i);
  check(where, `${2 * order.length + 1} jumps land within 2 px, both ways`, off.length === 0, off.length ? off : '');
}

/** Press a lost context on the engine in view: picture and button within a second, and a way back. */
async function contextLoss(b, where, chapter, view) {
  await b.ev(`__story.goToChapter(${chapter})`);
  await settle(b);
  await b.until('!__s.loading', 10000);
  await b.ev(`(() => { const c = document.querySelector('.slot[aria-hidden="false"] canvas'); c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); })()`);
  const ms = await b.until(`document.querySelector('.still button')`, 3000);
  check(where, `${view}: lost context shows the still picture and a button`, ms !== null && ms <= 1000, ms === null ? 'nothing shown' : `${ms} ms`);
  if (ms === null) return;
  if (args.shots) await b.shot(`${args.shots}/lost-${view}-${where}.png`);
  await b.ev(`document.querySelector('.still button').click()`);
  const back = await b.until(`!document.querySelector('.still') && __s.health === 'ok' && !__s.loading && __gl.ctx.some((c) => c.canvas.closest('.slot[aria-hidden="false"]') && !c.gl.isContextLost() && c.draws)`, 12000);
  check(where, `${view}: the button brings the live map back`, back !== null, back === null ? '' : `${back} ms`);
}

/** "Start the story" takes its time and ends at the first card; a turn of the wheel stops it. */
async function ride(b, where) {
  const start = `document.querySelector('a[data-start]').click()`;
  const top = 'Math.round(document.querySelectorAll("[data-chapter]")[1].querySelector("[data-shot]").getBoundingClientRect().top - parseFloat(getComputedStyle(document.querySelectorAll("[data-chapter]")[1].querySelector("[data-shot]")).scrollMarginTop))';
  await b.ev(`scrollTo({ top: 0, behavior: 'instant' })`);
  await settle(b);
  await b.ev(start);
  const ms = await b.until(`Math.abs(${top}) <= 1`, 12000);
  check(where, 'the ride from the opening takes 7 to 9 s', ms !== null && ms > 6500 && ms < 9500, ms === null ? 'does not arrive' : `${ms} ms`);
  await sleep(500); // the last pixel of the ride
  await b.ev(`scrollTo({ top: 0, behavior: 'instant' })`);
  await sleep(300);
  await settle(b);
  await b.ev(start);
  await sleep(2500);
  await b.wheel(640, 360, 60);
  await sleep(1500);
  const y0 = await b.ev('scrollY');
  await sleep(1000);
  const [y1, left] = await b.ev(`[scrollY, ${top}]`);
  check(where, 'a turn of the wheel stops the ride', y1 === y0 && y1 > 100 && left > 300, `rests at ${Math.round(y1)}, ${left} px before the card`);
}

/** A jump to a card in each close scene shows that scene, on a single canvas. */
async function closeScenes(b, where) {
  const bad = [];
  for (const [id, act] of [['found', 'find'], ['great-dying', 'dying'], ['your-turn', 'hollow'], ['ichthyosaur', 'sea']]) {
    await b.ev(`(() => { const c = document.querySelector('[data-beat="${id}"]'); scrollTo({ top: c.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(c).scrollMarginTop), behavior: 'instant' }); })()`);
    const ms = await b.until(`!__s.ink && (__s.frame.swimmer?.act ?? (__s.frame.hollow && 'hollow')) === '${act}' && __s.rock === 'live'`, 15000);
    const canvases = await b.ev(`document.querySelectorAll('.slot')[2].querySelectorAll('canvas').length`);
    if (ms === null || canvases !== 1) bad.push(`${act}: ${ms === null ? 'not there' : `${canvases} canvases`}`);
  }
  check(where, 'a jump into each close scene shows it, one at a time', bad.length === 0, bad.join('; '));
}

const TO = (id) => `(() => { const c = document.querySelector('[data-beat="${id}"]'); return Math.round(c.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(c).scrollMarginTop)); })()`;

/** Someone who reads on without a stop never sees "Loading", and the globe has its map before and after. */
async function read(b, where) {
  const sharp = createRequire(new URL('../../app/package.json', import.meta.url))('sharp');
  const card = await b.ev(TO('one-continent'));
  const globe = async () => {
    await b.ev(`scrollTo({ top: ${card}, behavior: 'instant' })`);
    await settle(b);
    await b.until('!__s.loading', 10000);
    await sleep(400);
    const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
    // the land left of the light point; stats() alone would read the picture before the cut
    const land = await sharp(Buffer.from(data, 'base64')).extract({ left: 640, top: 240, width: 200, height: 240 }).toBuffer();
    const { channels } = await sharp(land).stats();
    return channels.slice(0, 3).map((c) => Math.round(c.mean));
  };
  const before = await globe();
  const waits = await b.ev(`(async () => {
    const end = document.documentElement.scrollHeight - innerHeight, seen = new Set();
    for (const [from, to] of [[${card}, end], [end, ${card}]]) {
      const t0 = performance.now(), ms = Math.abs(to - from) / 2;
      for (let t = 0; t < ms; t = performance.now() - t0) {
        scrollTo({ top: from + ((to - from) * t) / ms, behavior: 'instant' });
        const w = document.querySelector('.about .wait');
        if (w && +getComputedStyle(w).opacity > 0) seen.add(__s.frame.shot.id);
        await new Promise(requestAnimationFrame);
      }
    }
    return [...seen];
  })()`);
  check(where, 'a read there and back at 2,000 px a second never says "Loading"', waits.length === 0, waits.join(', '));
  const after = await globe();
  check(where, 'the globe shows its map, before and after', [before, after].every((c) => Math.max(...c) > 80), `${before} and ${after}`);
}

/** Someone who scrolls down from the top and never pauses finds every scene under water, and the find, moving. Not one says "Loading". */
async function brisk(view, speed, where) {
  const b = await launch(view);
  try {
    await b.warmUp();
    await open(b, 'en');
    await b.until('__s.live', 20000);
    await sleep(1000);
    const { late, waits } = await b.ev(`(async () => {
      const end = ${TO('same-view')}, late = {}, waits = new Set(), t0 = performance.now();
      for (let y = 0; y < end;) {
        y = (performance.now() - t0) * ${speed / 1000};
        scrollTo({ top: y, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        const { swimmer, shot } = __s.frame;
        if (swimmer?.cover === 1 && __s.rock !== 'live') late[swimmer.act] = Math.round(y);
        const w = document.querySelector('.about .wait');
        if (w && +getComputedStyle(w).opacity > 0) waits.add(shot.id);
      }
      return { late, waits: [...waits] };
    })()`);
    check(where, `read at ${speed} px a second without a pause: each close scene is there, no "Loading"`, !Object.keys(late).length && !waits.length, { still: late, loading: waits });
  } finally { await b.close(); }
}

/** The line at the edge says "drawn after the bones" over bare stone and "invented scene" while the water is back. */
async function findLine(b, where) {
  const [from, to] = await b.ev(`[${TO('found')}, ${TO('same-view')}]`);
  const said = [];
  for (let y = from; y < to; y += 60) {
    await b.ev(`scrollTo({ top: ${y}, behavior: 'instant' })`);
    await sleep(80);
    const line = await b.ev(`__s.frame.swimmer?.act === 'find' ? document.querySelector('.about .says').textContent.trim() : ''`);
    if (line && said.at(-1) !== line) said.push(line);
  }
  check(where, 'the edge line at the find: stone, water, stone', said.length >= 3 && said[0] === said[2] && said[1] !== said[0], said.join(' > '));
}

/** The hollow at the end: there after a jump to the last card, again after its context is lost, and gone above it. */
async function hollow(b, where) {
  const shown = `!__s.ink && __s.frame.hollow?.cover === 1 && (() => { const s = document.querySelectorAll('.slot')[2], c = s.querySelector('canvas');
    return s.style.opacity === '1' && c && !c.getContext('webgl2').isContextLost(); })()`;
  await b.ev(`(() => { const c = [...document.querySelectorAll('[data-shot]')].at(-1); scrollTo({ top: c.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(c).scrollMarginTop), behavior: 'instant' }); })()`);
  const ms = await b.until(shown, 12000);
  check(where, 'a jump to the last card shows the hollow', ms !== null, ms === null ? '' : `${ms} ms`);
  await b.ev(`document.querySelectorAll('.slot')[2].querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`);
  await sleep(100);
  check(where, 'the hollow comes back after a lost context', await b.until(shown, 12000) !== null);
  await b.ev('__story.goToChapter(8)');
  await settle(b);
  check(where, 'the hollow is gone after a jump out of it', await b.ev(`!__s.frame.hollow && document.querySelectorAll('.slot')[2].style.opacity === '0'`));
}

/** A source note opened, read on and closed: the film stands still, and the next card is read at its own time. */
async function sourceNotes(b, where) {
  const bad = [];
  const film = 'JSON.stringify([__s.shownMa, __s.frame.cameras, __s.frame.strengths, __s.frame.swimmer])';
  const card = (id) => `document.querySelector('[data-beat="${id}"]')`;
  const at = (id) => b.ev(`(() => { const c = ${card(id)}; return Math.round(c.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(c).scrollMarginTop)); })()`);
  const go = async (y) => { await b.ev(`scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(100); await settle(b); };
  for (const [id, next] of [['bolzano-volcanoes', 'sea-arrives'], ['ichthyosaur', 'it-dies'], ['ice-above-bolzano', 'ice-lets-go'], ['glaciers-then-and-now', 'found']]) {
    const time = await b.ev(`__story.sample(${await at(next)}).shownMa`);
    await go(await at(id) - 20);
    const before = await b.ev(film);
    const same = async (when) => { await sleep(100); await settle(b); if (await b.ev(film) !== before) bad.push(`${id}: ${when}`); };
    const [y, length] = await b.ev(`(() => { const h = document.documentElement.scrollHeight; ${card(id)}.querySelector('summary').click(); return [scrollY, document.documentElement.scrollHeight - h]; })()`);
    await same('opened');
    await b.ev(`scrollTo({ top: ${y + Math.round(0.4 * length)}, behavior: 'instant' })`);
    await same('read on');
    await go(await at(next));
    if (Math.abs(await b.ev('__s.shownMa') - time) > 1e-6) bad.push(`${next}: read at another time`);
    await go(y + Math.round(0.4 * length));
    await same('scrolled back');
    await b.ev(`${card(id)}.querySelector('summary').click()`);
    await same('closed');
    if (Math.abs(await b.ev('scrollY') - y) > 2) bad.push(`${id}: closed at another place`);
  }
  check(where, 'a source note leaves the film alone', bad.length === 0, bad.join('; '));
}

/** A finger drawn 150 px up over the picture: the page scrolls, the camera stays the story's. */
async function finger(b, where, count) {
  const bad = [];
  for (let i = 1; i < count; i++) {
    await b.ev(`__story.goToChapter(${i})`);
    await settle(b);
    await b.until('!__s.loading', 8000);
    const spot = () => b.ev(`(() => { const s = __s, e = __e[s.frame.view];
      if (s.frame.view === 'globe') { const p = e.markerScreen(); return [p.x, p.y]; }
      const m = e.getMap(), c = m.getCenter(), t = s.frame.cameras.terrain; return [(c.lng - t.lon) * 1000, (c.lat - t.lat) * 1000, m.getBearing() - t.bearing]; })()`);
    const y0 = await b.ev('scrollY');
    const p0 = await spot();
    await b.swipe([195, 330], [195, 180], 260);
    await sleep(100);
    await settle(b);
    const y1 = await b.ev('scrollY');
    if (y1 - y0 < 100) bad.push(`chapter ${i}: scrolled ${Math.round(y1 - y0)} px`);
    await b.ev(`scrollTo({ top: ${y0}, behavior: 'instant' })`);
    await sleep(100);
    await settle(b);
    const p1 = await spot();
    const moved = Math.max(...p0.map((v, k) => Math.abs(v - p1[k])));
    if (moved > 1) bad.push(`chapter ${i}: the camera is ${moved.toFixed(1)} off the story`);
  }
  check(where, 'one finger scrolls the page in every chapter and leaves the camera alone', bad.length === 0, bad.length ? bad : '');
}

/** Everything a reader sees: overflow, small text, small controls. */
const LAYOUT = (touch) => `(() => {
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const name = (e) => (e.tagName + '.' + (typeof e.className === 'string' ? e.className : '')).replace(/ ?svelte-\\w+/, '').slice(0, 40) + ' "' + (e.textContent || e.ariaLabel || '').trim().slice(0, 24) + '"';
  const small = new Set(), tight = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement;
    if (!n.data.trim() || /SCRIPT|STYLE|NOSCRIPT|PRE/.test(e.tagName) || e.closest('.sr-only, .debug, [data-debug]') || !seen(e)) continue;
    if (parseFloat(getComputedStyle(e).fontSize) < 13) small.add(name(e) + ' ' + getComputedStyle(e).fontSize);
  }
  if (${!!touch}) for (const e of document.querySelectorAll('button, a[href], input, summary, [role=slider], [role=button]')) {
    // links inside a sentence are read, not hit: WCAG 2.5.8 leaves them out; the addresses in the source list need its 24 px
    if (!seen(e) || e.closest('.sr-only, .debug, [data-debug]') || (e.tagName === 'A' && getComputedStyle(e).display === 'inline')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 3 || r.height < 3 || r.bottom + scrollY < 0) continue; // shown only with the keyboard focus
    const min = e.tagName === 'A' && e.closest('li, dd') && /^[\\w.-]+\\.[a-z]+\\//.test(e.textContent.trim()) ? 23.5 : 43.5;
    if (r.width < min || r.height < min) tight.add(name(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return { small: [...small].slice(0, 6), tight: [...tight].slice(0, 8) };
})()`;

/** Places from the first card to the last where something is wider than the screen. A phone then shows all of that width, and `innerWidth` with it. */
async function overflow(b) {
  const wide = [];
  const ys = await b.ev(`(() => { const c = [...document.querySelectorAll('[data-shot]')], end = c.at(-1).getBoundingClientRect().top + scrollY;
    const at = Array.from({ length: 4 }, (_, i) => (end * i) / 3); for (let y = 0; y < end; y += 50) if (__story.sample(y).hollow?.cover > 0.5) { at.push(y, (y + end) / 2); break; } return at.map(Math.round); })()`);
  for (const y of ys) {
    await b.ev(`scrollTo({ top: ${y}, behavior: 'instant' })`);
    // in the hollow the scale bar comes with the live rock
    await b.until(`!__s.ink && Math.abs(scrollY - ${y}) < 2 && (!__s.frame.hollow || __s.rock !== 'wait')`, 12000);
    await sleep(150);
    const [w, all] = await b.ev('[document.documentElement.clientWidth, document.documentElement.scrollWidth]');
    if (w !== all) wide.push(`${all - w} px at ${y}`);
  }
  return wide;
}

async function layout(b) {
  const [part, parts] = (args.part ?? '1/1').split('/').map(Number);
  for (const size of SIZES.filter((_, i) => i % parts === part - 1)) {
    await b.setView(size);
    for (const lang of LANGS) {
      const where = `${size.width}x${size.height} ${lang}`;
      await open(b, lang);
      const found = { small: new Set(), tight: new Set() };
      for (const i of [0, 1, 4, 6]) {
        await b.ev(`__story.goToChapter(${i})`);
        await settle(b, 2500);
        const r = await b.ev(LAYOUT(size.touch));
        for (const k of ['small', 'tight']) r[k].forEach((x) => found[k].add(x));
        if (args.shots && i) await b.shot(`${args.shots}/${size.width}x${size.height}-${lang}-${i}.jpg`);
      }
      const wide = await overflow(b);
      check(where, 'the page is as wide as the screen, into the hollow', !wide.length, wide.join('; '));
      check(where, 'text of 13 px or more', !found.small.size, [...found.small].join('; '));
      if (size.touch) check(where, 'controls of 44 px', !found.tight.size, [...found.tight].join('; '));
    }
  }
}

/** A chapter at rest, its picture complete or given up. */
async function visit(b, chapter, wait = '!__s.loading') {
  await b.ev(`__story.goToChapter(${chapter})`);
  await settle(b);
  return b.until(`__s.chapter === ${chapter} && (${wait})`, 15000);
}
const fresh = async (b) => { await b.send('Network.clearBrowserCache'); b.requests.clear(); };
const foreign = (b) => [...new Set([...b.requests.values()].map((r) => new URL(r.url).host))].filter((h) => h !== new URL(base).host);
const SHOWN = '__e.globe.stats().shown';
const PLACE = `({ stop: __s.frame.stop, y: Math.round(scrollY) })`;

/** Every fault first as it hits the reader, then the way back. */
async function networkFaults(b, where) {
  await fresh(b);
  await open(b, 'en');
  await b.until('__s.live', 20000);
  await b.ev('__story.goToTime(200)');
  await b.until(`!__s.loading && ${SHOWN}?.[0] === 200`, 15000);
  await b.offline(true);
  await b.ev('__story.goToChapter(2)');
  await sleep(4000);
  const off = await b.ev(`({ loading: __s.loading, shown: ${SHOWN} })`);
  check(where, 'jump without a network: loading, and no relief of another period', off.loading && !(off.shown?.[0] < 240), off);
  await b.offline(false);
  const back = await b.until(`!__s.loading && ${SHOWN}?.join() === '250,255'`, 14000);
  check(where, 'the network is back: the relief of 252 Ma comes by itself', back !== null, back === null ? await b.ev(SHOWN) : `${back} ms`);

  await fresh(b);
  await b.block(['*/rock-groups/tiles.json', '*/ice/index.json']);
  await open(b, 'en');
  await b.until('__s.live', 20000);
  for (const c of [3, 7]) { await visit(b, c); await sleep(2500); }
  await b.block([]);
  for (const c of [3, 7]) {
    await visit(b, c);
    for (let i = 0; i < 4; i++) { await b.wheel(900, 300, 240); await sleep(120); }
    await settle(b);
  }
  await sleep(1500);
  const missing = await b.ev(`(() => { const m = __e.terrain.getMap();
    return Object.entries({ reefs: m.getLayer('geology-reefs'), ice: m.getLayer('ice') }).filter((e) => !e[1]).map((e) => e[0]); })()`);
  check(where, 'layers whose files failed are there at the second visit', missing.length === 0, missing.join(', '));

  await fresh(b);
  await b.block(['*/motion/ice.webp']);
  await open(b, 'en');
  await b.until('__s.live', 20000);
  const iceless = await visit(b, 1, `!__s.loading && ${SHOWN}`);
  check(where, 'the globe does without the ice cover of today', iceless !== null);

  await fresh(b);
  await b.block(['*/motion/rotations.bin']);
  await open(b, 'en');
  await b.until('__s.live', 20000);
  const said = await visit(b, 1, `__s.health === 'failed' && document.querySelector('.still button')`);
  check(where, 'globe without its data: the still picture and a button', said !== null);
  await visit(b, 6);
  check(where, 'globe without its data: the terrain is not covered', await b.ev(`__s.health === 'ok' && !document.querySelector('.still')`));
  await b.block([]);
  const again = await visit(b, 1, `__s.health === 'ok' && !document.querySelector('.still') && ${SHOWN}`);
  check(where, 'globe without its data: loaded again on the way back', again !== null);

  await fresh(b);
  await b.block(['*/terrain/elevation/tiles.json']);
  await open(b, 'en');
  const none = await b.until(`__s.health === 'failed' && document.querySelector('.still button')`, 12000);
  check(where, 'no elevation: the still picture and a button', none !== null);
  const globe = await visit(b, 1, `__s.health === 'ok' && !document.querySelector('.still') && ${SHOWN}`);
  check(where, 'no elevation: the globe chapters are not covered', globe !== null);
  await b.block([]);
  const land = await visit(b, 6, `__s.health === 'ok' && !document.querySelector('.still') && !__s.loading`);
  check(where, 'no elevation: the terrain starts at the next visit', land !== null);
  await b.block(['*/terrain/elevation/tiles.json']);
  await b.goto(`${base}/en/crystals/`);
  const told = await b.until(`location.pathname.endsWith('/crystals/') && document.querySelector('.status [data-list-open]')`, 15000);
  check(where, 'no elevation: the crystal page says so and offers the list', told !== null);
  await b.block([]);
  check(where, 'nothing is ever asked from another host', foreign(b).length === 0, foreign(b).join(', '));
}

async function hiddenContextLoss(b, where) {
  const slot = (view) => `document.querySelectorAll('.slot')[${view === 'globe' ? 0 : 1}]`;
  const lose = (view) => b.ev(`(window.__lost = ${slot(view)}.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context')).loseContext()`);
  const STILL = `__s.health === 'lost' && document.querySelector('.still button')`;
  const CLEAR = `__s.health === 'ok' && !document.querySelector('.still')`;
  await open(b, 'en');
  await b.until('__s.live', 20000);
  await visit(b, 5);
  await visit(b, 6);
  for (const [here, there, view] of [[5, 6, 'terrain'], [6, 5, 'globe']]) {
    await visit(b, here);
    await lose(view);
    await sleep(300);
    const calm = await b.ev(`!!(${CLEAR})`);
    const told = await visit(b, there, STILL);
    check(where, `${view} lost out of view: covered only when it is shown`, calm && told !== null, `${calm ? '' : 'covers the other view'}${told === null ? ' nothing shown' : ''}`);
    if (told !== null) { await b.ev(`document.querySelector('.still button').click()`); await b.until(`${CLEAR} && !__s.loading`, 12000); }
  }
  await open(b, 'en');
  await b.until('__s.live', 20000);
  await visit(b, 5);
  await visit(b, 6);
  await lose('terrain');
  await b.until(STILL, 3000);
  await b.ev('__story.goToChapter(5)');
  await sleep(300);
  await b.ev('window.__lost.restoreContext()');
  await settle(b);
  await sleep(1500);
  check(where, 'terrain comes back while the globe is shown: nothing covers the globe', await b.ev(`!!(${CLEAR})`));
}

async function credits(b, where) {
  await open(b, 'en');
  await b.until('__s.live', 20000);
  const got = [];
  for (const c of [5, 6, 5]) { await visit(b, c); got.push(await b.ev('__s.attributions[0]?.slice(0, 7)')); }
  check(where, 'the credits follow the view, there and back', got.join() === 'Scotese,TINITAL,Scotese', got.join());
}

async function timeJump(b, where) {
  const bad = [];
  for (const ma of [280, 200, 60]) {
    await b.ev(`__story.goToTime(${ma})`);
    await sleep(600);
    await settle(b);
    const at = await b.ev('__s.shownMa');
    if (Math.abs(at - ma) > 0.5) bad.push(`${ma} Ma: lands at ${at.toFixed(1)} Ma`);
  }
  check(where, 'a time jump lands within half a million years', bad.length === 0, bad.join('; '));
}

/** Turn the phone and back at every kind of place; then fold the browser bar. */
async function turning(b, where) {
  const [tall, wide] = [SIZES[1], SIZES[2]];
  await b.setView(tall);
  await open(b, 'en');
  await b.until('__s.live', 20000);
  const cards = await b.ev(`document.querySelectorAll('[data-shot]').length`);
  const bad = [];
  for (const card of [0, 5, 9, 13, 18, 22, 26, cards - 1]) {
    await b.ev(`(() => { const c = document.querySelectorAll('[data-shot]')[${card}]; scrollTo({ top: ${card} && c.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(c).scrollMarginTop), behavior: 'instant' }); })()`);
    await sleep(500);
    await settle(b);
    const at = [await b.ev(PLACE)];
    for (const view of [wide, tall]) { await b.setView(view); await sleep(400); await settle(b); at.push(await b.ev(PLACE)); }
    if (at.some((p) => p.stop !== at[0].stop) || Math.abs(at[2].y - at[0].y) > 3) bad.push(at.map((p) => `card ${p.stop} at ${p.y}`).join(' > '));
  }
  check(where, 'turning the phone and back keeps the card', bad.length === 0, bad.length ? bad : '');
  // the sources: what is at the top of the screen
  await b.ev(`(() => { document.querySelectorAll('#sources details').forEach((d) => (d.open = true)); const l = document.querySelectorAll('[id^="src-"]'); l[Math.floor(l.length / 2)].scrollIntoView({ behavior: 'instant' }); })()`);
  await sleep(500);
  await settle(b);
  const share = `scrollY / (document.documentElement.scrollHeight - innerHeight)`;
  const section = `(document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('section, footer')?.id ?? '')`;
  const s0 = await b.ev(`[${section}, ${share}, scrollY]`);
  await b.setView(wide); await sleep(400); await settle(b);
  const s1 = await b.ev(`[${section}, ${share}, scrollY]`);
  await b.setView(tall); await sleep(400); await settle(b);
  const s2 = await b.ev(`[${section}, ${share}, scrollY]`);
  check(where, 'turning the phone keeps the place in the sources', s0[0] === s1[0] && Math.abs(s2[2] - s0[2]) <= 3, [s0, s1, s2].map((s) => `${s[0]} ${(s[1] * 100).toFixed(1)} %`).join(' > '));
  // A browser bar that folds changes innerHeight and none of the units the page is built with. The emulation has no such
  // bar, so tell the page what a phone would tell it.
  await b.ev(`__story.goToChapter(6)`);
  await settle(b);
  const y0 = await b.ev(`scrollBy({ top: 137, behavior: 'instant' }), scrollY`);
  await settle(b);
  await b.ev(`Object.defineProperty(window, 'innerHeight', { value: innerHeight - 56, configurable: true }); dispatchEvent(new Event('resize'))`);
  await sleep(400);
  const y1 = await b.ev('scrollY');
  const stop = await b.ev('__s.frame.stop');
  await b.ev(`scrollBy({ top: 1400, behavior: 'instant' })`);
  await sleep(200);
  await settle(b);
  check(where, 'a browser bar that folds moves nothing, and the story goes on', y1 === y0 && await b.ev('__s.frame.stop') > stop, `${y0} to ${y1}`);
}

function quiet(b, where) {
  const errors = [...new Set(b.errors)];
  check(where, 'no errors in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
  const missing = [...b.requests.values()].filter((r) => r.status >= 400).map((r) => `${r.status} ${r.url.replace(base, '')}`);
  check(where, 'no missing files', missing.length === 0, [...new Set(missing)].slice(0, 6).join(', '));
}

const t0 = performance.now();
if (only.includes('layout')) {
  const b = await launch(SIZES[0]);
  try { await layout(b); } finally { await b.close(); }
}
for (const [kind, size] of [['mouse', SIZES[4]], ['touch', SIZES[1]]]) {
  if (!only.includes(kind)) continue;
  const b = await launch(size);
  try {
    await open(b, 'en');
    await b.until('__s.live && !__s.loading', 20000);
    const views = await b.ev(`(async () => { const v = []; for (const c of document.querySelectorAll('[data-chapter]')) v.push(c.dataset.chapter); return v; })()`);
    await jumps(b, kind, views.length);
    await sourceNotes(b, kind);
    if (kind === 'touch') await finger(b, kind, views.length);
    if (kind === 'mouse') {
      await ride(b, kind);
      await b.ev('__story.goToChapter(6)');
      await settle(b);
      const here = await b.ev('location.hash');
      await b.ev(`document.querySelector('a[data-lang-switch][hreflang=de]').click()`);
      await b.until(`location.pathname === '/de/' && document.readyState === 'complete'`, 15000);
      await sleep(800);
      const there = await b.ev('location.pathname + location.hash');
      check(kind, 'the language switch keeps chapter 6', there === `/de/${here}` && Math.abs(await offset(b, 6)) <= 2, `${here} to ${there}, ${await offset(b, 6)} px off`);
      await open(b, 'en');
      await b.until('__s.live', 20000);
    }
    await closeScenes(b, kind);
    if (kind === 'mouse') { await findLine(b, kind); await read(b, kind); }
    await hollow(b, kind);
    quiet(b, kind);
    await contextLoss(b, kind, 1, 'globe');
    await contextLoss(b, kind, 6, 'terrain');
  } finally {
    await b.close();
  }
  if (kind === 'mouse') for (const speed of [1500, 2400]) await brisk(SIZES[5], speed, kind);
  else await brisk({ ...size, cpu: 4 }, 900, kind);
}
if (only.includes('faults')) {
  const b = await launch(SIZES[4]);
  try {
    await credits(b, 'faults');
    await timeJump(b, 'faults');
    await hiddenContextLoss(b, 'faults');
    await networkFaults(b, 'faults');
    await turning(b, 'faults');
  } finally {
    await b.close();
  }
}
console.log(`\n${passed} of ${passed + failed} checks passed, ${Math.round((performance.now() - t0) / 1000)} s`);
process.exit(failed ? 1 : 0);
