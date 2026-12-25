/**
 * Where the ground of every map lies one map later (docs/04 section 1.4), on a coarse grid over the globe.
 * The globe's mesh has its vertices on this grid: between two maps each vertex travels from the first place to
 * the second, and every pixel knows which ground of either map it shows.
 *
 * globe/motion/flow.bin: gzip; per step x, y, z planes of (place in the older map - grid point) * unit, each value
 * as the difference from its left neighbour minus the same difference in the row above, zigzag coded, all low
 * bytes first and then all high bytes.
 */
import * as THREE from 'three';
import { fetchData } from '../fetch-data';
import type { MotionIndex } from './slices';

// pygplates has x to 0 E, y to 90 E and z to the pole; the globe has x to 0 E, y to the pole and z to 90 W (geo.ts)
const AXIS = [0, 2, 1];
const SIGN = [1, -1, 1];

export class Flow {
  readonly texture: THREE.DataTexture;
  private step = -1;

  private constructor(private readonly raw: Uint8Array, private readonly info: MotionIndex['flow']) {
    const [w, h] = info.size;
    this.texture = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType);
  }

  static async load(url: string, info: MotionIndex['flow']): Promise<Flow> {
    const raw = await fetchData(url, async (r) => {
      // unpacked in one go this holds a slow phone for 40 ms
      const out: Uint8Array[] = [];
      let since = performance.now();
      for (const reader = r.body!.pipeThrough(new DecompressionStream('gzip')).getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) return new Blob(out as BlobPart[]).arrayBuffer();
        out.push(value);
        if (performance.now() - since < 6) continue;
        await new Promise((next) => setTimeout(next, 8));
        since = performance.now();
      }
    });
    return new Flow(new Uint8Array(raw), info);
  }

  /** Put the movement between map number `step` and the next older one into the texture. */
  show(step: number): void {
    if (step === this.step) return;
    this.step = step;
    const [w, h] = this.info.size;
    const out = this.texture.image.data as Float32Array;
    const high = this.raw.length / 2;
    const slope = new Int32Array(w);
    for (let c = 0, i = step * 3 * w * h; c < 3; c++) {
      const scale = SIGN[c] / this.info.unit;
      slope.fill(0);
      for (let y = 0; y < h; y++) {
        for (let x = 0, v = 0; x < w; x++, i++) {
          const z = this.raw[i] | (this.raw[high + i] << 8);
          slope[x] += z & 1 ? -((z + 1) >> 1) : z >> 1;
          v += slope[x];
          out[(y * w + x) * 4 + AXIS[c]] = v * scale;
        }
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void { this.texture.dispose(); }
}
