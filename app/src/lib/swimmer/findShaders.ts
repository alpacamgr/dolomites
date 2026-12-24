/**
 * Shaders of the find: the bed of grey-green nodular limestone, the bones in it, the water light that wells out of it
 * and the animal as a shadow and a dark body (its pose: POSE in shared.ts). Lengths are metres, z points out of the stone. Nothing is loaded.
 */

/** The slab that is drawn once: this many metres round SLAB_AT. Beyond it the rock repeats at three neighbouring scales. */
export const SLAB = [8, 5];
export const SLAB_AT = [0.4, -0.3];
/** The found bones are drawn once more finely. */
export const FOUND = [1.5, 0.75];
export const FOUND_AT = [0.26, 0.05];
const v2 = (v: number[]) => `vec2(${v.map((x) => x.toFixed(3)).join(', ')})`;

const NOISE = /* glsl */`
precision highp float;
vec2 hash2(vec2 p) {
  uvec2 q = uvec2(ivec2(p) + 4096) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  uint m = n * 3266489917u; m ^= m >> 16;
  return vec2(float(n >> 8), float(m >> 8)) / 16777216.0;
}
float perlin(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float v[4];
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    float a = 6.2832 * hash2(i + o).x;
    v[k] = dot(vec2(cos(a), sin(a)), f - o);
  }
  return mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y) * 1.4;
}
/** distance to the border between cells, the nearest point, the number of the cell */
float border(vec2 p, float soft, out vec2 near, out vec2 id) {
  vec2 i = floor(p), f = p - i;
  float d = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)), v = o + 0.08 + 0.84 * hash2(i + o) - f;
    if (dot(v, v) < d) { d = dot(v, v); near = v; id = i + o; }
  }
  float gap = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y)), v = o + 0.08 + 0.84 * hash2(i + o) - f, e = v - near;
    if (dot(e, e) > 1e-4) { float g = dot(0.5 * (v + near), normalize(e)), k = max(soft - abs(gap - g), 0.0) / soft; gap = min(gap, g) - k * k * soft * 0.25; }
  }
  return max(gap, 0.0);
}
`;

export const quadVertex = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Height of the slab in metres and its tint, 0 to 1; white veins go to 2. Buchenstein beds: knobs of limestone a hand wide with thin
 * clay between them, in beds a few centimetres thick that wear back in ledges and break along straight joints.
 */
export const slabHeight = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
/** round knobs of many sizes that grow into each other; number of the highest one in \`id\` */
float knobs(vec2 p, out float id) {
  vec2 i = floor(p), f = p - i;
  float top = 0.0;
  id = 0.5;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y)), h = hash2(i + o), k = hash2(i + o + 57.0);
    vec2 d = o + h - f;
    float a = 3.1416 * k.x, r = 0.34 + 0.62 * k.y * k.y;
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d * vec2(1.0, 1.0 + 0.7 * h.x);
    float b = max(0.0, 1.0 - dot(d, d) / (r * r));
    b = r * (1.0 - (1.0 - b) * (1.0 - b)) * (0.6 + 0.4 * h.y);
    float s = max(0.12 - abs(top - b), 0.0) / 0.12;
    if (b > top) id = k.x;
    top = max(top, b) + s * s * 0.03;
  }
  return top;
}
/** a line across the slab with a ragged edge: distance in metres */
float joint(vec2 p, float turn, float at, float ragged) {
  return dot(p, vec2(-sin(turn), cos(turn))) - at + ragged * (0.05 * perlin(p * 2.3 + at) + 0.012 * perlin(p * 13.0 + at));
}
void main() {
  vec2 p = (vUv - 0.5) * ${v2(SLAB)} + ${v2(SLAB_AT)};
  // the bed on which the animal lies is one plane
  vec2 q = (p - vec2(0.22, 0.02)) * vec2(0.6, 1.0);
  float calm = 1.0 - smoothstep(0.4, 0.9, length(q) + 0.24 * perlin(p * 2.1));
  vec2 w = p + 0.07 * vec2(perlin(p * 1.7), perlin(p * 1.7 + 7.5)) + 0.022 * vec2(perlin(p * 6.0), perlin(p * 6.0 + 3.5)) + 0.006 * vec2(perlin(p * 25.0), perlin(p * 25.0 + 3.5));
  float h = 0.05 * perlin(p * 0.42 + 1.3) + 0.02 * perlin(p * 1.25 + 4.2);
  // the bed above is still there in patches, with a worn edge
  float over = 0.9 * perlin(p * 0.52 + 21.3) + 0.34 * perlin(p * 1.6 + 2.0) + 0.10 * perlin(p * 4.1 + 1.0) + 0.028 * perlin(p * 17.0) + 0.010 * perlin(p * 47.0);
  // it breaks along flat faces
  vec2 e1, e2;
  border(w * vec2(5.5, 7.0) + 2.0, 0.1, e1, e2);
  over += 0.05 * (hash2(e2 + 3.0).x - 0.5) + 0.11 * dot(e1, hash2(e2 + 8.0) - 0.5);
  over = mix(over, -0.1, calm);
  float ledge = 0.0;
  for (int i = 0; i < 2; i++) { float e = 0.12 + 0.3 * float(i); ledge += smoothstep(e, e + 0.014, over) + 0.3 * smoothstep(e - 0.07, e, over); }
  ledge -= smoothstep(-0.42, -0.436, over);
  h += 0.02 * ledge;
  // joints
  float j1 = joint(p, 0.42, -1.42, 1.0), j2 = joint(p, 0.36, 1.55, 1.0), j3 = joint(p, 1.92, 1.95, 0.8), j4 = joint(p, 2.02, -2.55, 0.9);
  float crack = 0.0;
  crack = max(crack, 1.0 - smoothstep(0.002, 0.011 + 0.008 * perlin(p * 3.0), abs(j1)));
  crack = max(crack, 1.0 - smoothstep(0.002, 0.013, abs(j2)));
  crack = max(crack, (1.0 - smoothstep(0.001, 0.009, abs(j3))) * step(0.0, j1) * step(j2, 0.0));
  crack = max(crack, (1.0 - smoothstep(0.001, 0.010, abs(j4))) * step(0.0, j1));
  crack *= smoothstep(-0.5, -0.05, perlin(p * 1.1 + 31.0) + 0.5 * perlin(p * 4.0));
  h += 0.016 * (smoothstep(0.012, -0.012, j1) * -1.0 + smoothstep(-0.012, 0.012, j2) * 0.8 + 0.6 * smoothstep(-0.01, 0.01, j4) * step(0.0, j1)) - 0.02 * crack;
  // the knobs
  float id1, id2;
  float k1 = knobs(w * vec2(4.6, 6.0), id1), k2 = knobs(w * vec2(12.0, 15.0) + 5.0, id2);
  float many = smoothstep(-0.45, 0.35, perlin(p * 0.8 + 2.0)) * (1.0 - 0.72 * calm);
  h += (0.030 * k1 + 0.006 * k2) * many;
  float clay = (1.0 - smoothstep(0.0, 0.2, k1)) * many;
  // broken grain
  float a = 0.0034, f = 9.0;
  for (int i = 0; i < 6; i++) { h += a * (i < 2 ? perlin(w * f + 1.7) : 0.42 - 1.2 * abs(perlin(w * f + 1.7))) * (i > 3 ? 1.0 : 1.0 - 0.3 * calm); a *= 0.58; f *= 2.03; }
  // thin veins of calcite cross everything
  float vein = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = float(i), s = 0.95 + 0.33 * t;
    float line = dot(p, vec2(cos(s), sin(s))) * (0.55 + 0.22 * t) + 0.09 * perlin(p * 1.4 + t * 5.0) + 0.012 * perlin(p * 9.0) + 0.37 * t;
    float off = abs(fract(line) - 0.5) / (0.55 + 0.22 * t);
    vein = max(vein, (1.0 - smoothstep(0.0008, 0.0042, off)) * smoothstep(0.0, 0.4, perlin(p * 0.9 + 11.0 * t)));
  }
  h += 0.001 * vein;
  float tint = 0.5 + 0.24 * perlin(p * 0.7 + 3.0) + 0.2 * perlin(p * 3.1 + 8.0) + 0.14 * (id1 - 0.5) * many + 0.14 * perlin(p * 27.0) - 0.22 * clay - 0.3 * crack + 0.05 * ledge;
  result = vec4(h, clamp(tint, 0.0, 1.0) + vein, 0.0, 1.0);
}`;

/** Slope of the slab (r, g), how much sky a place sees (b), and whether the low sun reaches it (a). \`sun\` points to the sun. */
export const slabLight = NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
uniform sampler2D source;
uniform vec3 sun;
const vec2 SIZE = ${v2(SLAB)};
float at(vec2 uv) { return texture(source, uv).r; }
void main() {
  vec2 texel = 1.0 / vec2(textureSize(source, 0)), metre = 1.0 / SIZE;
  float h = at(vUv);
  vec2 g = vec2(at(vUv + vec2(texel.x, 0.0)) - at(vUv - vec2(texel.x, 0.0)), at(vUv + vec2(0.0, texel.y)) - at(vUv - vec2(0.0, texel.y))) / (2.0 * texel * SIZE);
  float sky = 0.0;
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.39996, r = 0.012 + 0.13 * float(i * i) / 529.0;
    sky += clamp((at(vUv + vec2(cos(a), sin(a)) * r * metre) - h) / r * 1.3, -0.2, 1.0);
  }
  float lit = 1.0;
  vec2 way = normalize(sun.xy);
  float climb = sun.z / length(sun.xy);
  for (int i = 1; i <= 36; i++) {
    float s = 0.0035 * pow(1.145, float(i));
    lit = min(lit, 1.0 - smoothstep(-0.0006, 0.0008 + 0.035 * s, at(vUv + way * s * metre) - h - s * climb));
  }
  result = vec4(0.5 + 0.5 * g / sqrt(1.0 + dot(g, g)), clamp(1.0 - sky / 24.0 * 2.0, 0.0, 1.0), lit);
}`;

/** The bones: slope (r, g), how much bone there is (b: 0 stone, 0.5 a print, 1 bone), light and dark of its own (a). */
export const foundFragment = (count: number) => NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
/** x, y, turn, kind; half length, half width, how much is left, own number */
uniform vec4 bones[${count * 2}];
uniform vec3 sun;
float round_(vec2 p, vec2 half_, float r) { vec2 d = abs(p) - half_ + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
/** height over the stone in x, metres; print or bone in y; its own grain in z */
vec3 bed(vec2 p) {
  vec2 w = p + 0.0033 * vec2(perlin(p * 21.0), perlin(p * 21.0 + 5.0)) + 0.0012 * vec2(perlin(p * 80.0), perlin(p * 80.0 + 5.0));
  float h = 0.0, here = 0.0, grain = 0.5;
  for (int i = 0; i < ${count}; i++) {
    vec4 a = bones[2 * i], b = bones[2 * i + 1];
    vec2 q = w - a.xy;
    if (dot(q, q) > 0.03) continue;
    float c = cos(a.z), s = sin(a.z);
    q = mat2(c, -s, s, c) * q;
    float d, top, own = 0.5;
    vec2 k = q / b.xy;
    if (a.w < 0.5) {
      // a reel cut along its length: raised rims, a waist, and stone in the hollows of both ends
      float waist = 1.0 - 0.13 * (1.0 - k.x * k.x);
      d = round_(vec2(q.x, q.y / waist), b.xy, 0.005);
      top = 0.0085 * sqrt(max(0.0, 1.0 - 0.92 * k.y * k.y)) - 0.0035 + 0.0016 * smoothstep(0.5, 0.85, abs(k.x));
      float cone = abs(k.x) - 0.36 - 0.62 * abs(k.y);
      own = 0.56 + 0.1 * smoothstep(0.6, 0.9, abs(k.x)) - 0.4 * smoothstep(0.86, 1.02, abs(k.x)) - 0.28 * smoothstep(0.0, 0.1, cone) * step(0.72, fract(b.w * 7.0));
    } else if (a.w < 1.5) {
      float r = length(k);
      d = (r - 1.0) * b.y;
      top = 0.0055 * smoothstep(0.55, 0.85, r) - 0.010 * (1.0 - smoothstep(0.0, 0.75, r));
      own = 0.5 + 0.07 * sin(r * 21.0) * smoothstep(0.15, 0.4, r) - 0.25 * (1.0 - smoothstep(0.0, 0.3, r));
    } else if (a.w < 2.5) {
      // broken off at both ends, thicker at one
      float bend = q.y - 0.12 * b.x * (k.x * k.x - 0.4) * (b.w - 0.3);
      float thick = b.y * (0.78 + 0.3 * k.x * (b.w > 0.5 ? 1.0 : -1.0) + 0.25 * k.x * k.x);
      d = max(abs(bend) - thick, abs(q.x + 0.35 * bend * (b.w - 0.5) * 4.0) - b.x);
      top = 0.0068 * sqrt(max(0.0, 1.0 - bend * bend / (thick * thick))) - 0.0022 * exp(-bend * bend / (thick * thick) * 9.0) - 0.0014;
      own = 0.45 + 0.35 * exp(-bend * bend / (thick * thick) * 5.0);
    } else {
      float waist = a.w < 3.5 ? 0.52 + 0.5 * pow(abs(k.x + 0.08), 2.2) : 0.94 + 0.06 * cos(3.0 * atan(k.y, k.x) + b.w * 6.0);
      d = a.w < 3.5 ? round_(vec2(q.x, q.y / waist), b.xy, 0.011) * 0.8 : (length(k * vec2(1.0, 1.0)) / waist - 1.0) * b.y;
      top = 0.008 * sqrt(max(0.0, 1.0 - dot(k * vec2(0.6, 0.95), k * vec2(0.6, 0.95)))) - 0.0025;
      own = 0.5 + 0.2 * (1.0 - dot(k, k));
    }
    // a corner is broken off, and stone still covers a part of it
    float way = b.w * 40.0;
    d = max(d, dot(q, vec2(cos(way), sin(way))) - length(b.xy) * (0.5 + 0.55 * fract(b.w * 13.0)));
    float lost = perlin(p * 11.0 + b.w * 9.0) + 0.45 * perlin(p * 34.0) + 0.2 * perlin(p * 110.0);
    float cut = smoothstep(0.0012, -0.0024, d) * smoothstep(-0.42, -0.16, lost + 0.5 * (b.z - 0.7));
    float bone = smoothstep(0.35, 0.65, b.z + 0.22 * lost);
    // a print is a shallow mould; bone stands a little proud where the stone weathered, here and there with a groove beside it
    float mine = mix(-0.003 - top * 0.6, 0.55 * top, bone) * cut * smoothstep(0.0, -0.005, d) - 0.0009 * exp(-abs(d) * 420.0) * smoothstep(-0.2, 0.5, lost);
    if (abs(mine) > abs(h) || cut > here) h = mine;
    if (cut > here * 0.99) { here = max(here, cut * mix(0.5, 1.0, bone)); grain = mix(grain, own, cut); }
  }
  grain += 0.3 * perlin(p * 24.0) + 0.24 * perlin(p * 70.0) + 0.16 * perlin(p * 210.0);
  h += (0.0014 * perlin(p * 60.0) + 0.0007 * perlin(p * 170.0)) * here;
  return vec3(h, here, grain);
}
void main() {
  vec2 p = (vUv - 0.5) * ${v2(FOUND)} + ${v2(FOUND_AT)};
  float e = ${(FOUND[0] / 1024).toFixed(5)};
  vec3 b = bed(p);
  vec2 g = vec2(bed(p + vec2(e, 0.0)).x - b.x, bed(p + vec2(0.0, e)).x - b.x) / e;
  float lit = 1.0;
  float climb = sun.z / length(sun.xy);
  for (int i = 1; i <= 4; i++) { float s = 0.004 * float(i); lit = min(lit, 1.0 - smoothstep(0.0, 0.0016, bed(p + normalize(sun.xy) * s).x - b.x - s * climb)); }
  result = vec4(0.5 + 0.5 * g / sqrt(1.0 + dot(g, g)), b.y, clamp(b.z, 0.0, 1.0) * (0.45 + 0.55 * lit));
}`;

/**
 * The net of light that waves throw on the ground: a sheet of rays, bent by a surface of waves that repeats. Where the
 * rays meet, the sheet gets narrow and the light strong. Drawn once, the pieces added up.
 */
export const netVertex = /* glsl */`
out vec2 vFrom;
out vec2 vTo;
void main() {
  vec2 p = uv * 1.4 - 0.2, bent = vec2(0.0);
  for (int i = 0; i < 22; i++) {
    float f = float(i), k = 1.0 + floor(f * 0.42), a = f * 2.39996;
    vec2 n = floor(vec2(cos(a), sin(a)) * k + 0.5);
    bent += n * cos(6.2832 * dot(n, p) + f * 4.1) * pow(max(length(n), 1.0), -2.35);
  }
  vFrom = p; vTo = p + bent * 0.0235;
  gl_Position = vec4(vTo * 2.0 - 1.0, 0.0, 1.0);
}`;
export const netFragment = /* glsl */`
precision highp float;
in vec2 vFrom;
in vec2 vTo;
out vec4 result;
void main() {
  float before = length(dFdx(vFrom)) * length(dFdy(vFrom)), after = length(dFdx(vTo)) * length(dFdy(vTo));
  result = vec4(min(1.0, 0.13 * before / after), 0.0, 0.0, 1.0);
}`;

const COMMON = /* glsl */`
precision highp float;
uniform vec3 eye;
/** towards the sun over the mountains */
uniform vec3 sun;
uniform float clock;
/** how far the water light has come out of the stone, metres from the bones */
uniform float reach;
/** 0 dry stone, 1 all water */
uniform float sea;
uniform sampler2D net;
const vec3 WATER = vec3(0.030, 0.150, 0.180);
float caustic(vec2 p) {
  float a = texture(net, p / 2.6 + clock * vec2(0.016, 0.010)).r, b = texture(net, mat2(0.8, 0.6, -0.6, 0.8) * p / 2.1 + 0.37 - clock * vec2(0.013, 0.019)).r;
  return smoothstep(0.10, 1.15, a + b - 0.12) ;
}
vec4 film(vec3 c) {
  c = 1.0 - exp(-max(c, 0.0) * 1.2);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  return vec4(c + (g - 0.5) / 170.0, 1.0);
}
`;

export const stoneVertex = /* glsl */`
uniform sampler2D slab;
out vec3 vPos;
void main() {
  vec2 uv = (position.xy - ${v2(SLAB_AT)}) / ${v2(SLAB)};
  float inside = 1.0 - smoothstep(0.4, 0.49, max(abs(uv.x), abs(uv.y)));
  vPos = vec3(position.xy, inside > 0.0 ? textureLod(slab, uv + 0.5, 0.0).r * inside : 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;

export const stoneFragment = COMMON + /* glsl */`
in vec3 vPos;
out vec4 result;
uniform sampler2D slab;
uniform sampler2D light;
uniform sampler2D found;
uniform sampler2D rock;
uniform sampler2D shade;
/** size of a pixel as log4 of centimetres */
uniform float zoom;
/** how far the rock has come over the map: 0 not at all, 1 everywhere */
uniform float cover;
/** strength of the animal's shadow, and how blurred it is */
uniform vec2 dark;
uniform vec4 shadeAt;
/** middle of the light, and how wide it is, metres */
uniform vec3 spot;

/** The ground at three neighbouring scales, as in lib/hollow: the finest comes in and the coarsest leaves. */
vec4 layers(vec2 p) {
  float k = floor(zoom), f = zoom - k;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 3; i++) {
    float n = k + float(i), w = i == 0 ? 1.0 - f * f * (3.0 - 2.0 * f) : i == 1 ? 1.0 : f * f * (3.0 - 2.0 * f);
    float size = 10.0 * pow(4.0, n - 1.0), a = n * 2.4 + 0.7;
    mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    float soft = smoothstep(1.5, 3.5, n);
    vec4 t = texture(rock, r * p / size + fract(vec2(n * 0.379 + 0.13, n * 0.713 + 0.41)), 1.3 * soft);
    sum += vec4((t.xy * 2.0 - 1.0) * r, t.b - 0.5, t.a - 0.5) * w * mix(1.0, 0.75, soft);
  }
  return sum;
}

void main() {
  vec2 p = vPos.xy;
  // water bends what lies under it
  float bend = sea * 0.006;
  if (bend > 0.0) p += bend * (vec2(texture(net, p / 2.3 + clock * 0.021).r, texture(net, p.yx / 2.1 - clock * 0.017).r) - 0.2);
  vec2 uv = (p - ${v2(SLAB_AT)}) / ${v2(SLAB)};
  float edge = max(abs(uv.x), abs(uv.y));
  vec4 far = layers(p);
  float inside = (1.0 - smoothstep(0.26, 0.46, edge + 0.22 * far.z)) * (1.0 - smoothstep(0.47, 0.49, edge)) * smoothstep(1.9, 0.5, zoom);
  float close = 1.0 - inside;
  vec4 l = texture(light, uv + 0.5);
  vec2 s = texture(slab, uv + 0.5).rg;
  vec2 slope = far.xy * mix(0.34, 1.0, close) + (l.xy * 2.0 - 1.0) * inside;
  float sky = mix(clamp(1.0 + far.z * 1.5, 0.5, 1.3), l.b, inside);
  float lit = mix(0.22 + 0.78 * smoothstep(-0.46, 0.04, far.z + 0.2 * far.w), l.a, inside);
  float tint = far.w * mix(0.55, 1.0, close) + (min(s.g, 1.0) - 0.5) * inside;
  float height = mix(far.z * 0.05, s.r, inside);

  vec3 albedo = mix(vec3(0.070, 0.086, 0.074), vec3(0.205, 0.226, 0.190), clamp(0.5 + 0.95 * tint, 0.0, 1.0));
  // rust and lichen in patches
  float worn = texture(rock, p / 3.7 + 0.31).a, spots = texture(rock, p / 0.71 + 0.6).b;
  albedo = mix(albedo, vec3(0.185, 0.150, 0.096) * (0.8 + 0.8 * tint), 0.45 * smoothstep(0.56, 0.78, worn + 0.25 * (spots - 0.5)));
  albedo = mix(albedo, vec3(0.40, 0.40, 0.36), 0.7 * max(0.0, s.g - 1.0) * inside);

  // the bones: nearly the stone, a little browner and denser
  vec2 b = (p - ${v2(FOUND_AT)}) / ${v2(FOUND)} + 0.5;
  float bone = 0.0;
  if (inside > 0.0 && all(lessThan(abs(b - 0.5), vec2(0.499)))) {
    vec4 t = texture(found, b);
    // the stone round them has taken a little of their colour
    albedo *= mix(vec3(1.0), vec3(0.80, 0.74, 0.66), inside * smoothstep(0.02, 0.3, textureLod(found, b, 4.5).b));
    bone = t.b * inside;
    slope = slope * (1.0 - 0.6 * smoothstep(0.3, 0.9, bone)) + (t.xy * 2.0 - 1.0) * inside;
    vec3 stuff = mix(vec3(0.020, 0.0185, 0.0155), vec3(0.142, 0.130, 0.100), smoothstep(0.05, 0.85, t.a + 0.5 * (worn - 0.5)));
    albedo = mix(albedo, mix(albedo * vec3(0.72, 0.66, 0.56), stuff, 0.8 * smoothstep(0.55, 0.9, bone)), smoothstep(0.1, 0.5, bone));
    lit *= mix(1.0, smoothstep(0.0, 0.4, t.a), 0.5 * step(0.3, bone));
  }

  // From afar this is the evening of the map: rose light, mauve shade. At the stone the colours are the stone's own.
  float afar = smoothstep(0.2, 3.6, zoom);
  vec3 n = normalize(vec3(-slope, 1.0));
  float day = max(0.0, dot(n, sun)) / sun.z;
  vec3 warm = mix(vec3(1.0, 0.82, 0.62), vec3(1.0, 0.60, 0.46), afar), cool = mix(vec3(0.34, 0.42, 0.66), vec3(0.40, 0.38, 0.66), afar);
  albedo = mix(albedo, vec3(0.225, 0.160, 0.158) * (1.0 + 0.6 * tint), 0.85 * afar);
  vec3 V = normalize(eye - vPos);
  float out_ = length(p - spot.xy) / spot.z;
  float dim = 1.0 - 0.9 * smoothstep(0.35, 1.75, out_) * (1.0 - afar);
  vec3 c = albedo * (warm * min(day, 3.2) * lit * mix(1.5, 1.75, afar) * dim + cool * sky * mix(0.36, 1.05, afar) * mix(1.0, dim, 0.4)) * (1.0 - 0.72 * sea);

  if (reach > 0.0) {
    // it wells up between the knobs first and spreads from the bones
    vec2 a = p - vec2(-0.3, 0.16), along = vec2(1.0, -0.02);
    float away = length(a - along * clamp(a.x / along.x, 0.0, 1.0));
    float web = caustic(p + height * 1.5);
    float here = reach - away - 4.0 * height * min(1.0, reach) + (0.5 * web - 0.25 * far.z - 0.5 * (texture(rock, p / 5.1).b - 0.5)) * min(1.0, 0.7 * reach);
    float wet = smoothstep(0.0, 0.5 + 0.2 * reach, here);
    float depth = smoothstep(0.0, 1.4, here);
    vec2 s1 = (p - shadeAt.xy) / shadeAt.zw + 0.5;
    float body = dark.x > 0.0 && all(lessThan(abs(s1 - 0.5), vec2(0.5))) ? dark.x * smoothstep(0.02, 0.85, textureLod(shade, s1, dark.y).r) : 0.0;
    float top = 0.45 + 0.55 * max(0.0, dot(n, normalize(vec3(-0.25, 0.35, 0.9))));

    vec3 under = albedo * vec3(0.48, 1.0, 1.04) * top * (0.35 + 0.65 * sky) * (0.75 * (1.0 - 0.8 * body) + 9.0 * web * (1.0 - 0.97 * body));
    under = mix(under, WATER * (0.8 + 1.3 * web) * (1.0 - 0.8 * body), (0.10 + 0.14 * depth) * smoothstep(0.0, 2.5, reach));
    // it comes out of the stone: brightest round the animal
    float heart = exp(-2.6 * out_ * out_) * smoothstep(0.0, 2.0, reach);
    under += vec3(0.075, 0.30, 0.30) * heart * (0.30 + 1.5 * web) * (0.35 + 0.65 * sky) * (0.75 + 0.5 * tint) * (1.0 - body);
    // the bones stay to be seen in it
    under *= 1.0 - 0.45 * smoothstep(0.4, 0.9, bone);
    // farther out the light gets less
    under *= mix(1.3, 0.1, smoothstep(0.05, 1.7, out_));
    // where it begins, the light stands in the seams
    float rim = wet * (1.0 - smoothstep(0.2, 0.9 + 0.2 * reach, here));
    c = mix(c, under, wet) + vec3(0.26, 0.62, 0.60) * rim * (0.16 + 0.9 * web) * 0.8 * (1.0 - 0.95 * smoothstep(0.5, 1.6, out_));
  }
  result = film(c);
  if (cover < 1.0) {
    float grown = mix(900.0, 2400.0, cover) / max(1e-4, 1.0 - smoothstep(0.55, 1.0, cover));
    result *= smoothstep(0.0, 0.3, cover) * (1.0 - smoothstep(0.35, 1.0, length(p) / grown - 0.9 * far.z));
  }
}`;

// ---------------------------------------------------------------------------------- the animal

const FILL = /* glsl */`
in vec3 vOwn;
/** the missing body comes back from the bones outwards: share of the spine */
uniform float filled;
float there() { return 1.0 - smoothstep(filled - 0.16, filled, abs(vOwn.x - 0.47) + 0.10 * vOwn.z * step(0.5, abs(vOwn.y))); }
`;

export const shadeFragment = /* glsl */`
precision highp float;` + FILL + /* glsl */`
out vec4 result;
void main() { result = vec4(there() * (vOwn.y != 0.0 ? 1.0 - 0.35 * vOwn.z : 1.0), 0.0, 0.0, 1.0); }`;

/** Never lit: a dark shape in bright water, thinner towards the edges of the flippers. */
export const bodyFragment = COMMON + FILL + /* glsl */`
in vec3 vPos;
out vec4 result;
uniform float solid;
void main() {
  vec3 v = vPos - eye;
  float t = length(v);
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  float edge = pow(1.0 - abs(dot(n, v / t)), 2.0);
  float thin = vOwn.y != 0.0 ? 0.35 * vOwn.z : 0.0;
  vec3 c = mix(vec3(0.0025, 0.0085, 0.012), WATER * 0.6, 0.35 * edge * edge + 0.5 * thin);
  // the net of light just shows on its back
  c += vec3(0.008, 0.026, 0.028) * caustic(vPos.xy * 1.3) * step(vOwn.y, 0.5) * (1.0 - edge);
  c = mix(c, WATER * 0.7, 0.13 * smoothstep(1.5, 8.0, t));
  result = vec4(film(c).rgb, 1.0) * solid * there();
}`;
