/**
 * Shaders of the lava: the dark floor in which a crack opens, and the pillows. Lengths are metres in the space of the
 * flow: x to the right, y up, -z the way we look, the eye over the origin. Pillows are eggs with a skin that tears.
 */
import { NOISE } from '../hollow/shaders';
import { DUSK, MAPPED, MUD, WATER } from './shared';

export const LIGHTS = 5;

const HEAT = /* glsl */`
/** where it glows, and how strongly */
uniform vec4 lights[${LIGHTS}];
/** the eye in the space of the flow, and the end: how much of the ink of space is there, how much of the picture is gone */
uniform vec3 lens;
uniform vec2 black;
/** how dark the side of the card is */
uniform float aside;
vec3 hot(float t) {
  t = clamp(t, 0.0, 1.0);
  return vec3(1.0, 0.11, 0.012) * (0.10 * t + 1.6 * t * t) + vec3(1.0, 0.34, 0.045) * 3.2 * pow(t, 5.0) + vec3(1.0, 0.62, 0.22) * 2.4 * pow(t, 14.0);
}
vec3 glare(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 d = lights[i].xyz - p;
    float r2 = dot(d, d), r = sqrt(r2), k = max(0.0, 0.18 + 0.82 * dot(n, d) / r);
    sum += lights[i].w * k * k / (r2 + 0.45) * exp(-r * vec3(0.10, 0.34, 0.6));
  }
  return sum * vec3(1.0, 0.36, 0.10);
}
/** the same light in the water between the eye and a point */
vec3 haze(vec3 v, float far) {
  float sum = 0.0;
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 d = lights[i].xyz - lens;
    float b = dot(d, v), h = sqrt(max(dot(d, d) - b * b, 0.0) + 0.16);
    sum += lights[i].w * (atan((far - b) / h) + atan(b / h)) / h;
  }
  return sum * sum * vec3(0.000115, 0.000018, 0.000003) + sum * vec3(0.00022, 0.00005, 0.00002);
}
vec3 film(vec3 c) {
  c = 1.0 - exp(-max(c, 0.0) * 1.25);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
uniform vec2 screen;
/** The side where the card stands lies in the dark. It takes from the light, before the film, and least from the red: orange stays orange. */
vec3 side() {
  vec2 middle = frame.xy * frame.zw, q = (gl_FragCoord.xy / screen * 2.0 - 1.0) * frame.zw - middle;
  return exp(vec3(-4.0, -5.4, -6.4) * aside * smoothstep(-0.05, 0.85, -dot(q, middle) / max(length(middle), 1e-4) * 0.5));
}
vec4 last(vec3 c) {
  return vec4(c * (1.0 - black.y) + vec3(18.0, 21.0, 28.0) / 255.0 * black.x + (dither(gl_FragCoord.xy + 7.0) - 0.5) / 160.0, 1.0);
}
`;

/** The same floor and light as the last picture of grave.ts, and the crack in it. */
export const floorFragment = WATER + DUSK + MUD + MAPPED + HEAT + /* glsl */`
in vec2 at;
out vec4 color;
uniform mat4 unproject, into;
uniform sampler2D flesh;
uniform vec4 lamp;
uniform vec2 spot;
uniform float mud;
/** how far the crack has run towards us, 0 to 1, and how wide it stands open, m */
uniform vec2 crack;
/** far off it runs straighter: seen so flat, every bend would be a line across */
float way(float s) { return 0.16 * (s - 3.0) + (0.55 * (abs(fract(s * 0.43 + 0.12) - 0.5) - 0.25) + 0.16 * (abs(fract(s * 1.37) - 0.5) - 0.25)) / (1.0 + 0.5 * pow(max(s - 2.6, 0.0), 1.5)); }
/** distance to the middle of the crack less half its width */
float gap(vec2 p) {
  float s = -p.y, n = textureLod(noise, p * 0.45, 4.0).a - 0.5, k = textureLod(noise, p * 0.17 + 0.3, 3.0).r - 0.5;
  float run = mix(7.6, 1.9, crack.x), open_ = crack.y * smoothstep(run - 0.05, run + 1.8, s) * (0.55 + 1.6 * abs(k)) * (0.6 + 0.10 * s);
  float d = abs(p.x - way(s) - (0.10 * k + 0.03 * n) / (1.0 + 0.4 * max(s - 2.6, 0.0))) * 0.8;
  // a side branch
  float b = max(abs(p.x - way(4.1) - (s - 4.1) * -0.75 - 0.12 * k - 0.03 * n) * 0.7, max(4.1 - s, s - 5.6));
  return min(d - open_, b - 0.45 * open_ * smoothstep(5.6, 4.1, s)) + (s < run ? (run - s) * 0.4 : 0.0);
}
float ground(vec2 q) {
  float bed = mudHeight(q) + mud;
  vec2 m = mapped(q);
  if (all(lessThan(abs(m - 0.5), vec2(0.498)))) bed += textureLod(flesh, m, 0.0).g * 0.30;
  float g = gap((into * vec4(q.x, 0.0, q.y, 1.0)).xz);
  // the edges are pushed up a little
  return bed + step(0.001, crack.y) * 0.018 * exp(-max(g, 0.0) * 9.0) * min(1.0, crack.y * 24.0);
}
void main() {
  vec4 w = unproject * vec4(at, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - eye), v = mat3(into) * d;
  if (d.y > -0.004) { vec3 s = side(); color = last(1.0 - (1.0 - finish(open(d)) * sqrt(s)) * (1.0 - film(haze(v, 14.0) * s))); return; }
  float t = (eye.y - mud - 0.14) / -d.y, end = min((eye.y - mud + 0.16) / -d.y, 30.0), before = t;
  vec3 p = eye + d * t;
  for (int i = 0; i < WALK && t < end; i++) {
    float over = p.y - ground(p.xz);
    if (over < 0.0) break;
    before = t;
    t += max((end - t) * 0.06, over * 0.8);
    p = eye + d * t;
  }
  for (int i = 0; i < 4; i++) { float m = (before + t) * 0.5; p = eye + d * m; if (p.y < ground(p.xz)) t = m; else before = m; }
  vec2 q = p.xz;
  float e = max(0.004, t * 0.0012), h = ground(q);
  vec3 n = normalize(vec3(ground(q - vec2(e, 0.0)) - ground(q + vec2(e, 0.0)), 2.0 * e, ground(q - vec2(0.0, e)) - ground(q + vec2(0.0, e)))), l = normalize(lamp.xyz - p);
  float fine = texture(noise, q * 5.3 + 0.4).a;
  vec3 soil = mudColor(q) * (0.90 + 0.20 * fine);
  vec2 away = (q - spot) * vec2(0.80, 1.0);
  float pool = exp(-dot(away, away) * 0.150) * (1.0 - smoothstep(2.6, 7.0, length(q - spot)));
  vec3 c = soil * vec3(1.0, 0.89, 0.74) * max(dot(n, l), 0.0) * pool * 3.7 + soil * vec3(0.30, 0.50, 0.62) * 0.9 * (0.62 + 0.38 * n.y) * 0.34 * (0.35 + 0.65 * pool);
  vec3 stay = exp(-LOSS * (t * 0.5 + max(t - 6.0, 0.0) * 2.2));
  c = finish(c * lamp.w * stay + open(d) * (1.0 - stay));

  // what glows
  vec3 o = (into * vec4(p, 1.0)).xyz;
  float g = gap(o.xz);
  vec3 lit = soil * soil * 1.6 * (glare(o, mat3(into) * n) + step(0.001, crack.y) * crack.y * 22.0 * vec3(1.0, 0.30, 0.07) * exp(-max(g, 0.0) * 3.4) / (1.0 + 40.0 * max(g, 0.0)) * smoothstep(7.4, 4.6, -o.z));
  // The slot is not dug out of the floor: we look through its mouth at what glows 9 cm below, or at its wall. So its edge is as fine as the picture.
  float soft = clamp(0.8 * fwidth(g), 0.002, 0.08), inner = gap(o.xz + v.xz / max(-v.y, 0.3) * 0.09);
  // far off it sinks into the dark
  float core = smoothstep(soft, -soft, g) * step(0.001, crack.y) * smoothstep(7.4, 4.6, -o.z);
  float churn = texture(noise, o.xz * 0.5 + vec2(clock * 0.012, 0.0)).r * 0.6 + texture(noise, o.xz * 1.9 - vec2(0.0, clock * 0.03)).g * 0.4;
  lit = mix(lit, hot((0.42 + 0.75 * churn * smoothstep(0.0, -0.05, inner)) * mix(0.62, 1.0, smoothstep(0.03, -0.01, inner))), core);
  lit = lit * exp(-t * vec3(0.02, 0.05, 0.08)) + haze(v, t);
  vec3 s = side();
  color = last(1.0 - (1.0 - c * sqrt(s)) * (1.0 - film(lit * s)));
}`;

/** Skin of a pillow: slopes (r, g), distance to the next tear (b), light and dark (a). u goes round it, v along it. */
export const crustFragment = NOISE + /* glsl */`
in vec2 at;
out vec4 result;
const vec2 per = vec2(5.0, 4.0);
float tear;
float skin(vec2 uv) {
  vec2 w = uv + 0.030 * vec2(perlin(uv * 6.0, 6.0), perlin(uv * 6.0 + 2.5, 6.0)) + 0.007 * vec2(perlin(uv * 28.0, 28.0), perlin(uv * 28.0 + 4.5, 28.0));
  vec2 p = w * per, i = floor(p), f = p - i, near = vec2(0.0);
  float d = 9.0, gap = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)), v = o + 0.05 + 0.9 * hash2(mod(i + o, per) + 3.0) - f;
    if (dot(v, v) < d) { d = dot(v, v); near = v; }
  }
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y)), v = o + 0.05 + 0.9 * hash2(mod(i + o, per) + 3.0) - f, e = v - near;
    if (dot(e, e) > 1e-4) gap = min(gap, dot(0.5 * (v + near), normalize(e)));
  }
  // most seams never opened
  tear = max(gap, 0.0) + 0.55 * smoothstep(-0.05, 0.35, perlin(uv * 4.0 + 1.5, 4.0) + 0.5 * perlin(uv * 9.0, 9.0));
  float h = -0.30 * exp(-tear * 26.0) + 0.10 * smoothstep(0.0, 0.16, tear);
  // ribs along the way it was squeezed out, and wrinkles across
  h += 0.055 * abs(perlin(vec2(w.x * 34.0, w.y * 3.0), 1024.0)) + 0.05 * perlin(uv * 7.0, 7.0) + 0.045 * (1.0 - abs(perlin(vec2(uv.x * 4.0, w.y * 22.0 + 0.5), 1024.0))) * smoothstep(0.0, 0.4, perlin(uv * 5.0 + 2.5, 5.0));
  return h + 0.016 * perlin(uv * 60.0, 60.0) + 0.010 * perlin(uv * 127.0, 127.0);
}
void main() {
  vec2 uv = at * 0.5 + 0.5;
  const float E = 1.0 / 512.0;
  float x = skin(uv + vec2(E, 0.0)), y = skin(uv + vec2(0.0, E)), h = skin(uv);
  vec2 g = vec2(x - h, y - h) / E * 0.075;
  result = vec4(0.5 + 0.5 * g / sqrt(1.0 + dot(g, g)), min(1.0, tear * 1.6), clamp(0.5 + h * 2.2 + 0.25 * perlin(uv * 11.0, 11.0), 0.0, 1.0));
}`;

export const pillowVertex = /* glsl */`
precision highp float;
/** x, height, z, size */
in vec4 spot;
/** the travel of the flow at which it is born, heading, own number, travel in which it swells */
in vec4 own;
/** where it comes from: inside an older pillow, or in the crack */
in vec3 start;
uniform float travel;
uniform vec3 lens;
out vec3 vPos, vNormal, vShape;
out vec3 vAlong;
flat out vec3 vOwn;
flat out float vSize;
vec3 seed;
float len;
vec3 egg(vec3 q) {
  vec3 p = q * (1.0 + 0.062 * (sin(q.x * 3.1 + seed.x * 40.0 + 1.5 * sin(q.z * 3.0 + seed.y * 9.0)) + sin(q.z * 4.3 + seed.y * 30.0 + q.y * 2.0) + 0.6 * sin(q.y * 6.0 + q.x * 5.0 + seed.z * 20.0)));
  // thick where it swells in front
  p.yz *= 0.86 + 0.18 * q.x;
  p.x *= len;
  p.y *= 0.84;
  return p;
}
void main() {
  seed = fract(sin(vec3(own.z, own.z + 17.3, own.z + 41.9)) * vec3(43758.5453, 22578.1459, 19642.3490));
  len = 1.15 + 0.55 * seed.z;
  float age = travel - own.x, grown = smoothstep(0.0, own.w, age);
  vec3 q = position, t1 = normalize(cross(q, abs(q.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(t1, q);
  const float E = 0.06;
  vec3 b = egg(q), n = normalize(cross(egg(normalize(q + t2 * E)) - b, egg(normalize(q + t1 * E)) - b));
  if (dot(n, q) < 0.0) n = -n;
  // squeezed out of the pillow behind it, in which it begins: first long, then thick
  b *= vec3(mix(0.30, 1.0, grown), vec2(mix(0.22, 1.0, grown)));
  float dip = -0.10 - 0.28 * seed.y, c = cos(dip), s = sin(dip);
  b.xy = mat2(c, s, -s, c) * b.xy; n.xy = mat2(c, s, -s, c) * n.xy;
  c = cos(own.y); s = sin(own.y);
  mat2 turn = mat2(c, s, -s, c);
  b.xz = turn * b.xz; n.xz = turn * n.xz;
  vPos = mix(start, spot.xyz, grown) + b * spot.w;
  vNormal = n;
  vShape = q;
  vOwn = vec3(age, seed.x, fract(seed.y * 7.31));
  vSize = spot.w / 0.36;
  vAlong = vec3(q.x * len * 0.27 * vSize, seed.yz * 7.0);
  gl_Position = age > 0.0 ? projectionMatrix * viewMatrix * modelMatrix * vec4(vPos, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const pillowFragment = WATER + DUSK + MUD + HEAT + /* glsl */`
in vec3 vPos, vNormal, vShape;
in vec3 vAlong;
flat in vec3 vOwn;
flat in float vSize;
out vec4 color;
uniform sampler2D crust;
uniform mat4 from;
uniform float mud, ember;
void main() {
  float bed = mudHeight((from * vec4(vPos, 1.0)).xz) + mud;
  if (vPos.y < bed - 0.01) discard;
  vec3 v = vPos - lens;
  float t = length(v);
  v /= t;
  // round the ends the skin is laid on flat
  float cap = smoothstep(0.62, 0.86, abs(vShape.x));
  vec2 r = vShape.yz, uv = vec2(atan(r.x, r.y) / 6.28318, vAlong.x) + vAlong.yz, rx = dFdx(r), ry = dFdy(r);
  // the angle jumps where it closes: its slopes are worked out by hand
  vec2 turn = vec2(rx.x * r.y - r.x * rx.y, ry.x * r.y - r.x * ry.y) / (6.28318 * max(dot(r, r), 1e-3));
  vec4 k = mix(textureGrad(crust, uv, vec2(turn.x, dFdx(vAlong.x)), vec2(turn.y, dFdy(vAlong.x))), texture(crust, vShape.yz * 0.30 * vSize + vOwn.yz * 5.0), cap);
  // near the lens the skin has finer cracks of its own; the seams have sharp lips everywhere but far off
  float near = smoothstep(2.6, 1.2, t), lips = smoothstep(6.5, 3.5, t);
  vec4 f = vec4(0.5);
  if (near > 0.0) f = mix(textureGrad(crust, uv * vec2(4.0, 3.7) + 0.3, 4.0 * vec2(turn.x, dFdx(vAlong.x)), 4.0 * vec2(turn.y, dFdy(vAlong.x))), texture(crust, vShape.yz * 1.15 * vSize + 0.4), cap);
  vec3 n = normalize(vNormal), T = normalize(cross(n, vec3(0.31, 0.2, 0.93))), B = cross(n, T);
  vec2 slope = k.xy * 2.0 - 1.0 + (f.xy * 2.0 - 1.0) * 0.6 * near;
  k.a = clamp(k.a + (f.a - 0.5) * 0.5 * near, 0.0, 1.0);
  k.b = clamp(k.b + (f.a - 0.5) * 0.16 * near, 0.0, 1.0);
  n = normalize(n + (T * slope.x + B * slope.y) * mix(0.25, 0.85, smoothstep(0.2, 1.0, vOwn.x)));
  float seed = vOwn.y, age = vOwn.x - 0.16 * (1.0 - vShape.x), patchy = textureLod(noise, uv * vec2(1.0, 0.8) + 0.3, 1.0).r * 0.6 + 0.4 * k.a;

  // all hot at first; a dark skin closes in patches; it tears once more at the front, where the next one comes out; then it cools
  float skin = 1.0 - smoothstep(0.0, 0.35 + 0.85 * patchy, age);
  float burst = exp(-pow((age - 0.85 - 0.3 * seed) / 0.28, 2.0)) * smoothstep(0.0, 0.75, vShape.x);
  float cool = exp(-max(age - 0.3, 0.0) * mix(1.15, 0.34, seed * seed));
  float w = 0.05 + 0.15 * cool + 0.26 * burst;
  float seam = (1.0 - smoothstep(w * 0.12, w, k.b)) * mix(1.0, 0.40 + 0.60 * (1.0 - smoothstep(w * 0.42, w * 0.42 + 0.03 + 1.5 * fwidth(k.b), k.b)), lips) * (1.0 - smoothstep(0.2, 0.9, skin)) * smoothstep(0.05, 0.25, cool + burst);
  float heat = max(skin * (0.34 + 0.42 * patchy) * (0.40 + 0.68 * abs(dot(n, v))), seam * (0.30 + 0.56 * max(cool, burst)) * (0.72 + 0.42 * patchy));
  heat *= 0.95 + 0.05 * sin(clock * 1.3 + seed * 40.0);
  vec3 glow = hot(heat) * ember;

  float low = smoothstep(-0.95, 0.35, vShape.y), contact = smoothstep(0.0, 0.16, vPos.y - bed), ao = (0.10 + 0.90 * low) * (0.35 + 0.65 * contact) * (0.5 + 0.5 * smoothstep(0.0, 0.3, k.b));
  vec3 rock = vec3(0.026, 0.026, 0.029) * (0.4 + 1.2 * k.a);
  vec3 c = rock * (glare(vPos, n) * ao + vec3(0.020, 0.045, 0.060) * (0.3 + 0.7 * max(n.y, 0.0)) * ao);
  // glass
  vec3 R = reflect(v, n);
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 d = lights[i].xyz - vPos;
    float r2 = dot(d, d);
    c += lights[i].w * pow(max(0.0, dot(R, d / sqrt(r2))), 16.0) / (r2 + 0.3) * vec3(1.0, 0.42, 0.14) * 0.055 * ao;
  }
  c += glow;
  c = c * exp(-t * vec3(0.05, 0.09, 0.13)) + haze(v, t);
  color = last(film(c * side()));
}`;
