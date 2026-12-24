#!/usr/bin/env node
/**
 * Performance budget and smoothness of a running build (docs/ux/2026-12-v2-brief.md sections 9 and 14 C).
 * Exits with 1 when a budget is broken.
 *
 *   node tools/qa/serve.mjs --dist app/dist --port 4343 &
 *   node tools/qa/perf-budget.mjs --url http://localhost:4343 --port 9343 [--only desktop,phone,crystals]
 *        [--lang en] [--json out.json] [--profile <folder for the Chrome profile>]
 *   ... --slow      also draws one globe and one terrain chapter without a GPU (software rendering) and reports
 *                   that run without judging it: a floor for visitors with weak graphics
 *
 * How it reads the page: `?debug=1` exposes window.__story, whose state holds the age and camera of every
 * frame. The story is read with real wheel steps or finger swipes: fast through the whole page, fast
 * back up, and slowly through a stretch of every chapter.
 *
 * Smoothness, per chapter: the share of moving frames in which the picture neither stalls nor jumps.
 * Movement is the change of the camera, and on the globe of the age, from one frame to the next, divided by the
 * time between them. A "stall" is a frame without a new picture while the frames around it move at more than half
 * the usual speed; the rest at a card, where the story itself stands still, is none. A "jump" is a frame that moves
 * more than 3 times as fast as both its neighbours, and far enough to be seen. Cuts behind ink do not count.
 *
 * Before the first page a blank page with ordinary text, boxes and gradients is drawn (warmUp in chrome.mjs), so that the
 * one-time start of Chrome's own drawing code on a brand-new profile is not counted as the site's. --cold leaves it out.
 */
import { writeFileSync } from 'node:fs';
import { launch, sleep, args, quantile, PROFILES } from './chrome.mjs';

const base = (args.url ?? 'http://localhost:4343').replace(/\/+$/, '');
const lang = args.lang ?? 'en';
const port = Number(args.port ?? 9343);
const only = (args.only ?? 'desktop,phone,crystals').split(',');

/** Brief section 9. Times in ms, sizes in MB. */
const BUDGET = {
  desktop: { title: 1000, poster: 1500, useful: 2500, firstMB: 6, readMB: 35, cls: 0.1, interaction: 100, p95: 16.7, over50: 0, textures: 345, idle: 0, smooth: 0.98 },
  phone: { title: 1200, poster: 2500, useful: 7500, firstMB: 3.0, readMB: 27, cls: 0.1, interaction: 200, p95: 33, over50: 0, textures: 195, idle: 0, smooth: 0.98 },
  crystals: { desktop: { usefulMB: 7 }, phone: { usefulMB: 4.5, useful: 9000 } },
};

const rows = [];
let broken = 0;
function check(where, what, value, limit, unit = '', atLeast = false) {
  const ok = value !== null && value !== undefined && (atLeast ? value >= limit : value <= limit);
  if (!ok) broken++;
  rows.push({ where, what, value, limit, unit, ok });
  console.log(`${ok ? 'pass' : 'FAIL'}  ${where.padEnd(8)} ${what.padEnd(34)} ${String(value ?? 'not reached').padStart(9)} ${unit.padEnd(3)} limit ${atLeast ? '>=' : '<='} ${limit}`);
}

/** What the story showed in each animation frame, by the time of the frame. */
const PROBE = `(() => {
  const shown = window.__shown = new Map();
  __story.subscribe((s) => {
    const g = s.frame.cameras?.globe, t = s.frame.cameras?.terrain;
    // behind a close scene the map changes unseen
    const close = s.frame.swimmer?.cover === 1 && s.frame.swimmer;
    shown.set(document.timeline.currentTime, [s.chapter, s.ink ? 1 : 0, s.shownMa, close ? 2 : s.frame.view === 'globe' ? 0 : 1,
      ...(close ? [close.at * 100] : s.frame.view === 'globe' ? [s.frame.time.value, g?.lat ?? 0, g?.lon ?? 0, (g?.distance ?? 0) * 20] : [(t?.lat ?? 0) * 100, (t?.lon ?? 0) * 70, (t?.zoom ?? 0) * 20, (t?.pitch ?? 0), (t?.bearing ?? 0)])]);
  });
})()`;
const FRAMES = `(() => { const f = __qa.stop().map((t) => [t, __shown.get(t) ?? null]); __shown.clear(); return f; })()`;

/** Frames of one pass to numbers per chapter. */
function motion(frames, into, late) {
  let last = null; // the frame that drew the picture on screen
  for (let i = 1; i < frames.length; i++) {
    const [t, state] = frames[i];
    const dt = t - frames[i - 1][0];
    const [ch, ink, ma, view, ...cam] = state ?? last?.state ?? [];
    if (ch === undefined) continue;
    const c = (into[ch] ??= { dt: [], seq: [] });
    c.dt.push(dt);
    if (dt > 50) late.push([Math.round(t - dt), Math.round(dt), ch, +ma.toFixed(1)]);
    if (!state) { c.seq.push(ink ? null : { v: 0, moved: 0, drawn: false }); continue; }
    if (last) {
      const [ch0, , , view0, ...cam0] = last.state;
      // one unit = 1 Myr, 1 degree of the globe or about 1 km of terrain
      const moved = cam.reduce((s, v, k) => s + Math.min(Math.abs(v - cam0[k]), Math.abs(360 - Math.abs(v - cam0[k]))), 0);
      c.seq.push(ink || ch !== ch0 || view !== view0 ? null : { v: moved / (t - last.t), moved, drawn: true });
    }
    last = { t, state };
  }
}

function smoothness(seq) {
  let moving = 0, stalls = 0, jumps = 0;
  for (let i = 6; i < seq.length - 6; i++) {
    const near = seq.slice(i - 6, i + 7);
    if (near.some((f) => f === null)) continue;
    const [a, f, b] = [seq[i - 1], seq[i], seq[i + 1]];
    const usual = quantile(near.map((x) => x.v).filter(Boolean), 0.5);
    if (usual < 0.0004) continue; // slower than 0.4 units a second: nobody sees a step
    if (f.v) moving++;
    if (!f.drawn && a.v > usual / 2 && b.v > usual / 2) { moving++; stalls++; }
    else if (f.v > 3 * Math.max(a.v, b.v) && f.moved > 0.3) jumps++;
  }
  return { stalls, jumps, share: moving ? 1 - (stalls + jumps) / moving : 1 };
}

async function scrollPass(b, view, { to, speed, burst }) {
  const { width: w, height: h, touch } = view;
  const at = () => b.ev('scrollY');
  let y = await at();
  const dir = Math.sign(to - y);
  const t0 = performance.now();
  let stuck = 0;
  while (dir * (to - y) > 40 && performance.now() - t0 < 60000 && stuck < 8) {
    if (touch) {
      const d = Math.min(h * 0.45, Math.abs(to - y));
      await b.swipe([w * 0.5, dir > 0 ? h * 0.78 : h * 0.3], [w * 0.5, dir > 0 ? h * 0.78 - d : h * 0.3 + d], (d / speed) * 1000);
      if (!burst) await sleep(120);
    } else {
      // a mouse wheel: steps of 120 px, a finger's turn of three to five of them, then a short rest
      for (let i = 0; i < (burst ? 5 : 3) && dir * (to - y) > i * 120; i++) { await b.wheel(w * 0.62, h * 0.5, dir * 120); await sleep((120 / speed) * 1000); }
    }
    const next = await at();
    stuck = Math.abs(next - y) < 2 ? stuck + 1 : 0;
    y = next;
  }
  await sleep(700); // let the glide end: it belongs to the scroll
}

const mb = (requests) => +([...requests.values()].reduce((s, r) => s + r.bytes, 0) / 1e6).toFixed(2);

async function firstView(b, url, name) {
  if (!args.cold) await b.warmUp();
  await b.goto(url);
  const hooked = await b.until('window.__story', 30000);
  if (hooked === null) throw new Error('window.__story is missing: does the page know ?debug=1, and did its script load?');
  await b.ev(PROBE);
  await b.until('__s.live && !__s.loading', 40000);
  // the map fades in over the poster
  const useful = await b.ev('Math.round(performance.now())');
  const firstMB = mb(b.requests);
  await sleep(1500);
  const paint = await b.ev(`({
    title: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1), lcp: __qa.lcp,
    poster: performance.getEntriesByType('resource').filter((r) => /\\/posters\\//.test(r.name)).map((r) => Math.round(r.responseEnd))[0] ?? null })`);
  const L = BUDGET[name];
  check(name, 'title readable (first paint of text)', paint.title, L.title, 'ms');
  check(name, 'poster loaded', paint.poster, L.poster, 'ms');
  check(name, 'useful view', useful, L.useful, 'ms');
  check(name, 'bytes to useful view', firstMB, L.firstMB, 'MB');
  return { useful, firstMB, ...paint };
}

async function story(name, { slow = false } = {}) {
  const view = slow ? { width: 1280, height: 720, dpr: 1 } : PROFILES[name];
  const b = await launch(view, { port, software: slow });
  const L = BUDGET[name];
  const out = { name };
  try {
    if (!slow) out.first = await firstView(b, `${base}/${lang}/?debug=1`, name);
    else {
      await b.goto(`${base}/${lang}/?debug=1`);
      await b.until('window.__story', 60000);
      await b.ev(PROBE);
      await b.until('__s.live', 60000);
    }
    const chapters = await b.ev(`[...document.querySelectorAll('[data-chapter]')].map((s) => ({ id: s.dataset.chapter, top: Math.round(s.getBoundingClientRect().top + scrollY), h: s.offsetHeight }))`);
    const last = chapters.at(-1);
    const end = Math.round(last.top + last.h - view.height * 0.8);
    const per = {};
    const late = [];
    const record = async (o) => { await b.ev('__shown.clear(); __qa.start()'); await scrollPass(b, view, o); motion(await b.ev(FRAMES), per, late); };
    let peak = 0;
    const weigh = async () => { peak = Math.max(peak, await b.ev('__gl.texMB()')); };

    if (slow) {
      // one globe chapter and one terrain chapter are enough to see the floor
      for (const c of [chapters[2], chapters[5]]) {
        await b.ev(`scrollTo({ top: ${c.top}, behavior: 'instant' })`);
        await sleep(4000);
        await record({ to: c.top + 1600, speed: 1200, burst: false });
      }
    } else {
      // fast down in stretches, so that memory can be read on the way
      for (const c of chapters) { await record({ to: Math.min(end, c.top + c.h), speed: 3400, burst: true }); await weigh(); }
      await record({ to: 0, speed: 5200, burst: true });
      for (const c of chapters.slice(1)) {
        await b.ev(`scrollTo({ top: ${c.top}, behavior: 'instant' })`);
        await sleep(900);
        await record({ to: c.top + view.height * 1.1, speed: 700, burst: false });
        await weigh();
      }
    }

    out.chapters = Object.entries(per).map(([i, c]) => {
      const s = smoothness(c.seq);
      return { chapter: chapters[i]?.id ?? i, frames: c.dt.length, p50: +quantile(c.dt, 0.5).toFixed(1), p95: +quantile(c.dt, 0.95).toFixed(1), max: Math.round(Math.max(...c.dt)),
        over50: c.dt.filter((x) => x > 50).length, smooth: +s.share.toFixed(3), stalls: s.stalls, jumps: s.jumps };
    });
    console.table(out.chapters);
    // what held up each frame over 50 ms
    const slowFrames = await b.ev('__qa.slow');
    out.late = late.map(([t, ms, ch, ma]) => {
      const why = slowFrames.find(([s, d]) => s < t + ms && s + d > t);
      return { at_ms: t, ms, chapter: chapters[ch]?.id, ma, why: why?.[2] ?? 'main thread free: GPU or compositor' };
    });
    if (!slow) for (const l of out.late) console.log(`  ${l.ms} ms in ${l.chapter} at ${l.ma} Ma: ${l.why}`);
    if (slow) { console.log('software rendering: reported, not judged'); return out; }

    for (const c of out.chapters) {
      check(name, `${c.chapter}: 95 % of frames`, c.p95, L.p95, 'ms');
      check(name, `${c.chapter}: frames over 50 ms`, c.over50, L.over50);
      check(name, `${c.chapter}: smoothness`, c.smooth, L.smooth, '', true);
    }
    check(name, 'textures, peak of both engines', Math.round(peak), L.textures, 'MB');

    // the slowest interaction: the arrows of the rail, the key button
    await b.ev(`scrollTo({ top: ${chapters[1].top}, behavior: 'instant' })`);
    await sleep(1500);
    const buttons = await b.ev(`[...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect();
      return r.width && r.top >= 0 && r.bottom <= innerHeight && !e.disabled && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })
      .slice(0, 5).map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })`);
    for (const [x, y] of buttons) { await (view.touch ? b.tap(x, y) : b.click(x, y)); await sleep(700); }
    const events = await b.ev('__qa.events');
    check(name, 'slowest interaction', Math.max(0, ...events.map((e) => e[1])), L.interaction, 'ms');

    await sleep(10000); // the drawn-in sea runs on for a few seconds before it stands still (terrain/sea.ts)
    const idle = async () => b.ev('__gl.draws()');
    const d0 = await idle();
    await sleep(2000);
    check(name, 'draw calls in 2 s of rest', (await idle()) - d0, L.idle);

    const cls = await b.ev('({ cls: __qa.cls, shifts: __qa.shifts })');
    check(name, 'layout shift, full read', +cls.cls.toFixed(3), L.cls);
    out.readMB = mb(b.requests);
    check(name, 'bytes, full read', out.readMB, L.readMB, 'MB');
    out.shifts = cls.shifts;
    out.gl = await b.ev('__gl.report()');
    if (out.shifts.length) console.log('layout shifts:', JSON.stringify(out.shifts.slice(0, 8)));
    console.log('textures:', JSON.stringify(out.gl));
    if (b.errors.length) console.log('errors:', [...new Set(b.errors)].slice(0, 5));
  } finally {
    await b.close();
  }
  return out;
}

async function crystals(name) {
  const b = await launch(PROFILES[name], { port });
  try {
    await b.goto(`${base}/${lang}/crystals/`);
    await b.until(`document.querySelector('canvas')`, 30000);
    // useful = the map is drawn and nothing has been asked from the network for 600 ms
    let quiet = 0, n = -1;
    const t0 = performance.now();
    while (quiet < 6 && performance.now() - t0 < 30000) {
      await sleep(100);
      const open = [...b.requests.values()].filter((r) => !r.end).length;
      quiet = open === 0 && b.requests.size === n ? quiet + 1 : 0;
      n = b.requests.size;
    }
    const ms = Math.round(await b.ev('performance.now()')) - 600;
    const L = BUDGET.crystals[name];
    if (L.useful) check(name, 'crystal page, useful view', ms, L.useful, 'ms');
    check(name, 'crystal page, bytes to useful view', mb(b.requests), L.usefulMB, 'MB');
    check(name, 'crystal page, globe files loaded', [...b.requests.values()].filter((r) => /globe/i.test(r.url)).length, 0);
    return { name: `crystals-${name}`, ms, MB: mb(b.requests) };
  } finally {
    await b.close();
  }
}

const t0 = performance.now();
const results = [];
for (const name of ['desktop', 'phone']) if (only.includes(name)) results.push(await story(name));
if (only.includes('crystals')) for (const name of ['desktop', 'phone']) results.push(await crystals(name));
if (args.slow) results.push(await story('desktop', { slow: true }));
if (args.json) writeFileSync(args.json, JSON.stringify({ base, date: new Date().toISOString(), rows, results }, null, 1));
console.log(`\n${rows.length - broken} of ${rows.length} budgets held, ${Math.round((performance.now() - t0) / 1000)} s`);
process.exit(broken ? 1 : 0);
