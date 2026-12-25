/**
 * Shaders of the great dying. Everything is computed: no picture is loaded.
 *
 * Lengths are centimetres, y is up. The sun stands behind the scene to the right, so the shells have bright edges and
 * their shadows fall towards the reader. The storm is a cloud of lime mud that comes from the right, once.
 */

/** What every shader knows: the state of the sea, and the ground. */
const SEA = /* glsl */`
precision highp float;
uniform sampler2D noise;
uniform float clock;
uniform vec3 eye;
uniform vec3 sun;
/** light that is left, 1 to 0 */
uniform float day;
/** 0 the living sea, 1 the dead one */
uniform float dead;
/** the mud cloud: where its front stands (cm to the right), how far the water has drifted, how much of it is still in the water */
uniform vec3 storm;
/** height of the mud now */
uniform float level;
uniform float haze;
/** both ends of the act are even water: its colour from below and from above, and its share */
uniform vec3 joinLow;
uniform vec3 joinHigh;
uniform float join;
/** 1 while the reader comes down through the blue */
uniform float arrive;
/** strength of the current in the storm, 0 to 1 */
uniform float blow;
/** size of the picture in its own pixels */
uniform vec2 screen;
const vec3 WARM = vec3(1.0, 0.93, 0.78);

/** The sea floor: swells, small heaps where worms have turned it over, and the ripples that the storm leaves. */
float land(vec2 p) {
  float h = 8.0 * (textureLod(noise, p / 230.0 + 0.13, 5.0).r - 0.5) + 2.4 * (textureLod(noise, p / 71.0 + 0.4, 4.4).g - 0.5);
  h += mix(1.0, 0.3, dead) * (1.1 * (textureLod(noise, p / 31.0, 4.0).r - 0.5) + 0.30 * (textureLod(noise, p / 9.0 + 0.6, 2.8).g - 0.5));
  float k = 0.5 + 0.5 * sin(p.x * 0.90 + p.y * 0.34 + 1.5 * sin(p.y * 0.061 + 0.03 * p.x + 1.0) + 0.9 * sin(p.y * 0.137 - 0.05 * p.x) + 0.5 * sin(p.x * 0.11 + p.y * 0.21));
  return h + 0.85 * dead * dead * k * k * (0.55 + 0.45 * sin(p.x * 0.043 + 2.0) * sin(p.y * 0.052 + 0.6));
}
`;

/** Water between the reader and a place, and the film. */
const COMMON = SEA + /* glsl */`
/** A share of a step that differs from pixel to pixel without a pattern. */
float grit() { return fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); }
/** Open water in a direction. */
vec3 water(vec3 d) {
  vec3 c = mix(vec3(0.010, 0.066, 0.092), vec3(0.058, 0.245, 0.30), smoothstep(-0.65, 0.30, d.y));
  c += vec3(0.10, 0.17, 0.14) * pow(max(dot(normalize(d.xz + 1e-5), normalize(sun.xz)), 0.0), 3.0) * smoothstep(-0.8, 0.1, d.y);
  c = mix(c, vec3(0.060, 0.256, 0.369), arrive);
  return mix(c, mix(vec3(0.0030, 0.024, 0.040), vec3(0.0058, 0.052, 0.086), smoothstep(-0.6, 0.25, d.y)), dead * dead);
}
/** The mud in the water at a place, how deep that lies in it, and the sunbeams there: a bank of cloud that rolls in from the right, in the end it sinks. */
vec3 mudAt(vec3 p) {
  float high = p.y - level;
  vec2 q = p.xz + vec2(storm.y, 0.12 * storm.y);
  float a = textureLod(noise, (q + high * vec2(0.5, 0.8)) / 160.0, 1.5).r - 0.5;
  float b = textureLod(noise, vec2(q.x - 0.5 * q.y, 1.5 * high + 0.4 * q.y) / 62.0, 1.5).g - 0.5;
  float from = p.x - storm.x - 0.45 * p.z, billow = 26.0 * a + 17.0 * b;
  float top = storm.z * (15.0 + 8.0 * smoothstep(0.0, 90.0, from)) + billow * min(1.0, 2.0 * storm.z);
  // thinner near the reader, so that what it takes stays in the picture as a dark shape
  float body = smoothstep(-2.0, 13.0, min(0.6 * from + billow, top - high)) * smoothstep(30.0, -28.0, p.z) * smoothstep(0.0, 0.4, storm.z);
  return vec3(body, max(top - high, 0.0), clamp(0.9 + 4.5 * a, 0.25, 2.2));
}
/** What the water between the reader and a place leaves of its colour. */
vec3 throughWater(vec3 c, vec3 p) {
  vec3 d = p - eye;
  float t = length(d);
  d /= t;
  vec3 left = exp(-vec3(0.0072, 0.0048, 0.0046) * haze * max(t - 30.0, 0.0));
  c = c * left + water(d) * (1.0 - left);
  // steps only where the cloud can be: under its highest top
  float roof = (level + 34.0 - eye.y) / d.y, from = eye.y > level + 34.0 ? (d.y < 0.0 ? roof : 1e4) : 0.0, end = min(t, d.y > 0.0 ? min(roof, 150.0) : 150.0);
  if (storm.z > 0.0 && storm.x < 100.0 && from < end) {
    // lit by the sun from above and behind, dark inside
    float clear = 1.0, last = from, g = 0.46 + 0.08 * grit();
    vec3 sum = vec3(0.0);
    for (int i = 0; i < STEPS; i++) {
      float s = from + (end - from) * pow((float(i) + g) / float(STEPS), 1.4);
      vec3 at = eye + d * s;
      vec3 mud = mudAt(at);
      if (mud.x > 0.004) {
        float lit = mud.z * exp(-1.1 * mudAt(at + sun * 6.0).x - mud.y / 9.0), a = 1.0 - exp(-mud.x * (s - last) * 0.085);
        sum += clear * a * mix(water(d), mix(vec3(0.034, 0.044, 0.041), vec3(0.95, 0.86, 0.62), lit) * day, exp(-0.0065 * s));
        clear *= 1.0 - a;
      }
      last = s;
    }
    c = c * clear + sum;
  }
  return c;
}
/** Film: soft shoulder, sRGB, and a grain of half a step so that the dark parts do not band. */
vec4 film(vec3 c) {
  c = 1.0 - exp(-max(c, 0.0) * 1.35);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c = mix(c, mix(joinLow, joinHigh, gl_FragCoord.y / screen.y), join);
  return vec4(c + (grit() - 0.5) / 170.0, 1.0);
}
`;

/** Sunlight on a place: the shadow of the others, and the net of light that the waves throw. */
const LIGHT = /* glsl */`
precision highp sampler2DShadow;
uniform sampler2DShadow shadowMap;
uniform mat4 shadowMatrix;
uniform sampler2D above;
uniform vec4 aboveBox;
/** the edge where the card stands, on the left and at the bottom, as shares of the picture */
uniform vec2 card;
/** where the light falls: middle and size */
uniform vec4 gap;
float net(vec3 p) {
  vec2 q = (p.xz - sun.xz / sun.y * p.y) / 64.0;
  float a = texture(noise, q + clock * vec2(0.013, 0.006)).b, b = texture(noise, q.yx * 0.83 + 0.37 - clock * vec2(0.009, 0.012)).b;
  return 1.7 * a * b + 0.40 * (a + b);
}
float shadow(vec3 p, vec3 n) {
  vec4 s = shadowMatrix * vec4(p + n * 0.12, 1.0);
  s.xyz = s.xyz * 0.5 + 0.5;
  vec2 rim = smoothstep(vec2(0.5), vec2(0.46), abs(s.xy - 0.5));
  if (rim.x * rim.y <= 0.0) return 1.0;
  float sum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float a = float(i) * 2.39996;
    sum += texture(shadowMap, vec3(s.xy + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / float(TAPS)) * 0.0021, s.z - 0.0016));
  }
  return mix(1.0, sum / float(TAPS), rim.x * rim.y);
}
/** The light falls through a gap between darker water: a pool in the middle of the picture, in the end round the last one. */
float pool(vec3 p) {
  vec2 q = (p.xz - gap.xy) / gap.zw, s = gl_FragCoord.xy / screen;
  // and less of it falls where the white text stands
  float free = smoothstep(0.55 * card.x, 1.35 * card.x + 0.001, s.x) * smoothstep(0.75 * card.y, 1.45 * card.y + 0.001, s.y);
  return (0.07 + 0.93 * exp(-dot(q, q))) * mix(0.42, 1.0, free);
}
vec3 sunAt(vec3 p, vec3 n) { return WARM * shadow(p, n) * (0.55 + 1.9 * net(p) * mix(1.0, 0.2, dead)) * pool(p) * 4.2 * day * (1.0 - 0.55 * blow); }
/** Height of what stands on the mud, seen from above and blurred. */
float over(vec2 p, float lod) { return textureLod(above, (p - aboveBox.xy) * aboveBox.zw + 0.5, lod).r; }
/** Weak light from all sides: water above, pale mud below. */
vec3 skyAt(vec3 n) { return mix(vec3(0.20, 0.25, 0.22), mix(vec3(0.22, 0.44, 0.50), vec3(0.26, 0.36, 0.40), dead), 0.5 + 0.5 * n.y) * mix(0.14, 1.0, day) * 0.36; }
/** The normal of a relief whose slope along \`skin\` is known. */
vec3 bumped(vec3 n, vec3 p, vec2 skin, vec2 slope) {
  vec3 dx = dFdx(p), dy = dFdy(p), a = cross(dy, n), b = cross(n, dx);
  float k = dot(dx, a);
  return normalize(abs(k) * n - sign(k) * (dot(slope, dFdx(skin)) * a + dot(slope, dFdy(skin)) * b));
}
`;

// ---------------------------------------------------------------------------------- water and floor

export const waterVertex = /* glsl */`
out vec2 at;
void main() { at = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
export const waterFragment = COMMON + /* glsl */`
in vec2 at;
out vec4 result;
uniform mat4 unproject;
void main() {
  vec4 w = unproject * vec4(at, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - eye);
  result = film(throughWater(water(d), eye + d * 900.0));
}`;

const GROUND = /* glsl */`
/** The mud lies against whatever stands in it. */
float ground(vec2 p) {
  float h = land(p) + level;
  float drape = 0.30 * over(p, 3.0) + 0.42 * over(p, 4.4);
  return h + min(drape, 2.6) * mix(0.55, 1.0, dead);
}`;
export const floorVertex = SEA + /* glsl */`
uniform sampler2D above;
uniform vec4 aboveBox;
out vec3 vPos;
float over(vec2 p, float lod) { return textureLod(above, (p - aboveBox.xy) * aboveBox.zw + 0.5, lod).r; }
${GROUND}
void main() {
  vPos = vec3(position.x, ground(position.xz), position.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
export const floorFragment = COMMON + LIGHT + GROUND + /* glsl */`
in vec3 vPos;
out vec4 result;
void main() {
  vec2 p = vPos.xz;
  float t = length(vPos - eye), e = max(0.10, t * 0.0016);
  vec3 n = normalize(vec3(ground(p - vec2(e, 0.0)) - ground(p + vec2(e, 0.0)), 2.0 * e, ground(p - vec2(0.0, e)) - ground(p + vec2(0.0, e))));
  vec4 fine = texture(noise, p / 1.3), broad = texture(noise, p / 43.0 + 0.7);
  n = normalize(n + vec3(fine.r - 0.5, 0.0, texture(noise, p / 1.3 + 0.37).r - 0.5) * 0.24 + vec3(fine.g - 0.5, 0.0, texture(noise, p.yx / 2.3).g - 0.5) * 0.14);
  // lime mud, warm and pale with darker, slimy patches; grey when life is gone
  vec3 albedo = mix(vec3(0.225, 0.195, 0.14), vec3(0.29, 0.255, 0.19), smoothstep(0.3, 0.7, broad.r));
  albedo = mix(albedo, vec3(0.20, 0.215, 0.125), 0.45 * smoothstep(0.5, 0.75, broad.g) * (1.0 - dead));
  albedo = mix(albedo, vec3(0.255, 0.265, 0.25) * (0.8 + 0.4 * broad.r), 0.85 * dead);
  albedo *= 0.78 + 0.44 * texture(noise, p / 3.1).a;
  // grains of shell in the mud
  float speck = texture(noise, p / 5.3 + 0.2).a;
  albedo = mix(albedo, vec3(0.66, 0.60, 0.50), smoothstep(0.80, 0.93, speck) * 0.75 * (1.0 - 0.8 * dead));
  float close = clamp(1.0 - 0.36 * max(over(p, 2.2) - 0.1, 0.0) - 0.24 * over(p, 4.0) - 0.12 * over(p, 5.4), 0.22, 1.0);
  vec3 c = albedo * (sunAt(vPos, n) * max(dot(n, sun), 0.0) + skyAt(n) * close * close);
  result = film(throughWater(c, vPos));
}`;

// ---------------------------------------------------------------------------------- bodies

/** Where a body stands and how it ends. `fate`: when in the act that begins, and how long it takes. */
const BODY_PLACE = SEA + /* glsl */`
in vec3 skin;
in vec4 root;
in vec4 spin;
in vec2 fate;
uniform float at;
/** cm per unit that the body sits above the mud */
uniform float lift;
/** height of the mud before the storm */
uniform float slow;
out vec3 vPos;
out vec3 vNormal;
out vec3 vSkin;
out float vUp;
flat out float vSeed;
flat out float vGone;
flat out float vSize;
/** 1 beyond the place where a stalk breaks */
out float vPiece;
flat out float vLast;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 about(vec3 axis, float a) { return vec4(axis * sin(a * 0.5), cos(a * 0.5)); }
/** 0 alive, 1 at rest */
float ending() { return clamp((at - fate.x) / fate.y, 0.0, 1.0); }
/** The mud grows slowly. What lives climbs with it, what is dead stays where it lies and is covered. */
float stand() { return min(level, slow * smoothstep(0.2, 0.54, fate.x)); }
/** the swell, as a lean along x */
float swell(vec2 p) { return 0.10 * sin(clock * 1.15 - p.x * 0.035 + root.w * 1.5) + 0.05 * sin(clock * 2.1 + p.y * 0.06 + root.w * 6.0); }
`;
const BODY_END = /* glsl */`
  vSkin = skin; vSeed = root.w; vGone = gone; vSize = root.z; vLast = step(0.55, fate.x);
  vUp = vPos.y - land(vPos.xz) - level;
#ifdef FROM_ABOVE
  gl_Position = vec4((vPos.xz - aboveBox.xy) * aboveBox.zw * 2.0, 1.0 - clamp(vUp / 30.0, 0.0, 1.0) * 2.0, 1.0);
#else
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
#endif
}`;

/** Shells of two halves, snails and grains. */
export const shellVertex = BODY_PLACE + /* glsl */`
uniform vec4 aboveBox;
/** how far the halves stand open: alive, dead */
uniform vec2 gape;
void main() {
  float size = root.z, own = fract(root.w * 7.3);
  bool late = fate.x > 0.7;
  float gone = late ? 0.0 : smoothstep(0.0, 1.0, ending());
  vPiece = 0.0;
  vec3 p = position, n = normal;
  float breath = 0.6 + 0.4 * sin(clock * 0.7 + root.w * 40.0);
  float open = skin.z * (gape.x * breath * (1.0 - gone) + gape.y * (0.15 + 0.85 * own * own) * gone);
  float c = cos(open), s = sin(open);
  p.yz = vec2(p.y * c + p.z * s, p.z * c - p.y * s);
  n.yz = vec2(n.y * c + n.z * s, n.z * c - n.y * s);
  // it topples and lies askew; a snail stays on its mouth
  vec4 fall = about(normalize(vec3(sin(root.w * 50.0), 0.0, cos(root.w * 50.0))), gone * (0.25 + 0.9 * own) * (KIND == 3 ? 0.3 : mix(1.0, 0.3, smoothstep(2.5, 4.0, size))));
  p = turn(fall, turn(spin, p)); n = turn(fall, turn(spin, n));
  vec2 xz = root.xy;
  vPos = vec3(xz.x, land(xz) + stand() + lift * size, xz.y) + p * size;
  if (late) {
    // out of the mud, and as the ripple under it slopes
    vPos.y += level - stand() - (0.2 + 0.22 * size) * (1.0 - smoothstep(0.0, 1.0, ending()));
    vec2 o = vec2(root.z * 0.6, 0.0);
    vec4 h = vec4(land(xz + o), land(xz - o), land(xz + o.yx), land(xz - o.yx));
    vPos.y += dot(h, vec4(0.25)) - land(xz) + dot(h.xz - h.yw, p.xz) * size / (2.0 * o.x);
    n = normalize(n - vec3(h.x - h.y, 0.0, h.z - h.w) / (2.0 * o.x));
  }
  vNormal = n;
${BODY_END}`;

/** What stands on a foot and bends: algae and sea lilies. */
export const plantVertex = BODY_PLACE + /* glsl */`
uniform vec4 aboveBox;
/** height at which the bending ends, and how far it bends */
uniform vec2 supple;
void main() {
  float end = ending(), size = root.z, own = fract(root.w * 5.7), other = fract(root.w * 9.1);
  // first the colour goes and the crown closes, then the stalk gives way at its foot
  float gone = smoothstep(0.0, 0.55, end), sink = smoothstep(0.25, 1.0, end);
  float push = blow * (0.9 + 0.25 * sin(clock * 3.1 + root.w * 9.0));
  float lean = supple.y * (swell(root.xy) + 0.16 + 0.85 * push), bend = supple.x;
  vec3 p = position, n = normal;
  vPiece = 0.0;
  if (KIND == 5) {
#ifdef FROM_ABOVE
    // the mud lies in a small heap round the foot
    if (skin.z < 0.1 && position.y < 0.2) p.xz *= mix(9.0, 1.0, sink);
#endif
    // no two crowns stand open alike, and each is tilted its own way
    if (skin.z > 1.5) p.xz *= mix(mix(0.8, 1.15, fract(root.w * 3.7)), 0.36, gone);
    vec4 nod = about(normalize(vec3(other - 0.5, 0.0, 0.9)), smoothstep(0.60, 0.70, position.y) * (0.30 + 0.35 * own + 0.5 * gone));
    vec3 neck = vec3(0.0, 0.64, 0.0);
    p = turn(nod, p - neck) + neck; n = turn(nod, n);
    lean = mix(lean, 1.5, sink);
    bend = mix(bend, 0.13, sink);
    // some stalks break as they come down
    vPiece = own > 0.55 && sink > 0.5 ? step(0.18 + 0.3 * other, position.y) : 0.0;
  }
  p = turn(spin, p); n = turn(spin, n);
  // an arc of the same length, leaning to the left with the current
  float y = max(p.y, 0.0), k = lean / bend, a = min(y, bend) * k;
  if (abs(k) > 1e-4) {
    vec2 mid = vec2(-(1.0 - cos(a)) / k, sin(a) / k) + (y - min(y, bend)) * vec2(-sin(a), cos(a));
    float c = cos(a), s = sin(a);
    if (KIND == 5) mid.y *= 1.0 - 0.9 * sink;
    p = vec3(mid.x + p.x * c, mid.y + p.x * s + min(p.y, 0.0), p.z);
    n = vec3(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
  }
  if (KIND == 5) {
    // each falls its own way and lies in a bow
    vec4 way = about(vec3(0.0, 1.0, 0.0), sink * ((other - 0.5) * 2.6 + (own - 0.5) * 1.6 * length(p.xz) + 0.22 * vPiece));
    p = turn(way, p); n = turn(way, n);
  } else {
    // the strings of an alga sink down flat
    p.xz *= 1.0 + 0.35 * sink;
    p.y *= 1.0 - 0.93 * sink;
  }
  vec2 xz = root.xy + p.xz * size;
  vPos = vec3(xz.x, mix(land(root.xy), land(xz) + 0.15, sink) + stand() + p.y * size, xz.y);
  vNormal = n;
${BODY_END}`;

export const aboveFragment = /* glsl */`
precision highp float;
in vec3 vSkin;
in float vUp;
flat in float vSize;
out vec4 result;
uniform float most;
void main() {
#if KIND == 5
  // a crown that still stands hides the foot, and the mud does not know of it
  if (vUp > 0.3 * vSize) discard;
#endif
  result = vec4(clamp(vUp, 0.0, KIND == 5 && vSkin.z > 0.1 ? 0.8 : most), 0.0, 0.0, 1.0);
}`;
export const shadowFragment = /* glsl */`
precision highp float;
in vec3 vSkin;
in float vPiece;
out vec4 result;
void main() {
  if (vPiece > 0.01 && vPiece < 0.99) discard;
  // the arms of a sea lily are feathers: half of the light goes through, so their shadow is half as wide
  if (vSkin.z > 1.5 && vSkin.z < 2.5 && abs(vSkin.y) > 0.5) discard;
  result = vec4(1.0);
}`;

export const bodyFragment = COMMON + LIGHT + /* glsl */`
in vec3 vPos;
in vec3 vNormal;
in vec3 vSkin;
in float vUp;
flat in float vSeed;
flat in float vGone;
flat in float vSize;
in float vPiece;
/** the last sea lily keeps its colour */
flat in float vLast;
out vec4 result;
float own(float k) { return fract(vSeed * k); }
void main() {
  if (vUp < -0.6 || (vPiece > 0.01 && vPiece < 0.99)) discard;
  vec3 n = normalize(vNormal), V = normalize(eye - vPos);
  float inner = gl_FrontFacing ? 0.0 : 1.0;
  if (inner > 0.5) n = -n;
  float age = vSkin.x, side = vSkin.y, thin = 0.0, gloss = 0.35, alpha = 1.0;
  vec2 q = vec2(side * 2.0 + vSeed * 9.0, age * 2.0 + vSeed * 5.0);
  vec4 stain = texture(noise, q * 0.21), fine = texture(noise, q * 0.9);
  // lines of growth, never evenly spaced
  float ring = age * (1.0 + 0.10 * (stain.r - 0.5));
  float lines = texture(noise, vec2(ring * 1.7 + vSeed * 3.0, vSeed * 7.0)).r, line2 = texture(noise, vec2(ring * 6.0 + vSeed, vSeed)).g;
  float soft = clamp(1.4 - fwidth(ring) * 14.0, 0.0, 1.0);
  // slope of the relief: along the growth, and round the shell
  vec2 slope = vec2(0.0), e = vec2(0.004, 0.0);
  float step1 = (texture(noise, vec2((ring + e.x) * 1.7 + vSeed * 3.0, vSeed * 7.0)).r - lines) / e.x, step2 = (texture(noise, vec2((ring + e.x) * 6.0 + vSeed, vSeed)).g - line2) / e.x;
  vec3 c = vec3(0.6);
#if KIND == 0 // Comelicania: smooth and heavy, steps of growth
  vec3 a = mix(vec3(0.60, 0.46, 0.31), vec3(0.34, 0.175, 0.105), smoothstep(0.35, 0.95, own(3.1)));
  a = mix(a, vec3(0.62, 0.40, 0.31), smoothstep(0.6, 1.0, own(5.9)));
  float halt = smoothstep(0.045, 0.0, abs(fract(ring * 5.0 + 1.6 * lines) - 0.5)) * smoothstep(0.2, 0.5, age);
  c = mix(a * 0.86, a * 1.08, smoothstep(0.36, 0.62, lines)) * (1.0 - 0.35 * halt * soft) * (0.8 + 0.4 * stain.r);
  c = mix(c, vec3(0.74, 0.65, 0.52), 0.5 * smoothstep(0.3, 0.0, age));
  slope.x = 0.0015 * step2 + 0.004 * step1;
  thin = smoothstep(0.75, 1.0, age); gloss = 0.75;
#elif KIND == 1 // Orthothetina: many fine ribs
  vec3 a = mix(vec3(0.50, 0.47, 0.37), vec3(0.42, 0.29, 0.20), own(3.1));
  float ribs = 0.5 + 0.5 * cos(side * 84.0), keep = clamp(1.6 - fwidth(side) * 60.0, 0.0, 1.0);
  c = a * mix(1.0, 0.76 + 0.4 * ribs, keep) * mix(0.86, 1.1, smoothstep(0.35, 0.65, lines));
  slope = vec2(0.008 * step2, -0.012 * 84.0 * sin(side * 84.0) * 0.5 * keep * age);
  thin = smoothstep(0.6, 1.0, age) * 0.7; gloss = 0.3;
#elif KIND == 2 // Aviculopecten: strong ribs, rays of colour
  float w = side * 1.05, ribs = 0.5 + 0.5 * cos(w * 46.0), keep = clamp(1.5 - fwidth(w) * 30.0, 0.0, 1.0);
  float rays = smoothstep(0.42, 0.62, texture(noise, vec2(w * 1.3 + vSeed * 4.0, 0.2 + age * 0.05)).r);
  vec3 a = mix(vec3(0.70, 0.55, 0.40), vec3(0.62, 0.42, 0.34), own(3.1)), b = mix(vec3(0.47, 0.17, 0.08), vec3(0.36, 0.14, 0.13), own(4.7));
  c = mix(a, b, rays * smoothstep(0.15, 0.6, age) * 0.85) * mix(1.0, 0.80 + 0.3 * ribs, keep) * mix(0.88, 1.08, smoothstep(0.35, 0.65, lines));
  slope = vec2(0.008 * step2, -0.030 * 46.0 * 1.05 * sin(w * 46.0) * 0.5 * keep * age);
  thin = smoothstep(0.35, 1.0, age); gloss = 0.6;
#elif KIND == 3 // Bellerophon: a pale band over the back
  float w = abs(side), band = smoothstep(0.15, 0.09, w);
  float threads = 0.5 + 0.5 * cos((age * 6.0 + 0.28 * w) * 62.0), keep = clamp(1.4 - fwidth(age) * 420.0 / 3.0, 0.0, 1.0);
  vec3 a = mix(vec3(0.42, 0.25, 0.14), vec3(0.50, 0.40, 0.27), own(3.1));
  c = mix(a * mix(0.65, 1.2, smoothstep(0.3, 0.7, stain.r)), vec3(0.68, 0.56, 0.40), band * 0.75) * mix(1.0, 0.88 + 0.18 * threads, keep);
  slope.x = -0.0035 * 372.0 * sin((age * 6.0 + 0.28 * w) * 62.0) * 0.5 * keep; gloss = 0.9;
#elif KIND == 4 // Mizzia: green balls on a string, crusted with lime
  float ball = abs(sin(vSkin.x * vSkin.z * 3.14159));
  c = mix(vec3(0.105, 0.20, 0.060), vec3(0.27, 0.39, 0.14), smoothstep(0.1, 1.0, vSkin.x) * 0.7 + 0.3 * own(3.1)) * mix(0.35, 1.15, ball);
  c = mix(c, vec3(0.50, 0.52, 0.38), 0.45 * smoothstep(0.35, 0.0, vSkin.x));
  c = mix(c, vec3(0.55, 0.53, 0.45) * mix(0.7, 1.1, ball), vGone);
  n = normalize(n + V * 0.35 * (ball - 0.5)); thin = 0.75 * (1.0 - vGone); gloss = 0.5;
#elif KIND == 5 // sea lily
  vec3 a = mix(mix(vec3(0.56, 0.47, 0.36), vec3(0.40, 0.25, 0.19), own(3.1)), vec3(0.62, 0.27, 0.17), vLast);
  if (vSkin.z > 1.5) {
    // fine side branches, seen as a comb near by and as a veil further away
    float k = vSkin.x * 34.0 + 0.9 * abs(side), wide = fwidth(k);
    float comb = mix(smoothstep(0.5, 0.5 - max(wide, 0.12) , abs(fract(k) - 0.5) + 0.16), 0.68, smoothstep(0.35, 0.8, wide));
    alpha = max(comb, smoothstep(0.24, 0.12, abs(side))) * smoothstep(1.02, 0.94, abs(side) + 0.06 * fract(k * 0.5));
    c = a * mix(1.25, 0.8, smoothstep(0.0, 0.3, abs(side))) * (0.75 + 0.5 * vSkin.x);
    thin = 1.0;
  } else {
    float discs = 0.5 + 0.5 * cos(vSkin.x * mix(295.0, 25.0, vSkin.z)), keep = clamp(1.6 - fwidth(vSkin.x) * 130.0, 0.0, 1.0);
    c = mix(a, vec3(0.80, 0.70, 0.55), 0.8 - 0.4 * vSkin.z) * mix(0.9, 0.5 + 0.7 * discs, keep);
    thin = 0.4;
  }
  c = mix(c, vec3(0.42, 0.39, 0.32), 0.75 * vGone); gloss = 0.25;
#elif KIND == 6 // grains and chips of shell
  c = mix(vec3(0.66, 0.58, 0.44), vec3(0.42, 0.33, 0.25), own(3.1) * own(3.1)) * (0.85 + 0.3 * fine.r);
  gloss = 0.4;
#else // Claraia: wrinkled in rings, thin
  float way = (ring + 0.035 * sin(side * 5.0 + vSeed * 20.0) + 0.16 * lines + 0.03 * stain.r) * 44.0, wave = sin(way), keep = clamp(1.7 - fwidth(ring) * 26.0, 0.0, 1.0);
  vec3 a = mix(vec3(0.62, 0.56, 0.45), vec3(0.46, 0.40, 0.33), own(3.1));
  c = a * mix(1.0, 0.93 + 0.11 * wave * stain.g * 2.0, keep) * mix(0.8, 1.25, smoothstep(0.3, 0.7, lines));
  slope.x = 0.0030 * 44.0 * cos(way) * keep * (1.6 * stain.g - 0.2) + 0.005 * step2; gloss = 0.35; thin = 0.5;
#endif
  // the inside of a shell is smooth and pale
#if KIND < 3
  c = mix(c, vec3(0.58, 0.53, 0.46) * (0.8 + 0.4 * stain.r), 0.85 * inner);
#endif
#if KIND < 4 || KIND == 7
  n = bumped(n, vPos, vSkin.xy, slope * vSize * mix(0.3, 1.0, soft));
#endif
  // what is dead loses its colour, and mud lies on what looks up
  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(1.12, 1.08, 0.98), 0.62 * vGone);
  vec3 mud = mix(vec3(0.44, 0.40, 0.31), vec3(0.25, 0.26, 0.245), dead);
  float dust = smoothstep(0.35, 0.95, n.y) * (0.5 * fine.r + 0.7 * stain.g) * (0.30 + 0.9 * vGone + 0.35 * dead);
  dust = max(dust, smoothstep(0.55, 0.0, vUp + 0.7 * (stain.r - 0.5)) * 0.8);
#if KIND == 4 || KIND == 5
  dust *= 0.35 + 0.65 * vGone;
#endif
#if KIND == 5
  // mud clings to the foot
  dust = max(dust, 0.85 * smoothstep(1.7, 0.7, vUp + 0.9 * (fine.r - 0.5)));
#endif
  c = mix(c, mud * (0.8 + 0.4 * fine.a), clamp(dust, 0.0, 0.92));
  thin *= 1.0 - dust;

  float crowd = clamp(1.0 - 0.13 * max(over(vPos.xz, 4.2) - 0.6 * vUp, 0.0), 0.3, 1.0) * mix(0.45, 1.0, smoothstep(-0.2, 1.6, vUp));
  vec3 lit = sunAt(vPos, n);
  float face = dot(n, sun);
  vec3 light = c * lit * max(face, 0.0) + c * skyAt(n) * crowd;
  // light that shines through thin edges, arms and algae
  light += c * vec3(0.55, 0.5, 0.36) * lit * thin * max(-face * 0.8 + 0.25, 0.0);
  float edge = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  light += gloss * (lit * pow(max(dot(n, normalize(sun + V)), 0.0), 38.0) * 0.16 + water(reflect(-V, n)) * edge * 0.55 * crowd) * (1.0 - 0.8 * dust);
  result = vec4(film(throughWater(light, vPos)).rgb, alpha);
}`;

// ---------------------------------------------------------------------------------- what drifts in the water

export const driftVertex = SEA + /* glsl */`
in vec3 seed;
uniform float pixels;
out float vShow;
void main() {
  vec3 box = vec3(150.0, 70.0, 150.0);
  vec3 p = position * box + vec3(-storm.y * 0.9 + sin(clock * 0.3 + seed.x * 9.0) * 1.5, -clock * 0.5 * (0.4 + seed.y), cos(clock * 0.26 + seed.z * 9.0) * 1.5);
  vec3 mid = eye + vec3(0.0, -18.0, -70.0);
  p = mid + mod(p - mid + box * 0.5, box) - box * 0.5;
  vec4 q = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * q;
  float s = (0.045 + 0.10 * seed.x * seed.x) * pixels / max(-q.z, 1.0);
  gl_PointSize = clamp(s, 1.5, 9.0);
  vShow = min(1.0, s / 1.5) * smoothstep(18.0, 45.0, -q.z) * smoothstep(150.0, 80.0, -q.z) * (0.2 + 0.8 * seed.y) * smoothstep(level, level + 5.0, p.y - land(p.xz));
}`;
export const driftFragment = COMMON + /* glsl */`
in float vShow;
out vec4 result;
void main() {
  float a = smoothstep(1.0, 0.2, length(gl_PointCoord - 0.5) * 2.0) * vShow * 0.42 * (1.0 - join);
  result = vec4(mix(vec3(0.72, 0.86, 0.82), vec3(0.50, 0.62, 0.64), dead) * mix(0.35, 1.0, day) * a, a * 0.35);
}`;

// ---------------------------------------------------------------------------------- the tile of noise, made once

/** Soft hills (r), finer hills (g), the net of light under waves (b), grain (a). It repeats. */
export const noiseFragment = /* glsl */`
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
in vec2 at;
out vec4 result;
float hills(vec2 p, float f, int n, float keep) {
  float a = 1.0, sum = 0.0, all = 0.0;
  for (int i = 0; i < n; i++) { sum += a * perlin(p * f + float(i) * 3.7, f); all += a; a *= keep; f *= 2.0; }
  return clamp(0.5 + 1.15 * sum / all, 0.0, 1.0);
}
/** Bright lines where bent light meets: the seams between moving cells. */
float seams(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = p - i;
  float a = 9.0, b = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 h = hash2(mod(i + o, per) + seed);
    float d = length(o + 0.05 + 0.9 * h - f);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return b - a;
}
void main() {
  vec2 p = at * 0.5 + 0.5;
  vec2 w = p + 0.05 * vec2(perlin(p * 5.0, 5.0), perlin(p * 5.0 + 2.5, 5.0)) + 0.012 * vec2(perlin(p * 13.0, 13.0), perlin(p * 13.0 + 4.5, 13.0));
  float s = seams(w * 7.0, 7.0, 3.0), s2 = seams(w * 13.0, 13.0, 9.0);
  float net = (0.55 * exp(-s * 13.0) + 0.22 * exp(-s * 3.5)) * (0.55 + 0.9 * hills(p + 0.7, 6.0, 2, 0.5)) + 0.22 * exp(-s2 * 9.0);
  vec2 g = hash2(floor(p * 512.0));
  result = vec4(hills(p, 5.0, 6, 0.55), hills(p + 0.31, 9.0, 5, 0.5), clamp(net, 0.0, 1.0), clamp(0.5 + 0.5 * perlin(p * 128.0, 128.0) + 0.35 * (g.x - 0.5) + step(0.985, g.y) * 0.4, 0.0, 1.0));
}`;
