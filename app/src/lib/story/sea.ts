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
import type { SeaState } from '../scene-api';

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
  { card: 'strongest-lift', level: 900, relief: 0.62 },
  { card: 'three-great-faults', way: -0.35, level: DRY, relief: 1 },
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
