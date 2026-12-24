/**
 * When the sea comes, how high it stands and when the mountains sink and rise: numbers on the scroll path, eased by the
 * same kind of curve as the clocks. A key belongs to a card and lies `way` of the distance to the next card behind it
 * (or before it, to the card before, where `way` is negative).
 *
 * The level of the reef sea is a choice, not a measurement: 2,480 m on today's mountains. There the high plain of the
 * Schlern (2,350 to 2,560 m) is a bank a few dozen metres under water with only its top above it, Rosengarten, Latemar and
 * Marmolada stand out as islands, and the middle of the Seiser Alm (1,860 m) lies some 620 m deep.
 * The later shore stands at 2,600 m, the height of the shore rocks on Monte Parei.
 */
import type { SeaState, TerrainCamera } from '../scene-api';

const DRY = -80;
export const REEF_SEA = 2480;
const SHORE = 2600;
/** height of the land that is about to rise, as a share of today's relief */
const LOW = 0.07;

interface Key extends Partial<SeaState> { card: string; way?: number }
const KEYS: Key[] = [
  { card: 'triassic-reefs', way: -0.26, level: DRY, relief: 1, dark: 0 },
  { card: 'triassic-reefs', level: 1500 },
  { card: 'names-on', level: 2250 },
  { card: 'reef-rock', level: REEF_SEA },
  { card: 'pace-of-the-latemar', level: REEF_SEA, dark: 0 },
  { card: 'lava-with-bubbles', level: 1250, relief: 1, dark: 1 },
  { card: 'collision-uplift', level: 2400, relief: 0.3, dark: 0.3 },
  { card: 'shore-in-the-sky', level: SHORE, relief: LOW, dark: 0 },
  { card: 'strongest-lift', level: 900, relief: 0.72 },
  { card: 'strongest-lift', way: 0.42, level: DRY, relief: 1 },
];

/** Which drawn scene a card stands in, for the key. */
export const SCENES: Record<string, 'sea' | 'rise'> = {
  'triassic-reefs': 'sea', 'names-on': 'sea', 'reef-rock': 'sea', 'depth-beside-the-schlern': 'sea', 'pace-of-the-latemar': 'sea', 'lava-with-bubbles': 'sea',
  'collision-uplift': 'rise', 'shore-in-the-sky': 'rise', 'strongest-lift': 'rise',
};

/**
 * Cameras between two cards: `way` of the distance from the card `after` to the next one. The dive goes down over the
 * Seiser Alm, looks at the slope of the Schlern from inside the water and comes up again on the way to the Latemar.
 */
export const WAYS: { after: string; way: number; camera: TerrainCamera; phone?: Partial<TerrainCamera> }[] = [
  { after: 'reef-rock', way: 0.28, camera: { lon: 11.62, lat: 46.53, zoom: 12.5, pitch: 74, bearing: 125, elevation: REEF_SEA } },
  { after: 'reef-rock', way: 0.51, camera: { lon: 11.602, lat: 46.52, zoom: 14.1, pitch: 83, bearing: 158, elevation: 2330 } },
  { after: 'reef-rock', way: 0.79, camera: { lon: 11.594, lat: 46.517, zoom: 14.5, pitch: 85, bearing: 184, elevation: 2090 }, phone: { bearing: 176 } },
  { after: 'depth-beside-the-schlern', way: 0.17, camera: { lon: 11.584, lat: 46.512, zoom: 14.5, pitch: 85, bearing: 208, elevation: 2070 }, phone: { bearing: 196 } },
  { after: 'depth-beside-the-schlern', way: 0.53, camera: { lon: 11.58, lat: 46.505, zoom: 13.8, pitch: 82, bearing: 202, elevation: 2360 }, phone: { bearing: 186 } },
  { after: 'depth-beside-the-schlern', way: 0.77, camera: { lon: 11.578, lat: 46.43, zoom: 12.4, pitch: 75, bearing: 200, elevation: REEF_SEA }, phone: { bearing: 184, zoom: 12.1 } },
  // the Latemar stays in the middle of its card before the camera turns back to the lava
  { after: 'pace-of-the-latemar', way: 0.36, camera: { lon: 11.585, lat: 46.4, zoom: 12.1, pitch: 69, bearing: 190, elevation: REEF_SEA }, phone: { bearing: 182, zoom: 11.4 } },
  // the peaks stand: from low down, before the camera draws back
  { after: 'strongest-lift', way: 0.46, camera: { lon: 11.71, lat: 46.49, zoom: 11.3, pitch: 70, bearing: 332 }, phone: { zoom: 10.4, pitch: 66 } },
];

type Curve = (y: number) => number;
/** `at`: scroll position at `way` behind or before a card, null when the story does not have it. */
export function seaOf(at: (card: string, way: number) => number | null, curve: (points: [number, number][], ends?: number[]) => Curve): (y: number) => SeaState {
  const of = (k: 'level' | 'relief' | 'dark', without: number): Curve => {
    const points = KEYS.flatMap((key): [number, number][] => {
      const y = key[k] === undefined ? null : at(key.card, key.way ?? 0);
      return y === null ? [] : [[y, key[k]!]];
    });
    return points.length > 1 ? curve(points, [0, 0]) : () => without;
  };
  const [level, relief, dark] = [of('level', DRY), of('relief', 1), of('dark', 0)];
  return (y) => ({ level: level(y), relief: relief(y), dark: dark(y) });
}
