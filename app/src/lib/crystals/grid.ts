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
    if (planes.length !== 6 * this.n || rock.length < this.n) throw new Error(`crystal grid: ${planes.length} and ${rock.length} bytes for ${this.n} cells`);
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
    const [, reasons, bare, origin, law] = [0, 1, 2, 3, 4].map((p) => this.planes[p * this.n + i]);
    const unit = (u: number) => (u ? this.units[u - 1] : null);
    return {
      unit: unit(this.rock[i]), bare, origin: unit(origin), law: this.info.laws[law],
      kinds: Object.fromEntries(this.info.kinds.map((k, b) => [k, this.level(b, i)])),
      has: (r) => ((reasons >> this.info.reasons.indexOf(r)) & 1) === 1,
    };
  }

  /** Class of the kind with number `b` in one cell: four kinds share the first plane, the fifth starts the last one. */
  private level(b: number, i: number): number {
    return (this.planes[(b < 4 ? 0 : 5) * this.n + i] >> (2 * (b % 4))) & 3;
  }

  /**
   * Good ground opaque, possible ground faint, everything else clear. `all` shows only the ground of the places on the list,
   * so every coloured patch of the overview has a number.
   */
  draw(kind: string, outside: boolean): ImageData {
    const { cols, rows, kinds, laws } = this.info;
    const own = kinds.indexOf(kind), permit = laws.indexOf('permit'), more = 5 * this.n;
    // the best class of the first four kinds, worked out once for each of the 256 values of the plane
    const best = Uint8Array.from({ length: 256 }, (_, v) => Math.max(v & 3, (v >> 2) & 3, (v >> 4) & 3, v >> 6));
    const img = new ImageData(cols, rows);
    for (let i = 0; i < this.n; i++) {
      const a = ALPHA[kind !== 'all' ? this.level(own, i) : this.planes[more + i] & 4 ? Math.max(best[this.planes[i]], this.level(4, i)) : 0];
      if (!a || (outside && this.planes[4 * this.n + i] !== permit)) continue;
      img.data.set(RGB, 4 * i);
      img.data[4 * i + 3] = a;
    }
    return img;
  }
}
