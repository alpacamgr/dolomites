#!/usr/bin/env node
/**
 * Does a running build behave? Jumps, one-finger scrolling, lost WebGL contexts, the latitude toy, the language
 * switch, tap targets, text sizes and overflow (docs/ux/2026-12-v2-brief.md section 12). Exits with 1 on a failure.
 *
 *   node tools/qa/serve.mjs --dist app/dist --port 4343 &
 *   node tools/qa/interaction-checks.mjs --url http://localhost:4343 --port 9343 [--only layout,mouse,touch]
 *        [--part 1/3] [--shots <folder>] [--profile <folder for the Chrome profile>]
 *
 * Layout takes two minutes: `--only layout --part 1/3` checks every third size; the parts run side by side, each on
 * its own --port.
 *
 *   layout  seven screen sizes in three languages: overflow, text of 12 px or more, 44 px controls on touch
 *   mouse   1280x720: jumps both ways, toy by keyboard, language switch, lost context of both engines
 *   touch   390x844: jumps, a finger on the picture of every chapter, toy by touch, lost context
 */
import { launch, sleep, args } from './chrome.mjs';

const base = (args.url ?? 'http://localhost:4343').replace(/\/+$/, '');
const only = (args.only ?? 'layout,mouse,touch').split(',');
const LANGS = ['en', 'de', 'it'];
const SIZES = [
  { width: 360, height: 740, dpr: 2, touch: true }, { width: 390, height: 844, dpr: 2, touch: true }, { width: 844, height: 390, dpr: 2, touch: true },
  { width: 820, height: 1180, dpr: 2, touch: true }, { width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 },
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
  return +(c.getBoundingClientRect().top - parseFloat(getComputedStyle(c).scrollMarginTop)).toFixed(1); })()`);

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

/** The latitude toy: move the marker, show the answers, every value has a source link. */
async function toy(b, where, how) {
  const at = await b.ev(`(() => { const t = document.querySelector('[data-latitude-guess]'); if (!t) return null;
    const card = t.closest('[data-shot]'); scrollTo({ top: card.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(card).scrollMarginTop), behavior: 'instant' }); return true; })()`);
  if (!at) { check(where, 'latitude toy is in the page', false); return; }
  await settle(b);
  const slider = `[data-latitude-guess] input[type=range]`;
  if (await b.until(`document.querySelector('${slider}') && !__s.loading`, 10000) === null) { check(where, `toy by ${how}`, false, 'no slider'); return; }
  const value = () => b.ev(`+document.querySelector('${slider}').value`);
  const box = (sel) => b.ev(`(() => { const r = ${sel}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const button = `document.querySelector('[data-latitude-guess] button')`;
  const handle = `[...document.querySelectorAll('.slot [role=slider]')].at(-1)`;
  await sleep(1200); // the marker glides to its start
  const v0 = await value();
  if (how === 'keyboard') {
    await b.ev(`${handle}.focus()`);
    for (let i = 0; i < 5; i++) await b.key('ArrowDown');
  } else {
    const [x, y] = await box(handle);
    await b.swipe([x, y], [x, y + 60], 300);
  }
  await sleep(200);
  const v1 = await value();
  check(where, `toy by ${how}: the marker on the globe moves`, v1 < v0 - 3, `${v0} to ${v1} degrees`);
  if (how === 'keyboard') { await b.ev(`${button}.focus()`); await b.key('Enter'); } else await b.tap(...await box(button));
  await sleep(1500);
  const links = await b.ev(`[...new Set([...document.querySelectorAll('[data-latitude-guess] a[href^="#src-"]')].map((a) => a.hash))].map((h) => [h, !!document.getElementById(h.slice(1))])`);
  check(where, `toy by ${how}: four sources, all in the list below`, links.length >= 4 && links.every((l) => l[1]), links.filter((l) => !l[1]).map((l) => l[0]).join(' ') || `${links.length} sources`);
  if (args.shots) await b.shot(`${args.shots}/toy-${how}.png`);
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
    if (!n.data.trim() || /SCRIPT|STYLE|NOSCRIPT/.test(e.tagName) || e.closest('.sr-only, .debug, [data-debug]') || !seen(e)) continue;
    if (parseFloat(getComputedStyle(e).fontSize) < 12) small.add(name(e) + ' ' + getComputedStyle(e).fontSize);
  }
  if (${!!touch}) for (const e of document.querySelectorAll('button, a[href], input, summary, [role=slider], [role=button]')) {
    // links inside a sentence are read, not hit: WCAG 2.5.8 leaves them out; the addresses in the source list need its 24 px
    if (!seen(e) || e.closest('.sr-only, .debug, [data-debug]') || (e.tagName === 'A' && getComputedStyle(e).display === 'inline')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 3 || r.height < 3 || r.bottom + scrollY < 0) continue; // shown only with the keyboard focus
    const min = e.tagName === 'A' && e.closest('li, dd') && /^[\\w.-]+\\.[a-z]+\\//.test(e.textContent.trim()) ? 23.5 : 43.5;
    if (r.width < min || r.height < min) tight.add(name(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return { over: document.documentElement.scrollWidth - innerWidth, small: [...small].slice(0, 6), tight: [...tight].slice(0, 8) };
})()`;

async function layout(b) {
  const [part, parts] = (args.part ?? '1/1').split('/').map(Number);
  for (const size of SIZES.filter((_, i) => i % parts === part - 1)) {
    await b.setView(size);
    for (const lang of LANGS) {
      const where = `${size.width}x${size.height} ${lang}`;
      await open(b, lang);
      const found = { over: 0, small: new Set(), tight: new Set() };
      for (const i of [0, 1, 6]) {
        await b.ev(`__story.goToChapter(${i})`);
        await settle(b, 2500);
        const r = await b.ev(LAYOUT(size.touch));
        found.over = Math.max(found.over, r.over);
        for (const k of ['small', 'tight']) r[k].forEach((x) => found[k].add(x));
        if (args.shots && i) await b.shot(`${args.shots}/${size.width}x${size.height}-${lang}-${i}.jpg`);
      }
      check(where, 'no sideways scrolling', found.over <= 0, found.over > 0 ? `${found.over} px` : '');
      check(where, 'text of 12 px or more', !found.small.size, [...found.small].join('; '));
      if (size.touch) check(where, 'controls of 44 px', !found.tight.size, [...found.tight].join('; '));
    }
  }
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
    if (kind === 'touch') await finger(b, kind, views.length);
    await toy(b, kind, kind === 'touch' ? 'touch' : 'keyboard');
    if (kind === 'mouse') {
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
    quiet(b, kind);
    await contextLoss(b, kind, 1, 'globe');
    await contextLoss(b, kind, 5, 'terrain');
  } finally {
    await b.close();
  }
}
console.log(`\n${passed} of ${passed + failed} checks passed, ${Math.round((performance.now() - t0) / 1000)} s`);
process.exit(failed ? 1 : 0);
