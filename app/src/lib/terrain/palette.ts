/**
 * Colours of the terrain view (docs/ux/2026-12-v2-brief.md, section 3.3).
 *
 * Two lights for reading the map, and the evening that ends the story. The height tint and the light are illustrative; the relief is observed.
 * The sea and the lagoons at the southern edge are 0 m high and get the lowest tint; left transparent, they
 * showed as a pale band under the horizon.
 */
import type { HighlightId, Look } from '../scene-api';

export type Rgba = [r: number, g: number, b: number, a: number];

export interface LookSpec {
  /** tint by height, one colour per entry of HEIGHTS */
  relief: string[];
  /**
   * One strong light. MapLibre's "multidirectional" divides every light by their number, which looks flat.
   * `exaggeration` at zoom 8.5 and from zoom 11.5 on: seen from afar every gully is one pixel wide, and full
   * shading looks like crumpled paper.
   */
  light: { direction: number; altitude: number; exaggeration: [far: number, near: number]; highlight: string; shadow: string };
  /** drawn over the shaded relief, one colour per entry of VEIL_HEIGHTS: the valleys the sun has already left */
  veil: string[];
  sky: string;
  horizon: string;
  /** fog, and the page background behind the end of the data */
  fog: string;
  blend: { sky: number; horizonFog: number; ground: number };
}

const HEIGHTS = [1, 12, 400, 900, 1300, 1800, 2100, 2400, 2700, 3000, 3400];
const VEIL_HEIGHTS = [1, 1000, 1600, 2100, 2600];

/**
 * Start values came from the brief, section 3.3; changed after comparing variants on screen
 * (2026-12-24): the brief's dusk was brown and flat, its day milky; the next day was olive and noisy.
 */
export const LOOKS: Record<Look | 'space', LookSpec> = {
  // Morning: the sun is on the rock, forests and valleys still lie in cool shade. Greener than ice, so that
  // no valley floor and no plain is taken for water.
  day: {
    relief: ['#3a4e5a', '#3a4e5a', '#435861', '#55696e', '#707f7e', '#9d988c', '#c0ab99', '#dcc1aa', '#f0d6c0', '#fbe9d9', '#fffaf4'],
    light: { direction: 285, altitude: 34, exaggeration: [0.3, 0.5], highlight: 'rgba(255,206,164,.6)', shadow: 'rgba(40,46,88,.62)' },
    veil: ['rgba(58,82,90,.8)', 'rgba(66,90,96,.66)', 'rgba(90,108,110,.38)', 'rgba(138,132,130,.14)', 'rgba(160,150,145,0)'],
    sky: '#5a84b4', horizon: '#fdd5b8', fog: '#93a6b8',
    blend: { sky: 0.6, horizonFog: 0.75, ground: 0.5 },
  },
  // Enrosadira: only the high rock still has the low western sun, the valleys lie in blue shade.
  dusk: {
    relief: ['#1c2839', '#1c2839', '#25344a', '#38485f', '#525e74', '#777788', '#a0898f', '#ca9a90', '#eeb09a', '#ffcdb2', '#fff4e6'],
    light: { direction: 255, altitude: 30, exaggeration: [0.5, 0.5], highlight: 'rgba(255,160,125,.6)', shadow: 'rgba(30,36,72,.62)' },
    veil: ['rgba(30,44,68,.82)', 'rgba(34,47,72,.7)', 'rgba(44,54,82,.5)', 'rgba(66,64,90,.22)', 'rgba(80,60,74,0)'],
    sky: '#2f4064', horizon: '#f6b296', fog: '#66698c',
    blend: { sky: 0.6, horizonFog: 0.8, ground: 0.5 },
  },
  // Seen from space: the globe's own colours (globe/palette.ts) under its light, for the cross-fade between the two.
  space: {
    relief: ['#8fb0b0', '#7d7a60', '#9a8e6f', '#b19c79', '#bca27d', '#c9ad87', '#d2b790', '#dcc09b', '#e4cdac', '#ead7ba', '#f0e1c9'],
    light: { direction: 304, altitude: 39, exaggeration: [0.35, 0.45], highlight: 'rgba(255,240,215,.35)', shadow: 'rgba(40,36,44,.6)' },
    veil: ['rgba(60,56,44,0)', 'rgba(60,56,44,0)', 'rgba(60,56,44,0)', 'rgba(60,56,44,0)', 'rgba(60,56,44,0)'],
    sky: '#2f4064', horizon: '#c9b7a6', fog: '#66698c',
    blend: { sky: 0.6, horizonFog: 0.8, ground: 0.5 },
  },
};

/** The evening after `dusk`: the last red light on the high rock, the blue after it, and night. */
const EVENING: LookSpec[] = [
  LOOKS.dusk,
  {
    relief: ['#151e32', '#151e32', '#1c2841', '#2a3553', '#3d4266', '#5c4a69', '#9a5463', '#d4604f', '#f27250', '#ff8c60', '#ffbf98'],
    light: { direction: 262, altitude: 24, exaggeration: [0.5, 0.55], highlight: 'rgba(255,120,84,.62)', shadow: 'rgba(24,26,64,.7)' },
    veil: ['rgba(22,32,56,.86)', 'rgba(25,35,60,.78)', 'rgba(34,40,70,.62)', 'rgba(56,48,80,.3)', 'rgba(80,50,70,0)'],
    sky: '#26345c', horizon: '#ee8b7c', fog: '#565380',
    blend: { sky: 0.6, horizonFog: 0.8, ground: 0.5 },
  },
  {
    relief: ['#0e1626', '#0e1626', '#121c31', '#19263e', '#22314c', '#2c3c59', '#3c4866', '#50587a', '#696c8c', '#82819c', '#a09fb4'],
    light: { direction: 275, altitude: 34, exaggeration: [0.45, 0.5], highlight: 'rgba(150,160,205,.3)', shadow: 'rgba(10,14,34,.7)' },
    veil: ['rgba(14,22,40,.8)', 'rgba(16,25,44,.7)', 'rgba(20,30,52,.5)', 'rgba(28,38,62,.25)', 'rgba(36,44,70,0)'],
    sky: '#15203c', horizon: '#6b6a90', fog: '#2a3352',
    blend: { sky: 0.6, horizonFog: 0.8, ground: 0.5 },
  },
  {
    relief: ['#0a101b', '#0a101b', '#0e1523', '#151d2d', '#1c2537', '#222c3f', '#293449', '#333e54', '#404a61', '#4d576f', '#5f687e'],
    light: { direction: 285, altitude: 38, exaggeration: [0.4, 0.45], highlight: 'rgba(120,136,180,.26)', shadow: 'rgba(6,9,20,.7)' },
    veil: ['rgba(10,16,28,.7)', 'rgba(12,18,30,.55)', 'rgba(14,21,34,.35)', 'rgba(18,26,40,.15)', 'rgba(20,28,44,0)'],
    sky: '#0c1424', horizon: '#2c3550', fog: '#182033',
    blend: { sky: 0.6, horizonFog: 0.8, ground: 0.5 },
  },
];
/** Where each of them is reached. */
const EVENING_AT = [0, 0.5, 0.8, 1];

/** '#rrggbb' or 'rgba(r,g,b,a)' to numbers */
function rgba(css: string): Rgba {
  if (css[0] === '#') return [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)).concat(1) as Rgba;
  return css.match(/[\d.]+/g)!.map(Number) as Rgba;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** All values of two looks, one by one. */
function between<T>(a: T, b: T, t: number): T {
  if (typeof a === 'number') return lerp(a, b as number, t) as T;
  if (typeof a === 'string') { const c = rgba(b as string); return `rgba(${rgba(a).map((v, i) => lerp(v, c[i], t).toFixed(3)).join()})` as T; }
  if (Array.isArray(a)) return a.map((v, i) => between(v, (b as unknown[])[i], t)) as T;
  return Object.fromEntries(Object.entries(a as object).map(([k, v]) => [k, between(v, (b as Record<string, unknown>)[k], t)])) as T;
}
function eveningAt(t: number): LookSpec {
  if (t <= 0) return LOOKS.dusk;
  const i = t >= 1 ? EVENING.length - 2 : EVENING_AT.findLastIndex((v) => v <= t);
  const s = Math.min(1, (t - EVENING_AT[i]) / (EVENING_AT[i + 1] - EVENING_AT[i]));
  return between(EVENING[i], EVENING[i + 1], s * s * (3 - 2 * s));
}

/**
 * Style values of a light between day (0) and dusk (1). `quiet` (0..1) takes colour and some brightness out
 * of the rock, so that a painted rock group is the only thing that glows. `far` (0..1) leads to the globe's light.
 * `evening` (0..1) lets the dusk go on to night.
 */
export function mixLooks(t: number, quiet = 0, far = 0, evening = 0) {
  const { day, space } = LOOKS;
  const dusk = eveningAt(evening);
  const n = (a: number, b: number, c: number) => lerp(lerp(a, b, t), c, far);
  const css = (c: number[]) => `rgba(${c.map((v) => +v.toFixed(3)).join()})`;
  const mix = (a: string, b: string, c: string) => { const [q, r] = [rgba(b), rgba(c)]; return rgba(a).map((v, i) => n(v, q[i], r[i])); };
  const calm = ([r, g, b, a]: number[]) => {
    const grey = (0.3 * r + 0.59 * g + 0.11 * b) * 0.88;
    return [lerp(r, grey * 0.97, quiet * 0.7), lerp(g, grey, quiet * 0.7), lerp(b, grey * 1.1, quiet * 0.7), a];
  };
  const ramp = (heights: number[], a: string[], b: string[], z: string[], f = (c: number[]) => c) => ['interpolate', ['linear'], ['elevation'],
    ...heights.flatMap((m, i) => [m, css(f(mix(a[i], b[i], z[i])))])];
  return {
    relief: ramp(HEIGHTS, day.relief, dusk.relief, space.relief, calm),
    veil: ramp(VEIL_HEIGHTS, day.veil, dusk.veil, space.veil),
    hillshade: {
      'hillshade-illumination-direction': n(day.light.direction, dusk.light.direction, space.light.direction),
      'hillshade-illumination-altitude': n(day.light.altitude, dusk.light.altitude, space.light.altitude),
      'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'],
        8.5, n(day.light.exaggeration[0], dusk.light.exaggeration[0], space.light.exaggeration[0]), 11.5, n(day.light.exaggeration[1], dusk.light.exaggeration[1], space.light.exaggeration[1])],
      'hillshade-highlight-color': css(calm(mix(day.light.highlight, dusk.light.highlight, space.light.highlight))),
      'hillshade-shadow-color': css(mix(day.light.shadow, dusk.light.shadow, space.light.shadow)),
    },
    background: css(mix(day.fog, dusk.fog, space.fog)),
    sky: {
      'sky-color': css(mix(day.sky, dusk.sky, space.sky)),
      'horizon-color': css(mix(day.horizon, dusk.horizon, space.horizon)),
      'fog-color': css(mix(day.fog, dusk.fog, space.fog)),
      'sky-horizon-blend': n(day.blend.sky, dusk.blend.sky, space.blend.sky),
      'horizon-fog-blend': n(day.blend.horizonFog, dusk.blend.horizonFog, space.blend.horizonFog),
      'fog-ground-blend': n(day.blend.ground, dusk.blend.ground, space.blend.ground),
      'atmosphere-blend': 0,
    },
  };
}

/**
 * Rock groups painted by unit code (docs/04 section 2.5, the source of truth; not yet reviewed by a geologist).
 * Veneto's class 20 also holds younger Cassian dolomite, so it is drawn weaker.
 */
export const HIGHLIGHTS: Record<HighlightId, { color: string; opacity: number; units: Record<string, string[]>; weak?: { source: string; opacity: number } }> = {
  reefs: {
    color: '#e0633a', opacity: 0.88,
    units: {
      'bz-geology-carg': ['SCI', 'SCIa', 'CTR', 'CAT', 'CATa', 'CAT1', 'TRR', 'TRRa'],
      'pat-geology-carta-geologica': ['SCI', 'SCII', 'SCIIa', 'SCIS', 'SCISa', 'SCIb', 'CTR'],
      'veneto-litologia-250k': ['20'],
      'ispra-geologia-100k-inspire': ['GU_667', 'GU_668', 'GU_680', 'GU_1179'],
    },
    weak: { source: 'veneto-litologia-250k', opacity: 0.45 },
  },
  volcanics: {
    color: '#5fd0c5', opacity: 0.72,
    units: {
      'bz-geology-carg': ['VAB', 'VABa', 'VABc', 'VABd'],
      'pat-geology-carta-geologica': ['IMFb', 'IMFc', 'IMFd', 'IMFe', 'IMFf', 'IMFg'],
      'veneto-litologia-250k': ['22 b'],
      'ispra-geologia-100k-inspire': ['GU_671'],
    },
  },
};

/**
 * Full age map: a unit is coloured by age only when the source names an age that maps to an ICS interval
 * (`color` is that interval's official colour). Units without one get a light cool neutral that no ICS
 * colour in the 300 Ma window uses; the key shows the same swatch.
 */
export const GEOLOGY_UNDATED_FILL = '#e4e7e8';

export const geologyIsDatedExpression = ['==', ['typeof', ['get', 'color']], 'string'];

export function isDatedColor(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9a-f]{3,8}$/i.test(color);
}

/** DISS 3.3.1 source types: individual (polygon), composite_top / debated (lines). */
export function faultColorExpression(): unknown[] {
  return ['match', ['get', 'type'], 'debated', '#6f5a4c', '#b8321a'];
}

/**
 * Modelled ice in the light of `day` (the ice is not drawn at dusk): snow in the sun, snow in the shade of the
 * sky, level snow between the two, and the colour of the stripes. Illustrative, like the light itself.
 */
export const ICE_COLORS = { lit: '#fff4e4', level: '#cddae6', shade: '#7f9cc0', stripe: '#b4c8dc' };

/**
 * The drawn-in sea and the land that rises out of it (terrain/sea.ts). Illustrative. Deep and shallow water, the reef
 * rock below it, foam, glitter, and inside the water: downwards, level, upwards. Then the low land: beach, meadow, bare
 * rock, high rock.
 */
export const SEA_COLORS = {
  deep: '#123a54', shallow: '#34929a', bed: '#efe3c4', foam: '#fff3e2', warm: '#ffc9a0',
  abyss: '#04151f', blue: '#1c6278', light: '#7cc4bd',
  low: '#d8c39c', meadow: '#8d9a78', rock: '#bda88f', high: '#ead6bf',
};
/** The sky above it: high, low, and beside the sun. The horizon is the horizon of the look. */
export const SEA_SKY = {
  day: { sky: '#7fa6c6', dusk: '#d9d5d3', glow: '#fff1df' },
  dusk: { sky: '#5f7f9f', dusk: '#c49ba1', glow: '#ffdcb4' },
};
