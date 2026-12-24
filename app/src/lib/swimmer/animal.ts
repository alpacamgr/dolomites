/**
 * The animal, in metres. One spine carries the body, the flippers and the bones, so that the bones lie where the body lay.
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
import { random, type Rest } from '../hollow/shape';

/** Length. The museum in Ortisei says about 5 m, the press text of the Naturmuseum 6 to 10 m. */
export const LENGTH = 5;
/** Half the size and the middle of the ground that the maps of bones and body cover, m. */
export const MAP = { x: 2.7, y: 1.35, midX: 0.38, midY: -0.2 };
/** Where the skull ends and the hips are, along the body. */
const NECK = 0.122;
const HIPS = 0.47;

/** Along the body, snout at u = 0. */
const spineX = (u: number) => LENGTH * (0.42 - u);
/** The bend of the tail, and with it the curve in which the animal comes to rest, m. The same lines as in shared.ts. */
const kink = (u: number) => -0.05 * Math.log(1 + Math.exp((u - 0.775) / 0.022));
const restLine = (u: number) => 0.30 * Math.sin((u - 0.02) * 4.1) - 0.1 + kink(u);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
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

/** What a bone belongs to, for a map of only some of them: the number along the backbone from the head, or -1. */
export interface BoneOf { kind: 'vertebra' | 'spine' | 'rib' | 'flipper' | 'girdle'; n: number }

/** All the bones without the skull (skullFragment in shared.ts), lying flat, z up. `only` leaves the others out. */
export async function boneGeometry(rest: Rest, only: (b: BoneOf) => boolean = () => true): Promise<THREE.BufferGeometry> {
  const r = random(7);
  const [position, index]: number[][] = [[], []];
  /** an egg: middle, half sizes, turn; `waist` narrows the middle like a reel */
  const blob = ([x, y, z]: number[], [a, b, c]: number[], turn: number, waist = 0, square = 1) => {
    const [n, m] = [14, 7];
    const [co, si, first] = [Math.cos(turn), Math.sin(turn), position.length / 3];
    const soft = (q: number) => Math.sign(q) * Math.abs(q) ** square;
    for (let i = 0; i <= m; i++) {
      for (let j = 0; j <= n; j++) {
        const [th, ph] = [((i / m) * Math.PI) / 2, (j / n) * Math.PI * 2];
        const ex = Math.sin(th) * soft(Math.cos(ph));
        const w = 1 - waist * (1 - ex * ex);
        const [px, py] = [ex * a, Math.sin(th) * soft(Math.sin(ph)) * w * b];
        position.push(x + px * co - py * si, y + px * si + py * co, z + Math.cos(th) ** square * w * c);
        const k = first + i * (n + 1) + j;
        if (i < m && j < n) index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
      }
    }
  };
  /** a bent rod through points [x, y, z, radius] */
  const rod = (points: number[][]) => {
    const n = 10;
    const first = position.length / 3;
    for (const [i, p] of points.entries()) {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      for (let j = 0; j <= n; j++) {
        const t = (j / n) * Math.PI;
        position.push(p[0] - ((b[1] - a[1]) / l) * Math.cos(t) * p[3], p[1] + ((b[0] - a[0]) / l) * Math.cos(t) * p[3], p[2] + Math.sin(t) * p[3]);
        const k = first + i * (n + 1) + j;
        if (i < points.length - 1 && j < n) index.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
      }
    }
  };
  const steps = (n: number, f: (t: number) => number[]) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

  // the backbone with its spines, the arches under the tail and the ribs of both sides, fallen on each other
  let u = NECK;
  for (let n = 0; u < 0.993; n++) {
    const tail = clamp01((u - HIPS) / (1 - HIPS));
    const big = u < HIPS ? 0.024 + 0.011 * clamp01((u - NECK) / 0.12) : 0.035 * (1 - tail) ** 0.75 + 0.003;
    const [here, step] = [u, u < HIPS ? (HIPS - NECK) / 61 : 0.0066 * (1 - tail) ** 0.8 + 0.0008];
    const [x, y, a] = lie(here, (r() - 0.5) * 0.007);
    const [turn, tall, back] = [a + (r() - 0.5) * 0.1, 0.94 + 0.12 * r(), r()];
    if (only({ kind: 'vertebra', n })) blob([x, y, 0.046], [step * LENGTH * 0.47, big, big * 0.95], turn, 0.12, 0.55);
    if (here < 0.95 && only({ kind: 'spine', n })) {
      const h = here < HIPS ? 0.052 + 0.035 * Math.sin(clamp01((here - NECK) / 0.2) * 1.57) : (0.087 - 0.05 * clamp01(tail / 0.5)) * (1 - tail) ** 0.4;
      const fat = 0.0068 * (big / 0.035) ** 0.6;
      rod(steps(4, (f) => [...lie(here + 0.006 * f, big * 0.8 + h * tall * f).slice(0, 2), 0.036 - 0.010 * f, fat * (1 + 0.35 * f)]));
      if (here > HIPS + 0.02) rod(steps(3, (f) => [...lie(here + 0.009 * f, -big * 0.8 - h * 0.62 * f).slice(0, 2), 0.032, fat * 0.8]));
    }
    if (here > NECK + 0.012 && here < HIPS) {
      for (const side of [0, 1]) {
        const w = Math.sin(clamp01((here - NECK) / 0.15) * 1.57) * clamp01((HIPS + 0.03 - here) / 0.14) ** 0.7;
        const long = (0.05 + 0.235 * w) * (0.94 + 0.1 * r());
        const lean = 0.012 + 0.036 * w + (r() - 0.5) * 0.007 + side * 0.017 + (r() > 0.93 ? 0.014 : 0);
        if (!only({ kind: 'rib', n })) continue;
        rod(steps(11, (f) => [...lie(here + lean * Math.sin(f * 1.7), -big * 0.4 - long * (f - 0.12 * f * f)).slice(0, 2),
          0.022 + (side ? 0.056 : 0.006) * Math.sin(f * 3) * w + (1 - f) * 0.02, (side ? 0.0068 : 0.0056) * (1 - 0.45 * f) * (0.75 + 0.25 * w) + 0.0014]));
      }
    }
    u += step * (0.985 + 0.03 * back);
    if (n % 12 === 0) await rest();
  }

  // flippers: one short bone, two bones, then rows of round ones
  const flipper = (at: number, v: number, dir: number, long: number, size: number, fingers: number) => {
    const [ox, oy] = lie(at, v);
    const [c, d] = [Math.cos(dir), Math.sin(dir)];
    const put = (x: number, y: number, z: number) => [ox + c * x - d * y, oy + d * x + c * y, z];
    blob(put(0.05 * size, 0, 0.034), [0.058 * size, 0.050 * size, 0.022 * size], dir, 0.34, 0.75);
    blob(put(0.142 * size, 0.034 * size, 0.034), [0.031 * size, 0.029 * size, 0.017 * size], dir + 0.1, 0.2, 0.75);
    blob(put(0.140 * size, -0.032 * size, 0.034), [0.029 * size, 0.027 * size, 0.016 * size], dir - 0.12, 0.2, 0.75);
    for (let x = 0.198 * size; x < long;) {
      const f = (x - 0.19 * size) / (long - 0.19 * size);
      const s = 0.0215 * size * (1 - 0.62 * f);
      const rows = Math.max(2, fingers - (f < 0.6 ? 0 : f < 0.82 ? 1 : 2));
      for (let q = 0; q < rows; q++) {
        const o = q - (rows - 1) / 2;
        blob(put(x + (r() - 0.5) * 0.006 - Math.abs(o) * 0.011 * size, o * s * 1.9 - f * f * 0.09 * size + (r() - 0.5) * 0.005, 0.032), [s * (0.84 + 0.14 * r()), s * (0.74 + 0.14 * r()), s * 0.5], dir + (r() - 0.5) * 0.5, 0.1, 0.82);
      }
      x += s * 2.0;
    }
  };
  if (only({ kind: 'flipper', n: -1 })) {
    flipper(0.198, -0.13, -1.0, 0.62, 1.1, 5);
    await rest();
    flipper(0.212, -0.06, -0.46, 0.6, 1.05, 5);
    await rest();
    flipper(HIPS, -0.06, -0.92, 0.43, 0.8, 4);
    flipper(HIPS + 0.008, -0.03, -0.48, 0.41, 0.76, 4);
  }
  if (only({ kind: 'girdle', n: -1 })) {
    for (const [at, v, sizes, turn, waist] of [[0.186, -0.09, [0.030, 0.080, 0.014], 0.35, 0.3], [0.172, -0.155, [0.062, 0.026, 0.012], 0.5, 0.25], [HIPS, -0.055, [0.017, 0.05, 0.02], -0.4, 0.3]] as [number, number, number[], number, number][]) {
      const [x, y, a] = lie(at, v);
      blob([x, y, 0.034], sizes, a + turn, waist, 0.75);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}
