/**
 * The animal, in metres. One spine carries the body, the flippers and the bones (bones.ts), so that the bones lie where the
 * body lay.
 *
 * Invented: this body, its pose and nearly all of its bones. Only part of a skeleton was found (find.ts shows that part)
 * and its genus is open (https://geo.museumgherdeina.it/en/obj/ge0007).
 * After relatives of the same time: Besanosaurus from Besano, 5.07 m, with a skull of a third of the length before the
 * hips, 61 vertebrae there and at least 138 in the tail, which is more than half of the animal and bends down by about 30
 * degrees near its vertebra 56 to 60, hind flippers of 70 % of the front ones, five and four rows of round finger bones, and
 * vertebrae at most half as long as high (https://pmc.ncbi.nlm.nih.gov/articles/PMC8106916 for the skull,
 * https://en.wikipedia.org/wiki/Besanosaurus for the rest); Cymbospondylus, slender, with a small long-snouted head, and
 * no fluke like later ones (https://en.wikipedia.org/wiki/Cymbospondylus). No back fin and hardly a tail fin are drawn.
 */
import * as THREE from 'three';
import type { Rest } from '../hollow/shape';

/** Length. The museum in Ortisei says about 5 m, the press text of the Naturmuseum 6 to 10 m. */
export const LENGTH = 5;
/** Half the size and the middle of the ground that the maps of bones and body cover, m. */
export const MAP = { x: 3.2, y: 1.6, midX: 0.38, midY: -0.2 };
/** Where the skull ends and the hips are, along the body. */
export const NECK = 0.122;
export const HIPS = 0.47;

/** Along the body, snout at u = 0. */
const spineX = (u: number) => LENGTH * (0.42 - u);
/** The bend of the tail, and with it the curve in which the animal comes to rest, m. The same lines as in shared.ts. */
const kink = (u: number) => -0.05 * Math.log(1 + Math.exp((u - 0.775) / 0.022));
const restLine = (u: number) => 0.30 * Math.sin((u - 0.02) * 4.1) - 0.1 + kink(u);

/** A smooth curve through points [u, value]. */
const through = (points: [number, number][]) => (u: number) => {
  let i = 0;
  while (i < points.length - 2 && u > points[i + 1][0]) i++;
  const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
  const h = x1 - x0;
  const t = Math.min(1, Math.max(0, (u - x0) / h));
  const slope = (j: number) => {
    const [a, b] = [points[Math.max(0, j - 1)], points[Math.min(points.length - 1, j + 1)]];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  return y0 * (2 * t ** 3 - 3 * t * t + 1) + slope(i) * h * (t ** 3 - 2 * t * t + t) + y1 * (3 * t * t - 2 * t ** 3) + slope(i + 1) * h * (t ** 3 - t * t);
};
/** height above and below the spine, half the width */
const above = through([[0, 0.006], [0.015, 0.012], [0.06, 0.018], [0.085, 0.036], [0.105, 0.056], [0.125, 0.060], [0.15, 0.066], [0.20, 0.100], [0.27, 0.128], [0.35, 0.130], [0.43, 0.108], [0.50, 0.086], [0.60, 0.074], [0.70, 0.066], [0.76, 0.070], [0.81, 0.080], [0.87, 0.052], [0.94, 0.026], [0.985, 0.010], [1, 0.003]]);
const below = through([[0, 0.006], [0.015, 0.014], [0.06, 0.022], [0.085, 0.038], [0.105, 0.052], [0.125, 0.062], [0.15, 0.080], [0.20, 0.150], [0.27, 0.215], [0.35, 0.225], [0.43, 0.165], [0.50, 0.098], [0.60, 0.070], [0.70, 0.056], [0.76, 0.052], [0.81, 0.050], [0.87, 0.040], [0.94, 0.024], [0.985, 0.010], [1, 0.003]]);
const wide = through([[0, 0.006], [0.015, 0.014], [0.06, 0.022], [0.085, 0.040], [0.105, 0.064], [0.125, 0.068], [0.15, 0.074], [0.20, 0.125], [0.27, 0.172], [0.35, 0.178], [0.43, 0.132], [0.50, 0.080], [0.60, 0.050], [0.70, 0.034], [0.80, 0.020], [0.90, 0.011], [0.985, 0.005], [1, 0.002]]);

/** Flippers: root on the spine (u) and beside it (y, z), length, breadth, how far they are swept back. */
const FLIPPERS = [
  { u: 0.19, y: -0.09, z: 0.085, length: 0.66, breadth: 0.165, sweep: 0.55 },
  { u: HIPS, y: -0.06, z: 0.06, length: 0.46, breadth: 0.115, sweep: 0.75 },
];

interface Skin { p: THREE.Vector3; out: THREE.Vector3; own: [number, number, number] }
/** The body in a straight line, snout towards +x, back up. `own`: u, flipper (0 body, ±1 front, ±2 hind), way along the flipper. */
export async function bodyGeometry(light: boolean, rest: Rest): Promise<THREE.BufferGeometry> {
  const [position, normal, own, index]: number[][] = [[], [], [], []];
  const sheet = async (fn: (s: number, t: number) => Skin, a: number, b: number) => {
    const first = position.length / 3;
    const e = 1e-3;
    for (let i = 0; i <= a; i++) {
      for (let j = 0; j <= b; j++) {
        const [s, t] = [i / a, j / b];
        const q = fn(s, t);
        const n = fn(Math.min(1, s + e), t).p.sub(fn(Math.max(0, s - e), t).p).cross(fn(s, t + e).p.sub(fn(s, t - e).p));
        if (n.lengthSq() < 1e-16) n.set(i < a / 2 ? 1 : -1, 0, 0);
        n.normalize();
        if (n.dot(q.out) < 0) n.negate();
        position.push(q.p.x, q.p.y, q.p.z);
        normal.push(n.x, n.y, n.z);
        own.push(...q.own);
        const k = first + i * (b + 1) + j;
        if (i < a && j < b) index.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1);
      }
      await rest();
    }
  };
  await sheet((s, t) => {
    // closer together at the head
    const u = s < 0.25 ? s * 0.56 : 0.14 + ((s - 0.25) / 0.75) * 0.86;
    const [c, si] = [Math.cos(t * 2 * Math.PI), Math.sin(t * 2 * Math.PI)];
    return {
      p: new THREE.Vector3(spineX(u), (si > 0 ? above(u) : below(u)) * si, wide(u) * Math.sign(c) * Math.abs(c) ** 0.92),
      out: new THREE.Vector3(0, si, c), own: [u, 0, 0],
    };
  }, light ? 110 : 170, light ? 24 : 36);
  for (const [k, f] of FLIPPERS.entries()) {
    for (const side of [1, -1]) {
      await sheet((s, t) => {
        const r = s ** 0.9;
        const [c, si] = [Math.cos(t * 2 * Math.PI), Math.sin(t * 2 * Math.PI)];
        // narrow at the root, widest past the wrist, a round tip swept back
        const chord = f.breadth * (0.34 + 0.66 * Math.sin((Math.min(1, r * 1.55) * Math.PI) / 2)) * Math.sqrt(Math.max(0, 1 - r ** 5));
        const thick = 0.034 * (1 - r * 0.85) * Math.min(1, chord / 0.05);
        return {
          p: new THREE.Vector3(spineX(f.u) - f.sweep * f.length * r * r * 0.62 - chord * 0.15 + c * chord * 0.5, f.y - r * f.length * 0.2 + si * thick * (1 - 0.35 * c), side * (f.z + r * f.length * 0.9)),
          out: new THREE.Vector3(0, si, 0.01), own: [f.u, side * (k + 1), r],
        };
      }, light ? 28 : 48, light ? 14 : 24);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('own', new THREE.Float32BufferAttribute(own, 3));
  g.setIndex(index);
  return g;
}

/**
 * A point of the resting animal seen from above, head to the left, back up: `u` along the spine, `v` away from it
 * towards the back; and the direction of the spine there.
 */
export function lie(u: number, v = 0): [number, number, number] {
  const e = 1e-3;
  const [dx, dy] = [LENGTH * 2 * e, restLine(u + e) - restLine(u - e)];
  const l = Math.hypot(dx, dy);
  return [-spineX(u) - (dy / l) * v, restLine(u) + (dx / l) * v, Math.atan2(dy, dx)];
}
