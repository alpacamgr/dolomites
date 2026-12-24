/**
 * Shaders of the hollow. Everything is computed: no picture is loaded.
 *
 * Lengths are centimetres, z points out of the rock, the face of the rock is z = 0. One warm lamp stands to the upper
 * left in front of the opening; the rest is a weak cool light from outside.
 */

/** Constants and light, shared by rock and crystals. */
const COMMON = /* glsl */`
precision highp float;
precision highp sampler2DShadow;
uniform vec3 lamp;
uniform float grow;
uniform sampler2DShadow shadowMap;
uniform mat4 shadowMatrix;
uniform float shadowTexel;
const vec3 WARM = vec3(1.0, 0.89, 0.74);
const vec3 COOL = vec3(0.42, 0.56, 0.86);
/** where the lamp points */
const vec3 AIM = vec3(0.46, -0.44, -0.771);

/** Edge of the opening in the direction of q, cm. The same line as lipRadius() in shape.ts. */
float lipRadius(vec2 q) {
  float a = atan(q.y, q.x);
  return 3.3 * (1.0 + 0.13 * cos(2.0 * a - 0.5) + 0.07 * sin(3.0 * a + 2.0) + 0.045 * sin(5.0 * a + 1.0) + 0.02 * sin(11.0 * a));
}
/** How much of the lamp comes in through the opening. */
float throughLip(vec3 p) {
  if (p.z > -0.02) return 1.0;
  vec2 q = p.xy + (lamp.xy - p.xy) * (-p.z / (lamp.z - p.z));
  return 1.0 - smoothstep(0.78, 1.12, length(q) / lipRadius(q));
}
/** Soft shadow of the crystals. */
float crystalShadow(vec3 p, vec3 n) {
  vec4 s = shadowMatrix * vec4(p + n * 0.035, 1.0);
  s.xyz = s.xyz / s.w * 0.5 + 0.5;
  if (any(greaterThan(abs(s.xy - 0.5), vec2(0.5)))) return 1.0;
  float turn = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
  float sum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float a = turn + float(i) * 2.39996;
    sum += texture(shadowMap, vec3(s.xy + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / float(TAPS)) * shadowTexel, s.z - 0.0012));
  }
  return sum / float(TAPS);
}
/** Share of the outside that a place sees through the opening. */
float openness(vec3 p, vec3 n) {
  if (p.z > 0.0) return 1.0;
  vec3 d = vec3(0.0, 0.0, 0.6) - p;
  float r = dot(d, d);
  d /= sqrt(r);
  return 20.0 * d.z * max(0.0, 0.25 + 0.75 * dot(n, d)) / (3.14 * r + 20.0);
}
/** The lamp: a soft cone on the hollow with a wide faint edge. */
float lampAt(vec3 p) {
  vec3 d = p - lamp;
  float r = dot(d, d);
  vec3 side = d - AIM * dot(d, AIM);
  float off = dot(side, side) / r;
  return (0.86 * exp(-off * 26.0) + 0.14 * exp(-off * 2.5)) * 1150.0 / (260.0 + r);
}
/** Lamp light that the bright bottom of the hollow throws back on its walls. */
float bounce(vec3 p, vec3 n) {
  vec3 d = vec3(0.4, -0.7, -2.4) - p;
  float r = dot(d, d) + 0.6;
  return max(0.0, 0.35 + 0.65 * dot(n, d) / sqrt(r)) / (0.7 + r);
}
/** Film: soft shoulder, sRGB, and a grain of half a step so that the dark parts do not band. */
vec4 film(vec3 c) {
  c = 1.0 - exp(-max(c, 0.0) * 1.2);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  return vec4(c + (g - 0.5) / 170.0, 1.0);
}
`;

// ---------------------------------------------------------------------------------- textures, made once

export const bakeVertex = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const NOISE = /* glsl */`
precision highp float;
vec2 hash2(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  uint m = n * 3266489917u; m ^= m >> 16;
  return vec2(float(n >> 8), float(m >> 8)) / 16777216.0;
}
/** Perlin noise that repeats after \`per\` cells */
float perlin(vec2 p, float per) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float v[4];
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    float a = 6.2832 * hash2(mod(i + o, per) + per * 17.0).x;
    v[k] = dot(vec2(cos(a), sin(a)), f - o);
  }
  return mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y) * 1.4;
}
/** Distance to the nearest and the second nearest point, and the number of the nearest */
vec3 cells(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = p - i;
  vec3 r = vec3(9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 h = hash2(mod(i + o, per) + seed);
    float d = length(o + 0.1 + 0.8 * h - f);
    if (d < r.x) r = vec3(d, r.x, h.x); else if (d < r.y) r.y = d;
  }
  return r;
}`;

/** Broken lava, height in two bytes and a tint. It repeats, and is used at all scales from a mountainside to a hand. */
export const rockHeight = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
/** Broken faces: every cell is a plane with its own tilt, and the planes meet in soft edges. */
float chips(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = p - i;
  float sum = 0.0, all = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y)) - 0.5;
    vec2 at = floor(o + 0.5);
    vec2 h = hash2(mod(i + at, per) + seed), g = hash2(mod(i + at, per) + seed + 57.0);
    vec2 d = at + h - f;
    float w = exp(-17.0 * dot(d, d));
    sum += w * (dot(d, (g - 0.5) * 2.6) + (g.x + h.y - 1.0) * 0.45);
    all += w;
  }
  return sum / all;
}
void main() {
  vec2 p = vUv;
  vec2 w = p + 0.02 * vec2(perlin(p * 6.0, 6.0), perlin(p * 6.0 + 2.5, 6.0)) + 0.004 * vec2(perlin(p * 40.0, 40.0), perlin(p * 40.0 + 9.5, 40.0));
  float h = 0.5 * perlin(p * 3.0, 3.0) + 0.42 * chips(w * 5.0, 5.0, 11.0) + 0.24 * chips(w * 11.0, 11.0, 23.0) + 0.13 * chips(w * 26.0, 26.0, 37.0) + 0.06 * chips(w * 61.0, 61.0, 51.0);
  float a = 0.05, f = 48.0;
  for (int i = 0; i < 4; i++) { h += a * perlin(p * f + 3.7, f); a *= 0.6; f *= 2.0; }
  h = clamp(0.5 + 0.55 * h, 0.0, 1.0) * 65535.0;
  // the grain of the stone: dark and pale specks of its own small crystals
  vec3 c = cells(p * 90.0, 90.0, 71.0);
  float speck = smoothstep(0.42, 0.2, c.x) * (c.z > 0.86 ? 0.75 : c.z < 0.2 ? -0.5 : 0.0);
  float tint = 0.5 + 0.22 * perlin(p * 9.0 + 3.0, 9.0) + 0.16 * perlin(p * 70.0, 70.0) + 0.5 * speck;
  result = vec4(floor(h / 256.0) / 255.0, mod(h, 256.0) / 255.0, clamp(tint, 0.0, 1.0), 1.0);
}`;

/** Lava that flowed out under water: it cools as heaps of pillows. Height of the pillows, and the dark gaps between them as tint. */
export const pillowHeight = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
const vec2 per = vec2(7.0, 10.0);
void main() {
  vec2 p = vUv * per + 0.16 * vec2(perlin(vUv * 9.0, 9.0), perlin(vUv * 9.0 + 4.5, 9.0)) + 0.035 * vec2(perlin(vUv * 60.0, 60.0), perlin(vUv * 60.0 + 9.5, 60.0));
  vec2 i = floor(p), f = p - i, near = vec2(0.0), id = vec2(0.0);
  float d = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 v = o + 0.05 + 0.9 * hash2(mod(i + o, per) + 3.0) - f;
    if (dot(v, v) < d) { d = dot(v, v); near = v; id = mod(i + o, per); }
  }
  float gap = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 v = o + 0.05 + 0.9 * hash2(mod(i + o, per) + 3.0) - f;
    vec2 e = v - near;
    // round corners: the nearest gaps join softly
    if (dot(e, e) > 1e-4) { float g = dot(0.5 * (v + near), normalize(e)); float k = max(0.14 - abs(gap - g), 0.0) / 0.14; gap = min(gap, g) - k * k * 0.035; }
  }
  gap = max(gap, 0.0);
  vec2 own = hash2(id + 40.0);
  float t = 1.0 - min(1.0, gap / 0.52);
  float h = sqrt(max(0.0, 1.0 - 0.99 * t * t)) * (0.85 + 0.3 * own.x) + 0.12 * dot(near, own - 0.5) - 0.25 * (1.0 - smoothstep(0.0, 0.07, gap));
  float a = 0.07, q = 14.0;
  for (int k = 0; k < 5; k++) { h += a * perlin(vUv * q + 1.7, q); a *= 0.55; q *= 2.0; }
  h = clamp(0.1 + 0.6 * h, 0.0, 1.0) * 65535.0;
  result = vec4(floor(h / 256.0) / 255.0, mod(h, 256.0) / 255.0, 1.0 - smoothstep(0.0, 0.085, gap), 1.0);
}`;

/** The small bubbles in the lava around the hollow: empty ones, and some filled with pale or green mineral. */
export const pitHeight = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
void main() {
  float h = 1.0, fill = 0.5;
  float per[3] = float[3](9.0, 17.0, 31.0);
  for (int i = 0; i < 3; i++) {
    vec2 w = vUv + 0.006 * vec2(perlin(vUv * 24.0, 24.0), perlin(vUv * 24.0 + 7.3, 24.0));
    vec3 c = cells(w * per[i] * vec2(1.0, 1.0), per[i], 7.0 + float(i) * 13.0);
    float r = 0.1 + 0.3 * c.z * c.z;
    float bowl = 1.0 - sqrt(max(0.0, 1.0 - pow(min(1.0, c.x / r), 2.0)));
    float here = smoothstep(r, r * 0.86, c.x);
    float kind = fract(c.z * 37.0);
    bool filled = kind > 0.52;
    if (fract(c.z * 91.0) < 0.62) {
      h = min(h, filled ? 1.0 - 0.13 * here : 1.0 - 0.9 * (1.0 - bowl) * (0.5 + r));
      if (filled) fill = mix(fill, kind > 0.8 ? 0.0 : 1.0, here);
    }
  }
  float v = clamp(h, 0.0, 1.0) * 65535.0;
  result = vec4(floor(v / 256.0) / 255.0, mod(v, 256.0) / 255.0, fill, 1.0);
}`;

/** Slope (r, g), height (b) and tint (a) from a height map */
export const slopes = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 result;
uniform sampler2D source;
uniform float texel;
uniform float steep;
float at(vec2 o) { vec4 t = texture(source, vUv + o * texel); return (t.r * 256.0 + t.g) / 257.0; }
void main() {
  vec2 g = vec2(at(vec2(1.0, 0.0)) - at(vec2(-1.0, 0.0)), at(vec2(0.0, 1.0)) - at(vec2(0.0, -1.0))) * steep;
  result = vec4(0.5 + 0.5 * g / sqrt(1.0 + dot(g, g)), at(vec2(0.0)), texture(source, vUv).b);
}`;

// ---------------------------------------------------------------------------------- rock

export const rockVertex = /* glsl */`
in float inside;
out vec3 vPos;
out vec3 vNormal;
out float vInside;
void main() {
  vPos = position; vNormal = normal; vInside = inside;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

export const rockFragment = COMMON + /* glsl */`
in vec3 vPos;
in vec3 vNormal;
in float vInside;
out vec4 result;
uniform sampler2D rock;
uniform sampler2D pillows;
uniform sampler2D pits;
/** how far the rock has come over the map: 0 not at all, 1 everywhere. It starts where the way leads. */
uniform float cover;
/** cm per pixel of the picture, as log4 */
uniform float zoom;
/** 1 while the mountain is seen by night, 0 at the stone */
uniform float night;
uniform vec3 eye;

/**
 * The ground at three neighbouring scales: while the camera comes closer the finest comes in and the coarsest leaves.
 * From a hundred metres up it is soft.
 */
vec4 layers(vec2 p) {
  float k = floor(zoom), f = zoom - k;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 3; i++) {
    float n = k + float(i);
    float w = i == 0 ? 1.0 - smoothstep(0.0, 1.0, f) : i == 1 ? 1.0 : smoothstep(0.0, 1.0, f);
    float size = 1000.0 * pow(4.0, n - 1.0);
    float a = n * 2.4 + 0.7;
    mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    float soft = smoothstep(1.5, 3.5, n);
    vec4 t = texture(rock, r * p / size + fract(vec2(n * 0.379 + 0.13, n * 0.713 + 0.41)), 1.3 * soft);
    sum += vec4((t.xy * 2.0 - 1.0) * r, t.b - 0.5, t.a - 0.5) * w * mix(1.0, 0.75, soft);
  }
  return sum;
}

void main() {
  vec3 N = normalize(vNormal);
  // three projections inside, one on the face
  vec3 b = pow(abs(N), vec3(5.0));
  b /= b.x + b.y + b.z;
  vec3 slope = vec3(0.0);
  vec2 hv = vec2(0.0);
  if (b.z > 0.02) { vec4 t = layers(vPos.xy); slope += vec3(t.xy, 0.0) * b.z; hv += t.zw * b.z; }
  if (b.x > 0.02) { vec4 t = layers(vPos.yz + 3.1); slope += vec3(0.0, t.xy) * b.x; hv += t.zw * b.x; }
  if (b.y > 0.02) { vec4 t = layers(vPos.zx + 7.7); slope += vec3(t.y, 0.0, t.x) * b.y; hv += t.zw * b.y; }

  // Around the bare rock lies the pasture: tufts of grass, and blocks with their shadows. They come in from two hundred metres up.
  float bare = 1.0, turf = 0.0, tuft = 0.0, dim = 1.0;
  if (vInside < 1.0 && zoom < 3.4) {
    float away = length(vPos.xy);
    vec4 land = texture(rock, vPos.xy / 7000.0 + 0.3);
    bare = mix(1.0, smoothstep(-0.09, 0.05, land.b - 0.5), smoothstep(150.0, 600.0, away));
    float come = b.z * smoothstep(3.4, 2.3, zoom);
    turf = come * (1.0 - bare);
    // their outlines are uneven, and stay as they are while the camera comes closer
    vec4 g = texture(pits, (vPos.xy + land.xy * 160.0) / 760.0 + 0.17);
    vec2 at = vPos.xy + land.xy * 160.0 + (g.xy - 0.5) * 34.0;
    tuft = (1.0 - g.b) * turf * smoothstep(1.9, 0.6, zoom);
    slope.xy = slope.xy * (1.0 - 0.4 * turf) - (g.xy * 2.0 - 1.0) * 0.12 * turf * smoothstep(1.9, 0.6, zoom);
    // blades: a fine, dull grain; without it the tufts look like water
    float blades = ((texture(rock, vPos.yx / 390.0).b - 0.5) * smoothstep(1.9, 0.9, zoom) + (texture(rock, mat2(0.8, 0.6, -0.6, 0.8) * vPos.xy / 83.0).b - 0.5) * smoothstep(1.1, 0.3, zoom)) * turf;
    vec4 s = texture(pits, at / 4300.0 + 0.4);
    // in fields below the rock, not everywhere
    float here = come * smoothstep(500.0, 1100.0, away) * smoothstep(0.9, 0.5, bare) * smoothstep(-0.03, 0.05, texture(rock, vPos.xy / 5200.0 + 0.71).b - 0.5);
    float block = smoothstep(0.06, 0.12, 1.0 - s.b) * here;
    slope.xy -= (s.xy * 2.0 - 1.0) * 1.7 * here;
    turf *= 1.0 - block; tuft *= 1.0 - block;
    dim = 1.0 - 0.6 * smoothstep(0.05, 0.2, 1.0 - texture(pits, (at + vec2(-70.0, 60.0)) / 4300.0 + 0.4).b) * here * (1.0 - block);
    hv.y += 0.3 * block - 0.1 * turf + 0.25 * tuft + 2.2 * blades * (1.0 - block);
  }
  // the heap of pillows: as large as a cushion, in patches, and the hollow lies in the middle of one
  if (vInside < 1.0 && zoom < 2.2) {
    float away = length(vPos.xy);
    float w = b.z * smoothstep(2.2, 0.6, zoom) * smoothstep(4.0, 16.0, away) * bare;
    vec4 t = texture(pillows, mat2(0.8, 0.6, -0.6, 0.8) * vPos.xy / 520.0 + vec2(0.3502, 0.48));
    vec2 g = (t.xy * 2.0 - 1.0) * mat2(0.8, 0.6, -0.6, 0.8);
    slope.xy = slope.xy * (1.0 - 0.45 * w) + g * 1.5 * w;
    hv.x = mix(hv.x, hv.x * 0.6 + (t.b - 0.55) * 0.5 - 0.5 * t.a, w);
  }

  // a bubble has smoother walls than broken rock
  hv.x *= 1.0 - 0.55 * vInside;
  float rough = mix(1.0, 0.5, vInside);
  float fill = 0.5, pit = 0.0;
  if (vInside < 1.0) {
    vec4 t = texture(pits, vPos.xy / 15.0 + 0.21);
    float w = (1.0 - vInside) * smoothstep(0.0, 0.25, length(vPos.xy) - lipRadius(vPos.xy)) * (1.0 - smoothstep(-2.6, -0.4, zoom));
    slope.xy += (t.xy * 2.0 - 1.0) * w * 1.1;
    pit = (1.0 - t.b) * w;
    fill = mix(0.5, t.a, w);
  }

  // the green lining comes in patches and closes
  float patchy = hv.x * 1.2 + hv.y * 0.3 + 0.5 * sin(vPos.x * 1.3 + 1.0) * sin(vPos.y * 1.7 + 0.4) * 0.5;
  float green = vInside * smoothstep(-0.12, 0.12, patchy + mix(-1.05, 0.95, smoothstep(0.02, 0.3, grow)));

  vec3 n = normalize(N - (slope - N * dot(slope, N)) * rough * mix(1.0, 0.8, green));
  float cavity = clamp(1.0 + hv.x * 2.2, 0.25, 1.35) * (1.0 - 0.75 * pit) * dim;

  vec3 albedo = vec3(0.028, 0.0265, 0.027) * (1.0 + 1.5 * hv.y);
  albedo = mix(albedo, vec3(0.2, 0.19, 0.17), smoothstep(0.62, 0.95, fill));
  albedo = mix(albedo, vec3(0.03, 0.052, 0.041), smoothstep(0.38, 0.05, fill));
  albedo = mix(albedo, vec3(0.015, 0.0262, 0.0215) * (1.0 + 1.6 * hv.y) * (1.0 + 0.9 * hv.x), green);

  albedo = mix(albedo, vec3(0.036, 0.042, 0.021) * max(0.2, 0.8 + 0.7 * tuft + hv.y), turf);

  // From afar the lamp hangs higher, and its pool of light keeps the size of a small lamp on the mountain: that is where the way leads.
  float far = 1.0 + 11.0 * pow(4.0, zoom) * mix(3.2, 1.0, smoothstep(-0.6, 3.6, zoom));
  vec3 L = normalize(lamp * far - vPos);
  vec3 V = normalize(eye - vPos);
  float lit = lampAt(vec3(vPos.xy / far, vPos.z)) * mix(1.0, throughLip(vPos), vInside) * (1.0 - smoothstep(3.4, 4.8, zoom)) * (1.0 + 1.3 * smoothstep(-2.6, 0.5, zoom));
  if (vInside > 0.0 && lit > 0.01) lit *= crystalShadow(vPos, N);
  float diffuse = max(0.0, dot(n, L));
  float sky = mix(1.0, openness(vPos, n), vInside);
  vec3 H = normalize(L + V);
  float gloss = pow(max(0.0, dot(n, H)), 38.0) * 0.05 * (1.0 - green) * (1.0 - turf) * cavity;

  vec3 c = albedo * WARM * diffuse * lit * 3.6 * cavity + WARM * gloss * lit * 2.0;
  c += albedo * COOL * sky * cavity * 0.42;
  // light thrown about inside the hollow
  c += albedo * vec3(1.0, 0.84, 0.66) * vInside * cavity * (0.12 + 1.5 * bounce(vPos, n) * (0.4 + 0.6 * smoothstep(0.2, 0.7, grow)));
  // the mountain by night: a low cool light over the slopes
  vec3 M = normalize(vec3(-0.75, 0.35, 0.62));
  c += night * mix(vec3(0.0072, 0.0122, 0.0245), vec3(0.0168, 0.0238, 0.0445), clamp(0.5 + hv.y * 0.6, 0.0, 1.0)) * mix(vec3(1.0), vec3(0.8, 1.0, 0.84), turf) * (0.35 + 1.5 * max(0.0, dot(n, M))) * cavity;
  result = film(c);
  if (cover < 1.0) {
    // a patch of ground that keeps its size: it grows in the picture because the camera comes closer
    float reach = mix(9e4, 2.4e5, cover) / max(1e-4, 1.0 - smoothstep(0.55, 1.0, cover));
    result *= smoothstep(0.0, 0.3, cover) * (1.0 - smoothstep(0.35, 1.0, length(vPos.xy) / reach - 0.9 * hv.x));
  }
}`;

// ---------------------------------------------------------------------------------- crystals

/** Growth of one crystal: from nothing, fast at first and slower later, like the radius of a real one. */
const GROWTH = /* glsl */`
uniform float grow;
float grown(vec2 span) { float t = clamp((grow - span.x) / span.y, 0.0, 1.0); return t * (2.0 - t) * smoothstep(0.0, 0.12, t); }
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

/** Bodies with flat faces: analcime and apophyllite. \`span\`: start and length of the growth. */
export const bodyVertex = GROWTH + /* glsl */`
in vec3 root;
in vec3 out_;
in vec4 spin;
in float size;
in vec2 span;
in float lift;
in float seed;
/** the two neighbours that stand closest: middle and radius */
in vec4 near1;
in vec4 near2;
out vec3 vBody;
out vec3 vWorld;
flat out vec3 vFace;
flat out vec4 vSpin;
flat out float vSize;
flat out float vSeed;
flat out vec4 vNear1;
flat out vec4 vNear2;
out float vHeight;
void main() {
  float k = grown(span);
  float s = max(size * k, 1e-5);
  vec3 p = root + out_ * (lift * k) + turn(spin, position * s);
  vBody = position * s;
  vWorld = p;
  vFace = normal;
  vSpin = spin;
  vSize = s;
  vSeed = seed;
  vHeight = dot(p - root, out_);
  // they grow at about the same time
  vNear1 = vec4(near1.xyz, near1.w * k); vNear2 = vec4(near2.xyz, near2.w * k);
  gl_Position = k > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const BODY = COMMON + /* glsl */`
in vec3 vBody;
in vec3 vWorld;
flat in vec3 vFace;
flat in vec4 vSpin;
flat in float vSize;
flat in float vSeed;
flat in vec4 vNear1;
flat in vec4 vNear2;
in float vHeight;
out vec4 result;
uniform vec3 eye;
uniform sampler2D rock;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 back(vec4 q, vec3 v) { return turn(vec4(-q.xyz, q.w), v); }

/** What a ray that leaves the crystal meets: the lamp as a soft disc, the opening, the walls. */
vec3 around(vec3 d, float sharp) {
  vec3 L = normalize(lamp - vWorld);
  float s = dot(d, L);
  vec3 c = mix(vec3(0.009, 0.013, 0.012), vec3(0.06, 0.062, 0.052), 0.5 + 0.5 * dot(d, normalize(vec3(-L.xy, -0.6))));
  c += COOL * 0.085 * smoothstep(0.15, 0.9, d.z);
  c += WARM * (2.6 * sharp * smoothstep(sharp, 0.985, s) + 0.3 * smoothstep(0.35, 0.95, s));
  return c;
}
/** Light that a neighbour takes away: darkest where the two touch. */
float touching(vec4 b, vec3 n) {
  vec3 d = b.xyz - vWorld;
  float r = dot(d, d);
  return 1.0 - clamp(0.35 + 0.65 * dot(n, d) / sqrt(r), 0.0, 1.0) * min(1.0, 1.7 * b.w * b.w / r) * 0.95;
}
float mirror(float c, float n) { float r = (n - 1.0) / (n + 1.0); r *= r; return r + (1.0 - r) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
`;

/** Analcime: 24 faces {211}, white and cloudy, clearer towards the outside. */
export const analcimeFragment = BODY + /* glsl */`
const float A = 0.408248, B = 0.816497;
/** Distance of each pair of faces from the middle: no real crystal is as even as its drawing. */
uniform float faces[12];
/** The way out along r from p: distance and face, for corners at a radius of about 1. The faces come in pairs: 12 are enough. */
float leave(vec3 p, vec3 r, out vec3 n) {
  float t = 1e9;
  n = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    vec3 m = i < 4 ? vec3(B, A, A) : i < 8 ? vec3(A, B, A) : vec3(A, A, B);
    int k = i & 3;
    if ((k & 1) == 1) m.y = -m.y;
    if ((k & 2) == 2) m.z = -m.z;
    float e = dot(r, m);
    if (e < 0.0) { m = -m; e = -e; }
    float x = (faces[i] - dot(p, m)) / max(e, 1e-5);
    if (x < t) { t = x; n = m; }
  }
  return max(t, 0.0);
}
/** The nearest other face of a place on the surface, and how far it is. */
float beside(vec3 p, out vec3 n) {
  float t = 1e9;
  n = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    vec3 m = i < 4 ? vec3(B, A, A) : i < 8 ? vec3(A, B, A) : vec3(A, A, B);
    int k = i & 3;
    if ((k & 1) == 1) m.y = -m.y;
    if ((k & 2) == 2) m.z = -m.z;
    float e = dot(p, m);
    if (e < 0.0) { m = -m; e = -e; }
    if (dot(m, vFace) > 0.99) continue;
    if (faces[i] - e < t) { t = faces[i] - e; n = m; }
  }
  return t;
}
void main() {
  float R = vSize;
  vec3 at = vBody / R;
  // the faces are smooth: only faint steps of growth
  vec3 up = abs(vFace.z) > 0.7 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 tx = normalize(cross(up, vFace)), ty = cross(vFace, tx);
  vec4 skin = texture(rock, vec2(dot(vBody, tx), dot(vBody, ty)) * 0.42 + vSeed);
  vec3 n = vFace + (tx * (skin.x - 0.5) + ty * (skin.y - 0.5)) * 0.06;
  vec3 next;
  float gap = beside(at, next);
  float edge = smoothstep(max(0.014, fwidth(gap) * 1.3), 0.0, gap);
  n = normalize(n + next * edge * 0.35);
  vec3 N = turn(vSpin, n);
  vec3 V = normalize(eye - vWorld);
  vec3 L = normalize(lamp - vWorld);
  float nv = max(0.02, dot(N, V));

  float sun = lampAt(vWorld) * throughLip(vWorld);
  float shade = crystalShadow(vWorld, turn(vSpin, vFace));
  float lit = sun * shade;
  float sky = openness(vWorld, N);
  float foot = smoothstep(-0.1, 0.8, vHeight / R) * touching(vNear1, N) * touching(vNear2, N);

  // white to a pale flesh red, with rust in the veins, as on the pieces from the Seiser Alm
  float red = smoothstep(0.3, 1.0, fract(vSeed * 3.7));
  vec3 tone = mix(vec3(0.96, 0.955, 0.93), vec3(0.99, 0.74, 0.64), 0.8 * red);

  // into the crystal and through it. What stands around it is lit too: every face shows another piece of that
  vec3 first = refract(-back(vSpin, V), vFace, 1.0 / 1.487), ray = first;
  vec3 p = at, clear = vec3(0.0);
  float far = 0.0, left = 1.0, deep = 0.0;
  for (int i = 0; i < BOUNCES; i++) {
    vec3 m;
    float t = leave(p, ray, m);
    if (i == 0) deep = t;
    p += ray * t;
    far += t;
    vec3 o = refract(ray, -m, 1.487);
    float f = dot(o, o) < 0.5 ? 1.0 : mirror(dot(o, m), 1.487);
    float piece = fract(dot(m, vec3(5.3, 11.9, 17.1)) + vSeed * 11.0);
    clear += left * (1.0 - f) * (around(turn(vSpin, o), 0.7) + (0.12 + 1.3 * piece * piece * piece * piece) * (0.1 + sun) * mix(vec3(0.5, 0.64, 0.56), vec3(0.95, 0.88, 0.78), step(0.4, piece))) * exp(-far * 0.2);
    left *= f;
    ray = reflect(ray, m);
  }
  clear += left * vec3(0.1, 0.115, 0.105) * (0.2 + sun);
  clear *= mix(vec3(1.0), tone, 0.5);

  // cloudy inside, clear under the faces and where it is thin: veils on the way through, that slide against each other as the camera moves
  float milk = 0.0, glow = 0.0, left2 = 1.0, way0 = 0.0;
  vec3 Lb = back(vSpin, L);
  float kind = fract(vSeed * 7.31);
  float thick = kind < 0.24 ? 0.08 : 0.45 + 4.0 * (kind - 0.24) * kind;
  for (int i = 0; i < 3; i++) {
    vec3 q = at + first * deep * (0.12 + 0.24 * float(i));
    float veil = texture(rock, vec2(dot(q, tx), dot(q, ty)) * 0.5 + dot(vFace, vec3(3.1, 5.7, 1.3)) + vSeed * 3.0).b;
    float a = 1.0 - exp(-thick * min(deep, 1.4) * (0.2 + 1.5 * max(0.0, veil - 0.4)) * (0.25 + 1.3 * smoothstep(1.0, 0.45, length(q))));
    // the way of the light from the face where it comes in to this veil
    vec3 m;
    float way = i < 2 ? leave(q, Lb, m) : way0;
    way0 = way + 0.2;
    glow += left2 * a * exp(-1.8 * way);
    milk += left2 * a;
    left2 *= 1.0 - a;
  }
  float white = clamp(milk, 0.0, 1.0);
  glow /= max(milk, 0.02);
  float face = max(0.0, dot(N, L));
  // no two faces shine alike
  float own = 0.5 + 0.9 * fract(dot(vFace, vec3(7.7, 13.1, 23.3)) + vSeed * 9.0);
  float vein = texture(rock, vec2(dot(vBody, tx), dot(vBody, ty)) * 0.23 + vSeed * 5.0).b;
  tone = mix(tone, vec3(0.72, 0.33, 0.2), (0.14 + 0.5 * red) * smoothstep(0.075, 0.0, abs(vein - 0.5)) * smoothstep(0.42, 0.62, skin.a));
  tone *= 0.95 + 0.2 * (skin.b - 0.5);
  // light goes far into them: the shadow side is warm and not black
  vec3 inside = mix(tone, tone * tone * vec3(1.0, 0.9, 0.82), 0.6);
  vec3 inner = tone * WARM * own * face * face * lit * 0.8
    + inside * (WARM * (sun * mix(0.3, 1.0, shade) * 1.2 * glow + 0.6 * bounce(vWorld, N)) + COOL * 0.17 * sky + vec3(0.013, 0.012, 0.012));
  // where they stand in the crowd it is dark
  vec3 crowd = mix(vec3(0.08, 0.085, 0.08), vec3(1.0), foot);

  float f = mirror(nv, 1.487);
  float h = max(0.0, dot(N, normalize(L + V)));
  vec3 c = mix(clear, inner, white) * crowd * (1.0 - f) + around(reflect(-V, N), 0.93) * min(1.0, 3.6 * f) * foot;
  c += WARM * lit * (pow(h, 500.0) * 7.0 + pow(h, 60.0) * 0.22);
  // glass has deep darks beside bright lights
  c *= pow(max(dot(c, vec3(0.3, 0.59, 0.11)), 1e-3) * 2.0, mix(0.15, 0.4, white) * min(1.0, 0.1 + sun));
  result = film(c);
}`;

/** Apophyllite: thin square plates with cut corners, clear, with a pearly base. Shows what lies behind it, bent. */
export const apophylliteFragment = BODY + /* glsl */`
uniform sampler2D behind;
uniform vec2 screen;
uniform mat4 toScreen;
/** half the thickness of the plate, as a share of half its width */
uniform float flatness;
vec3 seen(vec3 from, vec3 d) {
  vec4 s = toScreen * vec4(from + d * 0.5, 1.0);
  vec2 uv = s.xy / s.w * 0.5 + 0.5;
  vec3 c = texture(behind, clamp(uv, 0.002, 0.998)).rgb;
  // back to light
  c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  return -log(max(vec3(0.003), 1.0 - c)) / 1.2;
}
void main() {
  bool base = abs(vFace.z) > 0.9;
  // the prism is striped along its height, the base has flat steps
  vec4 skin = base ? texture(rock, vBody.xy * 0.5 + vSeed) : texture(rock, vec2(dot(vBody.xy, vec2(-vFace.y, vFace.x)) * 2.4, vBody.z * 0.12 + vSeed));
  vec3 tx = base ? vec3(1.0, 0.0, 0.0) : vec3(-vFace.y, vFace.x, 0.0);
  vec3 n = normalize(vFace + (tx * (skin.x - 0.5) + (base ? vec3(0.0, skin.y - 0.5, 0.0) : vec3(0.0))) * (base ? 0.07 : 0.16));
  vec3 N = turn(vSpin, n);
  vec3 V = normalize(eye - vWorld);
  vec3 L = normalize(lamp - vWorld);
  float nv = max(0.02, dot(N, V));
  float lit = lampAt(vWorld) * throughLip(vWorld) * crystalShadow(vWorld, turn(vSpin, vFace));

  // straight through, a little bent; milky where the way through the plate is long, and in zones of growth
  vec3 D = turn(vSpin, refract(-back(vSpin, V), n, 1.0 / 1.535));
  vec3 q = abs(vBody / vSize);
  float way = min(1.6, 2.0 * flatness / max(0.12, abs(dot(D, turn(vSpin, vec3(0.0, 0.0, 1.0))))));
  float zone = texture(rock, vec2(max(q.x, q.y) * 0.13 + vSeed, vSeed * 3.0)).a;
  float haze = 1.0 - exp(-way * mix(0.5, 1.5, fract(vSeed * 5.3)) * (0.35 + 0.8 * zone + 0.8 * skin.b));
  vec3 tone = mix(vec3(0.97, 0.98, 0.95), vec3(0.98, 0.9, 0.85), fract(vSeed * 2.9));
  vec3 inner = tone * (WARM * (lit * (0.3 + 0.42 * abs(dot(N, L))) + 0.42 * bounce(vWorld, N)) + COOL * 0.2 * openness(vWorld, N) + 0.013);
  vec3 c = mix(seen(vWorld, D * 0.55) * 0.9, inner, base ? haze : 0.3 + 0.4 * haze);
  float f = mirror(nv, 1.535);
  vec3 H = normalize(L + V);
  float h = max(0.0, dot(N, H));
  // the light that runs along the edges of a clear plate
  float rim = base ? max(smoothstep(0.975, 1.0, max(q.x, q.y)), smoothstep(CUT * 1.95, CUT * 2.0, q.x + q.y)) : smoothstep(0.8, 1.0, q.z / flatness);
  c += tone * rim * (WARM * lit * 0.42 + COOL * 0.08);
  // the large face has the shine of a pearl: broad, and its colour turns a little with the angle
  vec3 pearl = base ? mix(vec3(1.0, 0.86, 0.84), vec3(0.8, 0.95, 1.0), smoothstep(0.75, 0.98, h + 0.3 * (zone - 0.5))) * (0.07 + 0.14 * pow(h, 6.0) + 0.42 * pow(h, 26.0)) * (0.7 + 0.6 * skin.a) * lit : vec3(0.0);
  c = c * (1.0 - f) + around(reflect(-V, N), 0.88) * min(1.0, f * 3.0) + pearl + WARM * pow(h, 520.0) * 9.0 * lit;
  result = film(c * smoothstep(-0.25, 0.35, vHeight / vSize));
}`;

/** Natrolite: needles that stand out from one place. */
export const needleVertex = GROWTH + /* glsl */`
in vec3 root;
in vec3 way;
in vec2 size;
in vec2 span;
in float seed;
out vec3 vWorld;
out vec3 vAcross;
flat out vec3 vWay;
out float vAlong;
out float vSeed;
uniform float finest;
void main() {
  float k = grown(span);
  vec3 a = normalize(cross(way, abs(way.z) > 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0)));
  vec3 b = cross(way, a);
  float c = cos(seed * 6.28), s = sin(seed * 6.28);
  vec3 across = (a * c + b * s) * position.x + (b * c - a * s) * position.y;
  // never thinner than the picture can show without flicker
  float w = max(size.y * (0.35 + 0.65 * k), finest);
  // the point is as long as the needle is wide: the faces are flat
  float z = size.x * k * position.z - (1.0 - step(0.999, position.z)) * w * 0.6 * step(0.5, position.z);
  vec3 p = root + way * z + across * w;
  vWorld = p; vWay = way; vAlong = position.z; vSeed = seed;
  vAcross = (a * c + b * s) * normal.x + (b * c - a * s) * normal.y + way * normal.z;
  gl_Position = k > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const needleFragment = COMMON + /* glsl */`
in vec3 vWorld;
in vec3 vAcross;
flat in vec3 vWay;
in float vAlong;
in float vSeed;
out vec4 result;
uniform vec3 eye;
void main() {
  vec3 N = normalize(vAcross), V = normalize(eye - vWorld), L = normalize(lamp - vWorld);
  float lit = lampAt(vWorld) * throughLip(vWorld) * mix(0.4, 1.0, crystalShadow(vWorld, N * 0.4));
  float d = dot(N, L);
  float root = smoothstep(0.0, 0.62, vAlong);
  vec3 c = vec3(0.93, 0.91, 0.87) * (WARM * (lit * (0.42 + 0.5 * max(0.0, d) + 0.2 * max(0.0, -d)) + 0.4 * bounce(vWorld, N)) + COOL * 0.16 * openness(vWorld, N) + 0.015);
  // deep in the bunch it is dark, no two needles are alike, and the tips let light through
  c *= mix(0.2, 0.8, root) * (0.6 + 0.75 * fract(vSeed * 13.7)) * (1.0 + 0.35 * smoothstep(0.75, 1.0, vAlong));
  // silk: a band of light that wanders over the bunch, because every needle shines along its whole side
  float t = dot(vWay, normalize(L + V));
  c += vec3(1.0, 0.95, 0.88) * lit * (pow(1.0 - t * t, 60.0) * 0.75 + pow(max(0.0, dot(N, normalize(L + V))), 90.0) * 0.9) * root;
  result = film(c);
}`;

/** Only the depth, seen from the lamp. */
export const depthFragment = /* glsl */`
precision mediump float;
void main() {}`;
