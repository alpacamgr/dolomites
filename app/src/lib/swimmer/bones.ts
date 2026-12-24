/**
 * The bones of the animal, lying flat on the sea floor as it lay, and how they come loose before the mud covers them.
 *
 *  - Illustrative. Only part of a skeleton was found (find.ts); this one is drawn after relatives, see animal.ts.
 *  - How it comes apart follows Kuhn-Schnyder 1980 (Ann. Naturhist. Mus. Wien 83): the carcass lay there and rotted for a
 *    time, the arches came off the vertebrae, the bones of the limbs left their order, and there is no sign of a current
 *    (p. 233). Runs of 6, 8, 4 and 3 vertebrae kept together, slipped against each other like steps, three lay single
 *    (p. 233, fig. 2 and 3). Head and trunk came to rest first; the backbone broke up near the hips (p. 242).
 *    Which run lay where, and every single place, is drawn.
 */
import * as THREE from 'three';
import { random, type Rest } from '../hollow/shape';
import { HIPS, LENGTH, lie, NECK } from './animal';

/** Vertebrae that keep together, from the neck on; at the hips (number 61) the runs of the find with single ones between them. */
const RUNS = [15, 13, 11, 9, 1, 6, 1, 8, 1, 4, 3, 12, 15, 17, 19, 60];
/** The skull turns away by this about the neck, rad, and moves by this, m. */
export const SKULL = { turn: -0.10, x: -0.035, y: 0.012 };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * All bones but the skull, x along the animal with the head to the left, y to its back, z up. `pivot`: the place a bone
 * turns about, and what is left of its height; `move`: the way it goes, m, its turn, and when (0 early, 1 late).
 */
export async function boneGeometry(rest: Rest, light: boolean): Promise<THREE.BufferGeometry> {
  const r = random(7);
  const wild = () => 2 * r() - 1;
  const [position, normal, pivot, move, index]: number[][] = [[], [], [], [], []];
  /** where the bones that are being made go */
  let way = { pivot: [0, 0, 1], move: [0, 0, 0, 0] };
  const put = (p: number[], n: number[]) => {
    const l = Math.hypot(...n) || 1;
    position.push(...p);
    normal.push(n[0] / l, n[1] / l, n[2] / l);
    pivot.push(...way.pivot);
    move.push(...way.move);
  };
  const net = (first: number, a: number, b: number) => {
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
      const k = first + i * (b + 1) + j;
      index.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1);
    }
  };
  const next = () => position.length / 3;

  /** the body of a vertebra from its side: a short reel with swollen rims */
  const REEL = [[-1, 0.35, -1, 0], [-1, 0.84, -1, 0.35], [-0.84, 1, -0.2, 1], [-0.45, 0.89, 0.3, 1], [0, 0.85, 0, 1], [0.45, 0.89, -0.3, 1], [0.84, 1, 0.2, 1], [1, 0.84, 1, 0.35], [1, 0.35, 1, 0]];
  const reel = ([x, y, z]: number[], half: number, radius: number, turn: number) => {
    const n = light ? 7 : 11;
    const [co, si, first] = [Math.cos(turn), Math.sin(turn), next()];
    for (const [s, f, along, out] of REEL) for (let j = 0; j <= n; j++) {
      const a = (-0.12 + (1.24 * j) / n) * Math.PI;
      const [px, py, nx, ny] = [s * half, Math.cos(a) * f * radius, along, Math.cos(a) * out];
      put([x + px * co - py * si, y + px * si + py * co, z + Math.sin(a) * f * radius], [nx * co - ny * si, nx * si + ny * co, Math.sin(a) * out]);
    }
    net(first, REEL.length - 1, n);
  };
  /** a bent rod through points [x, y, z, radius], `flat` times as high as wide */
  const rod = (points: number[][], flat = 1) => {
    const n = light ? 6 : 8;
    const first = next();
    const ends = [[...points[0].slice(0, 3), points[0][3] * 0.3], ...points, [...points.at(-1)!.slice(0, 3), points.at(-1)![3] * 0.3]];
    for (const [i, p] of ends.entries()) {
      const [a, b] = [points[Math.max(0, i - 2)], points[Math.min(points.length - 1, i)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [dx, dy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const end = i === 0 ? -1 : i === ends.length - 1 ? 1 : 0;
      for (let j = 0; j <= n; j++) {
        const t = (-0.15 + (1.3 * j) / n) * Math.PI;
        put([p[0] - dy * Math.cos(t) * p[3] + end * dx * p[3], p[1] + dx * Math.cos(t) * p[3] + end * dy * p[3], p[2] + Math.sin(t) * p[3] * flat], [-dy * Math.cos(t) + end * dx * 2, dx * Math.cos(t) + end * dy * 2, Math.sin(t) / flat]);
      }
    }
    net(first, ends.length - 1, n);
  };
  /** a flat bone: half sizes, turn; `waist` narrows its middle, `square` 1 is round */
  const DISC = [[0, 0.88, 0, 1], [0.5, 1, -0.05, 1], [0.8, 0.95, 0.35, 1], [0.95, 0.65, 1, 0.8], [1, 0.1, 1, 0], [0.97, -1, 1, 0]];
  const disc = ([x, y, z]: number[], [a, b, c]: number[], turn: number, waist = 0, square = 0.8) => {
    const n = light ? 10 : 15;
    const [co, si, first, s1, s2] = [Math.cos(turn), Math.sin(turn), next(), r() * 6.28, r() * 6.28];
    const soft = (q: number) => Math.sign(q) * Math.abs(q) ** square;
    for (const [f, high, out, up] of DISC) for (let j = 0; j <= n; j++) {
      const ph = (j / n) * Math.PI * 2;
      const uneven = 1 + 0.05 * Math.sin(2 * ph + s1) + 0.045 * Math.sin(3 * ph + s2);
      const ex = f * soft(Math.cos(ph)) * uneven;
      const [px, py] = [ex * a, f * soft(Math.sin(ph)) * uneven * (1 - waist * (1 - ex * ex)) * b];
      const [nx, ny] = [(Math.cos(ph) / a) * Math.min(a, b) * out, (Math.sin(ph) / b) * Math.min(a, b) * out];
      put([x + px * co - py * si, y + px * si + py * co, z + high * c], [nx * co - ny * si, nx * si + ny * co, up]);
    }
    net(first, DISC.length - 1, n);
  };
  const steps = (n: number, f: (t: number) => number[]) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

  // the backbone with its spines, the arches under the tail and the ribs of both sides, fallen on each other
  let u = NECK;
  let [run, inRun] = [0, 0];
  let slip = [0, 0, 0, 0];
  let middle = [0, 0];
  for (let n = 0; u < 0.993; n++) {
    const tail = clamp01((u - HIPS) / (1 - HIPS));
    const big = u < HIPS ? 0.024 + 0.011 * clamp01((u - NECK) / 0.12) : 0.035 * (1 - tail) ** 0.75 + 0.003;
    const [here, step] = [u, u < HIPS ? (HIPS - NECK) / 61 : 0.0066 * (1 - tail) ** 0.8 + 0.0008];
    const [x, y, a] = lie(here, (r() - 0.5) * 0.006);
    // the trunk lies where it fell, the backbone breaks up at the hips
    const loose = 0.30 + 0.70 * Math.exp(-(((here - HIPS) / 0.075) ** 2)) + 0.25 * tail;
    if (inRun === 0) {
      const alone = RUNS[run] === 1;
      const side = run % 2 ? 1 : -1;
      middle = lie(here + (step * RUNS[run]) / 2);
      slip = alone ? [wild() * 0.02, side * (0.055 + 0.05 * r()), side * (0.8 + 0.8 * r()), 0.5 + 0.3 * r()]
        : [wild() * 0.012 * loose, side * (0.012 + 0.020 * r()) * loose, side * (0.05 + 0.11 * r()) * loose, 0.35 + 0.4 * r()];
    }
    const by = inRun - RUNS[run] / 2;
    way = { pivot: [middle[0], middle[1], 0.92], move: [slip[0] + wild() * 0.0015, slip[1] + (by * 0.0011 + wild() * 0.0015) * loose, slip[2], slip[3]] };
    reel([x, y, big * 0.72], step * LENGTH * 0.45, big * (0.97 + 0.06 * r()), a + wild() * 0.035);
    if (here < 0.95) {
      const h = here < HIPS ? 0.052 + 0.035 * Math.sin(clamp01((here - NECK) / 0.2) * 1.57) : (0.087 - 0.05 * clamp01(tail / 0.5)) * (1 - tail) ** 0.4;
      const fat = 0.0072 * (big / 0.035) ** 0.6;
      const tall = 0.94 + 0.12 * r();
      // an arch topples off its vertebra; far down the tail they are small and stay
      const off = () => {
        const far = r() < 0.18 + 0.3 * loose ? 1 : 0.35;
        const [px, py] = lie(here + 0.003, big + h * 0.4);
        const [mx, my, turned] = [wild() * 0.045, 0.012 + 0.05 * r(), wild() * 1.5].map((v) => v * far * Math.min(1, 0.35 + loose) * (1 - 0.8 * tail));
        return { pivot: [px, py, 0.6], move: [mx, my, turned, 0.75 * r()] };
      };
      way = off();
      rod(steps(3, (f) => [...lie(here + 0.006 * f, big * 0.85 + h * tall * f).slice(0, 2), big * 0.72 - 0.008 * f, fat * (0.9 + 0.5 * f)]), 0.6);
      if (here > HIPS + 0.02) {
        way = off();
        way.move[1] *= -1;
        rod(steps(2, (f) => [...lie(here + 0.009 * f, -big * 0.85 - h * 0.62 * f).slice(0, 2), big * 0.6, fat * 0.75]), 0.7);
      }
    }
    if (here > NECK + 0.012 && here < HIPS) {
      for (const side of [0, 1]) {
        const w = Math.sin(clamp01((here - NECK) / 0.15) * 1.57) * clamp01((HIPS + 0.03 - here) / 0.14) ** 0.7;
        const long = (0.05 + 0.235 * w) * (0.94 + 0.1 * r());
        const lean = 0.012 + 0.036 * w + (r() - 0.5) * 0.005 + side * 0.019;
        const [mx, my] = lie(here + lean * 0.7, -long * 0.5);
        const far = r() < 0.16 + 0.2 * loose ? 1 : 0.3;
        way = { pivot: [mx, my, side ? 0.5 : 0.8], move: [wild() * 0.05 * far, -0.035 * r() * far - 0.006, wild() * 0.75 * far, 0.8 * r()] };
        rod(steps(light ? 8 : 11, (f) => [...lie(here + lean * Math.sin(f * 1.7), -big * 0.75 - long * (f - 0.12 * f * f)).slice(0, 2),
          0.013 + (side ? 0.045 : 0.004) * Math.sin(f * 3) * w + (1 - f) * 0.014, ((side ? 0.0066 : 0.0056) * (1 - 0.35 * f) + 0.003 * Math.exp(-f * 14)) * (0.75 + 0.25 * w)]), 0.85);
      }
    }
    u += step * (0.99 + 0.02 * r());
    if (++inRun === RUNS[run]) { run++; inRun = 0; }
    if (n % 12 === 0) await rest();
  }

  // flippers: one short bone, two bones, then rows of flat ones that fit close
  const flipper = (at: number, v: number, dir: number, long: number, size: number, fingers: number) => {
    const [ox, oy] = lie(at, v);
    const [c, d] = [Math.cos(dir), Math.sin(dir)];
    const middle = long * 0.5;
    const bone = (x: number, y: number, z: number, sizes: number[], turn: number, waist: number, square: number) => {
      const [px, py] = [ox + c * x - d * y, oy + d * x + c * y];
      // they spread from the middle of the flipper, a few stray
      const far = r() < 0.12 ? 0.055 : 0.012;
      const out = [(x - middle) * 0.10, y * 0.35];
      way = { pivot: [px, py, 0.9], move: [c * out[0] - d * out[1] + wild() * far, d * out[0] + c * out[1] + wild() * far, wild() * (far > 0.05 ? 1.4 : 0.35), 0.7 * r()] };
      disc([px, py, z], sizes, dir + turn, waist, square);
    };
    bone(0.052 * size, 0, 0.018, [0.060 * size, 0.050 * size, 0.020 * size], 0, 0.36, 0.7);
    bone(0.146 * size, 0.031 * size, 0.014, [0.032 * size, 0.030 * size, 0.014 * size], 0.1, 0.22, 0.7);
    bone(0.144 * size, -0.031 * size, 0.014, [0.030 * size, 0.028 * size, 0.013 * size], -0.12, 0.2, 0.7);
    for (let x = 0.200 * size; x < long;) {
      const f = (x - 0.19 * size) / (long - 0.19 * size);
      const s = 0.0215 * size * (1 - 0.60 * f);
      const rows = Math.max(2, fingers - (f < 0.55 ? 0 : f < 0.8 ? 1 : 2));
      for (let q = 0; q < rows; q++) {
        const o = q - (rows - 1) / 2;
        bone(x + (q % 2) * s * 0.5 - Math.abs(o) * 0.010 * size + wild() * 0.0012, o * s * 1.93 - f * f * 0.09 * size + wild() * 0.001, 0.011, [s * (0.93 + 0.06 * r()), s * (0.90 + 0.07 * r()), s * 0.42], wild() * 0.12, 0.06, 0.72);
      }
      x += s * 2.02;
    }
  };
  // the far ones lie folded back under the trunk, like those of the body
  flipper(0.205, -0.10, -0.24, 0.55, 1.0, 5);
  await rest();
  flipper(HIPS + 0.006, -0.035, -0.20, 0.38, 0.72, 4);
  await rest();
  flipper(0.198, -0.13, -1.08, 0.60, 1.1, 5);
  await rest();
  flipper(HIPS, -0.055, -0.98, 0.42, 0.8, 4);
  // the shoulder and the hip
  for (const [at, v, sizes, turn, waist] of [[0.186, -0.085, [0.026, 0.082, 0.012], 0.35, 0.35], [0.172, -0.150, [0.064, 0.034, 0.010], 0.5, 0.3], [HIPS, -0.055, [0.016, 0.052, 0.013], -0.4, 0.35]] as [number, number, number[], number, number][]) {
    const [x, y, a] = lie(at, v);
    way = { pivot: [x, y, 0.8], move: [wild() * 0.03, -0.03 * r(), wild() * 0.6, 0.5 * r()] };
    disc([x, y, 0.016], sizes, a + turn, waist, 0.8);
  }

  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['pivot', pivot, 3], ['move', move, 4]] as [string, number[], number][]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  g.setIndex(index);
  return g;
}
