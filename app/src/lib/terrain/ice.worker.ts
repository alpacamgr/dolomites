/**
 * Ice frames off the main thread: loads the published frames (contract 2.3), reads the thickness back
 * from their alpha channel, and draws the ice for any moment. Between two frames, which lie 1,000 years
 * apart, the thickness is blended linearly, so the ice edge moves instead of jumping.
 */
import { fetchData } from '../fetch-data';
import { ICE_DISPLAY_STOPS } from './palette';

export interface IceInit {
  /** frame URL with `{ka}` */
  url: string;
  ages: number[];
  /** [thickness_m, alpha 0..255], rising */
  alphaStops: Array<[number, number]>;
  /** shortest time between two pictures */
  minGapMs: number;
}
export type IceRequest = { init: IceInit } | { ka: number };
/** `exact` = every frame this moment needs was there; otherwise the nearest loaded frame is shown */
export interface IceReply { ka: number; image: ImageBitmap; exact: boolean }

const BIN_M = 5;
const PARALLEL = 4;
const RETRY_MS = 10_000;

let init: IceInit;
let ages: number[] = [];
let ka = 0;
let width = 0;
let height = 0;
/** decoded alpha per age */
const frames = new Map<number, Uint8ClampedArray>();
const requested = new Set<number>();
const thickness = new Float32Array(256);
const colors = new Uint32Array(1024);
let scheduled = false;
let lastDraw = 0;
let lastKey = '';

/** Piecewise-linear lookup in rising [x, ...values] stops. */
function sample(stops: Array<[number, number[]]>, x: number): number[] {
  const i = Math.max(1, stops.findIndex(([v]) => x <= v));
  const last = x > stops[stops.length - 1][0] ? stops.length - 1 : i;
  const [[x0, a], [x1, b]] = [stops[last - 1], stops[last]];
  const t = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
  return a.map((v, k) => v + (b[k] - v) * t);
}

function start(m: IceInit) {
  init = m;
  ages = [...m.ages].sort((a, b) => a - b);
  const byAlpha = m.alphaStops.map(([metres, a]) => [a, [metres]] as [number, number[]]);
  for (let a = 1; a < 256; a++) thickness[a] = sample(byAlpha, a)[0];
  const px = new Uint8ClampedArray(colors.buffer);
  for (let i = 0; i < colors.length; i++) {
    const [r, g, b, a] = sample(ICE_DISPLAY_STOPS, i * BIN_M);
    px.set([r, g, b, a * 255], i * 4);
  }
  for (let i = 0; i < PARALLEL; i++) void pump();
}

/** Load every frame, always the missing one nearest to the moment shown. */
async function pump() {
  for (;;) {
    let next: number | null = null;
    for (const a of ages) if (!requested.has(a) && (next == null || Math.abs(a - ka) < Math.abs(next - ka))) next = a;
    if (next == null) return;
    requested.add(next);
    const frame = await load(next);
    if (frame) {
      frames.set(next, frame);
      schedule();
    } else {
      await new Promise((go) => setTimeout(go, RETRY_MS));
      requested.delete(next);
    }
  }
}

async function load(age: number): Promise<Uint8ClampedArray | null> {
  try {
    const img = await createImageBitmap(await fetchData(init.url.replace('{ka}', String(age)), (r) => r.blob()));
    [width, height] = [img.width, img.height];
    const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    img.close();
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const alpha = new Uint8ClampedArray(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    return alpha;
  } catch (e) {
    console.info(`[terrain.ice] frame ${age} ka: ${String(e)}`);
    return null;
  }
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => { scheduled = false; void draw(); }, Math.max(0, lastDraw + init.minGapMs - performance.now()));
}

async function draw() {
  const moment = ka;
  const at = Math.min(ages[ages.length - 1], Math.max(ages[0], moment));
  const hi = ages.find((a) => a >= at)!;
  const lo = ages[Math.max(0, ages.indexOf(hi) - (hi === at ? 0 : 1))];
  const exact = frames.has(lo) && frames.has(hi);
  let a = frames.get(lo);
  let b = frames.get(hi);
  let t = hi === lo ? 0 : (at - lo) / (hi - lo);
  if (!a || !b) {
    let near: number | null = null;
    for (const [age, f] of frames) if (f && (near == null || Math.abs(age - at) < Math.abs(near - at))) near = age;
    if (near == null) return;
    a = b = frames.get(near)!;
    t = 0;
  }
  const key = `${at.toFixed(3)} ${exact}`;
  if (key === lastKey) return;
  lastKey = key;
  lastDraw = performance.now();
  const out = new Uint32Array(width * height);
  for (let i = 0; i < out.length; i++) {
    const m = thickness[a![i]] + (thickness[b![i]] - thickness[a![i]]) * t;
    if (m > 0) out[i] = colors[Math.min(colors.length - 1, Math.round(m / BIN_M))];
  }
  const image = await createImageBitmap(
    new ImageData(new Uint8ClampedArray(out.buffer), width, height), { premultiplyAlpha: 'premultiply' });
  (self as unknown as Worker).postMessage({ ka: moment, image, exact } satisfies IceReply, [image]);
}

self.onmessage = (e: MessageEvent<IceRequest>) => {
  if ('init' in e.data) start(e.data.init);
  else { ka = e.data.ka; schedule(); }
};
