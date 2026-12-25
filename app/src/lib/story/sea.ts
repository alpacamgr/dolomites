/**
 * When the sea comes, how high it stands and when the mountains sink and rise: numbers on the scroll path, eased by the
 * same kind of curve as the clocks. A key belongs to a card and lies `way` of the distance to the next card behind it
 * (or before it, to the card before, where `way` is negative).
 *
 * The level of the reef sea is a choice, not a measurement: 2,480 m on today's mountains. There the high plain of the
 * Schlern (2,350 to 2,560 m) is a bank a few dozen metres under water with only its top above it, Rosengarten, Latemar and
 * Marmolada stand out as islands, and the middle of the Seiser Alm (1,860 m) lies some 620 m deep.
 * It stands from the first look at the islands to the last one from under water; it comes and goes behind the close scenes.
 * The later shore stands at 2,600 m, the height of the shore rocks on Monte Parei.
 */
import type { GlobeCamera, SeaState, TerrainCamera } from '../scene-api';

const DRY = -80;
export const REEF_SEA = 2480;
const SHORE = 2600;
/** above every summit */
const DROWNED = 4100;
/** height of the land that is about to rise, as a share of today's relief */
const LOW = 0.07;
/**
 * Where the globe stands at the end of the fall: over the light point, at its place 40 million years ago. The globe's
 * map, of one value per degree, has land there and a small sea beside it: the sea of the next chapter comes over it from
 * the light point on (globe/shaders.ts, `flood`).
 */
export const LANDFALL = { lat: 41.623, lon: 9.772 };

interface Key extends Partial<SeaState> { card: string; way?: number }
const KEYS: Key[] = [
  // it comes while the first scene under water covers the map
  { card: 'sea-arrives', level: DRY, relief: 1 },
  { card: 'great-dying', level: REEF_SEA },
  { card: 'mud-settles', level: REEF_SEA, relief: 1 },
  // the islands are gone and the sea floor lies low, behind the lava and the globe; the land comes up under the water
  { card: 'lava-closes', level: DROWNED, relief: LOW },
  { card: 'collision-uplift', way: -0.25, level: DROWNED },
  { card: 'shore-in-the-sky', level: SHORE, relief: LOW },
  { card: 'strongest-lift', level: 900, relief: 0.72 },
  { card: 'strongest-lift', way: 0.42, level: DRY, relief: 1 },
];

/** Which drawn scene a card stands in, for the key. */
export const SCENES: Record<string, 'sea' | 'rise'> = {
  'triassic-reefs': 'sea', 'reefs-return': 'sea', 'reef-rock': 'sea',
  'collision-uplift': 'rise', 'shore-in-the-sky': 'rise', 'strongest-lift': 'rise',
};

/**
 * Cameras between two cards: `way` of the distance from the card `after` to the next one.
 *  - Up out of the water west of the Rosengarten, with the red islands ahead.
 *  - The dive goes down over the Seiser Alm, passes the slope of the Schlern inside the water and turns away from it
 *    into the open sea, where there is neither wall nor floor.
 */
export const WAYS: { after: string; way: number; camera: TerrainCamera | GlobeCamera; phone?: Partial<TerrainCamera> }[] = [
  { after: 'great-dying', way: 0.2, camera: { lon: 11.485, lat: 46.449, zoom: 14.5, pitch: 85, bearing: 112, elevation: 1820 } },
  { after: 'great-dying', way: 0.5, camera: { lon: 11.495, lat: 46.449, zoom: 14.4, pitch: 85, bearing: 108, elevation: 2040 } },
  { after: 'great-dying', way: 0.7, camera: { lon: 11.51, lat: 46.449, zoom: 13.9, pitch: 83.5, bearing: 100, elevation: 2230 } },
  { after: 'great-dying', way: 0.85, camera: { lon: 11.56, lat: 46.449, zoom: 12.6, pitch: 76, bearing: 84, elevation: 2420 } },
  { after: 'reef-rock', way: 0.24, camera: { lon: 11.62, lat: 46.53, zoom: 12.5, pitch: 74, bearing: 125, elevation: REEF_SEA } },
  { after: 'reef-rock', way: 0.42, camera: { lon: 11.602, lat: 46.52, zoom: 14.1, pitch: 83, bearing: 158, elevation: 2330 } },
  { after: 'reef-rock', way: 0.6, camera: { lon: 11.592, lat: 46.518, zoom: 14.5, pitch: 85, bearing: 192, elevation: 2090 }, phone: { bearing: 184 } },
  { after: 'reef-rock', way: 0.78, camera: { lon: 11.57, lat: 46.532, zoom: 14.5, pitch: 85, bearing: 236, elevation: 1980 } },
  // up from the light point
  { after: 'lava-closes', way: 0.45, camera: { lat: 10, lon: 21.4, distance: 1.3 } },
  { after: 'lava-closes', way: 0.72, camera: { lat: 15.5, lon: 19.6, distance: 1.55 } },
  // the peaks stand: from low down, before the camera draws back
  { after: 'strongest-lift', way: 0.46, camera: { lon: 11.71, lat: 46.49, zoom: 11.3, pitch: 70, bearing: 332 }, phone: { zoom: 10.4, pitch: 66 } },
];

type Curve = (y: number) => number;
/** `at`: scroll position at `way` behind or before a card, null when the story does not have it. */
export function seaOf(at: (card: string, way: number) => number | null, curve: (points: [number, number][], ends?: number[]) => Curve): (y: number) => SeaState {
  const of = (k: 'level' | 'relief', without: number): Curve => {
    const points = KEYS.flatMap((key): [number, number][] => {
      const y = key[k] === undefined ? null : at(key.card, key.way ?? 0);
      return y === null ? [] : [[y, key[k]!]];
    });
    return points.length > 1 ? curve(points, [0, 0]) : () => without;
  };
  const [level, relief] = [of('level', DRY), of('relief', 1)];
  return (y) => ({ level: level(y), relief: relief(y) });
}
