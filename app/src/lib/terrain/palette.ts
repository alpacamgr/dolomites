/**
 * Colours of the terrain view (docs/ux/2026-12-v2-brief.md, section 3.3).
 *
 * Two lights and no others. The height tint and the light are illustrative; the relief is observed.
 * The DEM encodes nodata as exactly 0 m and no ground in the box is that low, so heights below 1 m
 * are drawn transparent.
 */
import type { HighlightId, Look } from '../scene-api';

export type Rgba = [r: number, g: number, b: number, a: number];

export interface LookSpec {
  /** tint by height; both looks use the same heights, so they can be mixed */
  relief: Array<[elevation_m: number, color: string]>;
  hillshade: { direction: number[]; altitude: number[]; exaggeration: number; highlight: string[]; shadow: string[] };
  sky: string;
  horizon: string;
  /** fog, and the page background behind the end of the data */
  fog: string;
  blend: { sky: number; fog: number; ground: number };
}

export const LOOKS: Record<Look, LookSpec> = {
  day: {
    relief: [
      [1, '#4b5a50'], [400, '#57665a'], [900, '#6d7867'], [1300, '#868a74'], [1800, '#a69f86'], [2100, '#bfb096'],
      [2400, '#d3c2a8'], [2700, '#e2d5c0'], [3000, '#efe7d9'], [3400, '#fbf8f2'],
    ],
    hillshade: {
      direction: [315, 270, 45], altitude: [38, 45, 60], exaggeration: 0.62,
      highlight: ['rgba(255,236,204,.55)', 'rgba(255,236,204,.12)', 'rgba(255,236,204,.05)'],
      shadow: ['rgba(38,44,72,.80)', 'rgba(48,56,88,.28)', 'rgba(48,56,88,.12)'],
    },
    sky: '#9db3c6', horizon: '#e6dccd', fog: '#cfd3d6',
    blend: { sky: 0.6, fog: 0.6, ground: 0.6 },
  },
  dusk: {
    relief: [
      [1, '#1d2730'], [400, '#25313a'], [900, '#33404a'], [1300, '#46505a'], [1800, '#66686c'], [2100, '#8b7f78'],
      [2400, '#b5988a'], [2700, '#d9b39b'], [3000, '#efcfb4'], [3400, '#fdf0e2'],
    ],
    hillshade: {
      direction: [262, 300, 40], altitude: [24, 40, 60], exaggeration: 0.7,
      highlight: ['rgba(255,190,140,.62)', 'rgba(255,214,180,.10)', 'rgba(255,255,255,.03)'],
      shadow: ['rgba(14,18,38,.85)', 'rgba(20,26,50,.30)', 'rgba(20,26,50,.12)'],
    },
    sky: '#2b3a52', horizon: '#d9a183', fog: '#4a4552',
    blend: { sky: 0.6, fog: 0.35, ground: 0.45 },
  },
};

/** '#rrggbb' or 'rgba(r,g,b,a)' to numbers */
function rgba(css: string): Rgba {
  if (css[0] === '#') return [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)).concat(1) as Rgba;
  return css.match(/[\d.]+/g)!.map(Number) as Rgba;
}

/** Style values of a light between day (0) and dusk (1). */
export function mixLooks(t: number) {
  const { day, dusk } = LOOKS;
  const n = (a: number, b: number) => a + (b - a) * t;
  const c = (a: string, b: string) => {
    const [p, q] = [rgba(a), rgba(b)];
    return `rgba(${p.map((v, i) => +n(v, q[i]).toFixed(3)).join()})`;
  };
  const cs = (a: string[], b: string[]) => a.map((v, i) => c(v, b[i]));
  const ns = (a: number[], b: number[]) => a.map((v, i) => n(v, b[i]));
  const [h, k] = [day.hillshade, dusk.hillshade];
  return {
    relief: ['interpolate', ['linear'], ['elevation'], 0.5, 'rgba(0,0,0,0)',
      ...day.relief.flatMap(([m, color], i) => [m, c(color, dusk.relief[i][1])])],
    hillshade: {
      'hillshade-illumination-direction': ns(h.direction, k.direction),
      'hillshade-illumination-altitude': ns(h.altitude, k.altitude),
      'hillshade-exaggeration': n(h.exaggeration, k.exaggeration),
      'hillshade-highlight-color': cs(h.highlight, k.highlight),
      'hillshade-shadow-color': cs(h.shadow, k.shadow),
    },
    background: c(day.fog, dusk.fog),
    sky: {
      'sky-color': c(day.sky, dusk.sky),
      'horizon-color': c(day.horizon, dusk.horizon),
      'fog-color': c(day.fog, dusk.fog),
      'sky-horizon-blend': n(day.blend.sky, dusk.blend.sky),
      'horizon-fog-blend': n(day.blend.fog, dusk.blend.fog),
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
    color: '#e0633a', opacity: 0.78,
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
 * value is invented.
 */
export const ICE_DISPLAY_STOPS: Array<[number, Rgba]> = [
  [0, [216, 230, 244, 0]],
  [10, [206, 224, 242, 0.62]],
  [80, [196, 217, 238, 0.78]],
  [250, [178, 205, 233, 0.86]],
  [600, [156, 189, 226, 0.9]],
  [1200, [138, 176, 219, 0.93]],
  [2000, [124, 166, 214, 0.95]],
];
