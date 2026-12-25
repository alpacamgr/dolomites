/**
 * The bodies of the sea floor before and after the great dying, and where each of them stands. Computed, always the same.
 *
 * After sources: which groups lived here and what they looked like. Posenato 2019 (Bollettino SPI 58, figs. 5 and 8):
 * the winged brachiopod Comelicania, up to 15 cm wide, and the ribbed fans of Orthothetina and Ombonia, 1 to 2 cm.
 * Farabegoli & Tonidandel 2012 (Geo.Alp 9, pp. 120-155): calcareous algae, foraminifera and sea lilies made the floor,
 * large Bellerophon among them, and storm currents swept it. ISPRA catalogue, Formazione a Bellerophon: the algae
 * (Mizzia, strings of beads) and the bivalve Aviculopecten. After the dying: Claraia, thin, flat and wrinkled.
 * Invented: this spot, every place and pose, all colours. The small ones are drawn up to twice too large.
 *
 * Lengths are centimetres, y is up, the camera looks towards -z.
 */
import * as THREE from 'three';
import { random, type Rest } from '../hollow/shape';

// ---------------------------------------------------------------------------------- bodies

type Point = [number, number];
/** A smooth line through points, k from 0 to 1. */
function along(points: Point[], k: number): Point {
  const x = k * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(x));
  const t = x - i;
  const at = (j: number) => points[THREE.MathUtils.clamp(j, 0, points.length - 1)];
  return [0, 1].map((c) => {
    const [a, b, d, e] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]];
    return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
  }) as Point;
}

export interface Valves {
  /** edge of the shell from the end of the hinge to the middle of the front, half of it: the hinge lies on z = 0, the beak at 0, 0 */
  edge: Point[];
  /** height of the upper and the lower valve */
  high: [number, number];
  /** where the shell is swollen: half-width of the body between the wings */
  body: number;
  /** how far the one side reaches over the other */
  askew?: number;
}
/** Two valves that grew from the beak outwards. `skin`: way from beak to edge, side to side (-1 to 1), upper (1) or lower (0) valve. */
export function valves({ edge, high, body, askew = 0 }: Valves, sides: number, rows: number): THREE.BufferGeometry {
  const position: number[] = [];
  const skin: number[] = [];
  const index: number[] = [];
  for (const upper of [1, 0]) {
    const first = position.length / 3;
    const h = high[1 - upper] * (upper ? 1 : -1);
    for (let j = 0; j <= rows; j++) {
      const g = (j / rows) ** 1.25;
      for (let i = 0; i <= sides; i++) {
        const s = Math.sin(((i / sides) * 2 - 1) * Math.PI / 2);
        const [ex, ez] = along(edge, 1 - Math.abs(s));
        const x = Math.sign(s) * ex * g;
        const swell = Math.exp(-((x / body) ** 2)) * 0.9 + 0.1;
        const y = h * swell * 1.75 * g ** 0.55 * (1 - g) ** 0.75 * (1 - s ** 8);
        // the beak bends back over the hinge
        const back = 0.42 * Math.abs(y) * (1 - g) ** 3;
        position.push(x + askew * ez * g, y, ez * g - back);
        skin.push(g, s, upper);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
      const a = first + j * (sides + 1) + i;
      const b = a + sides + 1;
      index.push(...(upper ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b]));
    }
  }
  return finished(position, skin, index);
}
function finished(position: number[], skin: number[], index: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('skin', new THREE.Float32BufferAttribute(skin, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export const COMELICANIA: Valves = { edge: [[1, 0], [0.8, 0.085], [0.6, 0.2], [0.42, 0.36], [0.22, 0.485], [0, 0.53]], high: [0.42, 0.2], body: 0.42 };
export const ORTHOTHETINA: Valves = { edge: [[0.5, 0], [0.74, 0.27], [0.79, 0.58], [0.62, 0.88], [0.34, 1.04], [0, 1.09]], high: [0.24, 0.3], body: 0.7 };
export const AVICULOPECTEN: Valves = { edge: [[0.52, 0], [0.47, 0.13], [0.42, 0.26], [0.57, 0.5], [0.61, 0.74], [0.5, 0.98], [0.27, 1.13], [0, 1.18]], high: [0.2, 0.09], body: 0.6, askew: 0.08 };
export const CLARAIA: Valves = { edge: [[0.34, 0], [0.52, 0.12], [0.66, 0.36], [0.67, 0.66], [0.52, 0.93], [0.28, 1.06], [0, 1.1]], high: [0.13, 0.04], body: 0.8, askew: 0.2 };

/** Bellerophon, mouth down: a snail that coils in one plane, both sides alike, with a band over its back. `skin`: age of the shell, way across (-1 to 1). */
export function bellerophon(turns: number, around: number): THREE.BufferGeometry {
  const position: number[] = [];
  const skin: number[] = [];
  const index: number[] = [];
  const all = 2 * Math.PI * 1.55;
  for (let i = 0; i <= turns; i++) {
    const a = (i / turns) * all;
    const r = Math.exp(0.19 * (a - all));
    // the mouth of the shell flares
    const flare = 1 + 0.32 * THREE.MathUtils.smoothstep(a, all - 0.7, all) ** 2;
    for (let k = 0; k <= around; k++) {
      const c = (k / around) * 2 * Math.PI;
      const [across, out] = [Math.sin(c), Math.cos(c)];
      const band = 1 + 0.05 * Math.exp(-((across / 0.1) ** 2)) * (out > 0 ? 1 : 0);
      const far = r * (0.52 + 0.48 * out * flare * band);
      position.push(0.66 * r * across * Math.abs(across) ** -0.12 * flare || 0, -far * Math.sin(a - all), -far * Math.cos(a - all));
      skin.push(i / turns, out > 0 ? across : 2 * Math.sign(across) - across, 1);
    }
  }
  for (let i = 0; i < turns; i++) for (let k = 0; k < around; k++) {
    const a = i * (around + 1) + k;
    index.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1);
  }
  return finished(position, skin, index);
}

/** A tube along a line, round or flat. */
function tube(to: { position: number[]; skin: number[]; index: number[] }, line: THREE.Vector3[], wide: (k: number) => number, sides: number, kind: number) {
  const first = to.position.length / 3;
  const n = line.length - 1;
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const way = new THREE.Vector3();
  line.forEach((p, i) => {
    way.subVectors(line[Math.min(n, i + 1)], line[Math.max(0, i - 1)]).normalize();
    x.crossVectors(way, Math.abs(way.z) > 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).normalize();
    y.crossVectors(way, x);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * 2 * Math.PI;
      const q = p.clone().addScaledVector(x, Math.cos(a) * wide(i / n)).addScaledVector(y, Math.sin(a) * wide(i / n));
      to.position.push(q.x, q.y, q.z);
      to.skin.push(i / n, k / sides, kind);
    }
  });
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
    const a = first + i * (sides + 1) + k;
    to.index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
  }
}

/** A tuft of the green alga Mizzia: strings of small balls, about one unit high. */
export function mizzia(seed: number, strings: number, balls: number): THREE.BufferGeometry {
  const r = random(seed);
  const to = { position: [] as number[], skin: [] as number[], index: [] as number[] };
  for (let i = 0; i < strings; i++) {
    const a = (i + r()) * 2.4;
    const out = 0.15 + 0.5 * Math.sqrt((i + r()) / strings);
    const high = (0.6 + 0.4 * r()) * (1 - 0.35 * out);
    const from = new THREE.Vector3(Math.cos(a) * 0.05, -0.03, Math.sin(a) * 0.05);
    const n = Math.round(balls * high);
    const line = Array.from({ length: n * 2 + 1 }, (_, k) => {
      const u = k / (n * 2);
      return from.clone().add(new THREE.Vector3(Math.cos(a + 0.5 * u) * out * u ** 1.3, high * u * (1 - 0.18 * u * out), Math.sin(a + 0.5 * u) * out * u ** 1.3));
    });
    tube(to, line, (u) => 0.010 + 0.021 * Math.abs(Math.sin(u * n * Math.PI)) * (1 - 0.25 * u), 3, n);
  }
  return finished(to.position, to.skin, to.index);
}

/** A sea lily one unit high: stalk of discs, cup and arms with their fine side branches. Arms carry the number 2 in `skin`. `flare`: 0 the arms form a basket, 1 their tips bend outwards. */
export function crinoid(seed: number, arms: number, flare: number): THREE.BufferGeometry {
  const r = random(seed);
  const to = { position: [] as number[], skin: [] as number[], index: [] as number[] };
  const line = (n: number, f: (u: number) => [number, number, number]) => Array.from({ length: n + 1 }, (_, k) => new THREE.Vector3(...f(k / n)));
  // it begins in the mud, and small roots hold it there
  tube(to, line(40, (u) => [0.02 * Math.sin(u * 4), u * 0.75 - 0.11, 0.02 * Math.cos(u * 3)]), (u) => 0.0115 * (1 + 0.8 * Math.exp(-Math.max(0, u * 0.75 - 0.11) / 0.07)), 7, 0);
  tube(to, line(6, (u) => [0.02 * Math.sin(4), 0.63 + 0.075 * u, 0.02 * Math.cos(3)]), (u) => 0.013 + 0.027 * Math.sin(Math.min(1, u * 1.15) * 1.6), 9, 1);
  const p = new THREE.Vector3();
  for (let i = 0; i < arms; i++) {
    const a = ((i + 0.25 * r()) / arms) * 2 * Math.PI;
    const long = 0.35 * (0.85 + 0.25 * r());
    const open = 0.5 + 0.22 * r();
    const first = to.position.length / 3;
    const n = 12;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      // out of the cup in a round bow, then up
      const out = 0.03 + long * open * (Math.sin(u * 1.9) + flare * 0.7 * u ** 3 - (1 - flare) * 0.45 * u ** 3);
      p.set(Math.cos(a) * out + 0.02 * Math.sin(4), 0.69 + long * (0.95 * u - 0.3 * flare * u ** 3 - 0.06 * Math.sin(u * 3)), Math.sin(a) * out + 0.02 * Math.cos(3));
      const w = 0.036 * Math.sin(Math.min(1, u * 1.6 + 0.12) * 1.57) * (1 - 0.85 * u ** 5);
      for (const side of [-1, 0, 1]) {
        to.position.push(p.x - Math.sin(a) * w * side, p.y + 0.35 * w * Math.abs(side), p.z + Math.cos(a) * w * side);
        to.skin.push(u, side, 2);
      }
    }
    for (let k = 0; k < n; k++) for (const j of [0, 1]) {
      const q = first + k * 3 + j;
      to.index.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
    }
  }
  for (let i = 0; i < 8; i++) {
    const [a, long, bow] = [(i + 0.4 * r()) * 0.785, 0.05 + 0.09 * r(), r() - 0.5];
    tube(to, line(6, (u) => [0.015 + Math.cos(a + bow * u) * long * u, 0.055 - 0.048 * u ** 0.7, 0.02 + Math.sin(a + bow * u) * long * u]), (u) => 0.0065 * (1 - 0.6 * u), 5, 0.3);
  }
  return finished(to.position, to.skin, to.index);
}

/** Fusulinids: foraminifera like grains of rice. */
export function grain(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 6, 5);
  g.rotateZ(Math.PI / 2);
  g.scale(1, 0.36, 0.36);
  const n = g.getAttribute('position').count;
  g.setAttribute('skin', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
  g.deleteAttribute('uv');
  return g;
}

// ---------------------------------------------------------------------------------- places

/** `when`: place in the act (0 to 1) at which it begins to die, or from which it comes out of the mud. */
export interface Being { x: number; z: number; size: number; turn: THREE.Quaternion; seed: number; when: number }
export type Kind = 'comelicania' | 'orthothetina' | 'aviculopecten' | 'bellerophon' | 'mizzia' | 'crinoid' | 'grain' | 'chip' | 'claraia';
/** The last sea lily: where it stands, and when the mud takes it. */
export const LAST = { x: 15.5, z: -9, size: 13.6, when: 0.628 };

/** The ones that make the picture: x, z, size, heading in degrees, when it dies. They go one after the other, those beside the last one at the end. */
const HAND: [Kind, number, number, number, number, number][] = [
  // the great shell in the middle of the light
  ['comelicania', 4, 2, 7.4, -14, 0.445],
  ['comelicania', -17, -9, 6.6, 38, 0.37], ['comelicania', 25, -16, 6.9, -52, 0.31], ['comelicania', 21, 14, 6, 24, 0.4], ['comelicania', -5, -30, 6.4, 8, 0.34],
  ['comelicania', -12, 21, 5.6, -30, 0.28], ['comelicania', 44, 2, 6.2, 70, 0.35], ['comelicania', 52, -34, 6.6, -20, 0.25],
  ['crinoid', LAST.x, LAST.z, LAST.size, 0, LAST.when], ['crinoid', 21.5, -13, 11.2, 60, 0.43], ['crinoid', 8.5, -15, 12, 150, 0.355], ['crinoid', 26, -6, 9.2, 200, 0.3], ['crinoid', 16, -24, 14.4, 280, 0.395],
  ['crinoid', 40, -21, 12.8, 30, 0.27], ['crinoid', 45, -25, 11.2, 90, 0.38], ['crinoid', 37, -28, 14, 170, 0.325], ['crinoid', 49, -19, 9.6, 250, 0.23],
  ['crinoid', -22, -36, 13.2, 20, 0.29], ['crinoid', -27, -40, 11.2, 100, 0.385], ['crinoid', -18, -42, 13.6, 230, 0.25], ['crinoid', -31, -34, 9.6, 310, 0.34],
  ['bellerophon', -3, 13, 2.5, 60, 0.35], ['bellerophon', 13, 9.5, 2.1, 200, 0.29], ['bellerophon', 30, 3, 2.6, 130, 0.42],
  ['aviculopecten', 10, 17, 3, 20, 0.27], ['aviculopecten', -9, 3, 2.8, 160, 0.41], ['aviculopecten', 15, 1, 2.5, 80, 0.37],
  ['mizzia', -1, -8, 6.5, 0, 0.32], ['mizzia', 29, -3, 6, 50, 0.24], ['mizzia', 6, 24, 5.5, 90, 0.21], ['mizzia', -23, 6, 6, 10, 0.26],
  // the first of those that come afterwards
  ['claraia', 13, 2, 2.7, 20, 0.72], ['claraia', 3, -12, 2.4, 140, 0.735], ['claraia', 21, -13, 2.5, 250, 0.75], ['claraia', -5, -3, 2.2, 80, 0.765], ['claraia', 14, -27, 2.6, 330, 0.745],
  ['claraia', -3, -30, 2.4, 200, 0.78], ['claraia', 27, 3, 2.3, 100, 0.77], ['claraia', 7, 10, 2.1, 300, 0.79], ['claraia', 32, -24, 2.7, 30, 0.76],
];
const REACH: Record<Kind, number> = { comelicania: 0.62, orthothetina: 0.8, aviculopecten: 0.8, bellerophon: 0.85, mizzia: 0.42, crinoid: 0.16, grain: 0.5, chip: 0.4, claraia: 1 };

export async function beings(light: boolean, rest: Rest): Promise<Record<Kind, Being[]>> {
  const r = random(17);
  const turned = (heading: number, tilt: number) => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    const o = r() * 2 * Math.PI;
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(o), 0, Math.sin(o)), tilt * (0.3 + 0.7 * r())).multiply(q);
  };
  const all = Object.fromEntries(Object.keys(REACH).map((k) => [k, [] as Being[]])) as Record<Kind, Being[]>;
  const taken: [number, number, number][] = [];
  for (const [kind, x, z, size, heading, when] of HAND) {
    all[kind].push({ x, z, size, turn: turned((heading * Math.PI) / 180, kind === 'crinoid' || kind === 'mizzia' ? 0.08 : 0.14), seed: r(), when });
    taken.push([x, z, size * REACH[kind]]);
    // nor may anything lie on the tips of its wings
    const a = (heading * Math.PI) / 180;
    if (kind === 'comelicania') for (const s of [-1, 1]) taken.push([x + s * Math.cos(a) * size, z - s * Math.sin(a) * size, 0.2 * size]);
  }
  // they stand in groups, with mud between them
  const lumps = Array.from({ length: 34 }, () => [r() * 6.28, 0.02 + 0.09 * r(), r() * 6.28]);
  const crowd = (x: number, z: number) => lumps.reduce((s, [a, f, p]) => s + Math.sin((x * Math.cos(a) + z * Math.sin(a)) * f * 2 + p), 0) / 6;
  /** as wide as the picture is there */
  const wide = (z: number) => (light ? 0.72 : 1) * (34 + 0.62 * (52 - z));
  async function scatter(kind: Kind, count: number, size: () => number, tilt: number, back: number, groups: number, from: number, to: number, apart = 1) {
    for (let tries = 0, n = 0; n < count && tries < count * 14; tries++) {
      if (tries % 60 === 0) await rest();
      const z = 40 - (40 + back) * r() ** 1.35;
      const x = (2 * r() - 1) * wide(z) + 6;
      // nothing tall right in front of the reader
      if (kind === 'crinoid' && z > -6) continue;
      if (groups && crowd(x, z) * groups < 1.4 * r() - 0.7) continue;
      const s = size();
      const own = s * REACH[kind] * apart;
      if (taken.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + own) ** 2 * 0.8)) continue;
      all[kind].push({ x, z, size: s, turn: turned(r() * 6.283, tilt), seed: r(), when: from + (to - from) * r() });
      if (kind !== 'grain' && kind !== 'chip') taken.push([x, z, own]);
      n++;
    }
  }
  const share = light ? 0.52 : 1;
  const many = (n: number) => Math.round(n * share);
  await scatter('comelicania', many(26), () => 4 + 2.6 * r(), 0.2, 150, 0.5, 0.25, 0.44);
  await scatter('crinoid', many(44), () => 7 + 7 * r(), 0.08, 170, 1.6, 0.22, 0.42);
  await scatter('mizzia', many(150), () => 2.8 + 3 * r() ** 1.4, 0.14, 120, 1.3, 0.2, 0.36);
  await scatter('bellerophon', many(46), () => 1.2 + 1.5 * r() ** 2, 0.2, 90, 0.6, 0.24, 0.42);
  await scatter('aviculopecten', many(120), () => 1.5 + 1.6 * r(), 0.28, 90, 0.7, 0.22, 0.42);
  await scatter('orthothetina', many(300), () => 1 + 1.3 * r(), 0.4, 80, 1, 0.2, 0.4, 0.8);
  await scatter('chip', many(700), () => 0.3 + 0.5 * r() ** 2, 0.6, 60, 0.4, 0.16, 0.36);
  await scatter('grain', many(1900), () => 0.24 + 0.3 * r(), 0.25, 45, 0.9, 0.16, 0.36);
  // afterwards the floor is free
  taken.splice(0, Infinity, ...all.claraia.map((b): [number, number, number] => [b.x, b.z, b.size]));
  await scatter('claraia', many(120), () => 1.1 + 1.6 * r() ** 1.5, 0.14, 90, 1.2, 0.74, 0.85, 1.1);
  return all;
}
