/**
 * The sea of the story, and the land that rises out of it: art on today's relief, not a reconstruction.
 *
 *  - The water has one flat level and no surface mesh. It is worked out for every pixel of the relief's own triangles:
 *    where the line of sight crosses the level, how deep the ground lies below it, how much light comes back through
 *    that much water. So there is no plane that could be clipped, shimmer against the shore or show an edge.
 *    Behind the end of the relief one more pass, a triangle over the whole screen, carries the sea on to the horizon.
 *  - Above and below are two pictures of the same sums. While the camera passes the surface, the line between them
 *    wanders over the screen like water over a lens: no flash, and it can stand still anywhere.
 *  - `relief` lowers the mountains by scaling MapLibre's own heights. The light painted into the drape belongs to full
 *    height, so lowered land gets its own light here and hands over to the drape while it grows.
 *  - From high up the water is the globe's own sea, one colour: there the two pictures fade into each other.
 *  - The level is given in metres of today's relief and scaled with it: the shore stays at its place on the mountain.
 *
 * Like ice.ts it uses parts of MapLibre that are public but undocumented (terrain tiles, meshes, the texture draped
 * over a tile, fog matrix): check them when MapLibre is updated.
 */
import type * as maplibregl from 'maplibre-gl';
import type { SeaState } from '../scene-api';
import { link, mercatorY, rgb, type Linking, type Program } from './ice';
import { SEA_COLORS, SEA_SKY } from './palette';

const EARTH_M = 40075017;
/** below the lowest ground of the elevation tiles: no water anywhere */
export const DRY = -80;
const NOISE = 256;
/** metres per tile of the finest waves; every coarser set is twice as large */
const WAVES = { finest: 60, sets: 12 };
/** redraw for the glitter while nothing else moves, ms */
const GLITTER_MS = 40;
/** The water runs on for a while when the reader stops, then slows down and stands: ms, and the pace of both changes. */
const RUN_ON = { mouse: { ms: 5000, pace: 900 }, touch: { ms: 0, pace: 350 } };

const COMMON = `
precision highp float;
uniform vec3 u_camera;      // height above the sea (m), rays: px per unit, unused
uniform float u_level;      // m, scaled
uniform vec2 u_origin;      // place of the camera in the pattern of the waves, m
uniform vec4 u_lens;        // height of the screen (px), size of the lens (m), px of the waterline, phase
uniform float u_px;         // radians per pixel
uniform vec4 u_drift;       // two directions in which the waves run, m
uniform vec3 u_sun;
uniform vec3 u_deep;
uniform vec3 u_shallow;
uniform vec3 u_bed;
uniform vec3 u_foam;
uniform vec3 u_sky;
uniform vec3 u_glow;
/** between the sky and the glow; both come in the light of the moment */
uniform vec3 u_dusk;
uniform vec3 u_warm;
uniform vec3 u_abyss;
uniform vec3 u_blue;
uniform vec3 u_light;
uniform vec3 u_mood;        // painted rock glows through, strength of the outer sea, how much it is the sea of the globe
uniform vec3 u_far;
uniform vec3 u_fog_color;
uniform vec3 u_horizon_color;
uniform vec3 u_fog;
/** view depth to fog depth */
uniform vec2 u_fog_depth;
uniform sampler2D u_waves;
out vec4 color;

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 fogged(vec3 c, float viewDepth) {
  float at = min(1.6, u_fog_depth.x - u_fog_depth.y / max(viewDepth, 1.));
  if (u_fog.y <= 0. || at <= u_fog.x) return c;
  float horizon = smoothstep(0., 1., max((at - u_fog.z) / (1. - u_fog.z), 0.));
  float k = min(1., max(at - u_fog.x, 0.) / (1. - u_fog.x));
  return pow(mix(toLinear(c), mix(toLinear(u_fog_color), toLinear(u_horizon_color), horizon), k * k * u_fog.y), vec3(1. / 2.2));
}
/** The sky over the sea, and what the sea turns into far out: one colour at the horizon. */
vec3 skyAt(vec3 d) {
  float up = max(d.z, 0.);
  vec3 c = mix(u_horizon_color, u_dusk, smoothstep(.0, .11, up));
  c = mix(c, u_sky * .82, smoothstep(.06, .34, up));
  float side = max(dot(normalize(d.xy + 1e-5), normalize(u_sun.xy)), 0.);
  return mix(c, u_glow, pow(side, 14.) * exp(-up * 9.) * .55);
}
vec3 seaHaze(vec3 c, vec3 d) { return mix(c, skyAt(vec3(d.xy, 0.)), exp(min(d.z, 0.) * 34.)); }
/** Slope of the waves at a place, in the two sets of waves whose pattern is some 230 to 460 px wide there. */
vec2 waves(vec2 p, float distance) {
  float size = clamp(log2(max(distance * u_px * 230., 1.) / ${WAVES.finest}.), 0., ${WAVES.sets - 1}.);
  float set = floor(size);
  vec2 a = p + u_origin, dx = dFdx(p), dy = dFdy(p);
  vec2 sum = vec2(0.);
  for (int i = 0; i < 2; i++) {
    float s = exp2(-set - float(i)) / ${WAVES.finest}.;
    float weight = i == 0 ? 1. - (size - set) : size - set;
    float run = exp2(-.5 * (set + float(i)));
    sum += weight * (textureGrad(u_waves, a * s + u_drift.xy * run, dx * s, dy * s).rg + textureGrad(u_waves, vec2(-a.y, a.x) * s * .73 + u_drift.zw * run, vec2(-dx.y, dx.x) * s * .73, vec2(-dy.y, dy.x) * s * .73).gr - 1.);
  }
  return sum;
}
/** Light that comes up: the ground seen through the water, the colour of the water itself. \`depth\` in m. */
vec3 body(vec3 ground, float depth, float down) {
  float path = depth * (1. + 1. / sqrt(1. - (1. - down * down) / 1.78));
  vec3 loss = mix(vec3(.030, .0075, .0062), vec3(.0036, .0042, .0046), u_mood.x);
  vec3 left = exp(-loss * path);
  vec3 water = mix(u_deep, u_shallow, exp(-depth * .0125));
  return ground * left + water * (1. - left);
}
/** The surface from above. \`d\`: line of sight; \`ground\`: colour of the ground below; \`depth\`: m of water there. */
vec3 above(vec3 d, vec2 p, float distance, vec3 ground, float depth) {
  float down = max(-d.z, .02);
  vec2 slope = waves(p, distance);
  vec3 n = normalize(vec3(-slope * .16, 1.));
  float facing = max(dot(n, -d), 0.);
  float mirror = .02 + .72 * pow(1. - facing, 4.);
  vec3 r = reflect(d, n);
  vec3 sky = mix(skyAt(vec3(r.xy, max(r.z, 0.) * .55)), u_sky, smoothstep(.2, .7, r.z));
  vec3 c = body(ground, depth, down);
  c = mix(c, sky, mirror);
  float shine = max(dot(r, u_sun), 0.);
  c += u_warm * (pow(shine, 26.) * .16 + smoothstep(.45, 1.1, slope.x + slope.y) * pow(shine, 7.) * .34);
  return mix(c, u_far, u_mood.z);
}
/** Colour of the open water below the surface in a direction. */
vec3 open(vec3 d) {
  float side = dot(normalize(d.xy + 1e-5), normalize(u_sun.xy));
  vec3 c = mix(u_abyss, u_blue, smoothstep(-.42, .10, d.z));
  c = mix(c, u_light, smoothstep(-.02, .34, d.z + .05 * side));
  return c * (1. + .16 * side) * mix(1., .72, clamp(-u_camera.x / 700., 0., 1.));
}
/** 1 where this pixel looks from below the surface. line: how far it lies below the waterline on the lens, px. */
float line = 1e4;
float under() {
  if (u_lens.y <= 0.) return u_camera.x < 0. ? 1. : 0.;
  float y = gl_FragCoord.y / u_lens.x - .5;
  float x = gl_FragCoord.x / u_lens.x;
  float swell = .035 * sin(x * 5.3 + u_lens.w) + .018 * sin(x * 11.7 - u_lens.w * 1.7) + .06 * (x - .8);
  line = (-u_camera.x / u_lens.y - y + swell) * u_lens.x;
  return smoothstep(-1.2, 1.2, line);
}
/** Thin light where the waterline lies on the lens, and a soft one on its wet side. */
vec3 waterline(vec3 c, float wet) {
  if (wet <= 0.) return c;
  c = mix(c, u_light, .55 * exp(-max(line, 0.) / 26.));
  return mix(c, u_foam, wet * (1. - wet) * 2.4);
}
/** Shafts of light: the pattern of the waves carried down along the sun, summed up on the way to what is seen. */
float shafts(vec3 d, float far) {
  float sum = 0.;
  float end = min(far, 3200.);
  // a still grain between the steps instead of rings
  float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
  vec2 lean = normalize(u_sun.xy) * .42;
  for (int i = 0; i < SHAFTS; i++) {
    float t = end * (float(i) + grain) / float(SHAFTS);
    vec3 p = vec3(0., 0., u_camera.x) + d * t;
    vec2 at = (p.xy + u_origin + lean * p.z) / 2400.;
    float v = textureLod(u_waves, at + u_drift.xy * .05, 1.).b + textureLod(u_waves, at.yx * 1.3 - u_drift.zw * .05, 1.).b - 1.;
    // none close by: one that the camera swims through would make the whole screen brighter for a moment
    sum += smoothstep(.05, .75, v) * smoothstep(200., 1500., t) * exp(-t / 2600.) * exp(min(p.z, 0.) / 300.);
  }
  return sum / float(SHAFTS);
}
/** A picture from below: \`c\` is the lit thing at distance \`t\`. */
vec3 below(vec3 c, vec3 d, float t) {
  vec3 left = exp(-vec3(.00095, .00052, .00054) * t);
  c = c * left + open(d) * (1. - left);
  return c + u_light * shafts(d, t) * .95;
}
/** The surface from below. */
vec3 ceiling(vec3 d, vec2 p, float distance) {
  vec2 slope = waves(p, distance);
  float window = smoothstep(.05, .75, d.z + slope.x * .13);
  vec3 c = mix(open(vec3(d.xy, -d.z * .4)) * 1.15, mix(u_shallow, u_warm, .35) * 1.15, window);
  return c + u_warm * smoothstep(.5, 1.3, slope.x - slope.y) * .22;
}`;

/** Ground height from the elevation tile, as in MapLibre's own get_elevation(). */
const GROUND = `
uniform highp sampler2D u_dem;
uniform mat4 u_dem_matrix;
uniform float u_dem_dim;
uniform vec4 u_unpack;
uniform float u_relief;
float texel(ivec2 p) { return dot(vec4(texelFetch(u_dem, clamp(p, ivec2(0), textureSize(u_dem, 0) - 1), 0).rgb * 255., -1.), u_unpack); }
float ground(vec2 pos) {
  vec2 at = (u_dem_matrix * vec4(pos, 0., 1.)).xy * u_dem_dim + 1.;
  vec2 f = fract(at);
  ivec2 c = ivec2(floor(at));
  float a = texel(c), b = texel(c + ivec2(1, 0)), d = texel(c + ivec2(0, 1)), e = texel(c + ivec2(1, 1));
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y) * u_relief;
}`;

/** Slope over some texels to both sides: without the squares of the elevation tile, which show where that is coarse. */
const WIDE = `
vec2 wide(vec2 pos, float texels) {
  vec2 s = vec2(u_step * texels, 0.);
  return vec2(ground(pos + s.xy) - ground(pos - s.xy), ground(pos + s.yx) - ground(pos - s.yx)) / (2. * texels * u_dem_metres);
}`;

const LAND_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
uniform mat4 u_matrix;
uniform float u_skirt;
uniform vec4 u_place;
uniform float u_down;
${GROUND}
out vec2 v_pos;
/** from the camera, m; and the distance along the view, px */
out vec4 v_at;
/** height of the drawn ground above the edge of the tile, m from the camera; and above 0 on the skirt that hangs down there */
out vec2 v_top;
void main() {
  v_pos = a_pos.xy;
  float top = ground(a_pos.xy);
  float height = top - a_pos.z * u_skirt;
  v_top = vec2(top - u_down, a_pos.z);
  gl_Position = u_matrix * vec4(a_pos.xy, height, 1.);
  v_at = vec4(a_pos.xy * u_place.xy + u_place.zw, height - u_down, gl_Position.w);
}`;

const LAND = (shafts: number) => `#version 300 es
#define SHAFTS ${shafts}
${COMMON}
${GROUND}
uniform float u_dem_metres;
/** one texel of the elevation tile in units of the drawn one */
uniform float u_step;
/** 0 for a tile outside the elevation data: flat ground at height 0, which only the outer sea may cover */
uniform float u_known;
${WIDE}
uniform sampler2D u_drape;
uniform vec3 u_low;
uniform vec3 u_meadow;
uniform vec3 u_rock;
uniform vec3 u_high;
uniform vec3 u_day;
in vec2 v_pos;
in vec4 v_at;
in vec2 v_top;
void main() {
  float land = ground(v_pos);
  float depth = u_level - land;
  float blur = max(fwidth(depth), .01);
  // seen from close by, the drawn triangles are coarser than the tile: the shore has to follow them
  float drawn = -u_camera.x - v_top.x;
  float close = smoothstep(1.5, 4., u_dem_metres / max(length(v_at.xyz) * u_px, .01));
  if (close > 0.) { depth = mix(depth, drawn, close); blur = mix(blur, max(fwidth(drawn), .01), close); }
  // a skirt closes the gap between two tiles. It is a pixel wide, and its slopes on the screen mean nothing: hard edges there
  if (v_top.y > 0.) blur = .01;
  float wet = smoothstep(-.5, .5, depth / blur);
  float dive = under();
  float own = 1. - smoothstep(.5, .97, u_relief);
  if (wet <= 0. && dive <= 0. && own <= 0.) discard;
  float distance = length(v_at.xyz);
  vec3 d = v_at.xyz / distance;
  vec3 drape = texture(u_drape, vec2(v_pos.x, 8192. - v_pos.y) / 8192.).rgb;
  vec3 c = drape;
  if (own > 0.) {
    vec2 slope = wide(v_pos, 1.5);
    // the light of the day look on the height the land has now; low ground is meadow, steep and high ground is rock
    float over = land - u_level;
    float light = dot(normalize(vec3(-slope * 1.7, 1.)), u_day);
    vec3 paint = mix(u_low, u_meadow, smoothstep(3., 45., over));
    paint = mix(paint, u_rock, max(smoothstep(.16, .5, length(slope)), smoothstep(250., 900., over)));
    paint = mix(paint, u_high, smoothstep(700., 2200., over));
    float lit = smoothstep(-.1, 1., light) / smoothstep(-.1, 1., u_day.z);
    paint *= mix(vec3(.50, .56, .72), vec3(1.), min(lit, 1.)) * (1. + .22 * max(lit - 1., 0.));
    c = mix(drape, paint, own);
  }
  vec3 dry = own > 0. ? fogged(c, v_at.w) : drape;
  vec3 result = dry;
  float alpha = own > 0. ? 1. : 0.;
  if (wet > 0. && dive < 1.) {
    // from the height of the drawn triangle, so that the waves lie flat however rough the ground below them is
    float t = clamp(u_camera.x / max(-v_at.z, .001), 0., 1.);
    float deep = max(depth, 0.);
    vec3 bed = mix(c, u_bed * (.62 + .5 * dot(c, vec3(.33))), .5 * (1. - u_mood.x) * exp(-deep * .012));
    // water scatters light into the shade: no dark gullies below the surface
    bed += vec3(.95, .72, .66) * max(.5 - dot(bed, vec3(.33)), 0.) * smoothstep(0., 40., deep);
    vec3 sea = above(d, v_at.xy * t, distance * t, bed, deep);
    // a thin line of light where the water meets the rock; from far away the coast is all line, so it fades there
    float px = depth / blur;
    float foam = smoothstep(.2, 1., px) * (1. - smoothstep(1.4, 3.2, px)) * (1. - smoothstep(60., 260., blur)) * (1. - smoothstep(1.3, 3., blur / (distance * u_px)));
    sea = mix(sea, u_foam, foam * .62);
    sea = seaHaze(fogged(sea, v_at.w * t), d);
    result = alpha > 0. ? mix(dry, sea, wet) : sea;
    alpha = max(alpha, wet);
  }
  if (dive > 0.) {
    vec3 sea;
    float up = max(land - u_level, 0.);
    if (up > 0. && d.z > 0.) {
      float t = max(-u_camera.x, 0.) / d.z;
      sea = below(ceiling(d, d.xy * t, t), d, t);
    } else {
      // seen from inside the water the ground has the light that is left at its depth, with the net of the waves near the surface
      vec3 n = normalize(vec3(-wide(v_pos, 2.) * 1.25, 1.));
      vec3 sun = normalize(vec3(u_sun.xy, 1.1));
      float light = .16 + 1.75 * max(dot(n, sun), 0.);
      float down = max(depth, 0.);
      vec2 at = v_at.xy + u_origin;
      float net = textureGrad(u_waves, at / 420. + u_drift.xy * .12, dFdx(at) / 420., dFdy(at) / 420.).b + textureGrad(u_waves, at.yx / 610. - u_drift.zw * .12, dFdx(at.yx) / 610., dFdy(at.yx) / 610.).b - 1.;
      vec3 rock = mix(u_bed, u_rock, smoothstep(.25, .9, n.z) * .5) * (.75 + .5 * dot(drape, vec3(.33)));
      // the painted reef rock keeps a little of its colour
      rock *= mix(vec3(1.), drape / max(dot(drape, vec3(.33)), .05), .6 * u_mood.x);
      // full light near the surface, where the edge of the reef is, and little of it left at the foot
      rock *= (1.3 + .9 * exp(-down / 110.)) * light * exp(-vec3(.0042, .0025, .0018) * down) * (1. + net * 1.1 * exp(-down / 160.));
      sea = below(rock, d, distance);
    }
    result = mix(alpha > 0. ? result : drape, sea, dive);
    result = waterline(result, dive);
    alpha = max(alpha, dive);
  }
  alpha *= mix(u_mood.y, 1., u_known);
  color = vec4(result * alpha, alpha);
}`;

const SCREEN = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 1., 1.); }`;

const BEYOND = (shafts: number) => `#version 300 es
#define SHAFTS ${shafts}
${COMMON}
uniform mat3 u_rays;
uniform vec4 u_screen;
void main() {
  vec2 at = vec2(gl_FragCoord.x, u_lens.x - gl_FragCoord.y) * u_screen.z - u_screen.xy;
  vec3 ray = u_rays * vec3(at.x, -at.y, u_screen.w);
  vec3 d = normalize(ray);
  float dive = under();
  vec3 result = vec3(0.);
  float alpha = 0.;
  if (dive < 1.) {
    alpha = u_mood.y;
    if (d.z < 0.) {
      float t = max(u_camera.x, 0.) / -d.z;
      result = seaHaze(fogged(above(d, d.xy * t, t, u_deep, 900.), u_screen.w * t / length(ray) * u_camera.y), d);
    } else result = skyAt(d);
  }
  if (dive > 0.) {
    vec3 sea;
    if (d.z > 0.) { float t = max(-u_camera.x, 0.) / d.z; sea = below(ceiling(d, d.xy * t, t), d, t); } else sea = below(open(d), d, 6000.);
    result = waterline(mix(result, sea, dive), dive);
    alpha = max(alpha, dive);
  }
  color = vec4(result * alpha, alpha);
}`;

type GL = WebGL2RenderingContext;

/** A field of waves that repeats: slope in red and green, height in blue, all around the middle. Stops after each part. */
function* waveBytes(): Generator<undefined, Uint8Array<ArrayBuffer>> {
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const parts = Array.from({ length: 46 }, () => {
    const k = 3 + Math.floor(random() ** 1.6 * 17);
    const a = random() * Math.PI * 2;
    const [x, y] = [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k)];
    return { x, y, phase: random() * Math.PI * 2, height: 1 / Math.hypot(x, y) ** 1.15 };
  });
  const field = new Float32Array(NOISE * NOISE * 3);
  const most = [0, 0, 0];
  const turn = (Math.PI * 2) / NOISE;
  for (const { x, y, phase, height } of parts) {
    yield;
    // a wave has the same heights again and again
    const sin = Float32Array.from({ length: NOISE }, (_, n) => Math.sin(n * turn + phase) * height);
    const cos = Float32Array.from({ length: NOISE }, (_, n) => Math.cos(n * turn + phase) * height);
    for (let j = 0, o = 0; j < NOISE; j++) for (let i = 0; i < NOISE; i++, o += 3) {
      const n = (x * i + y * j) & (NOISE - 1);
      field[o] += cos[n] * x; field[o + 1] += cos[n] * y; field[o + 2] += sin[n];
    }
  }
  yield;
  for (let i = 0; i < field.length; i++) most[i % 3] = Math.max(most[i % 3], Math.abs(field[i]));
  most[0] = most[1] = Math.max(most[0], most[1]);
  const bytes = new Uint8Array(NOISE * NOISE * 4);
  for (let i = 0; i < NOISE * NOISE; i++) for (let k = 0; k < 3; k++) bytes[i * 4 + k] = 127.5 + (field[i * 3 + k] / most[k]) * 127;
  return bytes;
}
function waveTexture(gl: GL, bytes: Uint8Array): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE, NOISE, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return texture;
}

export class SeaLayer implements maplibregl.CustomLayerInterface {
  readonly id = 'sea';
  readonly type = 'custom';
  readonly renderingMode = '3d';

  private state: SeaState = { level: DRY, relief: 1 };
  /** strength of the painted reefs, for which the water lets more colour through */
  private glow = 0;
  /** 0 day, 1 dusk */
  private look = 1;
  private gpu: { land: Program; beyond: Program; waves: WebGLTexture; mesh: WebGLVertexArrayObject } | null = null;
  private readonly programs: Record<'land' | 'beyond', Linking>;
  private readonly waves = waveBytes();
  private bytes: Uint8Array | null = null;
  private timer = 0;
  /** seconds of moving water: it stands still with reduced motion */
  private clock = 0;
  /** 0 to 1 */
  private pace = 0;
  private last = 0;
  private view = '';
  private movedAt = 0;

  constructor(private readonly map: maplibregl.Map, private readonly touch: boolean, private readonly still: boolean) {
    const gl = map.painter.context.gl as GL;
    const steps = touch ? 6 : 12;
    this.programs = { land: link(gl, LAND_VERTEX, LAND(steps)), beyond: link(gl, SCREEN, BEYOND(steps)) };
  }

  set(state: SeaState) { this.state = state; }
  setGlow(v: number) { this.glow = v; }
  setLook(v: number) { this.look = v; }
  get visible() { return this.state.level > DRY || this.state.relief < 1; }

  onRemove() { window.clearTimeout(this.timer); }

  private makeWaves() { const { value } = this.waves.next(); if (value) this.bytes = value; }
  /** Before the layer is added: compile, and compute the waves, without holding up a frame. */
  async prepare() {
    while (!this.bytes || !this.programs.land.done() || !this.programs.beyond.done()) {
      for (const until = performance.now() + 4; !this.bytes && performance.now() < until;) this.makeWaves();
      await new Promise((go) => setTimeout(go, 16));
    }
  }

  /** What `prepare` had no time for is done at once. */
  prerender(gl: GL) {
    if (this.gpu) return;
    while (!this.bytes) this.makeWaves();
    this.gpu = { land: this.programs.land.finish(), beyond: this.programs.beyond.finish(), waves: waveTexture(gl, this.bytes), mesh: gl.createVertexArray() };
  }

  render(gl: GL) {
    const terrain = this.map.terrain;
    const { gpu } = this;
    if (!terrain || !gpu) return;
    const { painter } = terrain;
    const { transform: tr, style: { sky } } = painter;
    const { relief, level } = this.state;
    const seaLevel = level * relief;

    const metres = EARTH_M * Math.cos((tr.center.lat * Math.PI) / 180);
    const at = tr.getCameraLngLat();
    const [cx, cy] = [(at.lng + 180) / 360, (1 - mercatorY(at.lat)) / 2];
    const altitude = tr.getCameraAltitude();
    const pxPerMetre = tr.pixelsPerMeter;
    const pattern = WAVES.finest * 2 ** (WAVES.sets - 1) * 100;
    const color = (k: 'fog-color' | 'horizon-color') => { const c = sky.properties.get(k); return [c.r, c.g, c.b] as const; };
    const limited = (Math.min(tr.pitch, 89.25) * Math.PI) / 180;
    const near = Math.max(tr.cameraToCenterDistance / 2, tr.cameraToCenterDistance + (tr.elevation * pxPerMetre) / Math.cos(limited));
    const far = tr.farZ;
    const b = tr.bearingInRadians, p = tr.pitchInRadians;

    const now = performance.now();
    const dt = Math.min(100, now - this.last);
    this.last = now;
    const view = [cx, cy, altitude, b, p, level, relief].join();
    if (view !== this.view) { this.view = view; this.movedAt = now; }
    const runOn = this.touch ? RUN_ON.touch : RUN_ON.mouse;
    const running = now - this.movedAt <= runOn.ms;
    if (!this.still) this.pace += ((running ? 1 : 0) - this.pace) * (1 - Math.exp(-dt / runOn.pace));
    this.clock += (this.pace * dt) / 1000;

    /** the sun of the sea stands ahead to the left, wherever the camera turns: its path stays beside the cards */
    const sunAt = b - 0.42, sunUp = 0.3;
    const day = { at: (285 * Math.PI) / 180 + b, up: (34 * Math.PI) / 180 };

    const common = ({ at: u }: Program) => {
      gl.uniform3f(u.u_camera, altitude - seaLevel, pxPerMetre, 0);
      gl.uniform1f(u.u_level, seaLevel);
      gl.uniform2f(u.u_origin, (cx * metres) % pattern, (cy * metres) % pattern);
      gl.uniform4f(u.u_lens, painter.height, LENS_M, 0, this.clock * 0.5 + b * 2);
      gl.uniform1f(u.u_px, 1 / (tr.cameraToCenterDistance * painter.pixelRatio));
      const run = this.clock * 0.022;
      gl.uniform4f(u.u_drift, run, run * 0.55, -run * 0.62, run * 0.8);
      gl.uniform3f(u.u_sun, Math.sin(sunAt) * Math.cos(sunUp), -Math.cos(sunAt) * Math.cos(sunUp), Math.sin(sunUp));
      for (const [k, hex] of Object.entries(SEA_COLORS)) if (u[`u_${k}`]) gl.uniform3fv(u[`u_${k}`], rgb(hex));
      for (const k of ['sky', 'dusk', 'glow'] as const) {
        const [a, c] = [rgb(SEA_SKY.day[k]), rgb(SEA_SKY.dusk[k])];
        gl.uniform3f(u[`u_${k}`], a[0] + (c[0] - a[0]) * this.look, a[1] + (c[1] - a[1]) * this.look, a[2] + (c[2] - a[2]) * this.look);
      }
      const far = relief > 0.5 ? 0 : Math.min(1, Math.max(0, Math.log2(altitude / FAR_M[0]) / Math.log2(FAR_M[1] / FAR_M[0])));
      gl.uniform3f(u.u_mood, this.glow, Math.min(1, Math.max(0, level / 800)), far * far * (3 - 2 * far));
      gl.uniform3f(u.u_fog_color, ...color('fog-color'));
      gl.uniform3f(u.u_horizon_color, ...color('horizon-color'));
      gl.uniform3f(u.u_fog, sky.properties.get('fog-ground-blend'), sky.calculateFogBlendOpacity(tr.pitch), sky.properties.get('horizon-fog-blend'));
      gl.uniform2f(u.u_fog_depth, 0.5 * ((far + near) / (far - near)) + 0.5, (far * near) / (far - near));
      gl.uniform1i(u.u_waves, 2);
    };
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, gpu.waves);
    gl.bindVertexArray(gpu.mesh);
    gl.depthMask(false);

    // ---- behind the end of the relief
    if (level > DRY) {
      gl.useProgram(gpu.beyond.program);
      common(gpu.beyond);
      gl.disable(gl.CULL_FACE);
      const { x, y } = tr.centerPoint;
      gl.uniform4f(gpu.beyond.at.u_screen, x, y, 1 / painter.pixelRatio, tr.cameraToCenterDistance);
      // columns: right, up and forward on the screen, in metres east, south and up
      gl.uniformMatrix3fv(gpu.beyond.at.u_rays, false, [
        Math.cos(b), Math.sin(b), 0,
        Math.sin(b) * Math.cos(p), -Math.cos(b) * Math.cos(p), Math.sin(p),
        Math.sin(b) * Math.sin(p), -Math.cos(b) * Math.sin(p), -Math.cos(p),
      ]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ---- on the relief
    const { program, at: u } = gpu.land;
    gl.useProgram(program);
    common(gpu.land);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    // no factor for the slope: a skirt seen along the edge of its tile is so steep that it would come before the ground around it
    gl.polygonOffset(0, -8);
    gl.uniform1i(u.u_dem, 0);
    gl.uniform1i(u.u_drape, 1);
    gl.uniform1f(u.u_relief, relief);
    gl.uniform1f(u.u_down, altitude);
    gl.uniform1f(u.u_skirt, terrain.getSkirtLength(tr.zoom));
    gl.uniform3f(u.u_day, Math.sin(day.at) * Math.cos(day.up), -Math.cos(day.at) * Math.cos(day.up), Math.sin(day.up));
    for (const tile of terrain.tileManager.getRenderableTiles()) {
      const { tileID } = tile;
      const data = terrain.getTerrainData(tileID);
      const known = data.tile?.dem ? data.tile : null;
      const demZ = known ? known.tileID.canonical.z : tileID.canonical.z;
      const { x, y, z } = tileID.canonical;
      const size = 2 ** -z;
      const mesh = terrain.getTerrainMesh(tileID);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, painter.renderToTexture!.getTexture(tile).texture);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, data.texture);
      gl.uniformMatrix4fv(u.u_dem_matrix, false, data.u_terrain_matrix);
      gl.uniform1f(u.u_dem_dim, data.u_terrain_dim);
      gl.uniform4fv(u.u_unpack, data.u_terrain_unpack);
      gl.uniform1f(u.u_dem_metres, (metres / 2 ** demZ) / data.u_terrain_dim);
      gl.uniform1f(u.u_step, (8192 * 2 ** (z - demZ)) / data.u_terrain_dim);
      gl.uniform1f(u.u_known, known ? 1 : 0);
      gl.uniform4f(u.u_place, (size / 8192) * metres, (size / 8192) * metres, (x * size - cx) * metres, (y * size - cy) * metres);
      gl.uniformMatrix4fv(u.u_matrix, false, tr.getProjectionData({ overscaledTileID: tileID, applyGlobeMatrix: true }).mainMatrix);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertexBuffer.buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.SHORT, false, mesh.vertexBuffer.itemSize, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer.buffer);
      for (const s of mesh.segments.get()) gl.drawElements(gl.TRIANGLES, s.primitiveLength * 3, gl.UNSIGNED_SHORT, s.primitiveOffset * 6);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.bindVertexArray(null);

    // a slow timer, so that the map still comes to rest in between
    if (this.pace > 0.02 && level > DRY) {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => { if (!document.hidden && this.visible) this.map.triggerRepaint(); }, GLITTER_MS);
    }
  }
}

/** Over this many metres of camera height the surface passes over the screen when the camera dives through it. */
const LENS_M = 150;
/** Height of the camera at which the water over sunken land begins to look like the globe's, and does so entirely, m. */
const FAR_M = [120_000, 900_000];
