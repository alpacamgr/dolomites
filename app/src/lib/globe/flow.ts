/**
 * Where the ground of every map lies one map later (docs/04 section 1.4), on a coarse grid over the globe.
 * The globe's mesh has its vertices on this grid: between two maps each vertex travels from the first place to
 * the second, and every pixel knows which ground of either map it shows.
 *
 * globe/motion/flow.bin: gzip Int16; per step x, y, z planes of (place in the older map - grid point) * unit,
 * stored as second differences along each row.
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

  private constructor(private readonly raw: Int16Array, private readonly info: MotionIndex['flow']) {
    const [w, h] = info.size;
    this.texture = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType);
  }

  static async load(url: string, info: MotionIndex['flow']): Promise<Flow> {
    const raw = await fetchData(url, (r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    return new Flow(new Int16Array(raw), info);
  }

  /** Put the movement between map number `step` and the next older one into the texture. */
  show(step: number): void {
    if (step === this.step) return;
    this.step = step;
    const [w, h] = this.info.size;
    const out = this.texture.image.data as Float32Array;
    for (let c = 0, i = step * 3 * w * h; c < 3; c++) {
      const scale = SIGN[c] / this.info.unit;
      for (let y = 0; y < h; y++) {
        for (let x = 0, slope = 0, v = 0; x < w; x++) {
          slope += this.raw[i++];
          v += slope;
          out[(y * w + x) * 4 + AXIS[c]] = v * scale;
        }
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void { this.texture.dispose(); }
}
