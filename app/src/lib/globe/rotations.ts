/**
 * Plate rotations of the PALEOMAP model (docs/04 section 1.4), so that every piece of ground can be
 * put where it was at any moment, not only at the 5 Myr slices.
 *
 * globe/motion/rotations.bin: gzip; Int16 differences along time of the quaternion components
 * x, y, z, w (component by component, plate by plate), 32767 = 1, one value per full Myr.
 */
const X = 0, Y = 1, Z = 2, W = 3;

async function gunzip(resp: Response): Promise<ArrayBuffer> {
  if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status} ${resp.url}`);
  return new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export class Rotations {
  /** [plate * steps + ma] * 4: rotation from today to that age, in the globe's axes */
  private readonly q: Float32Array;
  private readonly steps: number;
  private readonly now = new Float32Array(4);

  private constructor(raw: Int16Array, readonly plateIds: number[]) {
    const n = plateIds.length;
    const steps = (this.steps = raw.length / 4 / n);
    this.q = new Float32Array(n * steps * 4);
    // pygplates has x to 0 E, y to 90 E and z to the pole; the globe has x to 0 E, y to the pole and z to 90 W (geo.ts)
    const target = [X, Z, Y, W];
    const sign = [1, -1, 1, 1];
    for (let c = 0; c < 4; c++) {
      for (let p = 0; p < n; p++) {
        let v = 0;
        for (let t = 0; t < steps; t++) {
          v += raw[(c * n + p) * steps + t];
          this.q[(p * steps + t) * 4 + target[c]] = (sign[c] * v) / 32767;
        }
      }
    }
  }

  static async load(url: string, plateIds: number[]): Promise<Rotations> {
    return new Rotations(new Int16Array(await gunzip(await fetch(url))), plateIds);
  }

  /** Rotation of a plate (index in plateIds) from today to `ma`, into `out`. */
  at(plate: number, ma: number, out: Float32Array): void {
    const t = Math.min(this.steps - 1, Math.max(0, ma));
    const t0 = Math.min(this.steps - 2, Math.floor(t));
    const f = t - t0;
    const o = (plate * this.steps + t0) * 4;
    let len = 0;
    for (let i = 0; i < 4; i++) {
      out[i] = this.q[o + i] * (1 - f) + this.q[o + 4 + i] * f;
      len += out[i] * out[i];
    }
    len = 1 / Math.sqrt(len);
    for (let i = 0; i < 4; i++) out[i] *= len;
  }

  /**
   * Rotations of all plates from `ma` back onto the slice at `sliceMa`, written to `out` as one row of
   * RGBA texels; texel 0 is "no plate" and stays where it is.
   */
  toSlice(ma: number, sliceMa: number, out: Float32Array, row: number, width: number): void {
    const now = this.now;
    let o = row * width * 4;
    out[o] = out[o + 1] = out[o + 2] = 0; out[o + 3] = 1;
    for (let p = 0; p < this.plateIds.length; p++) {
      this.at(p, ma, now);
      const s = (p * this.steps + sliceMa) * 4;
      const ax = this.q[s], ay = this.q[s + 1], az = this.q[s + 2], aw = this.q[s + 3];
      const bx = -now[X], by = -now[Y], bz = -now[Z], bw = now[W];
      o += 4;
      out[o] = aw * bx + ax * bw + ay * bz - az * by;
      out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
      out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
      out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
    }
  }
}

/** v rotated by the unit quaternion q, in place. */
export function rotate(q: Float32Array, v: { x: number; y: number; z: number }): void {
  const tx = 2 * (q[Y] * v.z - q[Z] * v.y);
  const ty = 2 * (q[Z] * v.x - q[X] * v.z);
  const tz = 2 * (q[X] * v.y - q[Y] * v.x);
  const x = v.x + q[W] * tx + q[Y] * tz - q[Z] * ty;
  const y = v.y + q[W] * ty + q[Z] * tx - q[X] * tz;
  v.z += q[W] * tz + q[X] * ty - q[Y] * tx;
  v.x = x;
  v.y = y;
}
