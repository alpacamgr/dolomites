/**
 * Does the story move evenly? Samples what the film shows every 10 px over the whole story (`__story.sample`, no
 * pictures) and exits with an error when time stands still or rushes in a chapter with a clock, or when the camera
 * stops, dashes or jumps.
 *
 *   node tools/qa/film-check.mjs --url http://localhost:4421 [--size 1440x900,390x844] [--port 9421]
 */
import { launch } from './chrome.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const url = arg('url', 'http://localhost:4343');
const STEP = 10;
/** one notch of the wheel, px */
const NOTCH = 100;
const LIMIT = {
  /** fastest notch as a multiple of the slowest, inside one clock */
  spread: 3,
  /** most time in one notch */
  ma: 3, ka: 3,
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
};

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
      const clocks = { globe: [cards('world-permian')[0], cards('world-cenozoic').at(-1)], ice: [cards('ice-ages')[0], cards('today')[0], cards('ice-ages').at(-2)] };
      const samples = [];
      for (let y = 0; y <= end; y += ${STEP}) {
        const f = __story.sample(y);
        samples.push({ y, view: f.view, time: f.time.value, cameras: f.cameras, alpha: f.alpha, hollow: f.hollow });
      }
      return { samples, end, clocks };
    })()`);
    console.log(`\n${size}: last card at ${end} px`);

    // ---- time: one clock over the globe chapters, one over the ice ages, from the first card to the end
    for (const [name, unit, from, to, even = to] of [['globe', 'ma', ...clocks.globe], ['ice', 'ka', ...clocks.ice]]) {
      const part = samples.filter((s) => s.y >= from && s.y <= to);
      const n = NOTCH / STEP;
      const notches = part.slice(n).map((s, i) => ({ y: s.y, d: part[i].time - s.time }));
      const least = notches.filter((s) => s.y <= even).reduce((a, c) => (c.d < a.d ? c : a));
      const quick = notches.filter((s) => s.y <= even).reduce((a, c) => (c.d > a.d ? c : a));
      const most = notches.reduce((a, c) => (c.d > a.d ? c : a));
      const still = part.slice(1).filter((s, i) => part[i].time - s.time <= 0).length * STEP;
      row(`${name}: scroll without time, px`, still, still === 0, `of ${Math.round(to - from)}`);
      row(`${name}: slowest notch, ${unit}`, least.d.toFixed(2), least.d > 0, `at ${least.y}`);
      row(`${name}: fastest notch, ${unit}`, most.d.toFixed(2), most.d <= LIMIT[unit], `at ${most.y}`);
      row(`${name}: fastest / slowest`, (quick.d / least.d).toFixed(2), quick.d <= LIMIT.spread * least.d, even < to ? `up to ${Math.round(even)}` : '');
      if (even === to) continue;
      const melt = (part.findLast((s) => s.time >= 14).y - part.findLast((s) => s.time >= 17).y) / height;
      row(`${name}: 17 to 14 ka, screens of scroll`, melt.toFixed(2), melt >= LIMIT.melt);
      const change = notches.slice(n).map((s, i) => ({ y: s.y, d: Math.max(s.d / notches[i].d, notches[i].d / s.d) })).reduce((a, c) => (c.d > a.d ? c : a));
      row(`${name}: change from notch to notch`, change.d.toFixed(2), change.d <= LIMIT.change, `at ${change.y}`);
    }

    // ---- camera: how far the middle, the edge and the horizon of the picture move
    const move = (a, c) => {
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
    const blind = samples.slice(1).filter((s, i) => s.view !== samples[i].view && !(s.alpha > 0 && s.alpha < 1)).length;
    const known = speeds.filter((s) => s.v !== null);
    const top = known.reduce((a, c) => (c.v > a.v ? c : a));
    const jerk = known.slice(1).map((s, i) => ({ y: s.y, d: Math.abs(s.v - known[i].v) })).reduce((a, c) => (c.d > a.d ? c : a));
    let rest = 0, restAt = 0;
    for (let i = 10; i < known.length; i++) if (known.slice(i - 10, i).reduce((a, s) => a + s.v * STEP, 0) < LIMIT.rest) { rest += STEP; restAt = known[i].y; }
    row('camera: cuts between the views', blind, blind === 0, `(${cuts} changes of view)`);
    row('camera: scroll at rest, px', rest, rest === 0, rest ? `until ${restAt}` : '');
    row('camera: highest speed, px per px', top.v.toFixed(2), top.v <= LIMIT.speed, `at ${top.y}`);
    row('camera: largest change between samples', jerk.d.toFixed(2), jerk.d <= LIMIT.jerk, `at ${jerk.y}`);
    if (process.argv.includes('--speeds')) for (let i = 0; i < known.length; i += 20) console.log(known[i].y, known[i].v.toFixed(2));
  } finally { await b.close(); }
}
process.exit(failed ? 1 : 0);
