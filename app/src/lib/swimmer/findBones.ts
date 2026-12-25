/**
 * What the rock gave back. Lengths are metres on the slab, x along the animal with its head to the left, y towards its back.
 *
 *  - After Kuhn-Schnyder 1980 (https://opac.geologie.ac.at/ais312/dokumente/Annalen_des_NHMW_1979_083_231_244.pdf): four
 *    groups of vertebrae that kept together, A of six, B of eight, C of four and D of three, with fragments at their ends;
 *    three single ones, crushed, two of them a deep hollow on one side; about twelve arches, all loose; many pieces of
 *    ribs with one thick end; a piece of the pubis, the upper end of a thigh bone, a shin bone, a small bone of the flipper.
 *    The shapes follow the figures 2 to 7, the sizes the table on page 240 and the scale bars. By their height the groups
 *    follow each other from the head as D, A, C, B (page 240). They come from the end of the trunk, perhaps the first of the tail.
 *  - Invented: that they lie together in one slab. They were loose in several blocks below the face. How the groups lie to each other, and the slab.
 */
import { lie } from './animal';

/** 0 vertebra from the side, 1 vertebra from the end, 2 rib, 3 arch, 4 upper end of a thigh bone, 5 broken plate */
type Kind = 0 | 1 | 2 | 3 | 4 | 5;
/** `long` and `wide` are half lengths, `deep`: how much of it the stone still covers, 0 to 1 */
export interface Bone { x: number; y: number; turn: number; kind: Kind; long: number; wide: number; deep: number; seed: number }

export function foundBones(): Bone[] {
  let state = 11;
  const r = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const out: Bone[] = [];
  /** x cm along the body and v cm away from the backbone; whole lengths in cm */
  const add = (x: number, v: number, turn: number, kind: Kind, long: number, wide: number, deep = 0.45 * r()) => {
    const [px, py, along] = lie(0.42 + x / 500, v / 100);
    out.push({ x: px, y: py, turn: along + turn, kind, long: long / 200, wide: wide / 200, deep, seed: r() });
  };
  /** a group: number, mean length and height, slope of its row, how far each one is pushed up against the one before, and what is left of a neighbour at both ends */
  const group = (x: number, v: number, count: number, long: number, tall: number, slope: number, step: number, before: number, after: number) => {
    const pitch = long + 0.35;
    if (before) add(x - (long + before) / 2 - 0.4, v - 1.2, slope - 0.12, 0, before, tall * 0.72, 0.55);
    for (let i = 0; i < count; i++) {
      add(x + pitch * i + 0.3 * (r() - 0.5), v + slope * pitch * i + step * i + 0.7 * (r() - 0.5), slope + 0.11 * (r() - 0.5), 0, long * (0.94 + 0.12 * r()), tall * (0.95 + 0.1 * r()));
    }
    if (after) add(x + pitch * count - (long - after) / 2, v + slope * pitch * count + step * count - 1, slope + 0.2, 0, after, tall * 0.68, 0.6);
  };
  group(-73, 2.4, 3, 4.25, 10.9, 0.03, 0.1, 3.4, 1.9);
  group(-44, -2.2, 6, 4.1, 10.5, 0.0, 0.62, 4.2, 0);
  group(2, 1.6, 4, 3.9, 9.6, -0.05, 0, 0, 0);
  group(30, 0.4, 8, 3.75, 9.1, -0.07, 0, 0, 2.6);
  add(-9, 3.6, 0.4, 1, 9.6, 9.2, 0.15);
  add(20.5, 9.8, 1.3, 1, 9.3, 8.7, 0.3);
  add(-13.5, -12.5, 2.2, 1, 8.8, 8.0, 0.5);
  // the arches: most of them over the longest group, pushed over each other
  for (const [x, v, turn, deep] of [
    [29.5, 11.2, 1.45, 0.2], [35.5, 12.8, 0.75, 0.35], [43.5, 10.2, 0.1, 0.15], [46.5, 15.6, -0.55, 0.3], [53.5, 13.2, 1.95, 0.1], [61.5, 8.8, 1.3, 0.4],
    [-29, -11.8, -0.25, 0.2], [-19.5, 10.6, 1.8, 0.35], [-47.5, 9.4, 2.6, 0.45], [9.5, -8.6, 0.35, 0.3], [-62, -9.2, 2.9, 0.5], [13, 11.8, 2.2, 0.55],
  ]) add(x, v, turn, 3, 8, 3.4, deep);
  // pieces of ribs, most of them below the same group
  for (const [x, v, turn, long, deep] of [
    [31, -9.4, -0.75, 12, 0.1], [36.5, -11.8, -0.55, 15, 0.25], [43, -9.6, -0.35, 13.5, 0.1], [47.5, -13.2, -0.8, 14, 0.2], [53.5, -9.2, 0.75, 9, 0.35], [26.5, -13.5, -1.15, 8, 0.4], [40, -17.2, -0.2, 7.5, 0.5],
    [31.5, 15.4, -0.6, 12, 0.3], [39.5, 17.6, -1.0, 10, 0.2], [49.5, 9.8, -0.5, 9.5, 0.4], [57, 18.0, 0.6, 7, 0.5],
    [-36, -10.4, 0.18, 14, 0.15], [-21.5, -8.8, 0.55, 9, 0.3], [-52, -10.6, -0.5, 11, 0.4], [-67, 11.2, 0.35, 9.5, 0.45], [-3.5, -9.8, -0.9, 10.5, 0.25], [6, 10.6, 0.25, 7, 0.5], [-34, 10.2, -0.2, 8.5, 0.55],
  ]) add(x, v, turn, 2, long, 1.35, deep);
  // hip and hind leg
  add(5.5, -16.5, 0.85, 5, 11, 5.0, 0.2);
  add(15.5, -21.5, -1.05, 4, 13, 7.8, 0.1);
  add(26.5, -32.5, -0.7, 5, 8.4, 6.2, 0.15);
  add(32.0, -37.5, 0.2, 1, 5.2, 4.2, 0.3);
  add(24, -39, 1.4, 3, 5.2, 3.2, 0.5);
  return out;
}
