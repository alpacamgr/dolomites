/**
 * Shaders of the find: the bed of grey-green nodular limestone, the bones in it, the water light that wells out of it
 * and the animal as a shadow and a dark body (its pose: POSE in shared.ts). Lengths are metres, z points out of the stone. Nothing is loaded.
 */

/** The slab that is drawn once: this many metres round SLAB_AT. Beyond it the rock repeats at three neighbouring scales. */
export const SLAB = [8, 5];
export const SLAB_AT = [0.4, -0.3];
/** The found bones are drawn once more finely. */
export const FOUND = [1.6, 0.72];
export const FOUND_AT = [-0.06, 0.06];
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

/** The long joint: its direction, and how far from the origin it runs, m. */
const JOINT = 'const vec2 JOINT = vec2(0.42, -1.32);\n';

/**
 * Height of the slab in metres and its tint, 0 to 1; white veins go to 2. Buchenstein beds: knobs of limestone a hand wide with thin
 * clay between them, in beds a few centimetres thick that wear back in ledges and break along straight joints.
 */
export const slabHeight = NOISE + JOINT + /* glsl */`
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
  vec2 q = (p - vec2(-0.06, 0.04)) * vec2(0.6, 1.0);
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
  // they are low beside the bones, and nowhere of one height
  h += 0.02 * ledge * mix(0.3, 1.0, smoothstep(0.7, 1.7, length(q))) * (0.35 + 0.8 * smoothstep(-0.35, 0.45, perlin(p * 0.9 + 9.0)));
  // joints: a long one that is seen from high above too, and one across it
  float j1 = joint(p, JOINT.x, JOINT.y, 1.0), j2 = joint(p, 1.98, -2.3, 1.6);
  float crack = 0.0;
  crack = max(crack, 1.0 - smoothstep(0.002, 0.012 + 0.009 * perlin(p * 3.0), abs(j1)));
  crack = max(crack, (1.0 - smoothstep(0.001, 0.010, abs(j2))) * step(0.0, j1) * smoothstep(-0.5, -0.05, perlin(p * 1.1 + 31.0) + 0.5 * perlin(p * 4.0)));
  h += 0.016 * (smoothstep(-0.012, 0.012, j1) + 0.6 * smoothstep(-0.01, 0.01, j2) * step(0.0, j1)) - 0.02 * crack;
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
    float t = float(i), s = 0.45 + 0.4 * t;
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

/**
 * The bones and the stone round them. Stone and bones are two surfaces, and where the bone is higher it is seen: so its edge is that of a
 * broken stone, never a drawn line. Height, m (r), how much bone there is (g), light and dark of its own (b).
 */
export const foundHeight = (count: number) => NOISE + /* glsl */`
in vec2 vUv;
out vec4 result;
/** x, y, turn, kind; half length, half width, how deep it lies, own number */
uniform vec4 bones[${count * 2}];
float box(vec2 p, vec2 half_, float r) { vec2 d = abs(p) - half_ + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
void main() {
  vec2 p = (vUv - 0.5) * ${v2(FOUND)} + ${v2(FOUND_AT)};
  vec2 w = p + 0.0030 * vec2(perlin(p * 17.0), perlin(p * 17.0 + 5.0)) + 0.0013 * vec2(perlin(p * 70.0), perlin(p * 70.0 + 5.0));
  float grain = perlin(p * 150.0), pits = perlin(p * 340.0), hills = perlin(p * 23.0 + 2.0);
  float stone = 0.0024 * perlin(p * 9.0) + 0.0022 * hills + 0.0010 * perlin(p * 61.0) + 0.0005 * grain;
  float bone = -1.0, tone = 0.5, near = 9.0, dent = 0.0;
  for (int i = 0; i < ${count}; i++) {
    vec4 a = bones[2 * i], b = bones[2 * i + 1];
    vec2 q = w - a.xy;
    if (dot(q, q) > 0.016) continue;
    float c = cos(a.z), s = sin(a.z), one = fract(b.w * 7.13), two = fract(b.w * 31.7), three = fract(b.w * 91.3);
    q = mat2(c, -s, s, c) * q;
    float d, top, own, soft = 0.006, deep = 0.0;
    if (a.w < 0.5) {
      // a drum from the side, pressed: two raised rims, a waist between them, and low on it the knob where a rib sat
      q.x += q.y * 0.16 * (one - 0.5) + 0.003 * sin(q.y * 38.0 + two * 6.0);
      vec2 k = q / b.xy;
      d = box(vec2(q.x, q.y + 0.10 * q.x * (three - 0.5)), b.xy * vec2(1.0, 1.0 - 0.05 * (1.0 - k.x * k.x)), 0.007);
      float rim = smoothstep(0.42, 0.82, abs(k.x));
      top = 0.0050 + 0.0014 * rim - 0.0018 * k.y * k.y - 0.0010 * (1.0 - abs(k.x));
      vec2 knob = (k - vec2(-0.42, -0.42 - 0.2 * two)) * vec2(2.2, 4.2);
      top += 0.0028 * exp(-dot(knob, knob));
      own = 0.42 + 0.22 * rim + 0.18 * exp(-dot(knob, knob));
      soft = 0.004;
    } else if (a.w < 1.5) {
      // from the end: a hollow, half filled with stone, and a rim that is worn down and goes under on one side
      vec2 k = q / b.xy, side = vec2(cos(two * 6.3), sin(two * 6.3)), worn = vec2(cos(one * 9.0 + 2.0), sin(one * 9.0 + 2.0));
      float r = length(k), turn_ = atan(k.y, k.x);
      d = (r - 1.0 - 0.08 * sin(turn_ * 2.0 + one * 6.0) - 0.06 * sin(turn_ * 5.0 + two * 6.0)) * b.y;
      top = 0.0056 + 0.0006 * sin(r * 13.0 + 1.2 * sin(turn_ * 3.0)) - 0.0042 * smoothstep(0.35, 1.0, dot(k, worn));
      deep = 0.0036 * (1.0 - smoothstep(0.0, 0.9, r + 0.18 * hills)) * (1.0 - 0.95 * smoothstep(-0.25, 0.4, dot(k, side)));
      own = 0.40 + 0.18 * smoothstep(0.1, 0.9, r);
    } else if (a.w < 2.5) {
      // a piece of a rib: a groove along it, one end thick, both broken
      q.y -= 0.16 * b.x * (q.x * q.x / (b.x * b.x) - 0.4) * (one - 0.3);
      float along = q.x / b.x, thick = b.y * (0.86 + 0.75 * smoothstep(0.62, 1.0, along) * step(0.45, two) - 0.12 * along);
      d = max(abs(q.y) - thick, abs(q.x + (one - 0.5) * 2.2 * q.y) - b.x);
      float k = q.y / thick;
      top = 0.0056 * sqrt(max(0.0, 1.0 - 0.8 * k * k)) - 0.0010 * exp(-k * k * 14.0);
      own = 0.50 - 0.14 * exp(-k * k * 14.0) + 0.1 * smoothstep(0.7, 1.0, abs(along));
      soft = 0.003;
    } else if (a.w < 3.5) {
      // an arch from the side: a broad blade, a narrow neck, a foot with a hook behind it
      float k = q.x / b.x, half_ = b.y * (k < -0.35 ? mix(0.62, 1.0, smoothstep(-0.35, -0.8, k)) : mix(0.62, 0.96, smoothstep(-0.35, 0.9, k)));
      float hook = length((q - vec2(-0.55 * b.x, b.y * 0.78)) * vec2(0.8, 1.3)) - 0.0085;
      d = min(max(abs(q.y - 0.10 * b.y * sin(k * 3.0)) - half_, abs(q.x) - b.x + 0.004 * one), hook);
      top = 0.0050 + 0.0024 * smoothstep(0.55, 0.95, k) + 0.0022 * smoothstep(-0.3, -0.8, k) - 0.0020 * exp(-pow((k + 0.75) * 7.0, 2.0)) * step(0.5, two);
      own = 0.46 + 0.16 * smoothstep(0.5, 1.0, abs(k));
      soft = 0.004;
    } else if (a.w < 4.5) {
      // the thick upper end of a thigh bone, broken off below its waist
      float k = q.x / b.x, half_ = b.y * (0.70 + 0.30 * smoothstep(0.0, -0.7, k) + 0.10 * smoothstep(0.3, 1.0, k));
      d = max(length(max(abs(vec2(q.x - 0.012, q.y)) - vec2(b.x - 0.034, half_ - 0.030), 0.0)) - 0.030, q.x + 0.25 * q.y - b.x * 0.86);
      top = 0.0088 * sqrt(max(0.0, 1.0 - 0.75 * pow(q.y / half_, 2.0))) - 0.0014;
      own = 0.50 + 0.14 * smoothstep(-0.4, -0.9, k);
    } else {
      // a broken plate with a notch
      vec2 k = q / b.xy;
      float turn_ = atan(k.y, k.x);
      d = (length(k) - 0.92 - 0.10 * sin(turn_ * 3.0 + one * 6.0) - 0.07 * sin(turn_ * 7.0 + two * 6.0)) * b.y;
      d = max(d, 0.011 - length(q - vec2(0.1 * b.x, b.y * 0.95)));
      top = 0.0048 + 0.0018 * k.x;
      own = 0.46;
    }
    // a corner is gone
    float way = one * 40.0;
    d = max(d, dot(q, vec2(cos(way), sin(way))) - length(b.xy) * (0.62 + 0.5 * two));
    near = min(near, d);
    // it lies tilted in the stone, so that one side goes under
    float z = top * sqrt(clamp(-d / soft, 0.0, 1.0)) - 0.0016 - 0.0050 * b.z + dot(q, vec2(cos(way * 1.7), sin(way * 1.7))) * 0.07 * (0.4 + b.z) - step(0.0, d);
    if (z > bone) { bone = z; dent = deep; tone = own + 0.42 * (three - 0.5); }
  }
  // cracks run through the bones, and where they are worn their fine pores are open
  float open_ = smoothstep(0.05, 0.4, perlin(p * 27.0 + 7.0));
  float split = 1.0 - smoothstep(0.0, 0.035, abs(perlin(w * vec2(21.0, 13.0) + 3.0)));
  bone -= 0.0010 * split + 0.0009 * open_ * max(0.0, pits) - 0.00035 * grain;
  tone += 0.16 * hills + 0.10 * grain - 0.34 * open_ * max(0.0, pits) - 0.25 * split;
  // here and there the weather has taken the stone from beside them
  stone -= 0.0016 * exp(-max(near, 0.0) * 160.0) * smoothstep(-0.1, 0.5, perlin(p * 12.0 + 4.0));
  vec2 edge = smoothstep(vec2(0.0), vec2(0.10, 0.14), 0.5 - abs(vUv - 0.5));
  float seen = smoothstep(0.0, 0.0009, bone - stone);
  result = vec4((max(stone, bone) - dent * seen) * edge.x * edge.y, seen, clamp(tone, 0.0, 1.0), 1.0);
}`;

/** The same, lit: slope (r, g), bone (b), and its own light and dark times the low sun (a). */
export const foundLight = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 result;
uniform sampler2D source;
uniform vec3 sun;
const vec2 SIZE = ${v2(FOUND)};
float at(vec2 uv) { return texture(source, uv).r; }
void main() {
  vec2 texel = 1.0 / vec2(textureSize(source, 0));
  vec4 s = texture(source, vUv);
  vec2 g = vec2(at(vUv + vec2(texel.x, 0.0)) - at(vUv - vec2(texel.x, 0.0)), at(vUv + vec2(0.0, texel.y)) - at(vUv - vec2(0.0, texel.y))) / (2.0 * texel * SIZE);
  float lit = 1.0, climb = sun.z / length(sun.xy);
  vec2 way = normalize(sun.xy) / SIZE;
  for (int i = 0; i < 16; i++) {
    float d = 0.0016 * pow(1.23, float(i));
    lit = min(lit, 1.0 - smoothstep(-0.0002, 0.0005 + 0.03 * d, at(vUv + way * d) - s.r - d * climb));
  }
  result = vec4(0.5 + 0.5 * g / sqrt(1.0 + dot(g, g)), s.g, mix(1.0, s.b, s.g) * (0.25 + 0.75 * lit));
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

export const stoneFragment = COMMON + JOINT + /* glsl */`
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
/** how much of the dark side for the card is there: none while the water is */
uniform float aside;
/** 0 the water comes, 1 it drains away: then it stays longest in the joints and hollows */
uniform float drain;

/**
 * The ground at three neighbouring scales, as in lib/hollow: the finest comes in and the coarsest leaves. Over the map the finest is left out: the relief
 * there has no grain of that size.
 */
vec4 layers(vec2 p) {
  float k = floor(zoom), f = zoom - k;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 3; i++) {
    float n = k + float(i), w = i == 0 ? 1.0 - f * f * (3.0 - 2.0 * f) : i == 1 ? 1.0 : f * f * (3.0 - 2.0 * f);
    float size = 10.0 * pow(4.0, n - 1.0), a = n * 2.4 + 0.7;
    mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    float soft = smoothstep(1.5, 3.5, n);
    vec4 t = texture(rock, r * p / size + fract(vec2(n * 0.379 + 0.13, n * 0.713 + 0.41)), 1.3 * soft);
    w *= 1.0 - smoothstep(2.6, 3.7, zoom) * (i == 0 ? 0.92 : i == 1 ? 0.35 : 0.0);
    sum += vec4((t.xy * 2.0 - 1.0) * r, t.b - 0.5, t.a - 0.5) * w * mix(1.0, 0.75, soft);
  }
  return sum;
}
/** The shadow, without the squares of its texture: a cubic B-spline in four samples, between two of its sizes. */
float soft(vec2 uv, float level) {
  vec2 size = vec2(textureSize(shade, int(level))), q = uv * size - 0.5, f = fract(q), g = 1.0 - f;
  q -= f;
  vec2 a = g * g * g / 6.0, b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, d = f * f * f / 6.0, c = 1.0 - a - b - d;
  vec2 l = (q - 0.5 + b / (a + b)) / size, h = (q + 1.5 + d / (c + d)) / size, w = c + d;
  return mix(mix(textureLod(shade, l, level).r, textureLod(shade, vec2(h.x, l.y), level).r, w.x),
    mix(textureLod(shade, vec2(l.x, h.y), level).r, textureLod(shade, h, level).r, w.x), w.y);
}
/** The long joint outside the slab, m: it bends a little at every scale, and passes the bones at the same distance. */
float long_(vec2 p) {
  float off = dot(p, vec2(-sin(JOINT.x), cos(JOINT.x))) - JOINT.y;
  for (float l = 9.0; l < 900.0; l *= 7.0) off += 0.10 * l * (texture(rock, p / l + 0.17).b - texture(rock, vec2(0.17)).b);
  return off;
}

void main() {
  vec2 p = vPos.xy, flat_ = p;
  // water bends what lies under it
  float bend = sea * 0.006;
  if (bend > 0.0) p += bend * (vec2(texture(net, p / 2.3 + clock * 0.021).r, texture(net, p.yx / 2.1 - clock * 0.017).r) - 0.2);
  vec2 uv = (p - ${v2(SLAB_AT)}) / ${v2(SLAB)};
  float edge = max(abs(uv.x), abs(uv.y));
  vec4 far = layers(p);
  // the slab comes in from the bones outwards, with a ragged rim
  float inside = (1.0 - smoothstep(0.16, 0.46, length(uv * vec2(1.0, 1.1)) + 0.30 * far.z + 0.22 * (texture(rock, p / 4.3).b - 0.5))) * (1.0 - smoothstep(0.45, 0.49, edge)) * smoothstep(2.3, 0.7, zoom);
  float close = 1.0 - inside;
  vec4 l = texture(light, uv + 0.5);
  vec2 s = texture(slab, uv + 0.5).rg;
  vec2 slope = far.xy * mix(0.34, 1.0, close) + (l.xy * 2.0 - 1.0) * inside;
  float sky = mix(clamp(1.0 + far.z * 1.5, 0.5, 1.3), l.b, inside);
  // half way up the hollows are as wide as spots, and darkened they look like stains
  float stain = smoothstep(0.7, 1.5, zoom) * (1.0 - smoothstep(2.5, 3.3, zoom));
  float lit = mix(mix(mix(0.22, 0.68, stain), 1.0, smoothstep(-0.46, 0.04, far.z + 0.2 * far.w)), l.a, inside);
  float tint = far.w * mix(0.55, 1.0, close) + (min(s.g, 1.0) - 0.5) * inside;
  float height = mix(far.z * 0.05, s.r, inside);

  // one line leads all the way down: the joint, never thinner than a pixel or two
  float px = 0.01 * pow(4.0, zoom), line = close * (1.0 - smoothstep(3.0, 3.8, zoom));
  if (line > 0.0) {
    float off = long_(p), wide = max(0.010, 1.6 * px);
    line *= 1.0 - smoothstep(0.35, 1.0, abs(off) / wide);
    lit *= 1.0 - 0.85 * line;
    sky *= 1.0 - 0.7 * line;
    slope += vec2(-sin(JOINT.x), cos(JOINT.x)) * 0.5 * close * exp(-abs(off) / (3.0 * wide)) * sign(off) * (1.0 - smoothstep(3.0, 3.8, zoom));
  }

  vec3 albedo = mix(vec3(0.070, 0.086, 0.074), vec3(0.205, 0.226, 0.190), clamp(0.5 + 0.95 * tint, 0.0, 1.0));
  // rust and lichen in patches
  float worn = texture(rock, p / 3.7 + 0.31).a, spots = texture(rock, p / 0.71 + 0.6).b;
  albedo = mix(albedo, vec3(0.185, 0.150, 0.096) * (0.8 + 0.8 * tint), 0.45 * smoothstep(0.56, 0.78, worn + 0.25 * (spots - 0.5)));
  albedo = mix(albedo, vec3(0.40, 0.40, 0.36), 0.7 * max(0.0, s.g - 1.0) * inside);

  // the bones: from grey to brown, denser than the stone, and a little smoother
  vec2 b = (p - ${v2(FOUND_AT)}) / ${v2(FOUND)} + 0.5;
  float bone = 0.0, own = 0.0;
  if (inside > 0.0 && all(lessThan(abs(b - 0.5), vec2(0.499)))) {
    vec4 t = texture(found, b);
    bone = t.b * inside;
    own = t.a;
    slope = slope * (1.0 - 0.55 * bone) + (t.xy * 2.0 - 1.0) * inside * (1.0 - 0.4 * sea);
    float brown = smoothstep(0.38, 0.78, texture(rock, p / 0.83 + 0.2).a + 0.8 * (texture(rock, p / 0.31).b - 0.5));
    vec3 stuff = mix(vec3(0.030, 0.029, 0.028), mix(vec3(0.118, 0.120, 0.116), vec3(0.142, 0.112, 0.080), brown), smoothstep(0.05, 0.95, t.a));
    // under water they are no more than a trace: the shadow needs the picture
    albedo = mix(albedo, mix(stuff, albedo * 0.8, 0.8 * sea), bone);
    lit *= mix(mix(1.0, t.a, inside), smoothstep(0.12, 0.42, t.a), bone);
  }

  // From afar this is the evening of the map: orange light, violet shade. At the stone the colours are the stone's own.
  float afar = smoothstep(0.2, 3.6, zoom);
  vec3 n = normalize(vec3(-slope, 1.0));
  float day = max(0.0, dot(n, sun)) / sun.z;
  vec3 warm = mix(vec3(1.50, 1.23, 0.93), vec3(2.25, 1.13, 0.68), afar), cool = mix(vec3(0.122, 0.151, 0.238), vec3(0.29, 0.35, 0.66), afar);
  albedo = mix(albedo, vec3(0.225, 0.160, 0.150) * (1.0 + 0.6 * tint), 0.85 * afar);
  lit = mix(lit, smoothstep(0.25, 0.95, lit), 0.8 * afar);
  vec3 V = normalize(eye - vPos);
  float out_ = length(p - spot.xy) / spot.z;
  float dim = 1.0 - 0.9 * smoothstep(0.35, 1.75, out_) * (1.0 - afar) * aside;
  vec3 c = albedo * (warm * min(day, 3.2) * lit * dim + cool * sky * mix(1.0, dim, 0.4));
  c += warm * lit * dim * bone * 0.020 * own * pow(max(0.0, dot(n, normalize(sun + V))), 24.0);
  c *= 1.0 - 0.72 * sea;

  if (reach > 0.0) {
    // it wells up in the joints and hollows first, and there it stays longest: what is high is an island for a while
    // when it sinks, the light goes first: dark wet stone is left, last of all in what is low, and that dries
    float low = drain * smoothstep(20.0, 8.0, reach);
    vec2 a = p - vec2(-0.55, 0.16), along = vec2(1.0, -0.02);
    float away = length(a - along * clamp(a.x / along.x, 0.0, 1.0)) * (1.0 + 1.5 * (texture(rock, p / 19.0 + 0.3).b - 0.5) + 0.9 * (texture(rock, p.yx / 7.3).b - 0.5));
    float web = caustic(p + height * 1.5);
    float relief = 7.0 * (height - 0.045) + 0.75 * far.z + 0.9 * (texture(rock, p / 5.1).b - 0.5) + 0.8 * (texture(rock, p.yx / 1.9 + 0.4).b - 0.5);
    float seams = texture(rock, p / 0.37 + 0.1).b + 0.8 * texture(rock, p.yx / 0.9).b - 0.9;
    float here = reach - away * (1.0 - 0.6 * low) - relief * (1.0 + 1.6 * low) * mix(smoothstep(0.0, 0.35, reach), 1.9, drain) - 0.75 * seams * smoothstep(0.0, 0.12, reach) * (1.0 - smoothstep(0.6, 2.5, reach)) + 0.3 * (web - 0.4) * min(1.0, reach);
    if (drain > 0.0 && reach < 8.0) here += drain * 1.5 * exp(-abs(long_(p)) * 5.0) * smoothstep(8.0, 4.0, reach) * smoothstep(0.0, 0.6, reach);
    // never a harder edge than three pixels
    float wet = smoothstep(0.0, max(0.10 + 0.12 * min(reach, 5.0), 3.0 * fwidth(here)), here) * mix(1.0, smoothstep(0.0, 4.0, reach), drain);
    float depth = smoothstep(0.0, 1.4, here);
    vec2 s1 = (mix(flat_, p, 0.2) - shadeAt.xy) / shadeAt.zw + 0.5;
    vec2 rim1 = smoothstep(vec2(0.5), vec2(0.42), abs(s1 - 0.5));
    float body = dark.x > 0.0 ? dark.x * rim1.x * rim1.y * smoothstep(0.03, 0.85, mix(soft(s1, floor(dark.y)), soft(s1, floor(dark.y) + 1.0), fract(dark.y))) : 0.0;
    float top = 0.45 + 0.55 * max(0.0, dot(n, normalize(vec3(-0.25, 0.35, 0.9))));

    vec3 under = albedo * vec3(0.48, 1.0, 1.04) * top * (0.35 + 0.65 * sky) * (0.75 * (1.0 - 0.8 * body) + 9.0 * web * (1.0 - 0.97 * body));
    under = mix(under, WATER * (0.8 + 1.3 * web) * (1.0 - 0.8 * body), (0.10 + 0.14 * depth) * smoothstep(0.0, 2.5, reach));
    // it comes out of the stone: brightest round the animal
    float heart = exp(-1.9 * out_ * out_) * smoothstep(0.0, 2.0, reach);
    under += vec3(0.075, 0.30, 0.30) * heart * (0.30 + 1.5 * web) * (0.35 + 0.65 * sky) * (0.75 + 0.5 * tint) * (1.0 - body);
    under *= mix(1.25, 0.22, smoothstep(0.2, 2.1, out_));
    under = mix(under, c * vec3(0.34, 0.42, 0.44), low);
    // where it begins, the light stands in the seams
    float rim = wet * (1.0 - smoothstep(0.1, 0.6 + 0.12 * reach, here));
    c = mix(c, under, wet * mix(0.62, 1.0, depth)) + vec3(0.26, 0.62, 0.60) * rim * (0.16 + 0.9 * web) * 0.8 * (1.0 - 0.9 * smoothstep(0.5, 1.8, out_)) * (1.0 - low);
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

/** Never lit: a dark shape in bright water, darkest where it is near, thinner towards the edges of the flippers. */
export const bodyFragment = COMMON + FILL + /* glsl */`
in vec3 vPos;
out vec4 result;
uniform float solid;
void main() {
  vec3 v = vPos - eye;
  float t = length(v), near = smoothstep(7.0, 2.0, t);
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  float edge = pow(1.0 - abs(dot(n, v / t)), 2.0);
  float thin = vOwn.y != 0.0 ? 0.35 * vOwn.z : 0.0;
  vec3 c = mix(vec3(0.0022, 0.0078, 0.0110), WATER * 0.6, (0.35 * edge * edge + 0.5 * thin) * (1.0 - 0.6 * near));
  // the net of light just shows on its back
  c += vec3(0.008, 0.026, 0.028) * caustic(vPos.xy * 1.3) * step(vOwn.y, 0.5) * (1.0 - edge) * (1.0 - 0.8 * near);
  result = vec4(film(c).rgb, 1.0) * solid * there();
}`;
