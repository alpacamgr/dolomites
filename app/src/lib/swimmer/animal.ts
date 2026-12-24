/**
 * The animal, in metres. One spine carries the body, the flippers and the bones, so that the bones lie where the body lay.
 *
 * Invented: this body, its pose and nearly all of its bones. Only part of a skeleton was found (find.ts shows that part).
 */
import * as THREE from 'three';
import { random, type Rest } from '../hollow/shape';

/** Length. The museum in Ortisei says about 5 m, the press text of the Naturmuseum 6 to 10 m. */
export const LENGTH = 5;
/** Half the size and the middle of the ground that the maps of bones and body cover, m. */
export const MAP = { x: 3.2, y: 1.6, midY: -0.15 };

/** Along the body, snout at u = 0. */
const spineX = (u: number) => LENGTH * (0.42 - u);
/** How the back is bent where the animal comes to rest, m. The same line as restLine() below. */
const restLine = (u: number) => 0.42 * Math.sin((u - 0.1) * 3.9) - 0.713 * (Math.max(u - 0.6, 0) / 0.4) ** 2.1 - 0.12;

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
const above = through([[0, 0.006], [0.02, 0.017], [0.1, 0.032], [0.135, 0.062], [0.165, 0.092], [0.2, 0.098], [0.24, 0.108], [0.3, 0.155], [0.38, 0.2], [0.46, 0.195], [0.56, 0.15], [0.66, 0.112], [0.78, 0.095], [0.87, 0.1], [0.93, 0.075], [0.985, 0.02], [1, 0.004]]);
const below = through([[0, 0.008], [0.02, 0.02], [0.1, 0.035], [0.15, 0.062], [0.2, 0.088], [0.24, 0.115], [0.3, 0.2], [0.38, 0.265], [0.46, 0.255], [0.56, 0.175], [0.66, 0.1], [0.78, 0.072], [0.87, 0.075], [0.93, 0.06], [0.985, 0.02], [1, 0.004]]);
const wide = through([[0, 0.008], [0.02, 0.021], [0.1, 0.036], [0.135, 0.062], [0.165, 0.095], [0.2, 0.104], [0.24, 0.112], [0.3, 0.17], [0.38, 0.225], [0.46, 0.215], [0.56, 0.15], [0.66, 0.092], [0.78, 0.05], [0.87, 0.03], [0.93, 0.02], [0.985, 0.008], [1, 0.002]]);

/** Flippers: root on the spine (u) and beside it (y, z), length, breadth, how far they are swept back. */
const FLIPPERS = [
  { u: 0.285, y: -0.1, z: 0.13, length: 0.86, breadth: 0.25, sweep: 0.62 },
  { u: 0.585, y: -0.09, z: 0.07, length: 0.55, breadth: 0.165, sweep: 0.8 },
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
    const u = s < 0.25 ? s * 0.8 : 0.2 + ((s - 0.25) / 0.75) * 0.8;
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
export function boneGeometry(only: (b: BoneOf) => boolean = () => true): THREE.BufferGeometry {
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
  let u = 0.212;
  for (let n = 0; n < 128 && u < 0.99; n++) {
    const big = u < 0.3 ? 0.026 + (u - 0.212) * 0.24 : u < 0.62 ? 0.047 : 0.047 * (1 - (u - 0.62) / 0.385) ** 0.8 + 0.002;
    const here = u;
    const [x, y, a] = lie(here, (r() - 0.5) * 0.008);
    const [turn, tall] = [a + (r() - 0.5) * 0.1, 0.94 + 0.12 * r()];
    if (only({ kind: 'vertebra', n })) blob([x, y, 0.046], [big * (u < 0.62 ? 0.53 : 0.5), big, big * 0.95], turn, 0.2, 0.55);
    if (u < 0.93 && only({ kind: 'spine', n })) {
      const h = (u < 0.6 ? 0.1 + 0.07 * Math.sin(Math.min(1, (u - 0.2) / 0.25) * 1.57) : 0.17 * (1 - (u - 0.6) / 0.42) ** 0.9) * tall;
      rod(steps(5, (f) => [...lie(here + (0.012 * f + 0.004 * f * f) * (here < 0.85 ? 1 : 0.6), big * 0.8 + h * f).slice(0, 2), 0.03 - 0.012 * f, (0.0125 + 0.006 * f) * (big / 0.04)]));
      if (u > 0.62 && u < 0.92) rod(steps(4, (f) => [...lie(here + 0.012 * f, -big * 0.8 - h * 0.55 * f).slice(0, 2), 0.025, 0.008 * (big / 0.04)]));
    }
    if (u > 0.225 && u < 0.61) {
      for (const side of [0, 1]) {
        const w = Math.sin(Math.min(1, (u - 0.2) / 0.15) * 1.57) * Math.min(1, ((0.64 - u) / 0.2) ** 0.8);
        const long = (0.16 + 0.5 * w) * (0.95 + 0.08 * r());
        const lean = 0.03 + 0.035 * w + (r() - 0.5) * 0.016 + side * 0.018 + (r() > 0.93 ? 0.03 : 0);
        if (!only({ kind: 'rib', n })) continue;
        rod(steps(12, (f) => [...lie(here + lean * Math.sin(f * 1.9) * (1 - 0.25 * f), -big * 0.4 - long * (f - 0.1 * f * f)).slice(0, 2),
          0.03 + (side ? 0.05 : 0.012) * Math.sin(f * 3) * w + (1 - f) * 0.02, (0.0125 * (1 - 0.55 * f) + 0.002) * (0.75 + 0.25 * w)]));
      }
    }
    u += (big * (u < 0.62 ? 1.12 : 1.02)) / LENGTH;
  }

  // flippers: one bone, two bones, then rows of round ones
  const flipper = (at: number, v: number, dir: number, long: number, size: number) => {
    const [ox, oy] = lie(at, v);
    const [c, d] = [Math.cos(dir), Math.sin(dir)];
    const put = (x: number, y: number, z: number) => [ox + c * x - d * y, oy + d * x + c * y, z];
    blob(put(0.09 * size, 0, 0.03), [0.1 * size, 0.055 * size, 0.035 * size], dir, 0.42);
    blob(put(0.235 * size, 0.036 * size, 0.028), [0.044 * size, 0.034 * size, 0.026 * size], dir + 0.1, 0.25);
    blob(put(0.232 * size, -0.038 * size, 0.028), [0.042 * size, 0.036 * size, 0.026 * size], dir - 0.12, 0.22);
    for (let x = 0.305 * size; x < long;) {
      const f = (x - 0.3 * size) / (long - 0.3 * size);
      const s = 0.031 * size * (1 - 0.66 * f);
      const rows = f < 0.62 ? 5 : f < 0.85 ? 4 : 3;
      for (let q = 0; q < rows; q++) {
        const o = q - (rows - 1) / 2;
        blob(put(x + (r() - 0.5) * 0.006 - Math.abs(o) * 0.014 * size, o * s * 1.78 - f * f * 0.1 * size + (r() - 0.5) * 0.005, 0.02), [s * 0.96, s * 0.88, s * 0.62], dir + (r() - 0.5) * 0.4, 0.1, 0.75);
      }
      x += s * 1.95;
    }
  };
  if (only({ kind: 'flipper', n: -1 })) {
    flipper(0.3, -0.2, -1.02, 0.86, 1.12);
    flipper(0.315, -0.08, -0.42, 0.82, 1.06);
    flipper(0.6, -0.12, -0.95, 0.55, 0.74);
    flipper(0.61, -0.05, -0.5, 0.5, 0.7);
  }
  if (only({ kind: 'girdle', n: -1 })) {
    for (const [at, v, sizes, turn, waist] of [[0.285, -0.13, [0.05, 0.15, 0.03], 0.35, 0.3], [0.262, -0.24, [0.1, 0.045, 0.022], 0.6, 0.25], [0.597, -0.09, [0.022, 0.085, 0.024], -0.4, 0.3]] as [number, number, number[], number, number][]) {
      const [x, y, a] = lie(at, v);
      blob([x, y, 0.03], sizes, a + turn, waist);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}
