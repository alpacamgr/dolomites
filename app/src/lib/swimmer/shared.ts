/**
 * What the parts of the swimmer share: one tile of noise (waves and mud), one tile of rock, the body of the animal and
 * its bones, the shader code of water and mud, and the way to bake and compile without stopping the page.
 *
 * Metres, y up, the surface of the sea is y = 0. Colours are what the screen shows, without conversion.
 * Everything is computed: no picture and no model is loaded.
 */
import * as THREE from 'three';
import { bakeVertex, NOISE, rockHeight } from '../hollow/shaders';
import { random } from '../hollow/shape';
import { bodyGeometry, LENGTH, lie, MAP } from './animal';
import { boneGeometry, SKULL } from './bones';
import type { View } from './part';

/** The colours in which the acts meet the rest of the film. */
export const SEA_BLUE = '#4f93a8';
export const DEEP_WATER = '#0f3a4e';
export const INK = '#12151c';

const breathe = () => new Promise((r) => setTimeout(r, 16));
const PIECE_MS = 5;
let pieceStart = 0;
/** Gives the page its turn when a piece of work gets long; `now`: in any case. */
export async function rest(now = false) {
  if (!now && performance.now() - pieceStart < PIECE_MS) return;
  await breathe();
  pieceStart = performance.now();
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A smooth way through [t, ...values] that never overshoots. */
export const way = (keys: number[][]) => (t: number): number[] => {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]];
  const h = b[0] - a[0];
  const x = clamp((t - a[0]) / h);
  const slope = (j: number, k: number) => {
    const [p, q, n] = [keys[j - 1], keys[j], keys[j + 1]];
    if (!p || !n) return 0;
    const [l, r] = [(q[k] - p[k]) / (q[0] - p[0]), (n[k] - q[k]) / (n[0] - q[0])];
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  return a.slice(1).map((v, k) => v * (2 * x ** 3 - 3 * x * x + 1) + slope(i, k + 1) * h * (x ** 3 - 2 * x * x + x)
    + b[k + 1] * (3 * x * x - 2 * x ** 3) + slope(i + 1, k + 1) * h * (x ** 3 - x * x));
};

// ------------------------------------------------------------------------------------------- shader code

/** Water and light. Uniforms: shared.water(). End every colour with finish(). */
export const WATER = /* glsl */`
precision highp float;
precision highp int;
/** r: soft hills, g: finer hills, b: cells with seams, a: grain */
uniform sampler2D noise;
uniform float clock;
uniform vec3 eye;
/** towards the sun as seen in the water */
uniform vec3 sun;
/** the daylight that is left at this depth, and the whole picture */
uniform float bright, dim;
float dither(vec2 p) { return fract(52.9829 * fract(dot(p, vec2(0.06711, 0.00584)))); }
/** The pattern that waves throw into the water; p in m on the surface. */
float web(vec2 p, float lod) {
  vec2 q = p / 15.0;
  return textureLod(noise, q + clock * vec2(0.0042, 0.0021), lod).g + textureLod(noise, q.yx * 1.37 + 0.31 - clock * vec2(0.0031, 0.0044), lod).g;
}
const vec3 LOSS = vec3(0.075, 0.034, 0.031);
/** open water in a direction */
vec3 open(vec3 d) {
  float side = dot(normalize(d.xz + 1e-5), normalize(sun.xz));
  vec3 c = mix(vec3(0.016, 0.040, 0.066), vec3(0.055, 0.175, 0.225), smoothstep(-0.85, 0.02, d.y));
  c = mix(c, vec3(0.165, 0.40, 0.455), smoothstep(-0.12, 0.75, d.y + 0.10 * side));
  c += vec3(0.12, 0.22, 0.20) * pow(max(dot(d, sun), 0.0), 5.0);
  return c * mix(0.10, 1.0, bright) * (1.0 + 0.12 * side);
}
const vec3 SHAFT = vec3(0.62, 0.92, 0.88);
/** Light that falls in shafts between the eye and \`far\` m. */
float shafts(vec3 d, float far, int steps) {
  if (bright < 0.02) return 0.0;
  float sum = 0.0, end = min(far, 34.0), g = dither(gl_FragCoord.xy);
  for (int i = 0; i < steps; i++) {
    float t = end * (float(i) + g) / float(steps);
    vec3 p = eye + d * t;
    if (p.y > 0.0) break;
    float v = web(p.xz - sun.xz / sun.y * p.y, 2.2 + 0.06 * -p.y);
    sum += smoothstep(0.98, 1.34, v) * smoothstep(1.0, 9.0, t) * exp(-t * 0.045 + p.y * 0.035);
  }
  return sum / float(steps) * (0.35 + 1.5 * pow(max(dot(d, sun), 0.0), 3.0)) * bright;
}
/** A colour seen through t m of water. */
vec3 inWater(vec3 c, vec3 d, float t, int steps) {
  vec3 left = exp(-LOSS * t);
  return c * left + open(d) * (1.0 - left) + SHAFT * shafts(d, t, steps) * 0.9;
}
vec3 finish(vec3 c) {
  c *= dim;
  c = c / (1.0 + max(c - 0.72, 0.0) * 0.9);
  return c + (dither(gl_FragCoord.xy + 7.0) - 0.5) / 160.0;
}`;

/** The whole picture; \`at\`: -1 to 1. With \`unproject\`, the ray is normalize(w.xyz / w.w - eye), w = unproject * vec4(at, 1, 1). */
export const quadVertex = /* glsl */`
out vec2 at;
void main() { at = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

/**
 * The animal in its pose. Uniform: swim = beat of the tail, its strength, 0 swimming to 1 limp. Limp it is seen from its
 * left. The flippers of that side have folded back against the trunk, dark on dark; those of the other side hang down below
 * the belly, and they point that way in every picture from below to the side.
 */
export const POSE = /* glsl */`
in vec3 own;
uniform vec3 swim;
const float LENGTH = ${LENGTH.toFixed(1)};
float kink(float u) { return -0.05 * log(1.0 + exp((u - 0.775) / 0.022)); }
float restLine(float u) { return 0.30 * sin((u - 0.02) * 4.1) - 0.1; }
/** the back in its pose; a living tail bends less */
float spine(float u) { return kink(u) * mix(0.6, 1.0, swim.z) + restLine(u) * swim.z; }
float wave(float u) { return swim.y * (0.035 + 0.02 * (1.0 - u) + 0.40 * u * u) * sin(u * 7.2 - swim.x + 0.6) - swim.y * 0.03 * sin(swim.x - 0.8); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** x to the snout, y to the back, z to the right */
vec3 pose(inout vec3 n) {
  float u = own.x, along = LENGTH * (0.42 - u);
  vec3 o = position - vec3(along, 0.0, 0.0);
  n = normal;
  if (own.y != 0.0) {
    float side = sign(own.y), hind = abs(own.y) - 1.0;
    float beat = 0.10 * sin(swim.x * 0.5 + hind * 1.5) * swim.y + 0.16, fold = step(side, 0.0) * smoothstep(0.0, 0.4, swim.z);
    if (fold > 0.0) {
      mat2 back = turn(-1.42 * fold);
      o.y = o.y * (1.0 - 0.75 * fold) + (0.09 - 0.035 * hind) * fold;
      o.z *= 1.0 - 0.7 * fold * (1.0 - own.z);
      o.xz = back * o.xz; n.xz = back * n.xz;
    }
    float flap = (side > 0.0 ? mix(beat, 1.28, swim.z) : -mix(beat, 0.0, fold)) - swim.y * side * 0.06 * sin(swim.x + own.z * 1.6);
    mat2 r = turn(flap);
    o.yz = r * o.yz; n.yz = r * n.yz;
    o.x -= 0.03 * swim.y * abs(sin(swim.x * 0.5 + hind)) * own.z;
  }
  const float E = 0.004;
  mat2 ry = turn(-atan((spine(u + E) - spine(u - E)) / (2.0 * E * LENGTH)));
  mat2 rz = turn(-atan((wave(u + E) - wave(u - E)) / (2.0 * E * LENGTH)));
  o.xy = ry * o.xy; n.xy = ry * n.xy; o.xz = rz * o.xz; n.xz = rz * n.xz;
  return vec3(along, spine(u), wave(u)) + o;
}`;
export const animalVertex = POSE + /* glsl */`
out vec3 vPos, vNormal, vOwn;
void main() {
  vec3 n;
  vec4 w = modelMatrix * vec4(pose(n), 1.0);
  vPos = w.xyz; vNormal = mat3(modelMatrix) * n; vOwn = own;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** The last light round the sinking animal: the picture in which water.ts hands over to grave.ts. Uniform: middle of the free part, -1 to 1. */
export const DUSK = /* glsl */`
uniform vec4 frame;   // middle of the free part and half the size of the picture, in heights
vec3 dusk(vec2 at) {
  vec2 q = (at - frame.xy) * frame.zw;
  return mix(vec3(0.012, 0.034, 0.047), vec3(0.082, 0.195, 0.228), exp(-dot(q, q) * 1.25));
}`;
/**
 * The animal as a dark shape: no light from the side, no eye, no skin. \`join\`: how far the picture is the hand-over.
 * Alive a little light bends round its edge; when its tail stops it is one flat tone, and nothing shows inside the outline.
 */
export const ANIMAL = WATER + DUSK + /* glsl */`
in vec3 vPos, vNormal, vOwn;
out vec4 color;
uniform vec2 screen;
uniform float join;
uniform vec3 swim;
vec3 dark() {
  vec3 v = vPos - eye;
  float t = length(v);
  v /= t;
  vec3 n = normalize(vNormal);
  float k = texture(noise, vec2(vOwn.x * 5.0, vPos.y + vPos.z) * 0.7).r;
  float rim = pow(1.0 - abs(dot(n, v)), 3.0) * swim.y;
  vec3 c = vec3(0.010, 0.019, 0.024) * (1.0 + 0.6 * (k - 0.5) * swim.y) + open(v) * (0.05 + 0.20 * rim);
  vec3 left = exp(-LOSS * t * (0.42 + 0.02 * t)), behind = mix(open(v), dusk(gl_FragCoord.xy / screen * 2.0 - 1.0), join);
  return finish(c * left + behind * (1.0 - left));
}`;
const animalFragment = ANIMAL + /* glsl */`
void main() { color = vec4(dark(), 1.0); }`;

/** What drifts in the water: \`near\` = size of the box round the eye in 12 m, \`tint\` its colour, \`fall\` m that it has sunk by scrolling. */
const driftVertex = /* glsl */`
in vec3 seed;
uniform float clock, px, near, fall, much;
uniform vec3 eye;
out float vAlpha, vBig;
void main() {
  vec3 box = vec3(12.0, 9.0, 12.0) * near;
  vec3 p = position * box + vec3(sin(clock * 0.13 + seed.x * 9.0) * 0.3, -(clock * 0.035 + fall) * (0.5 + seed.y), cos(clock * 0.11 + seed.z * 9.0) * 0.3);
  p = eye + mod(p - eye + box * 0.5, box) - box * 0.5;
  vec4 q = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * q;
  float d = -q.z, s = (0.010 + 0.022 * seed.x * seed.x) * near * px / max(d, 0.1);
  vBig = clamp(s / 14.0, 0.0, 1.0);
  gl_PointSize = clamp(s, 1.6, 14.0);
  vAlpha = smoothstep(0.35, 1.4, d) * smoothstep(6.0 * near, 2.5 * near, d) * (0.25 + 0.75 * seed.y) * min(1.0, s / 1.6) * (1.0 - 0.9 * vBig) * smoothstep(0.0, 0.08, much - seed.z);
}`;
const driftFragment = /* glsl */`
precision highp float;
in float vAlpha, vBig;
out vec4 color;
uniform vec3 tint;
void main() { color = vec4(tint * smoothstep(1.0, mix(0.1, 0.75, vBig), length(gl_PointCoord - 0.5) * 2.0) * vAlpha, 0.0); }`;

/**
 * The sea floor: heights over it in m, p = (x, z) with the resting animal round the origin, head to -x, back to -z.
 * Uniforms: shared.water() and shared.floor(). mudHeight and mudColor are the bare floor, for grave.ts and lava.ts alike.
 */
export const MUD = /* glsl */`
uniform sampler2D mudTile;
float mudHeight(vec2 p) { return texture(mudTile, mat2(0.137, 0.052, -0.052, 0.137) * p).r + 0.22 * texture(mudTile, mat2(0.61, -0.52, 0.52, 0.61) * p + 0.4).r; }
/** the swells alone: on them the bones lie */
float swell(vec2 p) { return textureLod(mudTile, mat2(0.137, 0.052, -0.052, 0.137) * p, 4.0).r; }
vec3 mudColor(vec2 p) {
  float grain = texture(noise, mat2(0.92, 0.39, -0.39, 0.92) * p * 2.9).r * 0.55 + texture(noise, mat2(0.8, 0.6, -0.6, 0.8) * p * 6.1).g * 0.45;
  return mix(vec3(0.236, 0.238, 0.234), vec3(0.274, 0.266, 0.250), texture(noise, mat2(0.7, 0.71, -0.71, 0.7) * p * 0.4).g) * (0.86 + 0.28 * grain);
}`;
/**
 * A bone in its place: \`loose\` 0 as in the body, 1 come apart. Gives (x, z) on the floor and the height over it; needs MUD.
 * Uniforms: shared.water() and loose.
 */
export const LAID = /* glsl */`
in vec3 pivot;
in vec4 move;
uniform float loose;
vec3 laid(inout vec3 n) {
  float k = smoothstep(move.w * 0.45, move.w * 0.45 + 0.55, loose), a = move.z * k, c = cos(a), s = sin(a);
  mat2 r = mat2(c, s, -s, c);
  vec2 p = pivot.xy + move.xy * k + r * (position.xy - pivot.xy);
  n.xy = r * n.xy;
  return vec3(p.x, -p.y, position.z * mix(1.0, pivot.z, k) + swell(vec2(1.0, -1.0) * (pivot.xy + move.xy * k)));
}`;
/** The skull is a picture of heights over this piece of the floor: middle and half its size, m, x to the tail, y to the back. */
export const SKULL_BOX = { x: -1.77, y: -0.025, w: 0.35, h: 0.175 };
const [neckX, neckY] = lie(0.127);
/** Where a corner of that picture lies, -1 to 1, as (x, z) on the floor; it turns with `loose`. */
export const SKULL_LAID = /* glsl */`
uniform float loose;
const vec2 SKULL_AT = vec2(${SKULL_BOX.x}, ${SKULL_BOX.y}), SKULL_SIZE = vec2(${SKULL_BOX.w}, ${SKULL_BOX.h}), NECK = vec2(${neckX.toFixed(3)}, ${neckY.toFixed(3)});
float skullTurn() { return ${SKULL.turn.toFixed(3)} * smoothstep(0.1, 0.9, loose); }
vec2 skullAt(vec2 corner) {
  float a = skullTurn(), c = cos(a), s = sin(a);
  vec2 p = NECK + mat2(c, s, -s, c) * (SKULL_AT + corner * SKULL_SIZE - NECK) + vec2(${SKULL.x}, ${SKULL.y}) * smoothstep(0.1, 0.9, loose);
  return vec2(p.x, -p.y);
}`;
/** Where a floor point lies in the maps of bones and body. */
export const MAPPED = /* glsl */`
vec2 mapped(vec2 p) { return (vec2(p.x, -p.y) - vec2(${MAP.midX.toFixed(3)}, ${MAP.midY.toFixed(3)})) / vec2(${MAP.x.toFixed(3)}, ${MAP.y.toFixed(3)}) * 0.5 + 0.5; }`;

/** The last picture of the grave and the first of the lava: this camera low over this floor, with nearly no light. The mud stands `mud` m high. */
export const LOW = {
  wide: { eye: [0.0, 0.57, 4.7], look: [0.35, 0.23, 0], fov: 44 },
  tall: { eye: [4.9, 0.65, 0.3], look: [0.2, 0.21, 0], fov: 60 },
  mud: 0.11,
} as const;

/** Where the dead animal is for the eye when the water hands over to the grave: the same shape against the last light. */
export function limp(tall: boolean): THREE.Matrix4 {
  const lying = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tall ? 0.16 : 0.1, tall ? 0.1 : 0.16, tall ? -1.45 : 0.14));
  return new THREE.Matrix4().makeTranslation(tall ? 0.05 : -0.42, tall ? -0.45 : 0.05, tall ? -6.9 : -6.3).multiply(turn).multiply(lying);
}

const NOISE_TILE = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
float value(vec2 p, float per) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s = per * 17.0;
  return mix(mix(hash2(mod(i, per) + s).x, hash2(mod(i + vec2(1.0, 0.0), per) + s).x, u.x), mix(hash2(mod(i + vec2(0.0, 1.0), per) + s).x, hash2(mod(i + 1.0, per) + s).x, u.x), u.y);
}
float hills(vec2 p, float per, int octaves, float less) {
  float sum = 0.0, a = 1.0, all = 0.0;
  for (int i = 0; i < octaves; i++) { sum += a * value(p * per, per); all += a; a *= less; per = floor(per * 2.0) + 1.0; }
  return clamp(0.5 + (sum / all - 0.5) * 1.75, 0.0, 1.0);
}
void main() {
  vec3 c = cells(vUv * 9.0, 9.0, 5.0);
  result = vec4(hills(vUv, 5.0, 6, 0.55), hills(vUv + 0.37, 7.0, 5, 0.5), c.y - c.x, hills(vUv + 0.61, 61.0, 3, 0.7));
}`;
/** Mud: soft swells and small pits, m; repeats after 6.8 m. */
const MUD_TILE = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
float hills(vec2 p, float per, int octaves, float less) {
  float sum = 0.0, a = 1.0;
  for (int i = 0; i < octaves; i++) { sum += a * perlin(p * per + float(i) * 0.37, per); a *= less; per *= 2.0; }
  return sum;
}
void main() {
  vec2 w = vUv + 0.006 * vec2(perlin(vUv * 13.0, 13.0), perlin(vUv * 13.0 + 5.5, 13.0));
  float pits = smoothstep(0.30, 0.0, cells(w * 34.0, 34.0, 3.0).x);
  result = vec4(0.034 * hills(w, 3.0, 3, 0.5) + 0.0032 * hills(w, 23.0, 3, 0.6) + 0.0016 * perlin(w * 180.0, 180.0) - 0.004 * pits, 0.0, 0.0, 1.0);
}`;
/** The map of the bones gives how high they reach, m, over a level this far under the floor: 0 is no bone. */
export const LIFT = 0.10;
/** r: the body, g: what the mud over the bones shows of them, both in m */
const DRAPE = WATER + MUD + /* glsl */`
uniform sampler2D source, bones;
in vec2 vUv;
out vec4 result;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(${MAP.x.toFixed(3)}, ${MAP.y.toFixed(3)}) + vec2(${MAP.midX.toFixed(3)}, ${MAP.midY.toFixed(3)});
  float soft = 0.0, none = ${LIFT.toFixed(2)} + swell(vec2(p.x, -p.y));
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 o = vec2(float(x), float(y)); soft += max(textureLod(bones, vUv + o * vec2(0.0046, 0.0092), 3.0).r - none, 0.0) * exp(-dot(o, o) * 0.45); }
  // the edge of the body without the steps of the mesh map
  float body = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) body += texelFetch(source, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), textureSize(source, 0) - 1), 0).r * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
  // over the skull, which goes last, the mud ends smooth
  result = vec4(body / 16.0, soft / 14.0 * smoothstep(-1.45, -1.0, p.x), 0.0, 1.0);
}`;
const DECODE = /* glsl */`
precision highp float;
uniform sampler2D source;
out vec4 result;
void main() { vec4 s = texelFetch(source, ivec2(gl_FragCoord.xy), 0); result = vec4((s.r * 256.0 + s.g) / 257.0, s.b, 0.0, 1.0); }`;

const MAP_POSITION = `vec4((p.x - ${MAP.midX.toFixed(3)}) / ${MAP.x.toFixed(3)}, (p.y - ${MAP.midY.toFixed(3)}) / ${MAP.y.toFixed(3)}, 1.0 - p.z * 2.0, 1.0)`;
const boneMapVertex = 'uniform sampler2D noise;\n' + MUD + LAID + /* glsl */`
out float height;
void main() { vec3 n = vec3(0.0), q = laid(n), p = vec3(q.x, -q.y, 0.0); height = q.z + ${LIFT.toFixed(2)}; gl_Position = ${MAP_POSITION}; }`;
const skullMapVertex = 'uniform sampler2D noise;\n' + MUD + SKULL_LAID + /* glsl */`
out vec2 vUv;
flat out float under;
void main() { vUv = uv; vec2 q = skullAt(position.xy); under = swell(vec2(SKULL_AT.x, -SKULL_AT.y)) + ${LIFT.toFixed(2)}; vec3 p = vec3(q.x, -q.y, 0.0); gl_Position = ${MAP_POSITION}; }`;
const skullMapFragment = /* glsl */`
precision highp float;
uniform sampler2D skull;
in vec2 vUv;
flat in float under;
out vec4 result;
void main() { float h = texture(skull, vUv).r; if (h < 0.002) discard; result = vec4(h + under, 0.0, 0.0, 1.0); }`;
const heightFragment = /* glsl */`
precision highp float;
in float height;
out vec4 result;
void main() { result = vec4(max(height, 0.0), 0.0, 0.0, 1.0); }`;
/** The body as it lies on the floor, seen from above. */
const lyingVertex = POSE + /* glsl */`
out float height;
void main() { vec3 n, q = pose(n), p = vec3(-q.x, q.y, 0.10 - q.z);
  // the snout touches the floor: a height that ends in the air would end in a wall
  p.z *= 0.30 + 0.70 * smoothstep(-2.15, -1.45, p.x); height = p.z; gl_Position = ${MAP_POSITION}; }`;
/** The skull as heights: a = way from the tip of the snout, y = towards the crown, m. */
const skullFragment = /* glsl */`
precision highp float;
in vec2 at;
out vec4 result;
uniform sampler2D noise;
float restLine(float u) { return 0.30 * sin((u - 0.02) * 4.1) - 0.1; }
/** the skull is drawn 1.1 m long and made smaller */
const float SCALE = 0.575;
void main() {
  vec2 m = at * vec2(${SKULL_BOX.w}, ${SKULL_BOX.h}) + vec2(${SKULL_BOX.x}, ${SKULL_BOX.y});
  float a = (m.x + 2.1) / SCALE;
  if (a < -0.01 || a > 1.16) discard;
  float y = (m.y - restLine(a * SCALE / 5.0)) / SCALE, n = texture(noise, m * 0.9).r - 0.5, fine = texture(noise, m * 3.1).r - 0.5, h = 0.0;
  // the long upper jaw, widening to the face
  float back = sqrt(max(0.0, 1.0 - pow(max(a - 0.86, 0.0) / 0.235, 2.0)));
  float crown = 0.020 + 0.062 * a * a + 0.070 * smoothstep(0.50, 0.78, a) - 0.055 * smoothstep(0.93, 1.10, a);
  float lip = -0.002 - 0.018 * smoothstep(0.45, 0.85, a);
  if (a > 0.0 && a < 1.095) {
    float q = (y - (crown + lip) * 0.5) / max((crown - lip) * 0.5 * smoothstep(0.0, 0.05, a + 0.012) * back, 0.001);
    if (abs(q) < 1.0) h = max(h, (0.036 + 0.055 * smoothstep(0.1, 0.8, a)) * pow(1.0 - q * q, 0.36) - 0.010 * smoothstep(0.55, 0.3, abs(abs(q) - 0.35) * 14.0) * smoothstep(0.95, 0.6, a));
  }
  // the lower jaw, dropped a little
  float drop = 0.012 + 0.012 * a, top = -0.012 - drop * 0.6 - 0.018 * smoothstep(0.45, 0.85, a);
  float bottom = top - (0.026 + 0.036 * smoothstep(0.25, 0.85, a)) * smoothstep(0.0, 0.07, a - 0.015) + 0.03 * smoothstep(0.95, 1.12, a);
  float j = (y - (top + bottom) * 0.5) / max((top - bottom) * 0.5, 0.001);
  if (abs(j) < 1.0 && a > 0.015 && a < 1.11) h = max(h, 0.052 * pow(1.0 - j * j, 0.4) - 0.007 * smoothstep(0.12, 0.0, abs(j + 0.15)));
  // teeth
  for (float k = -1.0; k <= 1.0; k += 2.0) {
    float f = a * 52.0 + (k > 0.0 ? 0.0 : 0.5), g = fract(f) - 0.5;
    float len = 0.021 * (0.7 + 0.5 * fract(floor(f) * 0.618)) * smoothstep(0.03, 0.08, a) * smoothstep(0.62, 0.5, a), d = ((k > 0.0 ? lip : top) - y) * k;
    if (d > -0.004 && d < len && abs(g) < 0.36 * (1.0 - d / max(len, 1e-4))) h = max(h, 0.040);
  }
  // the opening behind the eye, the rim of the eye, and the ring of thin plates that every ichthyosaur has in it
  h -= 0.060 * smoothstep(0.028, 0.012, length(vec2(a - 0.93, y - 0.073) * vec2(1.0, 1.7))) * step(0.0, h);
  vec2 e = vec2(a - 0.775, y - 0.046);
  float r = length(e * vec2(1.0, 1.06)), w = atan(e.y, e.x) / 6.28318 * 15.0;
  if (r < 0.082) h = 0.004;
  h = max(h, 0.088 * smoothstep(0.016, 0.004, abs(r - 0.086)));
  if (r > 0.032 && r < 0.072) h = max(h, 0.040 + 0.022 * sin((r - 0.032) / 0.040 * 3.1416) - 0.018 * smoothstep(0.40, 0.5, abs(fract(w) - 0.5)) + 0.008 * (fract(w) - 0.5));
  if (h <= 0.001) discard;
  result = vec4((h + fine * 0.008 + n * 0.006) * 0.8, 0.0, 0.0, 1.0);
}`;

// ------------------------------------------------------------------------------------------- the shared things

type Uniforms = Record<string, THREE.IUniform>;
interface BakeOptions { type?: THREE.TextureDataType; format?: THREE.PixelFormat; repeat?: boolean; mipmaps?: boolean; depth?: boolean }

export type Shared = ReturnType<typeof createShared>;

export function createShared(gl: THREE.WebGLRenderer, light: boolean) {
  const disposables = new Set<{ dispose(): void }>();
  const eye = new THREE.PerspectiveCamera();
  const plane = new THREE.PlaneGeometry(2, 2);
  disposables.add(plane);
  let compiling: Promise<unknown> = Promise.resolve();

  /** Compile in the driver's own threads, for a picture of the kind of `target` (null: the canvas). */
  async function compiled(scene: THREE.Object3D, target: THREE.WebGLRenderTarget | null = null) {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const job = gl.compileAsync(scene, eye);
    gl.setRenderTarget(before);
    await (compiling = Promise.all([compiling, job]));
    await rest(true);
  }
  function material(vertexShader: string, fragmentShader: string, uniforms: Uniforms, options: THREE.ShaderMaterialParameters = {}) {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...options });
    disposables.add(m);
    return m;
  }
  /** A mesh that is never left out of the picture. */
  function mesh(g: THREE.BufferGeometry, m: THREE.Material) {
    const one = new THREE.Mesh(g, m);
    one.frustumCulled = false;
    return one;
  }
  /** The whole picture. */
  const quad = (fragmentShader: string, uniforms: Uniforms, options: THREE.ShaderMaterialParameters = {}) => mesh(plane, material(quadVertex, fragmentShader, uniforms, { depthTest: false, depthWrite: false, ...options }));

  /** Draws meshes once into a new texture. */
  async function bake(width: number, height: number, meshes: THREE.Mesh[], { type = THREE.HalfFloatType, format = THREE.RGBAFormat, repeat = true, mipmaps = true, depth = false }: BakeOptions = {}) {
    const wrap = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    const target = new THREE.WebGLRenderTarget(width, height, {
      type, format, depthBuffer: depth, generateMipmaps: mipmaps, wrapS: wrap, wrapT: wrap,
      minFilter: mipmaps ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: mipmaps ? THREE.LinearFilter : THREE.NearestFilter, anisotropy: mipmaps ? (light ? 2 : 4) : 1,
    });
    disposables.add(target);
    const scene = new THREE.Scene();
    scene.add(...meshes);
    await compiled(scene, target);
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, eye);
    gl.setRenderTarget(before);
    await rest(true);
    return target;
  }
  const picture = (fragmentShader: string, uniforms: Uniforms = {}) => mesh(plane, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: bakeVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false }));
  /** A tile from one of the height shaders of the hollow (rockHeight, pillowHeight): r height, g tint. */
  async function tile(heightShader: string, width: number, height: number) {
    const raw = await bake(width, height, [picture(heightShader)], { type: THREE.UnsignedByteType, mipmaps: false });
    const out = await bake(width, height, [picture(DECODE, { source: { value: raw.texture } })], { format: THREE.RGFormat });
    raw.dispose();
    return out.texture;
  }

  const once = <T>(make: () => Promise<T>) => { let made: Promise<T> | undefined; return () => (made ??= make()); };
  const noise = once(async () => (await bake(light ? 384 : 512, light ? 384 : 512, [picture(NOISE_TILE)], { type: THREE.UnsignedByteType })).texture);
  const mudTile = once(async () => (await bake(light ? 384 : 512, light ? 384 : 512, [picture(MUD_TILE)], { format: THREE.RedFormat })).texture);
  const rock = once(() => tile(rockHeight, light ? 512 : 768, light ? 512 : 768));
  const body = once(async () => {
    const g = await bodyGeometry(light, rest);
    disposables.add(g);
    return g;
  });
  /** The bones: their mesh, the picture of the skull, and the map of how high they all reach, which is drawn anew as they come loose. */
  const bones = once(async () => {
    const geometry = await boneGeometry(rest, light);
    disposables.add(geometry);
    const [w, width] = light ? [768, 1024] : [1024, 1536];
    const skull = (await bake(w, w / 2, [quad(skullFragment, { noise: { value: await noise() } })], { format: THREE.RedFormat, repeat: false })).texture;
    const u = { noise: { value: await noise() }, mudTile: { value: await mudTile() }, skull: { value: skull }, loose: { value: 1 } };
    // the highest one counts: no depth buffer is needed
    const highest = { depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
    const scene = new THREE.Scene().add(mesh(geometry, material(boneMapVertex, heightFragment, u, highest)), mesh(plane, material(skullMapVertex, skullMapFragment, u, highest)));
    const target = new THREE.WebGLRenderTarget(width, width / 2, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    disposables.add(target);
    await compiled(scene, target);
    let drawn = -1;
    return {
      geometry, skull, map: target.texture,
      /** 0 as in the body, 1 come apart */
      lay(loose: number) {
        if (loose === drawn) return;
        u.loose.value = drawn = loose;
        const before = gl.getRenderTarget();
        gl.setRenderTarget(target);
        gl.clear();
        gl.render(scene, eye);
        gl.setRenderTarget(before);
      },
    };
  });
  /** r: heights of the body as it lies on the floor, m; g: the bones, come apart, as mud drapes over them. */
  const flesh = once(async () => {
    const skin = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: lyingVertex, fragmentShader: heightFragment, uniforms: { swim: { value: new THREE.Vector3(0, 0, 1) } }, side: THREE.DoubleSide });
    const width = light ? 384 : 512;
    const raw = await bake(width, width / 2, [mesh(await body(), skin)], { format: THREE.RedFormat, repeat: false, depth: true });
    const { map, lay } = await bones();
    lay(1);
    const out = await bake(width, width / 2, [picture(DRAPE, { source: { value: raw.texture }, bones: { value: map }, mudTile: { value: await mudTile() } })], { format: THREE.RGFormat, repeat: false });
    raw.dispose();
    return out.texture;
  });

  /** The animal as a dark shape. Uniforms: a set of water(), which the caller also draws the water with. */
  async function animal(u: Uniforms) {
    return mesh(await body(), material(animalVertex, animalFragment, u, { side: THREE.DoubleSide }));
  }
  /** Small things that drift round the eye. Uniforms: a set of water() and { near, fall, much, tint, px }. */
  function drift(count: number, u: Uniforms) {
    const r = random(23);
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'seed']) g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, r), 3));
    disposables.add(g);
    const points = new THREE.Points(g, material(driftVertex, driftFragment, u, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    points.frustumCulled = false;
    return points;
  }

  return {
    light, material, mesh, quad, bake, tile, compiled, rest,
    /** textures and meshes, made at the first call */
    noise, rock, body, bones, flesh, animal, drift,
    /** A new set of the uniforms that WATER, MUD, DUSK, the animal and what drifts ask for. */
    water: async () => ({
      noise: { value: await noise() }, mudTile: { value: await mudTile() }, clock: { value: 0 }, eye: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3(-0.30, 0.86, -0.40).normalize() },
      bright: { value: 1 }, dim: { value: 1 }, unproject: { value: new THREE.Matrix4() }, frame: { value: new THREE.Vector4() }, screen: { value: new THREE.Vector2(1, 1) }, join: { value: 0 },
      swim: { value: new THREE.Vector3() }, near: { value: 1 }, fall: { value: 0 }, much: { value: 1 }, tint: { value: new THREE.Vector3(0.7, 0.9, 0.9) }, px: { value: 900 },
    }),
    /** Finishes a camera that has its place, direction and fov: its middle goes to the middle of the part that the card leaves free. */
    aim(camera: THREE.PerspectiveCamera, { width, height, padding }: View, u: Uniforms) {
      const [x, y] = [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2];
      camera.aspect = width / height;
      camera.setViewOffset(width, height, -x, -y, width, height);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      u.eye.value.copy(camera.position);
      u.unproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      u.frame.value.set((2 * x) / width, (-2 * y) / height, width / Math.min(width, height), height / Math.min(width, height));
      const target = gl.getRenderTarget();
      if (target) u.screen.value.set(target.width, target.height); else gl.getDrawingBufferSize(u.screen.value);
      u.px.value = u.screen.value.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
    },
    /** Resolves when no program is being compiled any more. */
    idle: () => compiling,
    dispose() {
      for (const d of disposables) d.dispose();
      disposables.clear();
    },
  };
}
