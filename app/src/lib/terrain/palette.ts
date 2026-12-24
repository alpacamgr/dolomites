/**
 * Colours of the terrain view (docs/ux/2026-12-v2-brief.md, section 3.3).
 *
 * Two lights and no others. The height tint and the light are illustrative; the relief is observed.
 * The sea and the lagoons at the southern edge are 0 m high and get the lowest tint; left transparent, they
 * showed as a pale band under the horizon.
 */
import type { HighlightId, Look } from '../scene-api';

export type Rgba = [r: number, g: number, b: number, a: number];

export interface LookSpec {
  /** tint by height, one colour per entry of HEIGHTS */
  relief: string[];
  /** One strong light. MapLibre's "multidirectional" divides every light by their number, which looks flat. */
  light: { direction: number; altitude: number; exaggeration: number; highlight: string; shadow: string };
  /** drawn over the shaded relief, one colour per entry of VEIL_HEIGHTS: the valleys the sun has already left */
  veil: string[];
  sky: string;
  horizon: string;
  /** fog, and the page background behind the end of the data */
  fog: string;
  blend: { sky: number; horizonFog: number; ground: number };
}

const HEIGHTS = [1, 400, 900, 1300, 1800, 2100, 2400, 2700, 3000, 3400];
const VEIL_HEIGHTS = [1, 1000, 1600, 2100, 2600];

/**
 * Start values came from the brief, section 3.3; changed after comparing variants on screen
 * (2026-12-24): the brief's dusk was brown and flat, its day milky.
 */
export const LOOKS: Record<Look, LookSpec> = {
  day: {
    relief: ['#51665a', '#5c7060', '#708069', '#8a9078', '#aaa48a', '#c2b69c', '#d6c9b1', '#e4dac8', '#f0eadf', '#fcfaf6'],
    light: { direction: 305, altitude: 38, exaggeration: 0.52, highlight: 'rgba(255,238,206,.55)', shadow: 'rgba(38,56,92,.55)' },
    veil: Array(5).fill('rgba(81,102,90,0)'),
    sky: '#7fa3c4', horizon: '#e9e4da', fog: '#b9c8d4',
    blend: { sky: 0.6, horizonFog: 0.75, ground: 0.5 },
  },
  // Enrosadira: only the high rock still has the low western sun, the valleys lie in blue shade.
  dusk: {
    relief: ['#1c2839', '#25344a', '#38485f', '#525e74', '#777788', '#a0898f', '#ca9a90', '#eeb09a', '#ffcdb2', '#fff4e6'],
    light: { direction: 255, altitude: 30, exaggeration: 0.5, highlight: 'rgba(255,160,125,.6)', shadow: 'rgba(30,36,72,.62)' },
    veil: ['rgba(30,44,68,.82)', 'rgba(34,47,72,.7)', 'rgba(44,54,82,.5)', 'rgba(66,64,90,.22)', 'rgba(80,60,74,0)'],
    sky: '#2f4064', horizon: '#f6b296', fog: '#66698c',
    blend: { sky: 0.6, horizonFog: 0.8, ground: 0.5 },
  },
};

/** '#rrggbb' or 'rgba(r,g,b,a)' to numbers */
function rgba(css: string): Rgba {
  if (css[0] === '#') return [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)).concat(1) as Rgba;
  return css.match(/[\d.]+/g)!.map(Number) as Rgba;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Style values of a light between day (0) and dusk (1). `quiet` (0..1) takes colour and some brightness out
 * of the rock, so that a painted rock group is the only thing that glows.
 */
export function mixLooks(t: number, quiet = 0) {
  const { day, dusk } = LOOKS;
  const n = (a: number, b: number) => lerp(a, b, t);
  const css = (c: number[]) => `rgba(${c.map((v) => +v.toFixed(3)).join()})`;
  const mix = (a: string, b: string) => { const q = rgba(b); return rgba(a).map((v, i) => n(v, q[i])); };
  const calm = ([r, g, b, a]: number[]) => {
    const grey = (0.3 * r + 0.59 * g + 0.11 * b) * 0.88;
    return [lerp(r, grey * 0.97, quiet * 0.7), lerp(g, grey, quiet * 0.7), lerp(b, grey * 1.1, quiet * 0.7), a];
  };
  const ramp = (heights: number[], a: string[], b: string[], f = (c: number[]) => c) => ['interpolate', ['linear'], ['elevation'],
    ...heights.flatMap((m, i) => [m, css(f(mix(a[i], b[i])))])];
  return {
    relief: ramp(HEIGHTS, day.relief, dusk.relief, calm),
    veil: ramp(VEIL_HEIGHTS, day.veil, dusk.veil),
    hillshade: {
      'hillshade-illumination-direction': n(day.light.direction, dusk.light.direction),
      'hillshade-illumination-altitude': n(day.light.altitude, dusk.light.altitude),
      'hillshade-exaggeration': n(day.light.exaggeration, dusk.light.exaggeration),
      'hillshade-highlight-color': css(calm(mix(day.light.highlight, dusk.light.highlight))),
      'hillshade-shadow-color': css(mix(day.light.shadow, dusk.light.shadow)),
    },
    background: css(mix(day.fog, dusk.fog)),
    sky: {
      'sky-color': css(mix(day.sky, dusk.sky)),
      'horizon-color': css(mix(day.horizon, dusk.horizon)),
      'fog-color': css(mix(day.fog, dusk.fog)),
      'sky-horizon-blend': n(day.blend.sky, dusk.blend.sky),
      'horizon-fog-blend': n(day.blend.horizonFog, dusk.blend.horizonFog),
      'fog-ground-blend': n(day.blend.ground, dusk.blend.ground),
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
  return ['match', ['get', 'type'], 'debated', '#6f5a4c', '#8f2d1c'];
}

/**
 * Display ramp for modelled ice thickness (metres to RGBA, alpha 0..1). The published frames carry the
 * thickness in their alpha channel; ice.ts inverts that and colours it with these stops, so no thickness
 * value is invented. White and thin on the ridges, bluer where thick; never opaque, so the relief below
 * still models the surface and rock above the ice stands out warm.
 */
export const ICE_DISPLAY_STOPS: Array<[number, Rgba]> = [
  [0, [244, 249, 252, 0]],
  [10, [244, 249, 252, 0.3]],
  [80, [236, 244, 250, 0.62]],
  [250, [220, 234, 245, 0.78]],
  [600, [190, 215, 235, 0.84]],
  [1200, [150, 187, 220, 0.87]],
  [2000, [108, 154, 202, 0.9]],
];
