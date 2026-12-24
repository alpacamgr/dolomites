/**
 * The grave: the dark shape from water.ts comes to rest on the sea floor, becomes bones from the head to the tail, and
 * mud covers them grain by grain, while the eye goes down to the floor and the light goes out. The last picture is LOW in
 * shared.ts: nearly black mud seen low along the floor, where lava.ts goes on.
 *
 * Here the floor is y = 0. The body is a mesh as long as it sinks; once it lies there, it, the bones and the mud are one
 * field of heights, so that the bones come out of the flesh and the mud comes over the bones without a seam.
 */
import * as THREE from 'three';
import { random } from '../hollow/shape';
import { lie } from './animal';
import type { MakePart } from './part';
import { clamp, DUSK, limp, LOW, MAPPED, MUD, smooth, WATER, way } from './shared';

const floorFragment = WATER + DUSK + MUD + MAPPED + /* glsl */`
in vec2 at;
out vec4 color;
uniform mat4 unproject;
uniform sampler2D bones, flesh;
/** a light low over the floor, xyz and strength; the place it shines on */
uniform vec4 lamp;
uniform vec2 spot;
/** how high the mud stands over the first floor, m, and how much of it lies as single grains on the bones */
uniform float mud, dust;
/** where along the body the flesh is giving way, 0 head to 1 tail; the body's height over the floor while it sinks */
uniform float front, lift;
uniform float join;
bool outside(vec2 q) { return any(greaterThan(abs(q - 0.5), vec2(0.498))); }
float boneAt(vec2 p, float lod) { vec2 q = mapped(p); return outside(q) ? 0.0 : textureLod(bones, q, lod).r; }
/** What is left of the flesh: it sinks between the ribs first. */
float left(vec2 p) {
  if (front > 1.4) return 0.0;
  float u = (p.x + 2.1) / 5.0;
  if (abs(u - front + 0.07) > 0.21) return step(front, u);
  u += (textureLod(noise, p * 0.9 + 0.2, 0.0).r - 0.5) * 0.16 + (textureLod(noise, p * 3.7, 0.0).a - 0.5) * 0.05;
  return smoothstep(front - 0.17, front + 0.03, u);
}
/** x: mud, y: bone, z: flesh */
vec3 heights(vec2 p, float lod) {
  vec2 q = mapped(p);
  float bed = mudHeight(p) + mud;
  if (outside(q)) return vec3(bed, -1.0, -1.0);
  vec2 f = textureLod(flesh, q, 0.0).rg;
  if (f.r + f.g < 0.0005) return vec3(bed, -1.0, -1.0);
  float stays = lift > 0.004 ? 1.0 : left(p), body = lift > 0.004 ? 0.0 : f.r * stays, bone = textureLod(bones, q, lod).r;
  if (bone > 0.0015) bone -= 0.11 * smoothstep(0.25, 0.7, stays);
  // mud lies thicker against what it meets, and keeps a trace of what is under it
  bed += f.g * mix(0.45, 0.30, smoothstep(0.01, 0.09, mud)) * (1.0 - stays);
  return vec3(bed, bone > 0.0015 ? bone : -1.0, lift > 0.004 || f.r < 0.002 ? -1.0 : body - 0.02);
}
float ground(vec2 p) { vec3 h = heights(p, 0.0); return max(h.x, max(h.y, h.z)); }
void main() {
  vec4 w = unproject * vec4(at, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - eye), far = dusk(at) * join + open(d) * (1.0 - join);
  float top = max(0.10 + mud, front < 1.3 && lift <= 0.004 ? 0.30 : 0.13), t = (eye.y - top) / max(-d.y, 1e-4);
  if (d.y > -0.004 || t > 26.0 || join > 0.995) { color = vec4(finish(far), 1.0); return; }
  // walk down to the ground, in steps that grow with the height over it
  float end = min((eye.y - mud + 0.08) / -d.y, 30.0), last = t, step_ = (end - t) / float(WALK);
  vec3 p = eye + d * t;
  for (int i = 0; i < WALK; i++) {
    float over = p.y - ground(p.xz);
    if (over < 0.0 || t > end) break;
    last = t;
    t += max(step_ * 0.55, over * 0.8);
    p = eye + d * t;
  }
  for (int i = 0; i < 5; i++) { float m = (last + t) * 0.5; p = eye + d * m; if (p.y < ground(p.xz)) t = m; else last = m; }
  p = eye + d * t;
  vec2 q = p.xz;
  vec3 own = heights(q, 0.0);
  float h = max(own.x, max(own.y, own.z));
  float isFlesh = smoothstep(-0.012, 0.010, own.z - max(own.x, own.y)), isBone = (1.0 - isFlesh) * smoothstep(-0.0015, 0.0025, own.y - own.x);
  // the tile of mud is coarse: its slope is read over a texel, and grains are added
  float e = max(mix(0.012, 0.0024, max(isBone, isFlesh)), t * 0.0009);
  vec2 steep = vec2(ground(q - vec2(e, 0.0)) - ground(q + vec2(e, 0.0)), ground(q - vec2(0.0, e)) - ground(q + vec2(0.0, e))) / (2.0 * e);
  float most = mix(0.6, 6.0, max(isBone, isFlesh));     // no bright line of mud along the body
  vec3 n = normalize(vec3(clamp(steep, -most, most), 1.0)).xzy;

  n = normalize(n + vec3(texture(noise, q * 4.1).a - 0.5, 0.0, texture(noise, q.yx * 4.7 + 0.3).a - 0.5) * mix(0.30, 0.10, isBone));

  // how much of the water above a place sees
  float ao = 1.0 - max(boneAt(q, 1.5) - h, 0.0) * 6.0 - max(boneAt(q, 3.0) - h, 0.0) * 5.0, turned = dither(gl_FragCoord.xy);
  for (int i = 0; i < AROUND; i++) {
    float a = (float(i) + turned) * 6.2832 / float(AROUND);
    vec2 o = vec2(cos(a), sin(a));
    ao -= (max(ground(q + o * 0.032) - h, 0.0) * 12.0 + max(ground(q + o * 0.10) - h, 0.0) * 4.0) / float(AROUND);
  }
  ao = clamp(ao, 0.12, 1.0);
  // long shadows of a low light
  vec3 l = lamp.xyz - p;
  l = normalize(l);
  float lit = 1.0, g = dither(gl_FragCoord.xy + 3.0), run = min(4.0, (0.32 + lift) / max(l.y, 0.05));
  for (int i = 0; i < SHADE; i++) {
    float k = (float(i) + g) / float(SHADE);
    k *= k;
    vec3 a = p + l * (run * k + 0.004);
    float soft = 0.018 + 0.110 * k + 0.12 * lift, over = ground(a.xz) - a.y;
    if (lift > 0.004) {
      // the body is still over the floor: it blocks between its belly and its back
      vec2 s = mapped(a.xz);
      float back = outside(s) ? 0.0 : textureLod(flesh, s, clamp(1.0 + 2.0 * lift, 0.0, 5.0)).r;
      if (back > 0.01) over = max(over, min(back - 0.02 + lift - a.y, a.y - lift + 0.10));
    }
    lit = min(lit, 1.0 - smoothstep(0.0, soft, over));
  }
  float grain = texture(noise, q * 2.9).r * 0.55 + texture(noise, mat2(0.8, 0.6, -0.6, 0.8) * q * 6.1).g * 0.45, fine = texture(noise, q * 5.3 + 0.4).a, worn = texture(noise, q * 2.3).r;
  vec3 soil = mudColor(q) * (0.90 + 0.20 * fine);
  vec3 bone = mix(vec3(0.68, 0.58, 0.445), vec3(0.93, 0.87, 0.755), worn * 0.7 + 0.3 * grain) * (0.80 + 0.34 * grain);
  bone *= mix(vec3(0.62, 0.56, 0.50), vec3(1.0), smoothstep(0.0, 0.022, own.y - own.x));     // stained where it meets the mud
  // grains settle where it is flat, first in patches, then everywhere
  float grains = smoothstep(0.0, 0.10, dust * 1.35 - (0.55 * fine + 0.35 * worn + 0.35 * (1.0 - n.y) + 0.1)) * isBone;
  bone = mix(bone, soil * 1.1, grains);
  vec3 skin = vec3(0.020, 0.030, 0.036) * (0.6 + 0.8 * grain) * (0.6 + 0.4 * n.y);
  vec3 base = mix(soil, bone, isBone);

  vec2 away = (q - spot) * vec2(0.80, 1.0);
  float pool = exp(-dot(away, away) * 0.150) * (1.0 - smoothstep(2.6, 7.0, length(q - spot)));
  vec3 WARM = vec3(1.0, 0.89, 0.74), COOL = vec3(0.30, 0.50, 0.62), over = normalize(l - d);
  vec3 c = base * WARM * max(dot(n, l), 0.0) * lit * pool * 3.7;
  c += base * WARM * vec3(1.0, 0.72, 0.5) * isBone * (1.0 - grains) * (1.0 - lit * 0.6) * 0.16 * pool * ao;            // light inside the bone
  c += base * COOL * ao * (0.62 + 0.38 * n.y) * 0.34 * (0.35 + 0.65 * pool);
  c += WARM * pow(max(dot(n, over), 0.0), 34.0) * 0.11 * isBone * (1.0 - grains) * lit * pool;
  c = mix(c, skin * (0.35 + 0.65 * ao) * (0.4 + 0.6 * pool), isFlesh);
  c *= lamp.w;
  vec3 stay = exp(-LOSS * (t * 0.5 + max(t - 6.0, 0.0) * 2.2)) * (1.0 - join);
  color = vec4(finish(c * stay + far * (1.0 - stay)), 1.0);
}`;

/** Flakes that leave the body where the flesh gives way. They live as long as \`front\` moves over them. */
const flakeVertex = /* glsl */`
in vec3 seed;
uniform float front, clock, px;
uniform vec3 eye;
out float vAlpha, vTone;
void main() {
  float age = (front - (position.x + 2.1) / 5.0 + 0.02) / (0.16 + 0.22 * seed.x), rise = max(age, 0.0);
  vec3 p = position + vec3(0.30 * rise * (seed.y - 0.2), 0.05 + 0.75 * rise * (0.4 + seed.x), 0.35 * rise * (seed.z - 0.5));
  p.xz += 0.10 * rise * vec2(sin(clock * 0.5 + seed.y * 9.0 + rise * 5.0), cos(clock * 0.4 + seed.z * 9.0 + rise * 4.0));
  vec4 q = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * q;
  float s = (0.005 + 0.016 * seed.z * seed.z) * px / -q.z;
  gl_PointSize = clamp(s, 1.5, 14.0);
  vAlpha = smoothstep(0.0, 0.10, age) * smoothstep(1.0, 0.45, age) * min(1.0, s / 1.5) * 0.85;
  vTone = seed.y;
}`;
const flakeFragment = /* glsl */`
precision highp float;
in float vAlpha, vTone;
out vec4 color;
uniform vec4 lamp;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.25, length(q * vec2(1.0, 1.0 + vTone))) * vAlpha * min(1.0, lamp.w * 1.3);
  color = vec4(mix(vec3(0.020, 0.030, 0.036), vec3(0.16, 0.17, 0.16), vTone * vTone) * a, a);
}`;

/** The eye goes round a point: t, point, distance, height as an angle, direction as an angle (0 = from the belly side). */
const orbit = ({ eye, look }: { eye: readonly number[]; look: readonly number[] }, turn: number): number[] => {
  const [x, y, z] = eye.map((v, i) => v - look[i]);
  const l = Math.hypot(x, y, z);
  return [...look, l, Math.asin(y / l), Math.atan2(x, z) || turn];
};
const VIEW = {
  wide: way([[0, 0.1, 0.4, 0.05, 8.6, 1.30, 0], [0.17, -0.1, 0.1, 0.1, 5.4, 1.30, 0], [0.30, -1.05, 0.05, 0.12, 3.3, 1.26, 0], [0.42, -0.1, 0.05, 0.12, 3.7, 1.24, 0], [0.56, 0.52, 0.05, 0.1, 5.9, 1.24, 0], [0.68, 0.30, 0.06, 0.1, 5.0, 1.02, 0.02], [0.84, 0.25, 0.14, 0.05, 4.4, 0.42, 0.03], [1, ...orbit(LOW.wide, 0)]]),
  tall: way([[0, 0.3, 0.4, 0, 9.4, 1.40, Math.PI / 2], [0.17, 0.1, 0.1, 0, 6.4, 1.40, Math.PI / 2], [0.30, -1.0, 0.05, 0.1, 3.7, 1.38, Math.PI / 2], [0.42, -0.1, 0.05, 0.1, 4.2, 1.36, Math.PI / 2], [0.56, 0.4, 0.05, 0.05, 6.6, 1.32, Math.PI / 2], [0.68, 0.35, 0.06, 0, 5.9, 1.06, 1.56], [0.84, 0.25, 0.14, 0, 4.9, 0.42, 1.54], [1, ...orbit(LOW.tall, Math.PI / 2)]]),
};
/** The dead animal on its side on the floor, head to -x. */
const LYING = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0));

export const createGrave: MakePart = ({ gl, light, shared }) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 60);
  let u: Awaited<ReturnType<typeof shared.water>>;
  const own = {
    bones: { value: null as THREE.Texture | null }, flesh: { value: null as THREE.Texture | null }, lamp: { value: new THREE.Vector4() }, spot: { value: new THREE.Vector2() },
    mud: { value: 0 }, dust: { value: 0 }, front: { value: 0 }, lift: { value: 0 },
  };
  let animal: THREE.Mesh;
  let flakes: THREE.Points;
  const [p, p2, one] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [q, q2] = [new THREE.Quaternion(), new THREE.Quaternion()];
  const m = new THREE.Matrix4();
  const place = (t: number, tall: boolean) => {
    const [x, y, z, far, high, side] = VIEW[tall ? 'tall' : 'wide'](t);
    camera.position.set(x + far * Math.cos(high) * Math.sin(side), y + far * Math.sin(high), z + far * Math.cos(high) * Math.cos(side));
    camera.fov = LOW[tall ? 'tall' : 'wide'].fov;
    camera.lookAt(p.set(x, y, z));
  };

  /** Flakes start on the body: along the back and belly of the resting animal. */
  function flakeGeometry(count: number) {
    const r = random(31);
    const g = new THREE.BufferGeometry();
    const position = Array.from({ length: count }, () => {
      const s = 0.02 + 0.9 * r();
      const [x, y] = lie(s, (r() - 0.55) * 0.34 * Math.sin(Math.min(1, s * 2.4) * Math.PI * 0.85) + 0.02 * (r() - 0.5));
      return [x, 0.12, -y];
    }).flat();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(position.map(() => r()), 3));
    return g;
  }

  return {
    async warm() {
      u = await shared.water();
      own.bones.value = await shared.bones();
      own.flesh.value = await shared.flesh();
      const all = { ...u, ...own };
      const floor = shared.quad(floorFragment, all, { defines: { WALK: light ? 12 : 26, SHADE: light ? 10 : 26, AROUND: light ? 3 : 6 } });
      animal = await shared.animal(u);
      flakes = new THREE.Points(flakeGeometry(light ? 260 : 700), shared.material(flakeVertex, flakeFragment, all, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
      flakes.frustumCulled = false;
      const list = [floor, animal, flakes, shared.drift(light ? 400 : 1000, u)];
      list.forEach((o, i) => { o.renderOrder = i; });
      scene.add(...list);
      await shared.compiled(scene);
    },
    draw(t, clock, view) {
      const lands = smooth(0, 0.2, t);
      // where the body comes from: the hand-over pose, seen with the first camera
      place(0, view.tall);
      shared.aim(camera, view, u);
      m.multiplyMatrices(camera.matrixWorld, limp(view.tall)).decompose(p, q, one);
      m.copy(LYING).setPosition(0, 0.1, 0).decompose(p2, q2, one);
      animal.position.lerpVectors(p, p2, lands);
      animal.quaternion.slerpQuaternions(q, q2, lands);
      animal.updateMatrixWorld();
      own.lift.value = t < 0.2 ? Math.max(0.005, animal.position.y - 0.1) : 0;
      animal.visible = t < 0.2;

      place(t, view.tall);
      shared.aim(camera, view, u);
      u.clock.value = clock;
      u.bright.value = 0;
      u.join.value = 1 - smooth(0, 0.15, t);
      u.swim.value.set(0, 0, 0.92 + 0.08 * lands);
      own.front.value = t < 0.2 ? -0.2 : -0.12 + 1.32 * clamp((t - 0.21) / 0.35) + (t > 0.57 ? 1 : 0);
      own.dust.value = 0.9 * smooth(0.57, 0.86, t);
      own.mud.value = LOW.mud * (0.42 * smooth(0.57, 0.80, t) + 0.58 * smooth(0.76, 1, t));
      const gone = smooth(0.78, 1, t);
      own.lamp.value.set(-2.7 + 0.6 * smooth(0.2, 0.6, t), 1.75, -2.6, smooth(-0.10, 0.15, t) * (1 - 0.86 * gone));
      own.spot.value.set(-0.2 + 0.5 * smooth(0.25, 0.6, t), 0.1);
      flakes.visible = t > 0.2 && t < 0.72;
      const falling = smooth(0.52, 0.66, t);
      u.near.value = 0.75;
      u.fall.value = 3.2 * t;
      u.much.value = 0.35 + 0.75 * falling;
      u.tint.value.set(0.55, 0.62, 0.58).multiplyScalar((0.35 + 0.65 * falling) * (0.3 + 0.7 * own.lamp.value.w));
      gl.render(scene, camera);
    },
    dispose() { flakes?.geometry.dispose(); },
  };
};
