/**
 * GLSL for the globe (ShaderMaterial, so three.js adds cameraPosition, the matrices and the
 * colour-space helpers; every fragment shader ends with the colour-space chunk).
 *
 * How the ground moves (docs/04 section 1.4). Between map A and the next older map B, at the share f of the way:
 *   1. every vertex of the globe is a piece of ground. It lies at its grid point in A and at grid point + flow in B,
 *      and travels in between. So every pixel knows its place in both maps; the flow is smooth, so nothing tears.
 *   2. The two maps are read there and the ground itself is blended: height, shading and the coast field.
 *      Only then is it coloured, once.
 *   3. The coast is where the blended coast field is zero: one line that moves from its place in A to its place in B.
 * At f = 0 and f = 1 this is map A or B unchanged.
 */

export const globeVertexShader = /* glsl */ `
  uniform highp sampler2D flow;
  uniform float share;
  varying vec3 vPos;
  varying vec3 vA;
  varying vec3 vB;
  void main() {
    ivec2 size = textureSize(flow, 0);
    ivec2 node = ivec2(int(uv.x * float(size.x) + 0.5) % size.x, int((1.0 - uv.y) * float(size.y - 1) + 0.5));
    vA = position;
    vB = normalize(position + texelFetch(flow, node, 0).xyz);
    vPos = normalize(mix(vA, vB, share));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

export const globeFragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D mapA;      // R height code, G shading (0.5 = flat), B mean of the coast fields towards the younger and the older map, A older - younger
  uniform sampler2D mapB;
  uniform highp sampler2DArray overview; // all maps, small
  uniform vec2 layer;          // of A and B in it
  uniform vec2 sharp;          // 0 = small map, 1 = full map
  uniform vec2 size;           // of a full map
  uniform float share;         // 0 = map A, 1 = map B
  uniform float phiEps;
  uniform sampler2D palette;   // colour of each height code
  uniform sampler2D iceMap;    // ice cover today (observed)
  uniform float today;         // 1 where map A is today
  uniform sampler2D alps0;     // finer maps of today around the Alps, inside one another
  uniform sampler2D alps1;
  uniform sampler2D alps2;
  uniform vec4 alpsBox[3];     // west, north, 1 / width, 1 / height as shares of the globe
  uniform float alpsRow[3];    // height of a row of the map around each
  uniform vec3 alpsOn;
  uniform float ready;         // 0 = neutral sphere, 1 = relief
  uniform vec3 coastCode;      // highest sea code, coast, lowest land code
  uniform vec3 lightDir;       // from the ground to the light
  uniform vec4 flood;          // the light point, and how far the sea has come over the land around it, 0 to 1
  uniform float reach;         // from there to the corner of the screen

  varying vec3 vPos;
  varying vec3 vA;
  varying vec3 vB;

  const float PI = 3.14159265359;
  const float SOFT = 0.7;      // width of the slope on which the ground sinks, as a share of the reach
  const float OPEN_SEA = 0.34; // depth of the sea that comes, on the scale of the codes: about 900 m

  /** Place of a point on the globe in the maps, and its change per screen pixel, without a seam at the date line. */
  struct Spot { vec2 uv; vec2 gx; vec2 gy; };

  Spot spot(vec3 p) {
    vec3 dx = dFdx(p), dy = dFdy(p);
    float r2 = max(p.x * p.x + p.z * p.z, 1e-4);
    float ir = 1.0 / (PI * sqrt(r2));
    return Spot(
      vec2(atan(-p.z, p.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(p.y, -1.0, 1.0)) / PI) + 0.5 / size,
      vec2((p.z * dx.x - p.x * dx.z) / (2.0 * PI * r2), -dx.y * ir),
      vec2((p.z * dy.x - p.x * dy.z) / (2.0 * PI * r2), -dy.y * ir));
  }

  /** Code of a coast field from the mean and the difference; \`side\`: -0.5 = towards the younger map, 0.5 = the older. */
  float coastCodeOf(vec4 t, float side) { return t.b + side * (t.a - 128.0 / 255.0); }

  /** Coast field from its stored code: exact near the coast, coarse far away. */
  float coast(float code) { return sinh((code * 255.0 - 128.0) / 127.0 * asinh(1.0 / phiEps)); }

  /** Height code, shading and coast field of a map. */
  vec3 readMap(sampler2D map, float layer, float sharp, float side, Spot s) {
    vec3 ground = vec3(0.0);
    if (sharp > 0.0) {
      vec4 t = textureGrad(map, s.uv, s.gx, s.gy);
      // between two cells the field runs straight, not its code: else a coast would start and stop with a jerk
      vec2 q = s.uv * size - 0.5;
      ivec2 c = ivec2(floor(q)), n = ivec2(size);
      vec2 f = fract(q);
      ivec4 at = ivec4((c.x + n.x) % n.x, (c.x + 1) % n.x, clamp(ivec2(c.y, c.y + 1), 0, n.y - 1));
      vec2 west = vec2(coast(coastCodeOf(texelFetch(map, at.xz, 0), side)), coast(coastCodeOf(texelFetch(map, at.xw, 0), side)));
      vec2 east = vec2(coast(coastCodeOf(texelFetch(map, at.yz, 0), side)), coast(coastCodeOf(texelFetch(map, at.yw, 0), side)));
      vec2 line = mix(west, east, f.x);
      float cells = max(length(s.gx * size), length(s.gy * size)); // per pixel
      ground = vec3(t.rg, mix(mix(line.x, line.y, f.y), coast(coastCodeOf(t, side)), smoothstep(1.0, 2.0, cells)));
    }
    if (sharp == 1.0) return ground;
    vec4 t = textureLod(overview, vec3(s.uv, layer), 0.0);
    return mix(vec3(t.rg, coast(coastCodeOf(t, side))), ground, sharp);
  }

  /** Height code averaged over cells of 300 km. */
  float broad(sampler2D map, float layer, float sharp, vec2 uv) {
    return mix(textureLod(overview, vec3(uv, layer), 0.0).r, textureLod(map, uv, 4.0).r, sharp);
  }

  /**
   * A finer map over a coarser one, only once the rows of the coarser one are larger than a pixel. Towards its rounded
   * edge it is read more and more coarsely, until it is no sharper than the map below: only there one fades into the other.
   */
  vec3 refine(vec3 coarse, sampler2D map, vec4 box, float row, float on, Spot s) {
    vec2 q = (s.uv - 0.5 / size - box.xy) * box.zw;
    vec2 e = q * 2.0 - 1.0;
    float edge = sqrt(length(e * e)); // 1 = the edge
    float pixel = length(vec2(s.gx.y, s.gy.y)) / row;
    on *= 1.0 - smoothstep(0.35, 1.0, pixel);
    // enlarged many times, the ridges of the coarser map are only dark blots
    coarse.y = mix(coarse.y, 0.502, 0.25 * on);
    on *= 1.0 - smoothstep(0.4, 1.0, edge);
    if (on <= 0.0) return coarse;
    vec2 blur = box.zw * pow(max(1.0, 1.0 / pixel), smoothstep(0.6, 1.0, edge));
    vec4 t = textureGrad(map, q, s.gx * blur, s.gy * blur);
    return mix(coarse, vec3(t.rg, coast(t.a)), on);
  }

  void main() {
    vec3 p = normalize(vPos);
    Spot at = spot(normalize(vA)), bt = spot(normalize(vB));
    // both coast fields of a map have the same coast. Around the age of the map their mean is read, so that nothing
    // stirs when the pair of maps changes; from 0.75 Myr on only the one towards the other map
    vec2 side = 0.5 * smoothstep(0.0, 0.15, vec2(share, 1.0 - share));
    vec3 a = readMap(mapA, layer.x, sharp.x, side.x, at);
    if (today > 0.0) {
      a = refine(a, alps0, alpsBox[0], alpsRow[0], alpsOn.x, at);
      a = refine(a, alps1, alpsBox[1], alpsRow[1], alpsOn.y, at);
      a = refine(a, alps2, alpsBox[2], alpsRow[2], alpsOn.z, at);
    }
    vec3 b = readMap(mapB, layer.y, sharp.y, -side.y, bt);
    float phi = mix(a.z, b.z, share);
    // the ground sinks from the light point outwards, low ground first, until all of it lies under one even sea
    float sunk = 0.0;
    if (flood.w > 0.0) {
      float high = (max(mix(a.x, b.x, share), coastCode.z) - coastCode.z) / (1.0 - coastCode.z);
      sunk = smoothstep(0.0, 1.0, flood.w * (1.0 + SOFT) / SOFT - length(p - flood.xyz) / (reach * SOFT) - 1.8 * high * (1.0 - flood.w));
      phi = asinh(phi) / asinh(1.0 / phiEps) - 2.0 * sunk;
    }
    // one pixel wide at every zoom
    float w = max(fwidth(phi) * 0.75, 1e-3);
    float land = smoothstep(-w, w, phi);

    // Height on land, depth at sea. A map counts less the closer the ground is to its coast (seen over 300 km), or if it
    // has water where land is drawn: the coast of a map must not stay behind as an edge once the coast has moved on
    vec2 inland = smoothstep(coastCode.x, coastCode.x + 0.17, vec2(broad(mapA, layer.x, sharp.x, at.uv), broad(mapB, layer.y, sharp.y, bt.uv)));
    vec2 part = vec2(1.0 - share, share);
    vec2 dry = part * (0.15 + inland), wet = part * (1.15 - inland);
    float depth = dot(min(vec2(a.x, b.x), coastCode.x), wet) / (wet.x + wet.y);
    float height = dot(max(vec2(a.x, b.x), coastCode.z), dry) / (dry.x + dry.y);
    if (sunk > 0.0) {
      depth = mix(depth, coastCode.x * (1.0 - OPEN_SEA * smoothstep(-0.2, 1.3, -phi) / smoothstep(-0.2, 1.3, 1.0)), sunk);
      height = mix(height, coastCode.z, smoothstep(0.0, 0.5, sunk));
    }
    vec3 sea = texture2D(palette, vec2(depth, 0.5)).rgb;
    vec3 soil = texture2D(palette, vec2(height, 0.5)).rgb;
    float iced = today > 0.0 ? textureGrad(iceMap, at.uv, at.gx, at.gy).r * (1.0 - share) : 0.0;
    soil = mix(soil, vec3(0.60, 0.65, 0.69), iced);
    sea = mix(sea, vec3(0.55, 0.62, 0.68), iced);
    vec3 col = mix(sea, soil, land);
    // relief light: warm on slopes that face it, cool in their shade
    float s = clamp((mix(a.y, b.y, share) - 0.502) * 3.2, -1.0, 1.0) * (1.0 - sunk);
    col = s > 0.0 ? mix(col, col * 1.45 + vec3(0.10, 0.072, 0.042), s * mix(0.35, 0.9, land))
                  : mix(col, col * vec3(0.16, 0.19, 0.32), -s * mix(0.5, 0.85, land));
    vec3 albedo = mix(vec3(0.030, 0.045, 0.066), col, ready);
    land = max(land, iced) * ready;

    vec3 V = normalize(cameraPosition - p);
    float facing = clamp(dot(p, V), 0.0, 1.0);
    float ndl = dot(p, lightDir);

    // low evening sun: warm where it grazes, ink blue where it has set
    float day = smoothstep(-0.18, 0.72, ndl);
    vec3 sun = mix(vec3(1.10, 0.62, 0.36), vec3(1.06, 0.99, 0.90), smoothstep(0.0, 0.6, ndl));
    vec3 night = vec3(0.10, 0.125, 0.19);
    vec3 color = albedo * (night + day * sun * 1.02);

    // a broad, soft glint on open water gives the oceans depth
    vec3 H = normalize(lightDir + V);
    float glint = pow(max(dot(p, H), 0.0), 26.0) * (1.0 - land) * ready;
    color += glint * vec3(0.050, 0.060, 0.070) * day;

    // air: a thin haze that thickens towards the limb on the lit side
    float air = pow(1.0 - facing, 4.0);
    vec3 haze = mix(vec3(0.60, 0.30, 0.17), vec3(0.30, 0.40, 0.52), smoothstep(0.05, 0.7, ndl));
    color = mix(color, haze, air * 0.75 * smoothstep(-0.25, 0.45, ndl));

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Atmosphere: back faces of a shell slightly larger than the Earth, additive. The glow depends on how
 * close the view ray passes to the Earth's centre: brightest at the limb, zero at the edge of the shell.
 */
export const atmosphereVertexShader = /* glsl */ `
  varying vec3 vPosW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const atmosphereFragmentShader = /* glsl */ `
  uniform float outerRadius;
  uniform vec3 lightDir;
  varying vec3 vPosW;
  void main() {
    vec3 rd = normalize(vPosW - cameraPosition);
    vec3 closest = cameraPosition - rd * dot(cameraPosition, rd);
    float x = clamp((outerRadius - length(closest)) / (outerRadius - 1.0), 0.0, 1.0);
    float ndl = dot(normalize(closest), lightDir);
    float glow = (exp(5.0 * (x - 1.0)) - exp(-5.0)) * 0.34 * smoothstep(-0.45, 0.65, ndl);
    vec3 col = mix(vec3(0.95, 0.42, 0.20), vec3(0.42, 0.55, 0.72), smoothstep(-0.05, 0.55, ndl));
    gl_FragColor = vec4(col * glow, 1.0);
    #include <colorspace_fragment>
  }
`;

export const starsVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aBright;
  uniform float pixelRatio;
  varying float vBright;
  void main() {
    vBright = aBright;
    gl_PointSize = aSize * pixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const starsFragmentShader = /* glsl */ `
  uniform float opacity;
  varying float vBright;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.1, d);
    gl_FragColor = vec4(vec3(1.0, 0.93, 0.84) * vBright * a * opacity, 1.0);
    #include <colorspace_fragment>
  }
`;
