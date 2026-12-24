/**
 * What the parts of the swimmer share: one tile of noise (waves and mud), one tile of rock, the body of the animal, the
 * map of its bones, the shader code of water and mud, and the way to bake and compile without stopping the page.
 *
 * Metres, y up, the surface of the sea is y = 0. Colours are what the screen shows, without conversion.
 * Everything is computed: no picture and no model is loaded.
 */
import * as THREE from 'three';
import { bakeVertex, NOISE, rockHeight } from '../hollow/shaders';
import { bodyGeometry, boneGeometry, LENGTH, MAP, type BoneOf } from './animal';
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
/** r: soft hills, g: finer hills, b: cells with seams */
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

/** The animal in its pose. Uniforms: swim = beat of the tail, its strength, 0 swimming to 1 limp; thin = 1. */
export const POSE = /* glsl */`
in vec3 own;
uniform vec3 swim;
const float LENGTH = ${LENGTH.toFixed(1)};
float restLine(float u) { return 0.42 * sin((u - 0.1) * 3.9) - 0.713 * pow(max(u - 0.6, 0.0) / 0.4, 2.1) - 0.12; }
float wave(float u) { return swim.y * (0.035 + 0.02 * (1.0 - u) + 0.40 * u * u) * sin(u * 7.2 - swim.x + 0.6) - swim.y * 0.03 * sin(swim.x - 0.8); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** x to the snout, y to the back, z to the right */
vec3 pose(inout vec3 n) {
  float u = own.x, along = LENGTH * (0.42 - u);
  vec3 o = position - vec3(along, 0.0, 0.0);
  n = normal;
  if (own.y != 0.0) {
    float side = sign(own.y), hind = abs(own.y) - 1.0;
    float flap = mix(0.10 * sin(swim.x * 0.5 + hind * 1.5) + 0.16, 1.25 + 0.2 * side, swim.z) * side - swim.y * side * 0.06 * sin(swim.x + own.z * 1.6);
    mat2 r = turn(flap);
    o.yz = r * o.yz; n.yz = r * n.yz;
    o.x -= abs(mix(0.12 * sin(swim.x * 0.5 + hind) * swim.y, 0.1 + 0.16 * side, swim.z)) * own.z * 0.25;
  }
  const float E = 0.004;
  mat2 ry = turn(-atan((restLine(u + E) - restLine(u - E)) * swim.z / (2.0 * E * LENGTH)));
  mat2 rz = turn(-atan((wave(u + E) - wave(u - E)) / (2.0 * E * LENGTH)));
  o.xy = ry * o.xy; n.xy = ry * n.xy; o.xz = rz * o.xz; n.xz = rz * n.xz;
  return vec3(along, restLine(u) * swim.z, wave(u)) + o;
}`;
export const animalVertex = POSE + /* glsl */`
out vec3 vPos, vNormal, vOwn;
void main() {
  vec3 n;
  vec4 w = modelMatrix * vec4(pose(n), 1.0);
  vPos = w.xyz; vNormal = mat3(modelMatrix) * n; vOwn = own;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/**
 * The sea floor: heights over it in m, p = (x, z) with the resting animal round the origin, head to -x, back to -z.
 * Uniforms: shared.water() and shared.floor(). mudHeight and mudColor are the bare floor, for grave.ts and lava.ts alike.
 */
export const MUD = /* glsl */`
float mudHeight(vec2 p) {
  return 0.080 * (textureLod(noise, p * 0.21 + 0.13, 1.0).r - 0.5) + 0.020 * (texture(noise, p * 0.83 + 0.4).r - 0.5) + 0.0085 * (texture(noise, p * 3.1).r - 0.5);
}
vec3 mudColor(vec2 p) {
  float grain = texture(noise, p * 2.9).r * 0.55 + texture(noise, mat2(0.8, 0.6, -0.6, 0.8) * p * 6.1).g * 0.45;
  return mix(vec3(0.205, 0.232, 0.240), vec3(0.270, 0.288, 0.284), texture(noise, p * 0.55).g) * (0.72 + 0.56 * grain);
}`;
/** Where a floor point lies in the maps of bones and body. */
export const MAPPED = /* glsl */`
vec2 mapped(vec2 p) { return (vec2(p.x, -p.y) - vec2(0.0, ${MAP.midY.toFixed(3)})) / vec2(${MAP.x.toFixed(3)}, ${MAP.y.toFixed(3)}) * 0.5 + 0.5; }`;

/** The last picture of the grave and the first of the lava: this camera over this floor, nearly no light. */
export const LOW = { eye: [-0.3, 0.62, 4.6], look: [0.1, 0.30, 0], up: [0, 1, 0], fov: { wide: 44, tall: 60 }, mud: 0.24 } as const;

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
  result = vec4(hills(vUv, 5.0, 6, 0.55), hills(vUv + 0.37, 7.0, 5, 0.5), c.y - c.x, 1.0);
}`;
const DECODE = /* glsl */`
precision highp float;
uniform sampler2D source;
out vec4 result;
void main() { vec4 s = texelFetch(source, ivec2(gl_FragCoord.xy), 0); result = vec4((s.r * 256.0 + s.g) / 257.0, s.b, 0.0, 1.0); }`;

const MAP_POSITION = `vec4(p.x / ${MAP.x.toFixed(3)}, (p.y - ${MAP.midY.toFixed(3)}) / ${MAP.y.toFixed(3)}, 1.0 - p.z * 2.0, 1.0)`;
const boneVertex = /* glsl */`
out float height;
void main() { vec3 p = position; height = p.z; gl_Position = ${MAP_POSITION}; }`;
const heightFragment = /* glsl */`
precision highp float;
in float height;
out vec4 result;
void main() { result = vec4(max(height, 0.0), 0.0, 0.0, 1.0); }`;
/** The body as it lies on the floor, seen from above. */
const lyingVertex = POSE + /* glsl */`
out float height;
void main() { vec3 n, q = pose(n), p = vec3(-q.x, q.y, 0.13 - q.z); height = p.z; gl_Position = ${MAP_POSITION}; }`;
/** The skull as heights straight away: a = way from the tip of the snout, y = towards the crown, m. */
const skullFragment = /* glsl */`
precision highp float;
in vec2 at;
out vec4 result;
uniform sampler2D noise;
float restLine(float u) { return 0.42 * sin((u - 0.1) * 3.9) - 0.12; }
void main() {
  vec2 m = at * vec2(${MAP.x.toFixed(3)}, ${MAP.y.toFixed(3)}) + vec2(0.0, ${MAP.midY.toFixed(3)});
  float a = m.x + 2.1;
  if (a < -0.01 || a > 1.16) discard;
  float y = m.y - restLine(a / 5.0), n = texture(noise, m * 0.9).r - 0.5, fine = texture(noise, m * 3.1).r - 0.5, h = 0.0;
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
  h += fine * 0.008 + n * 0.006;
  gl_FragDepth = 1.0 - h; result = vec4(h, 0.0, 0.0, 1.0);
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
  const noise = once(async () => (await bake(light ? 384 : 512, light ? 384 : 512, [picture(NOISE_TILE)])).texture);
  const rock = once(() => tile(rockHeight, light ? 512 : 768, light ? 512 : 768));
  const body = once(async () => {
    const g = await bodyGeometry(light, rest);
    disposables.add(g);
    return g;
  });
  /** Heights of bones over the floor, m, seen from above; `mapped()` finds a place in it. Nothing outside: clamp the place. */
  async function boneMap(only?: (b: BoneOf) => boolean, width = light ? 1024 : 1536) {
    const g = boneGeometry(only);
    await rest(true);
    const meshes = [mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: boneVertex, fragmentShader: heightFragment, side: THREE.DoubleSide }))];
    if (!only) meshes.push(mesh(plane, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: quadVertex, fragmentShader: skullFragment, uniforms: { noise: { value: await noise() } } })));
    const map = await bake(width, width / 2, meshes, { format: THREE.RedFormat, repeat: false, depth: true });
    g.dispose();
    return map.texture;
  }
  const bones = once(() => boneMap());
  /** Heights of the body as it lies on the floor, m. */
  const flesh = once(async () => {
    const skin = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: lyingVertex, fragmentShader: heightFragment, uniforms: { swim: { value: new THREE.Vector3(0, 0, 1) } }, side: THREE.DoubleSide });
    return (await bake(768, 384, [mesh(await body(), skin)], { format: THREE.RedFormat, repeat: false, depth: true })).texture;
  });

  return {
    light, material, mesh, quad, bake, tile, compiled, rest,
    /** textures and meshes, made at the first call */
    noise, rock, body, bones, boneMap, flesh,
    /** A new set of the uniforms that WATER asks for. */
    water: async () => ({
      noise: { value: await noise() }, clock: { value: 0 }, eye: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3(-0.30, 0.86, -0.40).normalize() },
      bright: { value: 1 }, dim: { value: 1 }, unproject: { value: new THREE.Matrix4() },
    }),
    /** Puts a camera into the uniforms after its place, up and fov are set. `shift`: middle of the picture away from the middle of the free part, share of width and height. */
    aim(camera: THREE.PerspectiveCamera, look: THREE.Vector3, { width, height }: View, u: { eye: THREE.IUniform; unproject: THREE.IUniform }, shift: [number, number] = [0, 0]) {
      camera.aspect = width / height;
      camera.lookAt(look);
      camera.setViewOffset(width, height, -shift[0] * width, shift[1] * height, width, height);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      u.eye.value.copy(camera.position);
      u.unproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    },
    /** Resolves when no program is being compiled any more. */
    idle: () => compiling,
    dispose() {
      for (const d of disposables) d.dispose();
      disposables.clear();
    },
  };
}
