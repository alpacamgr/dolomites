/**
 * Worker: plate boundaries of one age as line segments on the sphere, by kind. All ages come in one small
 * file, globe/motion/boundaries.bin (format: data/scripts/plates/build_boundaries.py), read once.
 */
import { DEG, lonLatToArray } from './geo';

export type BoundaryKind = 'subduction' | 'ridge' | 'transform' | 'other';
export const BOUNDARY_KINDS: readonly BoundaryKind[] = ['subduction', 'ridge', 'transform', 'other'];

export interface BoundaryRequest { age: number; url: string; radius: number }
export interface BoundaryResponse { age: number; segments: Record<BoundaryKind, Float32Array> | null; error?: string }

/** Longest chord drawn without subdivision; keeps lines on the curved surface. */
const MAX_STEP_RAD = 2 * DEG;
const a = new Float64Array(3);
const b = new Float64Array(3);

function pushLine(out: number[], line: number[][], r: number): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const [lon0, lat0] = line[i];
    const [lon1, lat1] = line[i + 1];
    // lines are split at the date line: skip an edge that runs along it
    if (Math.abs(lon0) >= 179.99 && Math.abs(lon1) >= 179.99) continue;
    lonLatToArray(lon0, lat0, a, 0);
    lonLatToArray(lon1, lat1, b, 0);
    const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    const steps = Math.max(1, Math.ceil(Math.acos(dot) / MAX_STEP_RAD));
    for (let s = 0; s < steps; s++) {
      for (const t of [s / steps, (s + 1) / steps]) {
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        const z = a[2] + (b[2] - a[2]) * t;
        const k = r / Math.hypot(x, y, z);
        out.push(x * k, y * k, z * k);
      }
    }
  }
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<BoundaryRequest>) => void) | null;
  postMessage(msg: BoundaryResponse, transfer: Transferable[]): void;
};

let file: Promise<{ data: Int16Array; starts: number[] }> | null = null;

async function load(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = new Int16Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const starts: number[] = [];
  for (let i = 0; i < data.length;) {
    starts.push(i);
    for (let lines = data[i++]; lines > 0; lines--) i += 2 + 2 * data[i + 1];
  }
  return { data, starts };
}

scope.onmessage = async (e) => {
  const { age, url, radius } = e.data;
  try {
    file ??= load(url).catch((err) => { file = null; throw err; });
    const { data, starts } = await file;
    const acc: Record<BoundaryKind, number[]> = { subduction: [], ridge: [], transform: [], other: [] };
    let i = starts[age];
    for (let lines = data[i++]; lines > 0; lines--) {
      const kind = BOUNDARY_KINDS[data[i++]];
      const line: number[][] = [];
      let lon = 0;
      let lat = 0;
      for (let points = data[i++]; points > 0; points--) line.push([(lon += data[i++]) / 100, (lat += data[i++]) / 100]);
      pushLine(acc[kind], line, radius);
    }
    const segments = Object.fromEntries(BOUNDARY_KINDS.map((k) => [k, Float32Array.from(acc[k])])) as Record<BoundaryKind, Float32Array>;
    scope.postMessage({ age, segments }, BOUNDARY_KINDS.map((k) => segments[k].buffer));
  } catch (err) {
    scope.postMessage({ age, segments: null, error: String(err) }, []);
  }
};
