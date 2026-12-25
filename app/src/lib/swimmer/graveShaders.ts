/** Shaders of the grave: the floor of mud, the bones on it, the flesh over them and the flakes that leave it. */
import { ANIMAL, DUSK, LAID, LIFT, LOW, MAPPED, MUD, SKULL_BOX, SKULL_LAID, WATER } from './shared';

/** Where the eye of the skull lies on the floor: the mud comes there last. */
const EYE = [-1.665, 0.030];

/** The flesh as it goes. */
const FRONT = MAPPED + /* glsl */`
/** where along the body it is giving way, 0 head to 1 tail; the body's height over the floor while it sinks */
uniform float front, lift;
bool outside(vec2 q) { return any(greaterThan(abs(q - 0.5), vec2(0.498))); }
/** 1 in the maps, 0 at their edge: a blurred look into them ends softly */
float inMap(vec2 q) { vec2 d = smoothstep(0.5, 0.44, abs(q - 0.5)); return d.x * d.y; }
/** What is left of the flesh at a place of the floor, 0 to 1. */
float stays(vec2 p) {
  float u = (p.x + 2.1) / 5.0;
  // the belly goes before the back
  u += 0.22 * clamp(-p.y, -0.05, 0.30) - 0.03;
  u += (textureLod(noise, p * 0.55 + 0.2, 1.0).r - 0.5) * 0.10 + (textureLod(noise, p * 1.9, 1.0).g - 0.5) * mix(0.045, 0.13, smoothstep(-1.5, -0.9, p.x));
  return smoothstep(front - 0.075, front + 0.055, u);
}`;
/** What the floor and the bones have in common: how high everything stands, and the light. */
const GRAVE = WATER + DUSK + MUD + FRONT + /* glsl */`
uniform sampler2D bones, flesh;
/** a light low over the floor, xyz and strength; the place it shines on */
uniform vec4 lamp;
uniform vec2 spot;
/** how much of the mud has come down, 0 to 1 */
uniform float mud;
uniform float join;
/** The mud that has come down on a place, m. It comes from the tail, in soft drifts, and to the eye last. */
float fallen(vec2 p) {
  // round at the eye itself: a point there would stay as a hole in the mud
  vec2 o = (p - vec2(${EYE[0]}, ${EYE[1]})) * vec2(1.0, 1.4);
  float late = 1.0 - 0.38 * (pow(dot(o, o) + 0.0064, 0.325) - 0.194);
  late += (0.07 * sin(p.x * 2.3 + 1.6 * sin(p.y * 1.9 + 0.5)) + 0.05 * sin(p.y * 3.7 - p.x * 1.7 + 2.0)) * smoothstep(1.0, 0.7, late);
  float s = clamp(mud * 3.4 - 2.4 * clamp(late, 0.0, 1.0), 0.0, 1.0);
  return ${LOW.mud} * s * s * (3.0 - 2.0 * s);
}
float bed(vec2 p) {
  float h = mudHeight(p) + fallen(p);
  vec2 q = mapped(p);
  if (outside(q)) return h;
  // mud keeps a trace of what is under it
  return h + textureLod(flesh, q, 0.0).g * 0.30 * smoothstep(0.0, 0.35, mud);
}
/** how high bone reaches, m; -1 without */
float boneAt(vec2 p, float lod) { vec2 q = mapped(p); return outside(q) ? -1.0 : textureLod(bones, q, lod).r - ${LIFT.toFixed(2)}; }
/** How much of the lamp reaches a point: past the bones, and past the body between its belly and its back. */
float lampAt(vec3 p, vec3 l, float start) {
  float lit = 1.0, g = dither(gl_FragCoord.xy + 3.0), run = min(3.6, (0.30 + lift) / max(l.y, 0.05));
  for (int i = 0; i < SHADE; i++) {
    float k = (float(i) + g) / float(SHADE);
    k *= k;
    vec3 a = p + l * (run * k + start);
    vec2 q = mapped(a.xz);
    float over = boneAt(a.xz, 0.5 + 2.0 * k) - a.y - 0.004;
    if (front < 1.3) {
      float left = stays(a.xz), back = textureLod(flesh, q, 1.0 + 2.0 * min(lift + k, 1.2)).r * inMap(q) * left;
      over -= left;
      // the map is coarser than the outline of the body: close to the body only what surely lies inside it counts
      float inside = back - 0.06 * smoothstep(-1.9, -1.4, a.x) + smoothstep(0.02, 0.10, k);
      if (back > 0.004) over = max(over, min(min(back - 0.01 + lift - a.y, a.y - lift + 0.10), inside));
    }
    lit = min(lit, 1.0 - smoothstep(0.0, 0.012 + 0.10 * k + 0.12 * lift, over));
  }
  return lit;
}
const vec3 WARM = vec3(1.0, 0.89, 0.74), COOL = vec3(0.30, 0.50, 0.62);
float poolAt(vec2 q) { vec2 a = (q - spot) * vec2(0.80, 1.0); return exp(-dot(a, a) * 0.150) * (1.0 - smoothstep(2.6, 7.0, length(q - spot))); }
/** Through the water to the eye. */
vec4 seen(vec3 c, float t, vec3 far) {
  vec3 stay = exp(-LOSS * (t * 0.5 + max(t - 8.0, 0.0) * 2.2)) * (1.0 - join);
  return vec4(finish(c * lamp.w * stay + far * (1.0 - stay)), 1.0);
}`;

export const floorFragment = GRAVE + /* glsl */`
in vec2 at;
out vec4 color;
uniform mat4 unproject;
void main() {
  vec4 w = unproject * vec4(at, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - eye), far = dusk(at) * join + open(d) * (1.0 - join);
  float t = (eye.y - ${(LOW.mud + 0.1).toFixed(2)}) / max(-d.y, 1e-4);
  if (d.y > -0.004 || t > 26.0 || join > 0.995) { color = vec4(finish(far), 1.0); return; }
  // walk down to the ground, in steps that grow with the height over it
  float end = min((eye.y + 0.08) / -d.y, 30.0), last = t, step_ = (end - t) / float(WALK);
  vec3 p = eye + d * t;
  for (int i = 0; i < WALK; i++) {
    float over = p.y - bed(p.xz);
    if (over < 0.0 || t > end) break;
    last = t;
    t += max(step_ * 0.55, over * 0.8);
    p = eye + d * t;
  }
  for (int i = 0; i < 4; i++) { float m = (last + t) * 0.5; p = eye + d * m; if (p.y < bed(p.xz)) t = m; else last = m; }
  p = eye + d * t;
  vec2 q = p.xz;
  float h = bed(q), e = max(0.004, t * 0.0011);
  vec3 n = normalize(vec3(bed(q - vec2(e, 0.0)) - bed(q + vec2(e, 0.0)), 2.0 * e, bed(q - vec2(0.0, e)) - bed(q + vec2(0.0, e))));
  float fine = texture(noise, q * 5.3 + 0.4).a;
  n = normalize(n + vec3(texture(noise, q * 4.1).a - 0.5, 0.0, texture(noise, q.yx * 4.7 + 0.3).a - 0.5) * 0.20);

  // bones and body take a part of the light from above
  vec2 m = mapped(q);
  float left = front < 1.3 ? stays(q) : 0.0;
  float ao = 1.0 - clamp(max(boneAt(q, 2.0) - h, 0.0) * 9.0 + max(boneAt(q, 3.5) - h + 0.01, 0.0) * 9.0, 0.0, 0.75) * (1.0 - left);
  if (left > 0.0) ao *= 1.0 - 0.55 * smoothstep(0.0, 0.14, textureLod(flesh, m, 3.0).r * inMap(m) * left) * smoothstep(0.35, 0.0, lift);
  vec3 l = normalize(lamp.xyz - p);
  float lit = lampAt(p, l, 0.004), pool = poolAt(q);
  vec3 soil = mudColor(q) * (0.80 + 0.40 * fine);
  vec3 c = soil * WARM * max(dot(n, l), 0.0) * lit * pool * 3.7;
  c += soil * COOL * ao * (0.62 + 0.38 * n.y) * 0.34 * (0.35 + 0.65 * pool);
  // what the lit mud round a shadow throws back into it
  c += soil * WARM * pool * ao * 0.17;
  color = seen(c, t, far);
}`;

/** Light on a bone. `over`: its height over the mud, m, `own`: a number of its own, `dent`: 1 less how deep in a hollow of it. */
const BONE = /* glsl */`
vec4 bone(vec3 p, vec3 n, float over, float own, float dent) {
  vec3 v = p - eye;
  float t = length(v), pool = poolAt(p.xz);
  v /= t;
  if (dot(n, v) > 0.0) n = reflect(n, v);
  vec2 q = p.xz + vec2(own * 3.7, p.y);
  float worn = texture(noise, q * 1.7).r, grain = texture(noise, q * 4.3).g, pores = texture(noise, q * 6.1).a;
  n = normalize(n + (vec3(texture(noise, q * 3.1).r, 0.5, texture(noise, q.yx * 3.1 + 0.3).r) - 0.5) * 0.30 + (vec3(pores, 0.5, texture(noise, q * 5.7 + 0.2).a) - 0.5) * 0.14);
  // at the end the last thin arcs turn to mud before they go under
  float still = max(smoothstep(0.75, 0.55, mud), smoothstep(0.003, 0.022, over));
  n = normalize(mix(vec3(0.0, 1.0, 0.0), n, still));
  vec3 l = normalize(lamp.xyz - p);
  float lit = lampAt(p, l, 0.014), ao = (0.45 + 0.55 * smoothstep(-0.002, 0.030, over)) * dent;
  ao *= 1.0 - clamp(max(boneAt(p.xz, 3.0) - p.y + 0.006, 0.0) * 14.0, 0.0, 0.55);
  vec3 base = mix(vec3(0.60, 0.50, 0.385), vec3(0.86, 0.80, 0.69), 0.62 * worn + 0.38 * grain) * (0.86 + 0.28 * fract(own * 7.7)) * (0.86 + 0.26 * pores);
  // stained where it stands in the mud, and a first veil of it on what lies flat
  base = mix(vec3(0.36, 0.33, 0.285) * (0.8 + 0.4 * grain), base, smoothstep(0.0, 0.010, over + 0.006 * (worn - 0.5)));
  base = mix(base, vec3(0.30, 0.295, 0.275), 0.38 * smoothstep(0.02, 0.5, mud) * smoothstep(0.55, 0.95, n.y) * smoothstep(0.35, 0.65, worn));
  base = mix(mudColor(p.xz), base, still);
  float s = max(dot(n, l), 0.0);
  vec3 c = base * WARM * s * lit * pool * 2.8;
  c += base * vec3(1.0, 0.72, 0.5) * (1.0 - s * lit) * 0.13 * pool * ao;            // light inside the bone
  c += base * COOL * ao * (0.55 + 0.45 * n.y) * 0.42 * (0.35 + 0.65 * pool);
  c += WARM * pow(max(dot(n, normalize(l - v)), 0.0), 26.0) * 0.07 * lit * pool;
  return seen(c, t, open(v));
}
/** the rim where it goes under the mud: smoothed over a pixel, one sample of it covered or not */
void sink(float over) { color.a = clamp(over / max(fwidth(over), 1e-5) + 0.5, 0.0, 1.0); if (color.a < 0.02) discard; }`;

export const boneVertex = 'uniform sampler2D noise;\n' + MUD + LAID + /* glsl */`
out vec3 vPos, vNormal;
flat out float vOwn;
void main() {
  vec3 n = normal, q = laid(n);
  vPos = q.xzy; vNormal = vec3(n.x, n.z, -n.y); vOwn = fract(dot(pivot.xy, vec2(37.3, 91.7)) + move.w * 13.1);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
export const boneFragment = GRAVE + /* glsl */`
in vec3 vPos, vNormal;
flat in float vOwn;
out vec4 color;` + BONE + /* glsl */`
void main() {
  float over = vPos.y - bed(vPos.xz);
  // under the flesh none is seen, not even where the outline of the mesh runs past it
  if (over < -0.02 || (front < 1.3 && stays(vPos.xz) > 0.72)) discard;
  color = bone(vPos, normalize(vNormal), over, vOwn, 1.0);
  sink(over);
}`;

export const skullVertex = 'uniform sampler2D noise;\n' + MUD + SKULL_LAID + /* glsl */`
out vec2 vUv;
out vec3 vPos;
flat out vec2 vTurn;
void main() {
  vUv = uv;
  vec2 q = skullAt(position.xy);
  vPos = vec3(q.x, swell(vec2(SKULL_AT.x, -SKULL_AT.y)), q.y);
  vTurn = vec2(cos(skullTurn()), sin(skullTurn()));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos + vec3(0.0, 0.03, 0.0), 1.0);
}`;
export const skullFragment = GRAVE + /* glsl */`
in vec2 vUv;
in vec3 vPos;
flat in vec2 vTurn;
out vec4 color;
uniform sampler2D skull;
const vec2 SKULL_SIZE = vec2(${SKULL_BOX.w}, ${SKULL_BOX.h});` + BONE + /* glsl */`
void main() {
  float h = texture(skull, vUv).r;
  if (h < 0.0015 || (front < 1.3 && stays(vPos.xz) > 0.72)) discard;
  // m of the skull per step of the picture
  vec2 e = max(vec2(1.0) / vec2(textureSize(skull, 0)), fwidth(vUv) * 0.7), m = 2.0 * e * SKULL_SIZE;
  vec2 s = vec2(texture(skull, vUv - vec2(e.x, 0.0)).r - texture(skull, vUv + vec2(e.x, 0.0)).r, texture(skull, vUv - vec2(0.0, e.y)).r - texture(skull, vUv + vec2(0.0, e.y)).r) / m;
  s = clamp(s, -3.5, 3.5);
  s = mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * s;
  vec3 p = vPos + vec3(0.0, h, 0.0);
  float over = p.y - bed(p.xz), hollow = clamp((textureLod(skull, vUv, 4.0).r - h) * 22.0, 0.0, 0.8);
  color = bone(p, normalize(vec3(s.x, 1.0, -s.y)), over + 0.004, 0.37, 1.0 - hollow);
  sink(min(over + 0.004, (h - 0.004) * 1.5));
}`;

/** The body, as dark as in the water. Where it gives way bone comes through first, and last what lies between the ribs. */
export const fleshFragment = ANIMAL + FRONT + /* glsl */`
uniform sampler2D bones;
void main() {
  // the place on the floor that this piece hides
  vec3 v = vPos - eye;
  vec2 p = vPos.xz + v.xz * max(0.0, vPos.y - 0.04) / max(-v.y, 0.1);
  vec2 q = mapped(p);
  // the tip of a flipper goes with the rest of it
  float left = stays(p - vec2(0.34 * vOwn.z, 0.0)), high = outside(q) ? 0.0 : smoothstep(0.02, 0.075, textureLod(bones, q, 0.0).r - ${LIFT.toFixed(2)});
  float a = lift > 0.004 ? 1.0 : smoothstep(0.30, 0.62, left * (1.35 - 0.50 * high) + (texture(noise, p * 3.7).a - 0.5) * 0.10 * (1.0 - left));
  color = vec4(dark() * a, a);
}`;

/** Flakes that leave the body where the flesh gives way. They live as long as \`front\` moves over them. */
export const flakeVertex = /* glsl */`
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
export const flakeFragment = /* glsl */`
precision highp float;
in float vAlpha, vTone;
out vec4 color;
uniform vec4 lamp;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.25, length(q * vec2(1.0, 1.0 + vTone))) * vAlpha * min(1.0, lamp.w * 1.3);
  color = vec4(mix(vec3(0.020, 0.030, 0.036), vec3(0.16, 0.17, 0.16), vTone * vTone) * a, a);
}`;
