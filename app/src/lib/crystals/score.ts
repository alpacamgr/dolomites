/**
 * The grid behind the crystal map: which cell a point falls in, the score of that cell, and its outline.
 * The score repeats docs/04 section 7.1 from the stored planes; check_browser.mjs compares it with the stored class
 * in every cell. No imports at run time, so Node can load this file for that check.
 */
import type { CrystalMeta, Unit } from './types';

export type LngLat = [number, number];
/** 0 no known reason, 1 possible, 2 favourable, null not assessed */
export type CrystalClass = 0 | 1 | 2 | null;
export type Zone = 'south-tyrol' | 'park' | 'seiser-alm' | 'trentino' | 'veneto';
const ZONES: Zone[] = ['south-tyrol', 'park', 'seiser-alm', 'trentino', 'veneto'];

export interface Cell {
  unit: Unit | null;
  class: CrystalClass;
  /** the class bits of the file, for the check */
  stored: number;
  loose: boolean;
  slope: number;
  stream: boolean;
  /** mean host value of the ground uphill, 0 to 1 */
  uphill: number;
  /** host value that enters the score: the unit's own, or the loose-ground share */
  host: number;
  exposure: number;
  score: number;
  zone: Zone;
}

export class CrystalGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly n: number;
  private readonly planes: Uint8Array;
  private readonly units: Unit[];
  private readonly meta: CrystalMeta;

  constructor(planes: Uint8Array, units: Unit[], meta: CrystalMeta) {
    this.planes = planes;
    this.units = units;
    this.meta = meta;
    this.cols = meta.grid.cols;
    this.rows = meta.grid.rows;
    this.n = this.cols * this.rows;
    if (planes.length !== 4 * this.n) throw new Error(`crystal grid: ${planes.length} bytes, expected ${4 * this.n}`);
  }

  cell(index: number): Cell {
    const { recipe } = this.meta;
    const [unitId, slope, share, flags] = [0, 1, 2, 3].map((p) => this.planes[p * this.n + index]);
    const unit = unitId ? this.units[unitId - 1] : null;
    const loose = (flags & 8) !== 0;
    const stream = (flags & 4) !== 0;
    const uphill = share / 200;
    const [lo, hi] = recipe.slope_deg;
    const exposure = Math.max(Math.min(1, Math.max(0, (slope - lo) / (hi - lo))), stream ? 1 : 0);
    const host = loose ? recipe.loose_factor * uphill : (unit?.host ?? 0);
    const score = host * (recipe.base + recipe.exposure_weight * exposure);
    const mapped = (flags & 16) !== 0;
    return {
      unit, loose, slope, stream, uphill, host, exposure, score,
      class: !mapped ? null : score < recipe.cuts[0] ? 0 : score < recipe.cuts[1] ? 1 : 2,
      stored: flags & 3,
      zone: ZONES[flags >> 5],
    };
  }

  private colrow([lon, lat]: LngLat): [number, number] {
    const { lon0, lat0, col, row } = this.meta.grid.lonlat_to_colrow;
    const x = lon - lon0, y = lat - lat0;
    const f = (k: number[]) => k[0] + k[1] * x + k[2] * y + k[3] * x * x + k[4] * x * y + k[5] * y * y;
    return [f(col), f(row)];
  }

  /** Inverse of colrow by Newton steps: the polynomial is almost linear, so three are plenty. */
  lngLat(c: number, r: number): LngLat {
    const { lon0, lat0, col, row } = this.meta.grid.lonlat_to_colrow;
    const p: LngLat = [lon0, lat0];
    const det = col[1] * row[2] - col[2] * row[1];
    for (let i = 0; i < 6; i++) {
      const [c1, r1] = this.colrow(p);
      const dc = c - c1, dr = r - r1;
      p[0] += (dc * row[2] - dr * col[2]) / det;
      p[1] += (dr * col[1] - dc * row[1]) / det;
    }
    return p;
  }

  /** Cell index under a point, null outside the area. */
  indexAt(p: LngLat): number | null {
    const [c, r] = this.colrow(p).map(Math.floor);
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows ? r * this.cols + c : null;
  }

  /** Metres from the middle of a cell to the nearest cell within `radius` that passes the test; null if none does. */
  nearest(index: number, radius: number, test: (index: number) => boolean): number | null {
    const m = this.meta.grid.cell_m;
    const n = Math.floor(radius / m);
    const c0 = index % this.cols, r0 = (index - c0) / this.cols;
    let best: number | null = null;
    for (let r = Math.max(0, r0 - n); r <= Math.min(this.rows - 1, r0 + n); r++) {
      for (let c = Math.max(0, c0 - n); c <= Math.min(this.cols - 1, c0 + n); c++) {
        const d = Math.hypot(r - r0, c - c0) * m;
        if (d <= radius && (best === null || d < best) && test(r * this.cols + c)) best = d;
      }
    }
    return best;
  }

  storedClass(index: number): number {
    return this.planes[3 * this.n + index] & 3;
  }

  unitAt(index: number): Unit | null {
    const u = this.planes[index];
    return u ? this.units[u - 1] : null;
  }

  /** Mask of the connected patch of the same mapped unit around a cell. */
  private patch(index: number): Uint8Array {
    const unit = this.planes[index];
    const mask = new Uint8Array(this.n);
    const stack = [index];
    mask[index] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const c = i % this.cols;
      for (const j of [c > 0 ? i - 1 : -1, c < this.cols - 1 ? i + 1 : -1, i - this.cols, i + this.cols]) {
        if (j >= 0 && j < this.n && !mask[j] && this.planes[j] === unit) {
          mask[j] = 1;
          stack.push(j);
        }
      }
    }
    return mask;
  }

  /**
   * Closed outlines of a mask, in lon/lat, with the 20 m corners cut twice so they do not look like stairs.
   * Outer rings and holes come in one list, ready for a line layer or an even-odd fill.
   */
  private rings(mask: Uint8Array): LngLat[][] {
    const { cols, rows } = this;
    const at = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows && mask[r * cols + c] === 1;
    const W = cols + 1;
    // directed edges with the patch on the right; a corner point can start two of them
    const next = new Map<number, number[]>();
    const add = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!at(c, r)) continue;
        const nw = r * W + c;
        if (!at(c, r - 1)) add(nw, nw + 1);
        if (!at(c + 1, r)) add(nw + 1, nw + 1 + W);
        if (!at(c, r + 1)) add(nw + 1 + W, nw + W);
        if (!at(c - 1, r)) add(nw + W, nw);
      }
    }
    const out: LngLat[][] = [];
    while (next.size) {
      const start = next.keys().next().value as number;
      let ring: [number, number][] = [];
      let p = start, step = 0;
      do {
        const list = next.get(p)!;
        // where two cells touch at a corner, turn right so they stay separate patches
        const right = step === 1 ? W : step === W ? -1 : step === -1 ? -W : 1;
        const q = list.length > 1 && list.includes(p + right) ? p + right : list[0];
        list.splice(list.indexOf(q), 1);
        if (!list.length) next.delete(p);
        if (q - p !== step) ring.push([p % W, Math.floor(p / W)]);
        step = q - p;
        p = q;
      } while (p !== start);
      for (let k = 0; k < 2; k++) {
        ring = ring.flatMap(([x, y], i) => {
          const [u, v] = ring[(i + 1) % ring.length];
          const len = Math.hypot(u - x, v - y);
          const t = Math.min(0.25, 0.5 / len); // cut at most half a cell, so long edges keep their place
          return [[x + (u - x) * t, y + (v - y) * t], [u - (u - x) * t, v - (v - y) * t]] as [number, number][];
        });
      }
      const ll = ring.map(([x, y]) => this.lngLat(x, y));
      out.push([...ll, ll[0]]);
    }
    return out;
  }

  outline(index: number): LngLat[][] {
    return this.rings(this.patch(index));
  }

  notAssessed(): LngLat[][] {
    const mask = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) if (!this.planes[i]) mask[i] = 1;
    return this.rings(mask);
  }

  /** Corners of the area, along the edges so the slightly turned grid follows the ground. */
  frame(): LngLat[] {
    const { cols, rows } = this;
    const k = [0, 0.25, 0.5, 0.75];
    return [
      ...k.map((t) => [t * cols, 0]), ...k.map((t) => [cols, t * rows]),
      ...k.map((t) => [(1 - t) * cols, rows]), ...k.map((t) => [0, (1 - t) * rows]), [0, 0],
    ].map(([c, r]) => this.lngLat(c, r));
  }
}

export function metresBetween([lon1, lat1]: LngLat, [lon2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  return Math.hypot(x, (lat2 - lat1) * rad) * 6371000;
}
