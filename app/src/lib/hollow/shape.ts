/**
 * The shape of the hollow and where its crystals sit. Computed, always the same.
 *
 * Invented: this hollow, its size and the place of every crystal. After sources: the forms of the crystals, and the
 * order in which they grow, as Himmelbauer (1910, pp. 90-95) read it from pieces from the Seiser Alm: a green lining
 * under the zeolites (Saltaria), then analcime, natrolite at about the same time or a little later, apophyllite last,
 * its plates partly grown into the analcime (Ratzes, Cipit, Frombach).
 */
import * as THREE from 'three';

/** Gives the page its turn when a piece of work gets long. */
export type Rest = () => Promise<void>;

/** Edge of the opening, cm. The same line as lipRadius() in shaders.ts. */
export const lipRadius = (a: number) => 3.3 * (1 + 0.13 * Math.cos(2 * a - 0.5) + 0.07 * Math.sin(3 * a + 2) + 0.045 * Math.sin(5 * a + 1) + 0.02 * Math.sin(11 * a));
/** The camera looks at this point at the back of the hollow. */
export const TARGET = new THREE.Vector3(0, 0, -2.7);

/** The bubble: an ellipsoid whose middle lies below the face of the rock. */
const CENTRE = 1.15;
const DEPTH = 2;
const WIDER = 1 / Math.sqrt(1 - (CENTRE / DEPTH) ** 2);
const LIP_ANGLE = Math.acos(-CENTRE / DEPTH);

export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth bumps, -1 to 1, a sum of a few waves in different directions. */
const WAVES = (() => {
  const r = random(5);
  return Array.from({ length: 22 }, (_, i) => {
    const d = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(1.1 * 1.17 ** i);
    return [d.x, d.y, d.z, r() * 6.28, 0.32 / 1.12 ** i];
  });
})();
const bumps = (x: number, y: number, z: number) => WAVES.reduce((sum, [a, b, c, p, h]) => sum + h * Math.sin(a * x + b * y + c * z + p), 0);

/** A place on the wall: `a` round the axis, `t` from 0 at the back to 1 at the edge of the opening. */
export function wall(a: number, t: number, point: THREE.Vector3, normal?: THREE.Vector3) {
  const o = LIP_ANGLE * t;
  const r = lipRadius(a) * WIDER;
  const [sin, cos] = [Math.sin(o), Math.cos(o)];
  const n = (normal ?? new THREE.Vector3()).set(-Math.cos(a) * sin / r, -Math.sin(a) * sin / r, cos / DEPTH).normalize();
  point.set(Math.cos(a) * sin * r, Math.sin(a) * sin * r, -CENTRE - DEPTH * cos);
  return point.addScaledVector(n, 0.2 * bumps(point.x, point.y, point.z));
}

/** Wall and face of the rock as one skin. Outside, the rings grow with the distance, up to a hundred kilometres. */
export async function rockGeometry(around: number, inner: number, outer: number, rest: Rest): Promise<THREE.BufferGeometry> {
  const rows = inner + outer + 1;
  const position = new Float32Array(rows * around * 3);
  const inside = new Float32Array(rows * around);
  const index: number[] = [];
  const normal = new Float32Array(position.length);
  const [p, ...corner] = Array.from({ length: 4 }, () => new THREE.Vector3());
  /** like three's computeVertexNormals, which takes too long at once */
  const face = (...abc: number[]) => {
    index.push(...abc);
    abc.forEach((v, i) => corner[i].fromArray(position, v * 3));
    corner[2].sub(corner[1]).cross(corner[0].sub(corner[1]));
    for (const v of abc) for (let i = 0; i < 3; i++) normal[v * 3 + i] += corner[2].getComponent(i);
  };
  for (let i = 0; i < rows; i++) {
    await rest();
    for (let k = 0; k < around; k++) {
      const a = (k / around) * 2 * Math.PI;
      const at = i * around + k;
      if (i <= inner) {
        // finer towards the edge
        const t = i / inner;
        wall(a, t, p);
        inside[at] = 1 - THREE.MathUtils.smoothstep(t, 0.93, 1);
      } else {
        const u = (i - inner) / outer;
        const r = lipRadius(a) * (1 + 0.05 * u + (Math.exp(15.2 * u ** 1.5) - 1) * 0.35);
        p.set(Math.cos(a) * r, Math.sin(a) * r, 0);
        // bumps only as far as the rings are close enough to draw them
        const near = Math.exp(-((r / 9) ** 2));
        p.z = 0.2 * near * bumps(p.x, p.y, 0) + 0.12 * (1 / (1 + (r / 30) ** 2)) * (1 - Math.exp(-(r / lipRadius(a) - 1) * 9));
      }
      position.set([p.x, p.y, p.z], at * 3);
    }
    for (let k = 0; i > 0 && k < around; k++) {
      const [a, c] = [i * around + k, i * around + ((k + 1) % around)];
      face(a - around, a, c - around);
      face(a, c, c - around);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('inside', new THREE.BufferAttribute(inside, 1));
  g.setIndex(index);
  await rest();
  g.normalizeNormals();
  return g;
}

/** A body with flat faces, from its planes (unit normal and distance). */
async function polyhedron(planes: [THREE.Vector3, number][], rest: Rest): Promise<THREE.BufferGeometry> {
  const position: number[] = [];
  const normal: number[] = [];
  const m = new THREE.Matrix3();
  for (const [i, [n, d]] of planes.entries()) {
    await rest();
    const corners: THREE.Vector3[] = [];
    planes.forEach(([n2, d2], j) => planes.forEach(([n3, d3], k) => {
      if (j >= k || j === i || k === i) return;
      m.set(n.x, n.y, n.z, n2.x, n2.y, n2.z, n3.x, n3.y, n3.z);
      if (Math.abs(m.determinant()) < 1e-6) return;
      const v = new THREE.Vector3(d, d2, d3).applyMatrix3(m.invert());
      if (planes.some(([q, e]) => q.dot(v) > e + 1e-6) || corners.some((c) => c.distanceTo(v) < 1e-5)) return;
      corners.push(v);
    }));
    if (corners.length < 3) continue;
    const middle = corners.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(corners.length);
    const x = corners[0].clone().sub(middle).normalize();
    const y = n.clone().cross(x);
    const angle = (v: THREE.Vector3) => { const q = v.clone().sub(middle); return Math.atan2(q.dot(y), q.dot(x)); };
    corners.sort((v, w) => angle(v) - angle(w));
    for (let k = 1; k < corners.length - 1; k++) {
      for (const v of [corners[0], corners[k], corners[k + 1]]) { position.push(v.x, v.y, v.z); normal.push(n.x, n.y, n.z); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
const signs = [-1, 1];
const all = (x: number, y: number, z: number, d: number): [THREE.Vector3, number][] => signs.flatMap((a) => signs.flatMap((b) => signs.map((c): [THREE.Vector3, number] => [new THREE.Vector3(a * x, b * y, c * z).normalize(), d])));

/** Analcime: the 24 faces {211}, corners at a radius of about 1. `faces`: distance of each pair of opposite faces, in the order of the shader. */
export const analcimeBody = (faces: number[], rest: Rest) => polyhedron(faces.flatMap((d, i) => {
  const [y, z] = [i & 1 ? -1 : 1, i & 2 ? -1 : 1];
  const n = i < 4 ? new THREE.Vector3(2, y, z) : i < 8 ? new THREE.Vector3(1, 2 * y, z) : new THREE.Vector3(1, y, 2 * z);
  n.normalize();
  return [[n, d], [n.clone().negate(), d]] as [THREE.Vector3, number][];
}), rest);
/** Some analcimes that grew unevenly: the angles stay, the faces differ in size. */
export const analcimeFaces = (() => {
  const r = random(41);
  return Array.from({ length: 5 }, () => Array.from({ length: 12 }, () => 0.8165 * (0.84 + 0.24 * r())));
})();

/** share of the corner that the pyramid leaves of an apophyllite plate */
export const CUT = 0.93;
/** Apophyllite: a square prism with a flat base, its corners cut by a pyramid that stands at 45 degrees to it. */
export const apophylliteBody = (flatness: number, rest: Rest) => polyhedron([
  ...signs.flatMap((s): [THREE.Vector3, number][] => [[new THREE.Vector3(s, 0, 0), 1], [new THREE.Vector3(0, s, 0), 1], [new THREE.Vector3(0, 0, s), flatness]]),
  ...all(0.5, 0.5, Math.SQRT1_2, CUT + Math.SQRT1_2 * flatness),
], rest);

/** Natrolite: a square needle with a flat four-sided point. z runs from 0 to 1, the point starts at 0.999. */
export function needleBody(): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const at = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  at.forEach(([x, y], i) => {
    const [u, v] = at[(i + 1) % 4];
    const n = [(x + u) / 2, (y + v) / 2];
    const quad = [[x, y, 0], [u, v, 0], [u, v, 0.99], [x, y, 0], [u, v, 0.99], [x, y, 0.99]];
    position.push(...quad.flat(), x, y, 0.99, u, v, 0.99, 0, 0, 1);
    for (let k = 0; k < 6; k++) normal.push(n[0], n[1], 0);
    for (let k = 0; k < 3; k++) normal.push(n[0] * 0.6, n[1] * 0.6, 0.8);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

// ---------------------------------------------------------------------------------- places

/** Start and length of growth, as shares of the reader's way through the hollow. */
type Span = [from: number, length: number];
export interface Body { root: THREE.Vector3; out: THREE.Vector3; spin: THREE.Quaternion; size: number; lift: number; span: Span; seed: number; near?: number[] }
export interface Needle { root: THREE.Vector3; way: THREE.Vector3; length: number; width: number; span: Span; seed: number }

/** Wall under the point (x, y) of the picture. */
function under(x: number, y: number) {
  const a = Math.atan2(y, x);
  const goal = Math.hypot(x, y);
  const [point, out] = [new THREE.Vector3(), new THREE.Vector3()];
  let [lo, hi] = [0, Math.PI / 2 / LIP_ANGLE];
  for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; wall(a, mid, point, out); if (Math.hypot(point.x, point.y) < goal) lo = mid; else hi = mid; }
  return { point, out };
}

/** The crystals that make the picture, placed by hand: x, y, radius, start of growth. */
const LARGE: [number, number, number, number][] = [
  [0.35, -0.35, 0.78, 0.2], [-0.8, 0.12, 0.56, 0.24], [1.4, 0.42, 0.52, 0.3], [-0.35, -1.25, 0.46, 0.27], [0.5, 0.85, 0.4, 0.33], [-1.6, -0.7, 0.5, 0.31],
  [1.55, -0.85, 0.42, 0.36], [-1.3, 1.2, 0.4, 0.35], [2.5, 1.2, 0.5, 0.28], [-2.6, 0.5, 0.52, 0.26], [0.7, -1.6, 0.34, 0.38], [-0.3, 1.75, 0.38, 0.34],
  [2.6, -0.4, 0.42, 0.33], [-2.2, -1.75, 0.45, 0.3], [1.35, 1.8, 0.36, 0.37],
];
const SPRAYS: [x: number, y: number, length: number, from: number, needles: number][] = [
  [-0.32, 0.72, 0.85, 0.5, 150], [1.12, 0.32, 0.7, 0.53, 110], [-1.15, -0.72, 0.8, 0.51, 130], [1.35, -1.25, 0.62, 0.56, 90], [-2.1, 0.95, 0.7, 0.54, 90],
  [0.25, -1.9, 0.6, 0.57, 80], [2.2, 0.55, 0.6, 0.55, 80], [-1.75, 0.25, 0.45, 0.58, 60], [0.9, 1.65, 0.6, 0.53, 80], [-2.6, -0.7, 0.6, 0.56, 70],
];
const PLATES: [x: number, y: number, size: number, from: number, flat: number][] = [
  [1.28, -0.38, 0.42, 0.66, 1], [-0.38, -0.55, 0.5, 0.64, 0], [0.95, 0.78, 0.36, 0.69, 0], [-0.75, 0.95, 0.4, 0.67, 1], [-1.5, -1.3, 0.34, 0.7, 0], [2.05, 0.1, 0.38, 0.68, 1],
  [0.3, -1.45, 0.3, 0.72, 0], [-2.2, 0.15, 0.36, 0.69, 1], [1.75, 1.35, 0.4, 0.66, 0], [0.05, 1.35, 0.27, 0.73, 1], [-0.05, 0.42, 0.24, 0.74, 0], [2.2, -1.4, 0.36, 0.67, 0], [-1.9, 1.7, 0.36, 0.68, 1],
];

export async function crystals(light: boolean, rest: Rest) {
  const r = random(23);
  const turned = () => new THREE.Quaternion(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize();
  const around = (n: THREE.Vector3, spread: number) => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(2 * spread).add(n).normalize();

  const analcime: Body[] = LARGE.map(([x, y, size, from]) => {
    const { point, out } = under(x, y);
    return { root: point, out, spin: turned(), size: 1.18 * size, lift: size * 0.1, span: [from, 0.5], seed: r() };
  });
  // a crust of smaller ones, thick at the bottom of the hollow and open towards the edge, where the lining shows
  const most = light ? 400 : 860;
  for (let tries = 0; analcime.length < most && tries < 9000; tries++) {
    if (tries % 20 === 0) await rest();
    const [point, out] = [new THREE.Vector3(), new THREE.Vector3()];
    const t = Math.sqrt(r()) * 0.93;
    wall(r() * 2 * Math.PI, t, point, out);
    const gap = 0.4 * bumps(point.x * 0.8 + 4, point.y * 0.8, point.z) + (t - 0.55) * 1.2;
    if (r() < THREE.MathUtils.smoothstep(gap, 0.12, 0.6)) continue;
    // large at the bottom, a fine crust towards the edge
    const size = (0.11 + 0.42 * r() ** 1.5) * (1 - 0.5 * THREE.MathUtils.smoothstep(t, 0.3, 0.8));
    if (analcime.some((c) => c.root.distanceTo(point) < 0.4 * (c.size + size))) continue;
    analcime.push({ root: point, out, spin: turned(), size, lift: size * (-0.25 + 0.4 * r()), span: [0.26 + 0.34 * r(), 0.3], seed: r() });
  }
  // the smallest fill the corners between the large ones
  const feet = analcime.slice();
  for (let i = 0; i < (light ? 420 : 1500); i++) {
    if (i % 60 === 0) await rest();
    const by = feet[Math.floor(r() ** 1.5 * feet.length)];
    const o = r() * 2 * Math.PI, far = by.size * (0.8 + 0.5 * r());
    const { point, out } = under(by.root.x + Math.cos(o) * far, by.root.y + Math.sin(o) * far);
    if (Math.hypot(point.x, point.y) > 0.97 * lipRadius(Math.atan2(point.y, point.x))) continue;
    const size = 0.045 + 0.075 * r() ** 2;
    analcime.push({ root: point, out, spin: turned(), size, lift: 0, span: [by.span[0] + 0.08 + 0.2 * r(), 0.25], seed: r() });
  }
  // the two neighbours that take most light away from each: middle and radius
  const middles = analcime.map((c) => c.root.clone().addScaledVector(c.out, c.lift));
  for (const [i, c] of analcime.entries()) {
    if (i % 60 === 0) await rest();
    let [a, b, most, second] = [i, i, 0, 0];
    for (let j = 0; j < analcime.length; j++) {
      if (j === i) continue;
      const w = analcime[j].size ** 2 / middles[j].distanceToSquared(middles[i]);
      if (w > most) { [b, second] = [a, most]; [a, most] = [j, w]; } else if (w > second) [b, second] = [j, w];
    }
    c.near = [a, b].flatMap((j) => [...middles[j].toArray(), j === i ? 0 : analcime[j].size]);
  }
  // nearest to the reader first: what is hidden behind them is then not computed
  analcime.sort((a, b) => b.root.z - a.root.z);

  await rest();
  const natrolite: Needle[] = SPRAYS.flatMap(([x, y, length, from, needles]) => {
    const { point, out } = under(x, y);
    const root = point.addScaledVector(out, 0.03);
    // a bunch stands on the analcime, not in it: on the face that this has when the needles start
    for (const c of analcime) {
      const t = Math.min(1, (from + 0.1 - c.span[0]) / c.span[1]);
      const middle = c.root.clone().addScaledVector(c.out, c.lift);
      const inside = 0.86 * c.size * t * (2 - t) - root.distanceTo(middle);
      if (t > 0 && inside > 0) root.addScaledVector(root.clone().sub(middle).addScaledVector(out, 0.5 * c.size).normalize(), inside);
    }
    return Array.from({ length: Math.round(needles * (light ? 1.4 : 4)) }, (): Needle => {
      const way = around(out, 0.98);
      if (way.dot(out) < 0.12) way.addScaledVector(out, 0.5).normalize();
      return { root: root.clone().addScaledVector(way, 0.02), way, length: length * (0.55 + 0.45 * r()) * (0.75 + 0.25 * way.dot(out)), width: (light ? 0.0042 : 0.0028) * (0.8 + 0.7 * r()), span: [from + 0.06 * r(), 0.32], seed: r() };
    });
  });

  await rest();
  const plates: (Body & { flat: number })[] = PLATES.flatMap(([x, y, radius, from, flat]) => {
    const { point, out } = under(x, y);
    const size = 0.92 * radius;
    // they stand askew, half on an edge, two or three nearly parallel
    const side = around(out, 0.4).cross(around(new THREE.Vector3(0, 0, 1), 1)).normalize().addScaledVector(out, 0.35 + 0.75 * r()).normalize();
    const spin = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), side).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), r() * 1.57));
    return Array.from({ length: 2 }, (_, i) => {
      const own = size * (1 - 0.24 * i);
      const root = point.clone().addScaledVector(side, i * size * (0.26 + 0.1 * r()));
      const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), i ? 0.22 : 0);
      return { root, out, spin: lean.multiply(spin), size: own, lift: own * 0.45, span: [from + 0.03 * i, 0.27] as Span, seed: r(), flat };
    });
  });
  return { analcime, natrolite, plates };
}
