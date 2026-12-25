/**
 * Does the story move evenly? Samples what the film shows every 10 px over the whole story (`__story.sample`, no
 * pictures) and exits with an error when time runs backwards, stands still or rushes in a chapter with a clock, when the
 * globe does not stop at the sea it falls into, when the numeral leaves the age of the ice in the picture, when the
 * camera stops, dashes or jumps, when a close scene stands still, or when the find and the map differ in scale where
 * both are seen.
 *
 *   node tools/qa/film-check.mjs --url http://localhost:4421 [--size 1440x900,390x844] [--port 9421] [--speeds]
 *        [--joins <folder>]
 *
 * `--joins` takes pictures instead, every 40 px over each place where a close scene comes or goes, there and back, and
 * compares neighbours. It takes about three minutes a size.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { launch, sleep } from './chrome.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const url = arg('url', 'http://localhost:4343');
const STEP = 10;
/** one notch of the wheel, px */
const NOTCH = 100;
const LIMIT = {
  /** fastest notch as a multiple of the slowest, inside one clock */
  spread: 3,
  /** most time in one notch */
  ma: 3, drift: 14, ka: 3.2,
  /**
   * Nearly all the ice of the model melts between 17 and 14 ka. There the clock is slow on purpose, or the ice would be
   * gone in two turns of the wheel: at least this many screens of scroll. `spread` holds up to the card before it, and
   * from there on one notch may pass at most this many times the time of its neighbour.
   */
  melt: 1.1, change: 2,
  /** what the picture moves between two samples, px per px of scroll: most, and most change from one sample to the next */
  speed: 9, jerk: 0.9,
  /** least camera movement in one notch, px of picture */
  rest: 1,
  /** least way through the act of a close scene in one notch while it covers the map */
  act: 0.004,
  /** difference in scale between the find and the map while both are seen */
  scale: 0.01,
  /** `--joins`: most change of the colour from one picture to the next, mean of its tiles, of 255. A single tile says nothing: the waterline and the rim of the rock run across it */
  mean: 26,
};

/** Pictures over every place where a close scene comes or goes, without the cards. */
async function pictures(b, size, folder, samples, height) {
  const sharp = createRequire(new URL('../../app/package.json', import.meta.url))('sharp');
  mkdirSync(folder, { recursive: true });
  const coverOf = (s) => s.swimmer?.cover ?? s.hollow?.cover ?? 0;
  const parts = [];
  for (const s of samples) {
    const c = coverOf(s);
    if (c === 0 || c === 1) continue;
    const name = s.swimmer?.act ?? 'hollow';
    if (parts.at(-1)?.name === name && s.y - parts.at(-1).to <= 200) parts.at(-1).to = s.y; else parts.push({ name, from: s.y, to: s.y });
  }
  await b.ev(`(() => { const s = document.createElement('style'); s.textContent = '.narrative, .hud, header, pre { visibility: hidden !important }'; document.head.append(s); })()`);
  await b.ev(`scrollTo({ top: ${parts[0].from - 1500}, behavior: 'instant' })`);
  await sleep(3000);
  for (const { name, from, to } of parts) {
    const ys = [];
    for (let y = from - 120; y <= to + 120; y += 40) ys.push(y);
    for (const way of ['there', 'back']) {
      if (way === 'back') ys.reverse();
      const start = await b.ev('scrollY');
      for (let k = 1, n = Math.ceil(Math.abs(ys[0] - start) / (0.5 * height)); k <= n; k++) { await b.ev(`scrollTo({ top: ${start + ((ys[0] - start) * k) / n}, behavior: 'instant' })`); await sleep(120); }
      await b.until("!__s.ink && !__s.loading && (!__s.frame.swimmer && !__s.frame.hollow || __s.rock === 'live')", 15000);
      await sleep(600);
      let before = null, worst = { tile: 0, mean: 0, y: 0 };
      for (const y of ys) {
        await b.ev(`scrollTo({ top: ${y}, behavior: 'instant' })`);
        await b.until(`Math.abs(scrollY - ${y}) < 2 && !__s.loading`, 4000);
        await sleep(350);
        const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
        const now = await sharp(Buffer.from(data, 'base64')).resize(16, 10, { fit: 'fill' }).removeAlpha().raw().toBuffer();
        if (before) {
          const d = [...now].map((v, i) => Math.abs(v - before[i]));
          const [tile, mean] = [Math.max(...d), d.reduce((a, c) => a + c, 0) / d.length];
          if (mean > worst.mean) { worst = { ...worst, mean, y }; await b.shot(`${folder}/${size}-${name}-${from}-${way}.jpg`); }
          worst.tile = Math.max(worst.tile, tile);
        }
        before = now;
      }
      row(`${name} at ${from} to ${to}, ${way}`, `mean ${worst.mean.toFixed(1)}, tile ${worst.tile}`, worst.mean <= LIMIT.mean, `at ${worst.y}`);
    }
  }
}

let failed = false;
const row = (name, value, ok, note = '') => { failed ||= !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(46)} ${value} ${note}`); };

for (const size of arg('size', '1440x900,390x844').split(',')) {
  const [width, height] = size.split('x').map(Number);
  const b = await launch({ width, height, dpr: 1, touch: width < 600 }, { port: Number(arg('port', 9421)) });
  try {
    await b.goto(`${url}/en/?debug=1`);
    await b.until('window.__story?.sample && document.readyState === "complete"', 30000);
    await new Promise((r) => setTimeout(r, 1500)); // the fonts have come, the cards are measured again
    const { samples, end, clocks } = await b.ev(`(() => {
      const top = (e) => e.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(e).scrollMarginTop);
      const end = Math.round(top([...document.querySelectorAll('[data-shot]')].at(-1)));
      const cards = (id) => [...document.querySelectorAll('[data-chapter="' + id + '"] [data-shot]')].map(top);
      const clocks = { permian: [cards('world-permian')[0], cards('great-dying')[0]], drift: [cards('world-drift')[0], cards('world-drift').at(-1)], ice: [cards('ice-ages')[0], cards('today')[0], cards('ice-ages').at(-2)] };
      const samples = [];
      for (let y = 0; y <= end; y += ${STEP}) {
        const f = __story.sample(y);
        samples.push({ y, view: f.view, time: f.time.value, ma: f.shownMa, cameras: f.cameras, alpha: f.alpha, hollow: f.hollow, swimmer: f.swimmer, bar: f.bar });
      }
      return { samples, end, clocks };
    })()`);
    console.log(`\n${size}: last card at ${end} px`);

    // ---- time: it runs forward from the oldest age on; one clock over the first globe chapter, one over the second, one over the ice ages
    const oldest = samples.reduce((a, c) => (c.ma > a.ma ? c : a));
    const back = samples.slice(1).filter((s, i) => s.y > oldest.y && s.ma > samples[i].ma + 1e-9);
    row('the numeral never runs back, px', back.length * STEP, !back.length, back.length ? `first at ${back[0].y}` : `after ${oldest.ma.toFixed(0)} Ma at ${oldest.y}`);
    for (const [name, unit, limit, from, to, even = to] of [['permian', 'ma', LIMIT.ma, ...clocks.permian], ['drift', 'ma', LIMIT.drift, ...clocks.drift], ['ice', 'ka', LIMIT.ka, ...clocks.ice]]) {
      const part = samples.filter((s) => s.y >= from && s.y <= to);
      const n = NOTCH / STEP;
      const notches = part.slice(n).map((s, i) => ({ y: s.y, d: part[i].time - s.time }));
      const least = notches.filter((s) => s.y <= even).reduce((a, c) => (c.d < a.d ? c : a));
      const quick = notches.filter((s) => s.y <= even).reduce((a, c) => (c.d > a.d ? c : a));
      const most = notches.reduce((a, c) => (c.d > a.d ? c : a));
      const still = part.slice(1).filter((s, i) => part[i].time - s.time <= 0).length * STEP;
      row(`${name}: scroll without time, px`, still, still === 0, `of ${Math.round(to - from)}`);
      row(`${name}: slowest notch, ${unit}`, least.d.toFixed(2), least.d > 0, `at ${least.y}`);
      row(`${name}: fastest notch, ${unit}`, most.d.toFixed(2), most.d <= limit, `at ${most.y}`);
      row(`${name}: fastest / slowest`, (quick.d / least.d).toFixed(2), quick.d <= LIMIT.spread * least.d, even < to ? `up to ${Math.round(even)}` : '');
      if (even === to) continue;
      const melt = (part.findLast((s) => s.time >= 14).y - part.findLast((s) => s.time >= 17).y) / height;
      row(`${name}: 17 to 14 ka, screens of scroll`, melt.toFixed(2), melt >= LIMIT.melt);
      const change = notches.slice(n).map((s, i) => ({ y: s.y, d: Math.max(s.d / notches[i].d, notches[i].d / s.d) })).reduce((a, c) => (c.d > a.d ? c : a));
      row(`${name}: change from notch to notch`, change.d.toFixed(2), change.d <= LIMIT.change, `at ${change.y}`);
    }
    // the globe ends over the sea of 40 million years ago, and the numeral stays with the ice until the ice is gone
    const landing = samples.findLast((s) => s.view === 'globe' && s.swimmer?.cover !== 1);
    row('the globe stops at, Ma', landing.time.toFixed(2), Math.abs(landing.time - 40) < 0.5, `at ${landing.y}`);
    // it stops, but the numeral goes on to the title below without a jump
    const fall = samples.filter((s) => s.y >= clocks.drift[0] && s.ma <= 45 && s.ma >= 35);
    const leap = fall.slice(1).map((s, i) => ({ y: s.y, d: fall[i].ma - s.ma })).reduce((a, c) => (c.d > a.d ? c : a));
    row('the numeral from 45 to 35, most Ma in 10 px', leap.d.toFixed(2), leap.d < 0.5, `at ${leap.y}`);
    const undated = samples.filter((s) => s.y >= clocks.ice[0] && s.y <= clocks.ice[1] && Math.abs(s.ma * 1000 - s.time) > 0.1);
    row('ice: numeral beside its age, px', undated.length * STEP, !undated.length, undated.length ? `first at ${undated[0].y}` : '');

    // ---- camera: how far the middle, the edge and the horizon of the picture move
    const hidden = (s) => s.swimmer?.cover === 1;
    const move = (a, c) => {
      // under a close scene the map stands still or changes unseen; the find goes on to other scales
      if (hidden(a) && hidden(c)) return a.bar && c.bar ? Math.abs(Math.log(c.bar.metres / a.bar.metres)) * Math.hypot(width, height) / 2 : null;
      const kind = a.view === c.view ? a.view : null;
      if (!kind || !a.cameras[kind] || !c.cameras[kind]) return null;
      // under the rock of the last scene the map stands still, and the hollow's camera goes on
      const [p, q] = [a, c].map((s) => (c.hollow && a.hollow ? { ...s.cameras[kind], ...s.hollow } : s.cameras[kind]));
      const rad = Math.PI / 180;
      const km = (v) => (v.scale ? v.scale / 1000 : kind === 'globe' ? ((v.distance - 1) * 6371) / (1.5 * height) : (40075.017 * Math.cos(v.lat * rad)) / (512 * 2 ** v.zoom));
      const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
      const half = Math.hypot(width, height) / 2;
      const ground = Math.hypot((q.lat - p.lat) * 111.19, wrap(q.lon - p.lon) * 111.19 * Math.cos(p.lat * rad)) / km(p);
      const pad = (v) => (v.padding ? [(v.padding.left - v.padding.right) / 2, (v.padding.top - v.padding.bottom) / 2] : [0, 0]);
      const [u, v] = [pad(p), pad(q)];
      return ground + Math.abs(Math.log(km(q) / km(p))) * half + Math.abs(wrap((q.bearing ?? 0) - (p.bearing ?? 0))) * rad * half
        + Math.abs((q.pitch ?? 0) - (p.pitch ?? 0)) * rad * 1.5 * height + Math.hypot(v[0] - u[0], v[1] - u[1]);
    };
    const speeds = samples.slice(1).map((s, i) => { const d = move(samples[i], s); return { y: s.y, v: d === null ? null : d / STEP }; });
    const cuts = speeds.filter((s) => s.v === null).length;
    // one view may take over from the other only while both show the same ground
    const blind = samples.slice(1).filter((s, i) => s.view !== samples[i].view && !(s.alpha > 0 && s.alpha < 1) && !hidden(s)).length;
    const known = speeds.filter((s) => s.v !== null);
    const top = known.reduce((a, c) => (c.v > a.v ? c : a));
    const jerk = known.slice(1).filter((s, i) => s.y - known[i].y === STEP && hidden(samples[s.y / STEP]) === hidden(samples[s.y / STEP - 2])).map((s) => ({ y: s.y, d: Math.abs(s.v - speeds[s.y / STEP - 2].v) })).reduce((a, c) => (c.d > a.d ? c : a));
    let rest = 0, restAt = 0;
    for (let i = 10; i < known.length; i++) if (known[i].y - known[i - 10].y === NOTCH && known.slice(i - 10, i).reduce((a, s) => a + s.v * STEP, 0) < LIMIT.rest && !samples[known[i].y / STEP].swimmer) { rest += STEP; restAt = known[i].y; }
    row('camera: cuts between the views', blind, blind === 0, `(${cuts} changes of view)`);
    row('camera: scroll at rest, px', rest, rest === 0, rest ? `until ${restAt}` : '');
    row('camera: highest speed, px per px', top.v.toFixed(2), top.v <= LIMIT.speed, `at ${top.y}`);
    row('camera: largest change between samples', jerk.d.toFixed(2), jerk.d <= LIMIT.jerk, `at ${jerk.y}`);

    // ---- the close scenes
    const covered = samples.filter((s) => s.swimmer?.cover === 1);
    const slow = covered.filter((s, i) => i >= 10 && covered[i - 10].y === s.y - NOTCH && Math.abs(s.swimmer.at - covered[i - 10].swimmer.at) < LIMIT.act);
    row('close scenes: scroll without change, px', slow.length * STEP, !slow.length, slow.length ? `${slow[0].swimmer.act} until ${slow.at(-1).y}` : `of ${covered.length * STEP}`);
    // mercator zoom to metres per pixel, against the scale bar of the find
    const apart = samples.filter((s) => s.swimmer?.act === 'find' && s.swimmer.cover > 0 && s.swimmer.cover < 1).map((s) => {
      const { zoom, lat } = s.cameras.terrain;
      return { y: s.y, d: Math.abs((40075017 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom) / s.bar.metres - 1) };
    }).reduce((a, c) => (c.d > a.d ? c : a), { d: 0, y: 0 });
    row('find and map: largest difference in scale', apart.d.toFixed(4), apart.d <= LIMIT.scale, `at ${apart.y}`);
    const joins = arg('joins', '');
    if (joins) await pictures(b, size, joins, samples, height);
    if (process.argv.includes('--speeds')) for (let i = 0; i < known.length; i += 20) console.log(known[i].y, known[i].v.toFixed(2));
  } finally { await b.close(); }
}
process.exit(failed ? 1 : 0);
