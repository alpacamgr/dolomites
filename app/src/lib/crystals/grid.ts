/**
 * finder.bin and the rock plane of grid.bin (docs/04 sections 7.3 and 7.10): what lies under one point, and the picture of
 * the good ground. No imports at run time, so Node can load this file for check_browser.mjs.
 */
import type { GridInfo, LngLat, Unit } from './types';

export interface Cell {
  /** null = no open geological map here */
  unit: Unit | null;
  /** 2 good, 1 possible, 0 no known reason, per kind */
  kinds: Record<string, number>;
  has: (reason: string) => boolean;
  /** per cent of bare ground in the photo; 0 where the photo cannot tell */
  bare: number;
  /** loose ground: the rock uphill that the blocks come from */
  origin: Unit | null;
  law: string;
}

/** --crystal */
const RGB = [95, 208, 197];
const ALPHA = [0, 82, 255];

export class FinderGrid {
  readonly info: GridInfo;
  private readonly planes: Uint8Array;
  private readonly rock: Uint8Array;
  private readonly units: Unit[];
  private readonly n: number;

  constructor(planes: Uint8Array, rock: Uint8Array, units: Unit[], info: GridInfo) {
    this.planes = planes;
    this.rock = rock;
    this.units = units;
    this.info = info;
    this.n = info.cols * info.rows;
    if (planes.length !== 5 * this.n || rock.length < this.n) throw new Error(`crystal grid: ${planes.length} and ${rock.length} bytes for ${this.n} cells`);
  }

  /** null outside the area */
  indexAt([lon, lat]: LngLat): number | null {
    const { lon0, lat0, col, row } = this.info.lonlat_to_colrow;
    const x = lon - lon0, y = lat - lat0;
    const f = (k: number[]) => Math.floor(k[0] + k[1] * x + k[2] * y + k[3] * x * x + k[4] * x * y + k[5] * y * y);
    const c = f(col), r = f(row);
    return c >= 0 && r >= 0 && c < this.info.cols && r < this.info.rows ? r * this.info.cols + c : null;
  }

  cell(i: number): Cell {
    const [kinds, reasons, bare, origin, law] = [0, 1, 2, 3, 4].map((p) => this.planes[p * this.n + i]);
    const unit = (u: number) => (u ? this.units[u - 1] : null);
    return {
      unit: unit(this.rock[i]), bare, origin: unit(origin), law: this.info.laws[law],
      kinds: Object.fromEntries(this.info.kinds.map((k, b) => [k, (kinds >> (2 * b)) & 3])),
      has: (r) => ((reasons >> this.info.reasons.indexOf(r)) & 1) === 1,
    };
  }

  /** Good ground opaque, possible ground faint, everything else clear. */
  draw(kind: string, outside: boolean): ImageData {
    const { cols, rows, kinds, laws } = this.info;
    const shift = 2 * kinds.indexOf(kind), permit = laws.indexOf('permit');
    // the best class of any kind, worked out once for each of the 256 values of the plane
    const alpha = Uint8Array.from({ length: 256 }, (_, v) =>
      ALPHA[kind === 'all' ? Math.max(...kinds.map((_, b) => (v >> (2 * b)) & 3)) : (v >> shift) & 3] ?? 0);
    const img = new ImageData(cols, rows);
    for (let i = 0; i < this.n; i++) {
      const a = alpha[this.planes[i]];
      if (!a || (outside && this.planes[4 * this.n + i] !== permit)) continue;
      img.data.set(RGB, 4 * i);
      img.data[4 * i + 3] = a;
    }
    return img;
  }
}
