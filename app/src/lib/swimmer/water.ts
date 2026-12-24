/**
 * Under water between the reefs. We look up: a long dark body crosses the light. Then it stops beating and sinks towards
 * us with the last of the light, until it is only a dark shape. grave.ts goes on from that shape (limp() in shared.ts).
 */
import * as THREE from 'three';
import { random } from '../hollow/shape';
import type { MakePart } from './part';
import { DUSK, limp, smooth, WATER, way } from './shared';

const waterFragment = WATER + DUSK + /* glsl */`
in vec2 at;
out vec4 color;
uniform mat4 unproject;
uniform sampler2D mudTile;
uniform float join;
/** Slope of small waves whose crests lie across \`a\`. */
vec2 ripples(vec2 p, float a, float size, float run) {
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 long_ = vec2(1.0, 0.5) * size, q = (p * turn) * long_ + vec2(run, 0.0), e = vec2(0.005, 0.0);
  float h = texture(mudTile, q).r;
  return turn * (vec2(texture(mudTile, q + e).r - h, texture(mudTile, q + e.yx).r - h) / e.x * long_ * 2.3);
}
void main() {
  vec4 w = unproject * vec4(at, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - eye);
  vec3 c = open(d);
  float far = 60.0;
  if (d.y > 0.03 && bright > 0.02) {
    far = -eye.y / d.y;
    vec2 p = eye.xz + d.xz * far;
    // long waves, and on them ripples from two layers of a tile that run past each other
    vec2 slope = vec2(0.0), bend = (vec2(textureLod(noise, p / 31.0 + clock * 0.003, 3.0).r, textureLod(noise, p.yx / 31.0 + 0.4, 3.0).r) - 0.5) * 7.0;
    for (int i = 0; i < 5; i++) {
      float f = float(i), len = 14.0 * pow(0.66, f), a = 1.05 + 1.1 * sin(f * 2.4 + 1.0);
      vec2 dir = vec2(cos(a), sin(a));
      float phase = dot(p + bend * min(0.7, 0.11 * len), dir) * 6.2832 / len + clock * 2.9 / sqrt(len) + f * 1.7;
      slope += dir * (cos(phase) + 0.35 * cos(2.0 * phase + 0.6)) * 0.062;
    }
    slope += ripples(p, 1.02, 0.050, clock * 0.020) + ripples(p + 7.0, 0.35, 0.071, clock * 0.017);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    // the window to the sky: beyond 48.6 degrees the surface is a mirror
    float inside = smoothstep(0.59, 0.73, dot(d, n));
    float toSun = length(d.xz / d.y + slope * 1.1 - sun.xz / sun.y);
    vec3 sky = mix(vec3(0.36, 0.61, 0.64), vec3(0.86, 0.87, 0.80), exp(-toSun * toSun * 2.2)) + vec3(0.50, 0.44, 0.34) * exp(-toSun * toSun * 16.0);
    sky *= 1.0 + clamp(slope.x * 0.9 - slope.y * 0.7, -0.35, 0.5) * 0.62;
    vec3 mirror = open(vec3(d.x, -d.y * 0.30, d.z)) * 1.1 * (1.0 + clamp(slope.x - slope.y, -0.4, 0.4) * 1.3);
    // red goes first when the light goes
    vec3 left = exp(-LOSS * far * 0.50) * pow(vec3(bright), vec3(1.7, 1.0, 0.85));
    c = mix(mirror, sky, inside) * left + c * (1.0 - left);
  }
  c += SHAFT * shafts(d, far, STEPS) * 0.9;
  // behind the card, left or below, the bright patches are held down: its text is white
  float card = smoothstep(-0.10, 1.00, frame.x > 0.01 ? frame.x - at.x : (frame.y - at.y) * step(0.01, frame.y));
  c *= (1.0 - 0.15 * card) / (1.0 + 0.9 * card * dot(c, vec3(0.2, 0.7, 0.1)));
  color = vec4(finish(mix(c, dusk(at), join)), 1.0);
}`;

const fishVertex = /* glsl */`
in vec4 slot;
in vec3 seed;
uniform float clock, turned;
uniform vec3 head, tail, shoal;
out vec3 vPos, vNormal;
/** a ring that turns, with lumps and gaps; it opens where the animal comes */
vec3 place(float t) {
  float a = slot.x + (t * 0.10 + turned) * (1.15 - 0.35 * slot.y), r = 1.5 + 4.1 * slot.y;
  r *= 1.0 + 0.20 * sin(a * 3.0 + t * 0.05) + 0.12 * sin(a * 5.0 - t * 0.07 + 2.0);
  vec3 p = shoal + vec3(cos(a) * r * 1.5, slot.z * (1.2 + 0.22 * r) + 0.9 * sin(a * 2.0 + t * 0.11), sin(a) * r);
  p += 0.22 * vec3(sin(t * 0.7 + seed.x * 6.0), sin(t * 0.9 + seed.y * 6.0), sin(t * 0.8 + seed.z * 6.0));
  vec3 way = head - tail;
  float k = clamp(dot(p - tail, way) / dot(way, way), 0.0, 1.0);
  vec3 off = p - (tail + way * k);
  float d = length(off) + 1e-4, wide = mix(1.0, 3.1, smoothstep(0.0, 0.7, k));
  return p + off / d * (sqrt(d * d + wide * wide * exp(-d * d / 22.0)) - d);
}
void main() {
  vec3 p = place(clock), f = normalize(place(clock + 0.12) - p + vec3(1e-5, 0.0, 0.0));
  vec3 s = normalize(cross(f, vec3(0.0, 1.0, 0.0))), up = cross(s, f);
  float roll = 0.5 * sin(clock * 0.9 + seed.z * 20.0), size = 0.135 * (0.75 + 0.5 * seed.x);
  vec3 side = s * cos(roll) + up * sin(roll);
  up = up * cos(roll) - s * sin(roll);
  vec3 q = position;
  q.z += sin(clock * 11.0 + seed.y * 40.0 + position.x * 4.0) * 0.08 * (0.6 - position.x);
  vPos = p + (f * q.x + up * q.y + side * q.z) * size;
  vNormal = f * normal.x + up * normal.y + side * normal.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
const fishFragment = WATER + /* glsl */`
in vec3 vPos, vNormal;
out vec4 color;
void main() {
  vec3 n = normalize(vNormal), v = vPos - eye;
  float t = length(v);
  v /= t;
  if (dot(n, v) > 0.0) n = -n;
  vec3 r = reflect(v, n);
  vec3 c = open(vec3(r.x, r.y * 0.6, r.z)) * 0.42 + vec3(0.9, 1.0, 0.94) * pow(max(dot(r, sun), 0.0), 7.0) * 0.6 * bright;
  color = vec4(finish(inWater(c, v, t, 3)), 1.0);
}`;
/** A small slim fish, 1 long. */
function fishGeometry(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  const [position, normal, index]: number[][] = [[], [], []];
  for (const [i, [x, r]] of [[0.5, 0], [0.38, 0.085], [0.15, 0.15], [-0.12, 0.13], [-0.34, 0.05], [-0.42, 0.03]].entries()) {
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 2;
      position.push(x, Math.cos(a) * r, Math.sin(a) * r * 0.42);
      normal.push(0, Math.cos(a) * 0.5, Math.sin(a));
      const [k, l] = [i * 6 + j, i * 6 + ((j + 1) % 6)];
      if (i < 5) index.push(k, l, k + 6, l, l + 6, k + 6);
    }
  }
  index.push(36, 37, 38, 36, 38, 39);
  position.push(-0.38, 0, 0, -0.6, 0.15, 0, -0.52, 0, 0, -0.6, -0.15, 0);
  for (let i = 0; i < 4; i++) normal.push(0, 0, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  const r = random(11);
  g.setAttribute('slot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => [r() * 6.2832, r() ** 0.75, (r() + r() + r()) / 1.5 - 1, 0][i % 4]), 4));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 3 }, r), 3));
  g.instanceCount = count;
  return g;
}

const DEG = Math.PI / 180;
/** The living animal: t, place, heading, pitch, roll. It comes out of the far blue and passes over us. */
const SWIM = {
  wide: way([[0, 8.6, -10.4, -10.5, 198, 0, -4], [0.14, 6.4, -11.2, -7.2, 198, 0, 0], [0.28, 3.4, -12.5, -2.6, 200, 1, 6], [0.42, 1.0, -13.3, 1.2, 196, 3, 14], [0.55, -0.7, -13.4, 2.0, 186, 4, 16], [0.68, -1.9, -13.1, 1.9, 180, 4, 14], [1, -3.4, -13.0, 1.8, 176, 5, 0]]),
  tall: way([[0, 7, -9, -15, 215, 0, 0], [0.14, 4.6, -10, -12, 218, 0, -4], [0.28, 2.2, -11.4, -7.5, 226, 0, 4], [0.42, 0.2, -12.2, -3.2, 236, 2, 8], [0.55, -1.0, -12.4, -0.6, 244, 3, 8], [0.68, -1.5, -12.2, 0.8, 250, 4, 4], [1, -2, -12, 2, 252, 5, 0]]),
};
/** Where we look: t, direction. */
const LOOK = {
  wide: way([[0, 0.25, 0.62, -3], [0.14, 0.25, 0.8, -2.8], [0.3, 0.1, 1.35, -2.1], [0.45, -0.25, 1.7, -1.6], [0.62, -0.4, 1.8, -1.4], [1, -0.1, 2.6, -0.9]]),
  tall: way([[0, 0.3, 0.62, -3], [0.14, 0.3, 0.85, -2.8], [0.3, 0.05, 1.5, -2.0], [0.45, -0.3, 1.9, -1.5], [0.62, -0.3, 1.9, -1.3], [1, -0.1, 2.6, -0.9]]),
};

export const createWater: MakePart = ({ gl, light, shared }) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 200);
  let u: Awaited<ReturnType<typeof shared.water>>;
  const own = { head: { value: new THREE.Vector3() }, tail: { value: new THREE.Vector3() }, shoal: { value: new THREE.Vector3() }, turned: { value: 0 } };
  let animal: THREE.Mesh;
  let fish: THREE.Mesh;
  let geometry: THREE.InstancedBufferGeometry;
  const [e, q, q2, p, p2, one] = [new THREE.Euler(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const m = new THREE.Matrix4();
  return {
    async warm() {
      u = await shared.water();
      const water = shared.quad(waterFragment, u, { defines: { STEPS: light ? 12 : 22 } });
      animal = await shared.animal(u);
      geometry = fishGeometry(light ? 150 : 260);
      fish = shared.mesh(geometry, shared.material(fishVertex, fishFragment, { ...u, ...own }, { side: THREE.DoubleSide }));
      const all = [water, animal, fish, shared.drift(light ? 400 : 900, u)];
      all.forEach((o, i) => { o.renderOrder = i; });
      scene.add(...all);
      await shared.compiled(scene);
    },
    draw(t, clock, view) {
      const kind = view.tall ? 'tall' : 'wide';
      const [dies, sinks] = [smooth(0.6, 0.78, t), smooth(0.66, 0.98, t)];
      u.clock.value = clock;
      u.bright.value = 1 - 0.985 * smooth(0.7, 0.99, t);
      u.join.value = smooth(0.84, 1, t);
      u.fall.value = -6 * sinks;
      u.swim.value.set(clock * 2.1 * (1 - dies) + t * 14, 1 - dies, 0.92 * smooth(0.66, 0.96, t));

      camera.fov = view.tall ? 66 - 6 * sinks : 52 - 8 * sinks;
      camera.position.set(0, -18.6 - 0.5 * t, 6 - 2 * t);
      p.fromArray(LOOK[kind](t)).add(camera.position);
      camera.lookAt(p);
      shared.aim(camera, view, u);

      const k = SWIM[kind](t);
      p.set(k[0], k[1], k[2]);
      q.setFromEuler(e.set(k[5] * DEG, k[3] * DEG, k[4] * DEG, 'YZX'));
      m.multiplyMatrices(camera.matrixWorld, limp(view.tall)).decompose(p2, q2, one);
      animal.position.lerpVectors(p, p2, sinks);
      animal.quaternion.slerpQuaternions(q, q2, sinks);
      animal.updateMatrixWorld();

      own.head.value.set(2.6, 0, 0).applyMatrix4(animal.matrixWorld);
      own.tail.value.set(-6.5, 0, 0).applyMatrix4(animal.matrixWorld);
      own.shoal.value.set(view.tall ? -0.6 : 1.5 - 2 * smooth(0, 0.4, t), -13.6 + 1.5 * t, -5.5 + 3 * smooth(0, 0.5, t));
      own.turned.value = t * 1.3;
      fish.visible = t < 0.9;
      gl.render(scene, camera);
    },
    dispose() { geometry?.dispose(); },
  };
};
