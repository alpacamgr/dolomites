/**
 * GLSL for the globe (ShaderMaterial, so three.js adds cameraPosition, the matrices and the
 * colour-space helpers; every fragment shader ends with the colour-space chunk).
 *
 * How the ground moves (docs/04 section 1.4). A slice is a picture of the Earth at a full 5 Myr with,
 * for every cell, the plate that carries it. For a point p on the globe at time t between slices A and B:
 *   1. the plates at p in A and in B are the candidates;
 *   2. each candidate's rotation takes p back to where that ground lay in A, and on to where it lies in B;
 *   3. if A (or B) shows the same plate there, the candidate really is at p now, and its colour is the
 *      mix of the two slices at those two places, so features coincide instead of ghosting;
 *   4. ground that only one of the two slices has (a closing ocean, new sea floor) fades from or to what
 *      the other slice shows at p; if nothing claims p, the two slices blend in place;
 *   5. where the two moved slices still show different things, land here and sea there or a mountain belt in
 *      another place, a slow blend would draw two coasts at once. There the change-over is short, in the
 *      middle: before it the ground is that of A, after it that of B, and no coast is drawn that neither has.
 * At t = A or t = B this returns slice A or B unchanged.
 */

export const globeVertexShader = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const MAX_LATITUDES = 5;

export const globeFragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D reliefA;   // R elevation code, G shading (0.5 = flat)
  uniform sampler2D reliefB;
  uniform sampler2D platesA;   // plate index of each cell, 0 = none
  uniform sampler2D platesB;
  uniform highp sampler2D spin; // row 0: rotation of each plate from now to slice A, row 1: to slice B
  uniform sampler2D palette;   // colour of each elevation code
  uniform sampler2D iceMap;    // ice cover today (observed); only the 0 Ma slice has it
  uniform vec2 ice;            // 1 where slice A, B is today
  uniform float mixAmount;     // 0 = slice A, 1 = slice B; eased, so that they change over in the middle
  uniform float ready;         // 0 = neutral sphere, 1 = relief
  uniform vec3 coastCode;      // highest sea code, coast, lowest land code
  uniform vec3 lightDir;       // from the ground to the light
  uniform vec4 latitudes[${MAX_LATITUDES}]; // latitude, half width of the band (radians), opacity, line width (px)
  uniform vec3 latitudeColor[${MAX_LATITUDES}];
  uniform float equator;       // opacity of the equator line

  varying vec3 vPos;

  const float PI = 3.14159265359;
  float change; // like mixAmount, but short

  vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

  vec2 lonLat01(vec3 p) {
    return vec2(atan(-p.z, p.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(p.y, -1.0, 1.0)) / PI);
  }

  int plateAt(sampler2D plates, vec3 p) {
    ivec2 size = textureSize(plates, 0);
    ivec2 c = ivec2(floor(lonLat01(p) * vec2(size) + 0.5));
    c.x = c.x % size.x;
    c.y = min(c.y, size.y - 1);
    return int(texelFetch(plates, c, 0).r * 255.0 + 0.5);
  }

  /** Colour of the ground of one slice at p, before the sun; alpha 1 = land. dx, dy: change of p per screen pixel. */
  vec4 ground(sampler2D relief, float isToday, vec3 p, vec3 dx, vec3 dy) {
    // texture gradients from the position itself: exact, and without a seam at the date line
    vec2 size = vec2(textureSize(relief, 0));
    float r2 = max(p.x * p.x + p.z * p.z, 1e-4);
    float ir = 1.0 / (PI * sqrt(r2));
    vec2 gx = vec2((p.z * dx.x - p.x * dx.z) / (2.0 * PI * r2), -dx.y * ir);
    vec2 gy = vec2((p.z * dy.x - p.x * dy.z) / (2.0 * PI * r2), -dy.y * ir);
    vec2 uv = lonLat01(p) + 0.5 / size;
    vec2 t = textureGrad(relief, uv, gx, gy).rg;
    // the coast is where the elevation code crosses sea level: a sharp line at every zoom
    float w = 0.05 * clamp(length(gx * size) + length(gy * size), 0.2, 2.5);
    float land = smoothstep(coastCode.y - w, coastCode.y + w, t.r);
    vec3 sea = texture2D(palette, vec2(min(t.r, coastCode.x), 0.5)).rgb;
    vec3 soil = texture2D(palette, vec2(max(t.r, coastCode.z), 0.5)).rgb;
    float s = clamp((t.g - 0.502) * 3.2, -1.0, 1.0);
    float iced = isToday > 0.0 ? textureGrad(iceMap, uv, gx, gy).r * isToday : 0.0;
    soil = mix(soil, vec3(0.60, 0.65, 0.69), iced);
    sea = mix(sea, vec3(0.55, 0.62, 0.68), iced);
    vec3 col = mix(sea, soil, land);
    // relief light: warm on slopes that face it, cool in their shade
    col = s > 0.0 ? mix(col, col * 1.45 + vec3(0.10, 0.072, 0.042), s * mix(0.35, 0.9, land))
                  : mix(col, col * vec3(0.16, 0.19, 0.32), -s * mix(0.5, 0.85, land));
    return vec4(col, max(land, iced));
  }

  /** Both slices for one place: a soft blend where they agree, a short change-over where they do not. */
  vec4 blend(vec4 ca, vec4 cb) {
    float differ = max(abs(ca.a - cb.a), smoothstep(0.06, 0.2, distance(ca.rgb, cb.rgb)));
    return mix(ca, cb, mix(mixAmount, change, differ));
  }

  vec4 claim(int plate, float share, vec3 p, vec3 dx, vec3 dy, inout float sum) {
    vec4 qa = texelFetch(spin, ivec2(plate, 0), 0);
    vec4 qb = texelFetch(spin, ivec2(plate, 1), 0);
    vec3 a = turn(qa, p);
    vec3 b = turn(qb, p);
    bool inA = plateAt(platesA, a) == plate;
    bool inB = plateAt(platesB, b) == plate;
    float weight = share * (inA && inB ? 1.0 : inA || inB ? 0.25 : 0.0);
    if (weight <= 0.0) return vec4(0.0);
    sum += weight;
    vec4 ca = inA ? ground(reliefA, ice.x, a, turn(qa, dx), turn(qa, dy)) : ground(reliefA, ice.x, p, dx, dy);
    vec4 cb = inB ? ground(reliefB, ice.y, b, turn(qb, dx), turn(qb, dy)) : ground(reliefB, ice.y, p, dx, dy);
    return weight * blend(ca, cb);
  }

  void main() {
    vec3 p = normalize(vPos);
    vec3 dx = dFdx(p);
    vec3 dy = dFdy(p);

    int plateA = plateAt(platesA, p);
    int plateB = plateAt(platesB, p);
    change = smoothstep(0.4, 0.6, mixAmount);
    float sum = 0.0;
    // two plates that both claim p take turns in the same way
    vec4 g = claim(plateA, plateB == plateA ? 1.0 : max(1.0 - change, 0.02), p, dx, dy, sum);
    if (plateB != plateA) g += claim(plateB, max(change, 0.02), p, dx, dy, sum);
    if (sum > 0.001) g /= sum;
    else g = blend(ground(reliefA, ice.x, p, dx, dy), ground(reliefB, ice.y, p, dx, dy));
    vec3 albedo = mix(vec3(0.030, 0.045, 0.066), g.rgb, ready);
    float land = g.a * ready;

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

    // reference lines
    float lat = asin(clamp(p.y, -1.0, 1.0));
    float px = max(length(vec2(dFdx(lat), dFdy(lat))), 1e-6);
    float lon = atan(-p.z, p.x);
    float dash = smoothstep(0.42, 0.5, abs(fract(lon * 90.0 / PI) - 0.5) * 2.0);
    color = mix(color, vec3(0.90, 0.84, 0.76), equator * dash * (1.0 - smoothstep(0.4, 1.2, abs(lat) / px)));
    for (int i = 0; i < ${MAX_LATITUDES}; i++) {
      vec4 l = latitudes[i];
      if (l.z <= 0.0) continue;
      float d = abs(lat - l.x) / px;
      float line = 1.0 - smoothstep(l.w * 0.5 - 0.4, l.w * 0.5 + 0.6, d);
      float edge = l.y > 0.0 ? 1.0 - smoothstep(0.3, 1.3, abs(abs(lat - l.x) - l.y) / px) : 0.0;
      float band = l.y > 0.0 ? 1.0 - smoothstep(-0.5, 0.5, (abs(lat - l.x) - l.y) / px) : 0.0;
      color = mix(color, latitudeColor[i], l.z * max(line, max(edge * 0.7, band * 0.24)));
    }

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
