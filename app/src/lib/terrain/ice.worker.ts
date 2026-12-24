/**
 * Reads the height of the modelled ice surface (contract 2.3) off the main thread: loads the parts, always the
 * missing one nearest to the moment shown, and hands over ten snapshots at a time.
 */
import { fetchData } from '../fetch-data';
import { ICE_HEIGHT_UNITS, type IceIndex } from './data';

export type IceRequest = { index: IceIndex; folder: string } | { ka: number };
/** `heights`: the snapshots `ages`, one after the other, each `size` cells from north-west to south-east */
export type IceReply = { ages: number[]; heights: Int16Array<ArrayBuffer> } | { flow: Int8Array<ArrayBuffer> };

const PARALLEL = 3;
const RETRY_MS = 10_000;
/**
 * Where there is no ice the surface goes on below the ground, falling away from the edge of the ice, so that
 * between two snapshots the edge travels over the land instead of fading in place. Metres, and metres per cell.
 */
const BELOW = { edge: 30, slope: 150, most: 730 };

let index: IceIndex;
let folder = '';
let ka = 0;
let base: Int32Array;

/** Bytes, with 255 standing for the next of the 16-bit numbers behind them. */
async function unpack(file: string, count: number): Promise<Uint16Array> {
  const bytes = await fetchData(folder + file, async (r) =>
    new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));
  const large = new DataView(bytes.buffer, count);
  const out = new Uint16Array(count);
  for (let i = 0, k = 0; i < count; i++) {
    out[i] = bytes[i];
    if (bytes[i] === 255) { out[i] = large.getUint16(k, true); k += 2; }
  }
  return out;
}
const unzigzag = (v: number) => (v >>> 1) ^ -(v & 1);

async function readBase(): Promise<Int32Array> {
  const [w, h] = index.size;
  const s = await unpack(index.base, w * h);
  const out = new Int32Array(w * h);
  for (let i = 0, left = 0; i < out.length; i++) {
    left = unzigzag(s[i]) + (i % w ? left : 0);
    out[i] = left + (i >= w ? out[i - w] : 0);
  }
  return out;
}

/** Distance to the nearest ice in cells, by two sweeps. */
function distances(ice: Int32Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = ice[i] ? 0 : 1e3;
  const sweep = (from: number, to: number, dir: 1 | -1) => {
    for (let i = from; i !== to; i += dir) {
      if (!d[i]) continue;
      const x = i % w;
      const back = dir === 1 ? x > 0 : x < w - 1;
      const on = dir === 1 ? x < w - 1 : x > 0;
      const row = i - dir * w;
      let v = back ? d[i - dir] + 1 : 1e3;
      if (row >= 0 && row < d.length) {
        v = Math.min(v, d[row] + 1, back ? d[row - dir] + Math.SQRT2 : 1e3, on ? d[row + dir] + Math.SQRT2 : 1e3);
      }
      if (v < d[i]) d[i] = v;
    }
  };
  sweep(0, d.length, 1);
  sweep(d.length - 1, -1, -1);
  return d;
}

async function readPart(file: string, ages: number[]): Promise<Int16Array<ArrayBuffer>> {
  const [w, h] = index.size;
  const n = w * h;
  const s = await unpack(file, n * ages.length);
  const ice = new Int32Array(n);
  const heights = new Int16Array(n * ages.length);
  for (let f = 0; f < ages.length; f++) {
    for (let i = 0, left = 0; i < n; i++) {
      const v = s[f * n + i];
      if (i % w === 0) left = 0;
      left = v ? left + unzigzag(v - 1) : 0;
      ice[i] += left;
    }
    const away = distances(ice, w, h);
    for (let i = 0; i < n; i++) {
      heights[f * n + i] = ICE_HEIGHT_UNITS * (base[i] * index.step_m
        + (ice[i] ? ice[i] * index.step_m : -Math.min(BELOW.most, BELOW.edge + BELOW.slope * away[i])));
    }
  }
  return heights;
}

/** East and south component of the flow, one pair of planes per snapshot, as pairs. */
async function readFlow(): Promise<Int8Array<ArrayBuffer>> {
  const { file, size: [w, h], ages_ka } = index.flow;
  const n = w * h;
  const s = await unpack(file, 2 * n * ages_ka.length);
  const out = new Int8Array(s.length);
  for (let f = 0; f < ages_ka.length; f++) {
    for (let i = 0; i < n; i++) {
      for (const k of [0, 1]) {
        const at = 2 * (f * n + i) + k;
        out[at] = unzigzag(s[(2 * f + k) * n + i]) + (f ? out[at - 2 * n] : 0);
      }
    }
  }
  return out;
}

const reply = (m: IceReply, data: ArrayBuffer) => (self as unknown as Worker).postMessage(m, [data]);

async function start() {
  // the ice does without its stripes
  readFlow().then((flow) => reply({ flow }, flow.buffer), (e) => console.info(`[terrain.ice] flow: ${String(e)}`));
  while (!base) {
    try { base = await readBase(); } catch { await new Promise((go) => setTimeout(go, RETRY_MS)); }
  }
  const waiting = [...index.parts];
  const pump = async () => {
    for (;;) {
      const far = (p: IceIndex['parts'][number]) => Math.max(p.ages_ka.at(-1)! - ka, ka - p.ages_ka[0]);
      const next = waiting.sort((a, b) => far(a) - far(b)).shift();
      if (!next) return;
      try {
        const heights = await readPart(next.file, next.ages_ka);
        reply({ ages: next.ages_ka, heights }, heights.buffer);
      } catch (e) {
        console.info(`[terrain.ice] ${next.file}: ${String(e)}`);
        await new Promise((go) => setTimeout(go, RETRY_MS));
        waiting.push(next);
      }
    }
  };
  for (let i = 0; i < PARALLEL; i++) void pump();
}

self.onmessage = (e: MessageEvent<IceRequest>) => {
  if ('ka' in e.data) { ka = e.data.ka; return; }
  ({ index, folder } = e.data);
  void start();
};
