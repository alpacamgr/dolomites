/**
 * The modelled ice as a body: a surface in space, drawn into the same depth buffer as the relief.
 *
 *  - Data: the height of the ice surface on a 1 km grid, every 1,000 years (docs/04 section 2.3). All snapshots lie in
 *    one array texture, so the time is a single number and any moment can be drawn at once, forwards and backwards.
 *  - When the time changes, two small passes make the surface of that moment: `BLEND` interpolates between the
 *    snapshots, and `SHAPE` rounds the 1 km squares and adds the slope for the light.
 *  - The surface is drawn on the relief's own triangles, lifted to the ice where the ice is higher. Relief and ice
 *    therefore never fight for the same depth, and the edge is found for every pixel as "ice height minus ground
 *    height" from the elevation tile itself: ice fills the valleys, rock stands out where it is higher.
 *  - The faint stripes follow the direction of the modelled flow and are stronger where it is fast. Where a single
 *    stripe runs is noise: it says nothing about a moraine or a crevasse.
 *
 * It uses parts of MapLibre that are public but undocumented (terrain tiles, meshes, fog matrix): check them when
 * MapLibre is updated.
 */
import type * as maplibregl from 'maplibre-gl';
import { ICE_HEIGHT_UNITS, type IceIndex } from './data';
import type { IceReply, IceRequest } from './ice.worker';
import { ICE_COLORS, LOOKS } from './palette';

/** subtracted from the heights in 16-bit float textures, which are finest near 0 */
const MIDDLE_M = 1600;
/**
 * The height runs evenly from one snapshot to the next, which moves the edge of the ice most evenly (a smooth curve
 * through the snapshots stops and starts at each of them). Only the corner at a snapshot is rounded, over this many
 * thousand years on both sides; there the height misses the snapshot by a sixteenth of the change of slope.
 */
const ROUND = 0.25;
const STRIPES = { mouse: { taps: 8, gap: 1.15, gain: 7 }, touch: { taps: 5, gap: 1.55, gain: 4 } };
/** pixels of the finished surface per 1 km cell */
const FINE = { touch: 2, mouse: 3 };
/** grains per tile and direction, and metres per grain at the equator */
const NOISE = { size: 256, metres: 130 };

const SCREEN = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;

const BLEND = `#version 300 es
precision highp float;
precision highp isampler2DArray;
uniform isampler2DArray u_snapshots;
uniform ivec4 u_layers;
uniform float u_t;
out vec4 color;
float at(int layer) { return float(texelFetch(u_snapshots, ivec3(gl_FragCoord.xy, layer), 0).r); }
void main() {
  float a = at(u_layers.x), b = at(u_layers.y), c = at(u_layers.z), d = at(u_layers.w);
  float before = max(0., ${ROUND} - u_t), after = max(0., u_t - 1. + ${ROUND});
  float h = mix(b, c, u_t) + ((a - 2. * b + c) * before * before + (b - 2. * c + d) * after * after) / (4. * ${ROUND});
  color = vec4(h / ${ICE_HEIGHT_UNITS}. - ${MIDDLE_M}., 0., 0., 1.);
}`;

/** Height through the values of the cells, slope from a wider, softer curve: steps of the data must not show in the light. */
const SHAPE = `#version 300 es
precision highp float;
uniform sampler2D u_heights;
uniform vec2 u_size;
/** Mercator height of the northern and the southern edge, and metres per cell at the equator */
uniform vec2 u_mercator;
uniform float u_cell;
out vec4 color;
void main() {
  vec2 p = gl_FragCoord.xy / u_size * vec2(textureSize(u_heights, 0)) - .5;
  vec2 f = fract(p), g = 1. - f;
  ivec2 c = ivec2(floor(p)), last = textureSize(u_heights, 0) - 1;
  vec4 hx = vec4(-.5 * f.x * g.x * g.x, 1. + f.x * f.x * (1.5 * f.x - 2.5), 1. + g.x * g.x * (1.5 * g.x - 2.5), -.5 * g.x * f.x * f.x);
  vec4 hy = vec4(-.5 * f.y * g.y * g.y, 1. + f.y * f.y * (1.5 * f.y - 2.5), 1. + g.y * g.y * (1.5 * g.y - 2.5), -.5 * g.y * f.y * f.y);
  vec4 bx = vec4(g.x * g.x * g.x, 4. - 3. * f.x * f.x * (2. - f.x), 4. - 3. * g.x * g.x * (2. - g.x), f.x * f.x * f.x) / 6.;
  vec4 by = vec4(g.y * g.y * g.y, 4. - 3. * f.y * f.y * (2. - f.y), 4. - 3. * g.y * g.y * (2. - g.y), f.y * f.y * f.y) / 6.;
  vec4 dx = vec4(-g.x * g.x, f.x * (3. * f.x - 4.), g.x * (4. - 3. * g.x), f.x * f.x) / 2.;
  vec4 dy = vec4(-g.y * g.y, f.y * (3. * f.y - 4.), g.y * (4. - 3. * g.y), f.y * f.y) / 2.;
  vec3 sum = vec3(0.);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    float h = texelFetch(u_heights, clamp(c + ivec2(i - 1, j - 1), ivec2(0), last), 0).r;
    sum += h * vec3(hx[i] * hy[j], dx[i] * by[j], bx[i] * dy[j]);
  }
  float y = mix(u_mercator.x, u_mercator.y, gl_FragCoord.y / u_size.y) * 3.14159265;
  float metres = u_cell * 2. / (exp(y) + exp(-y));
  color = vec4(sum.x, sum.yz / metres, 1.);
}`;

/** Ground height from the elevation tile, as in MapLibre's own get_elevation(), and its slope. */
const GROUND = `
precision highp float;
uniform highp sampler2D u_dem;
uniform mat4 u_dem_matrix;
uniform float u_dem_dim;
uniform vec4 u_unpack;
uniform highp sampler2D u_ice;
uniform vec4 u_place;
float texel(ivec2 p) { return dot(vec4(texelFetch(u_dem, clamp(p, ivec2(0), textureSize(u_dem, 0) - 1), 0).rgb * 255., -1.), u_unpack); }
vec3 ground(vec2 pos) {
  vec2 at = (u_dem_matrix * vec4(pos, 0., 1.)).xy * u_dem_dim + 1.;
  vec2 f = fract(at);
  ivec2 c = ivec2(floor(at));
  float a = texel(c), b = texel(c + ivec2(1, 0)), d = texel(c + ivec2(0, 1)), e = texel(c + ivec2(1, 1));
  return vec3(mix(mix(a, b, f.x), mix(d, e, f.x), f.y), mix(b - a, e - d, f.y), mix(d - a, e - b, f.x));
}`;

const VERTEX = `#version 300 es
${GROUND}
layout(location = 0) in vec3 a_pos;
uniform mat4 u_matrix;
uniform mat4 u_fog_matrix;
uniform float u_skirt;
out vec2 v_pos;
out vec2 v_uv;
out float v_fog;
void main() {
  v_pos = a_pos.xy;
  v_uv = a_pos.xy * u_place.xy + u_place.zw;
  float height = max(ground(a_pos.xy).x, texture(u_ice, v_uv).r + ${MIDDLE_M}.) - a_pos.z * u_skirt;
  gl_Position = u_matrix * vec4(a_pos.xy, height, 1.);
  vec4 fog = u_fog_matrix * vec4(a_pos.xy, height, 1.);
  v_fog = fog.z / fog.w * .5 + .5;
}`;

/** `taps`: samples of the noise on each side of a pixel, `gap`: grains between them, `gain`: the fewer the taps, the stronger their mean */
const fragment = ({ taps, gap, gain }: typeof STRIPES.mouse) => `#version 300 es
${GROUND}
uniform float u_opacity;
/** metres per pixel of the elevation tile */
uniform float u_dem_metres;
uniform vec3 u_sun;
uniform vec3 u_lit;
uniform vec3 u_shade;
uniform vec3 u_level;
uniform vec3 u_stripe;
uniform vec3 u_fog_color;
uniform vec3 u_horizon_color;
/** ground blend, its opacity, horizon blend */
uniform vec3 u_fog;
uniform highp sampler2DArray u_flow;
/** two snapshots of the flow and the place between them */
uniform vec3 u_flow_at;
uniform sampler2D u_noise;
/** size of the whole ice grid in tiles of the noise */
uniform vec2 u_noise_tiles;
in vec2 v_pos;
in vec2 v_uv;
in float v_fog;
out vec4 color;
/** Noise smeared along the flow: about -1..1. */
float stripes(vec2 along, float scale) {
  vec2 p = v_uv * u_noise_tiles * scale;
  float sum = 0.;
  for (int i = -${taps}; i <= ${taps}; i++) sum += texture(u_noise, p + along * float(i)).r;
  return (sum / ${2 * taps + 1}. - .5) * ${gain.toFixed(1)};
}
void main() {
  vec3 land = ground(v_pos);
  vec4 ice = texture(u_ice, v_uv);
  float depth = ice.r + ${MIDDLE_M}. - land.x;
  float blur = fwidth(depth);
  float cover = smoothstep(-.5 * blur, 25. + .5 * blur, depth) * u_opacity;
  if (cover <= 0.) discard;
  // thin ice lies on its ground and shows it, thick ice has its own slope; both are steeper in the light than in space
  vec2 smooth_ice = ice.gb * 3.4 / (1. + 1.7 * length(ice.gb));
  vec2 slope = mix(land.yz / u_dem_metres * .8, smooth_ice, smoothstep(10., 160., depth));
  float light = dot(normalize(vec3(-slope, 1.)), u_sun);
  float level = u_sun.z;
  vec3 c = light < level ? mix(u_shade, u_level, smoothstep(-.05, level, light)) : mix(u_level, u_lit, smoothstep(level, .88, light));
  vec2 flow = mix(texture(u_flow, vec3(v_uv, u_flow_at.x)).rg, texture(u_flow, vec3(v_uv, u_flow_at.y)).rg, u_flow_at.z);
  float speed = length(flow);
  float strength = smoothstep(.04, .45, speed) * smoothstep(40., 250., depth);
  if (strength > 0.) {
    vec2 along = flow / speed * (${gap} / ${NOISE.size}.);
    float s = stripes(along, 1.) * .6 + stripes(along, .27) * .5;
    c = mix(c, s > 0. ? u_stripe * c : u_lit, min(abs(s), 1.) * strength * .6);
  }
  if (u_fog.y > 0. && v_fog > u_fog.x) {
    float horizon = smoothstep(0., 1., max((v_fog - u_fog.z) / (1. - u_fog.z), 0.));
    vec3 far = mix(pow(u_fog_color, vec3(2.2)), pow(u_horizon_color, vec3(2.2)), horizon);
    float k = max(v_fog - u_fog.x, 0.) / (1. - u_fog.x);
    c = pow(mix(pow(c, vec3(2.2)), far, k * k * u_fog.y), vec3(1. / 2.2));
  }
  color = vec4(c * cover, cover);
}`;

type GL = WebGL2RenderingContext;
interface Target { texture: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number }
export interface Program { program: WebGLProgram; at: Record<string, WebGLUniformLocation> }

/** A program on its way: the driver compiles it in threads of its own, and only `finish` waits for that. */
export interface Linking { done(): boolean; finish(): Program }
export function link(gl: GL, vertex: string, fragment: string): Linking {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  return { done: () => !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR), finish: () => finish(gl, program) };
}
function finish(gl: GL, program: WebGLProgram): Program {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(program));
  }
  const at: Program['at'] = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i)!;
    at[name] = gl.getUniformLocation(program, name)!;
  }
  return { program, at };
}

function target(gl: GL, format: number, width: number, height: number): Target {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { texture, buffer, width, height };
}

export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
export const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI;

export class IceLayer implements maplibregl.CustomLayerInterface {
  readonly id = 'ice';
  readonly type = 'custom';
  readonly renderingMode = '3d';

  private readonly worker = new Worker(new URL('./ice.worker.ts', import.meta.url), { type: 'module' });
  /** oldest first, as in the array texture */
  private readonly ages: number[];
  private readonly loaded = new Set<number>();
  /** waiting for the graphics card */
  private arrived: IceReply[] = [];
  private uploading = 0;
  private readonly programs: Record<'blend' | 'shape' | 'draw', Linking>;
  private ka = Number.NaN;
  private drawnKa = Number.NaN;
  private opacity = 0;
  private waiting: Array<() => void> = [];
  private gpu: {
    snapshots: WebGLTexture; blend: Program; shape: Program; draw: Program; heights: Target; surface: Target; flow: WebGLTexture; noise: WebGLTexture; mesh: WebGLVertexArrayObject;
  } | null = null;

  constructor(private readonly map: maplibregl.Map, base: string, private readonly index: IceIndex, private readonly touch: boolean) {
    this.ages = index.parts.flatMap((p) => p.ages_ka);
    const gl = map.painter.context.gl as GL;
    this.programs = { blend: link(gl, SCREEN, BLEND), shape: link(gl, SCREEN, SHAPE), draw: link(gl, VERTEX, fragment(touch ? STRIPES.touch : STRIPES.mouse)) };
    this.worker.onmessage = (ev: MessageEvent<IceReply>) => {
      this.arrived.push(ev.data);
      if ('ages' in ev.data) ev.data.ages.forEach((a) => this.loaded.add(a));
      this.uploadLater(map.painter.context.gl);
      map.triggerRepaint();
      if (this.complete()) this.waiting.splice(0).forEach((f) => f());
    };
    this.send({ index, folder: new URL(`${base}/terrain/ice/`, location.href).href });
  }

  private send(m: IceRequest) { this.worker.postMessage(m); }

  /** The four snapshots around the moment asked for, and the place between the middle two. */
  private around(): { layers: [number, number, number, number]; t: number } {
    const last = this.ages.length - 1;
    const at = Math.min(last, Math.max(0, this.ages[0] - this.ka));
    const i = Math.min(last - 1, Math.floor(at));
    return { layers: [Math.max(0, i - 1), i, i + 1, Math.min(last, i + 2)], t: at - i };
  }
  private complete() { return this.around().layers.every((l) => this.loaded.has(this.ages[l])); }

  setTime(ka: number) {
    if (ka === this.ka) return;
    this.ka = ka;
    this.send({ ka });
    this.map.triggerRepaint();
  }

  setOpacity(v: number) {
    this.opacity = v;
    this.map.triggerRepaint();
  }

  /** Resolves when everything for the moment of the latest `setTime` is there. */
  ready(): Promise<void> {
    return this.complete() ? Promise.resolve() : new Promise((r) => this.waiting.push(r));
  }

  dispose() {
    this.worker.terminate();
    cancelAnimationFrame(this.uploading);
    this.waiting.splice(0).forEach((f) => f());
  }

  private setUp(gl: GL) {
    // without one of these the 16-bit float surface cannot be made; every WebGL2 device known to us has one
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
    const [w, h] = this.index.size;
    const snapshots = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, snapshots);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R16I, w, h, this.ages.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const flow = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, flow);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG8_SNORM, ...this.index.flow.size, this.index.flow.ages_ka.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const noise = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // the same noise at every visit
    let seed = 1;
    const grains = Uint8Array.from({ length: NOISE.size ** 2 }, () => { seed = (seed * 48271) % 2147483647; return seed & 255; });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE.size, NOISE.size, 0, gl.RED, gl.UNSIGNED_BYTE, grains);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const fine = this.touch ? FINE.touch : FINE.mouse;
    return {
      snapshots, blend: this.programs.blend.finish(), shape: this.programs.shape.finish(), draw: this.programs.draw.finish(),
      heights: target(gl, gl.R16F, w, h), surface: target(gl, gl.RGBA16F, w * fine, h * fine), flow, noise, mesh: gl.createVertexArray(),
    };
  }

  /** One part of the heights, or the flow, to the graphics card. Outside of `prerender` too: MapLibre expects that of a custom layer. */
  private upload(gl: GL, m: IceReply) {
    const gpu = this.gpu!;
    const [w, h] = this.index.size;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if ('flow' in m) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, gpu.flow);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, ...this.index.flow.size, this.index.flow.ages_ka.length, gl.RG, gl.BYTE, m.flow);
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gpu.snapshots);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, this.ages.indexOf(m.ages[0]), w, h, m.ages.length, gl.RED_INTEGER, gl.SHORT, m.heights);
  }

  /** All parts at once would hold up a frame: one at a time, also while the ice is not drawn. */
  private uploadLater(gl: GL) {
    if (this.uploading || !this.gpu || !this.arrived.length) return;
    this.uploading = requestAnimationFrame(() => {
      this.uploading = 0;
      const m = this.arrived.shift();
      if (m) this.upload(gl, m);
      this.uploadLater(gl);
    });
  }

  /** Before the picture: make the surface of this moment if the time has changed. */
  prerender(gl: GL) {
    if (!this.gpu && !Object.values(this.programs).every((p) => p.done())) { this.map.triggerRepaint(); return; }
    const gpu = this.gpu ??= this.setUp(gl);
    if (!gpu) return;
    const [w, h] = this.index.size;
    this.uploadLater(gl);
    if (this.ka === this.drawnKa || !this.complete()) return;
    this.drawnKa = this.ka;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.activeTexture(gl.TEXTURE0);
    const pass = ({ program }: Program, to: Target, texture: WebGLTexture, kind: number) => {
      gl.useProgram(program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.buffer);
      gl.viewport(0, 0, to.width, to.height);
      gl.bindTexture(kind, texture);
    };
    const { layers, t } = this.around();
    // what this moment needs cannot wait
    const now = (m: IceReply) => 'ages' in m && layers.some((l) => m.ages.includes(this.ages[l]));
    this.arrived.filter(now).forEach((m) => this.upload(gl, m));
    this.arrived = this.arrived.filter((m) => !now(m));
    pass(gpu.blend, gpu.heights, gpu.snapshots, gl.TEXTURE_2D_ARRAY);
    gl.uniform4iv(gpu.blend.at.u_layers, layers);
    gl.uniform1f(gpu.blend.at.u_t, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const [west, south, east, north] = this.index.bounds;
    pass(gpu.shape, gpu.surface, gpu.heights.texture, gl.TEXTURE_2D);
    gl.uniform2f(gpu.shape.at.u_size, gpu.surface.width, gpu.surface.height);
    gl.uniform2f(gpu.shape.at.u_mercator, mercatorY(north), mercatorY(south));
    gl.uniform1f(gpu.shape.at.u_cell, (((east - west) / 360) * 40075017) / w);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  render(gl: GL) {
    const terrain = this.map.terrain;
    const { gpu } = this;
    if (!terrain || !gpu || Number.isNaN(this.drawnKa) || this.opacity <= 0) return;
    const { painter } = terrain;
    const { transform, style: { sky } } = painter;
    const [west, south, east, north] = this.index.bounds;
    const { program, at } = gpu.draw;
    const color = (k: 'fog-color' | 'horizon-color') => { const c = sky.properties.get(k); return [c.r, c.g, c.b] as const; };

    gl.useProgram(program);
    gl.bindVertexArray(gpu.mesh);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    // the ice lies on the very triangles of the relief where it is thin: let it win there
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    gl.uniform1i(at.u_dem, 0);
    gl.uniform1i(at.u_ice, 1);
    gl.uniform1i(at.u_flow, 2);
    gl.uniform1i(at.u_noise, 3);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, gpu.noise);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gpu.flow);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gpu.surface.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(at.u_opacity, this.opacity);
    gl.uniform1f(at.u_skirt, terrain.getSkirtLength(transform.zoom));
    const { direction, altitude } = LOOKS.day.light;
    // the light of the relief stands still on the screen, not on the map
    const azimuth = (direction * Math.PI) / 180 + transform.bearingInRadians;
    const up = (altitude * Math.PI) / 180;
    gl.uniform3f(at.u_sun, Math.sin(azimuth) * Math.cos(up), -Math.cos(azimuth) * Math.cos(up), Math.sin(up));
    gl.uniform3fv(at.u_lit, rgb(ICE_COLORS.lit));
    gl.uniform3fv(at.u_shade, rgb(ICE_COLORS.shade));
    gl.uniform3fv(at.u_level, rgb(ICE_COLORS.level));
    gl.uniform3fv(at.u_stripe, rgb(ICE_COLORS.stripe));
    gl.uniform3f(at.u_fog_color, ...color('fog-color'));
    gl.uniform3f(at.u_horizon_color, ...color('horizon-color'));
    gl.uniform3f(at.u_fog, sky.properties.get('fog-ground-blend'), sky.calculateFogBlendOpacity(transform.pitch), sky.properties.get('horizon-fog-blend'));

    const mx = (lon: number) => (lon + 180) / 360;
    const my = (lat: number) => (1 - mercatorY(lat)) / 2;
    const width = mx(east) - mx(west);
    const height = my(south) - my(north);
    const tiles = 40075017 / (NOISE.size * NOISE.metres);
    gl.uniform2f(at.u_noise_tiles, width * tiles, height * tiles);
    const { ages_ka } = this.index.flow;
    const next = Math.max(1, ages_ka.findIndex((a) => a <= this.drawnKa));
    gl.uniform3f(at.u_flow_at, next - 1, next, Math.min(1, Math.max(0, (ages_ka[next - 1] - this.drawnKa) / (ages_ka[next - 1] - ages_ka[next]))));
    for (const { tileID } of terrain.tileManager.getRenderableTiles()) {
      const { x, y, z } = tileID.canonical;
      const size = 2 ** -z;
      if (x * size >= mx(east) || (x + 1) * size <= mx(west) || y * size >= my(south) || (y + 1) * size <= my(north)) continue;
      const data = terrain.getTerrainData(tileID);
      if (!data.tile?.dem) continue;
      const mesh = terrain.getTerrainMesh(tileID);
      gl.bindTexture(gl.TEXTURE_2D, data.texture);
      gl.uniformMatrix4fv(at.u_dem_matrix, false, data.u_terrain_matrix);
      gl.uniform1f(at.u_dem_dim, data.u_terrain_dim);
      gl.uniform4fv(at.u_unpack, data.u_terrain_unpack);
      const dem = data.tile.tileID.canonical;
      gl.uniform1f(at.u_dem_metres, (40075017 / 2 ** dem.z / data.u_terrain_dim) * Math.cos((transform.center.lat * Math.PI) / 180));
      gl.uniform4f(at.u_place, size / 8192 / width, size / 8192 / height, (x * size - mx(west)) / width, (y * size - my(north)) / height);
      gl.uniformMatrix4fv(at.u_matrix, false, transform.getProjectionData({ overscaledTileID: tileID, applyGlobeMatrix: true }).mainMatrix);
      gl.uniformMatrix4fv(at.u_fog_matrix, false, transform.calculateFogMatrix(tileID.toUnwrapped()));
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertexBuffer.buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.SHORT, false, mesh.vertexBuffer.itemSize, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer.buffer);
      for (const s of mesh.segments.get()) gl.drawElements(gl.TRIANGLES, s.primitiveLength * 3, gl.UNSIGNED_SHORT, s.primitiveOffset * 6);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
  }
}
