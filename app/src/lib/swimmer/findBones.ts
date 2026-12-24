/**
 * What the rock gave back. Lengths are metres on the slab, x along the animal with its head to the left, y towards its back.
 *
 *  - Which bones: Kuhn-Schnyder 1980, abstract: bodies and arches of vertebrae and pieces of ribs from the region of the
 *    hip, and a few pieces of the hind limb. The numbers, the shapes and the order follow the photograph of the find in
 *    the museum (geo.museumgherdeina.it, object ge0007): three runs of vertebrae of 8, 7 and 4, three single ones seen
 *    from the end, arches and rib pieces beside the longest run, the thigh bone with a few small bones below it.
 *  - Where they lie to each other in this rock, how deep, and the slab itself: invented.
 *  - They lie where the same bones of the whole skeleton lay in the grave.
 */
import { lie } from './animal';

/** the hips of the animal along its body, as in animal.ts */
export const HIPS = 0.47;
const SIZE = 0.76;


/** 0 vertebra from the side, 1 vertebra from the end, 2 rod: arch or piece of a rib, 3 long bone with thick ends, 4 small round bone */
type Kind = 0 | 1 | 2 | 3 | 4;
/** `left`: 1 bone broken level with the stone, 0 only its print is left */
export interface Bone { x: number; y: number; turn: number; kind: Kind; long: number; wide: number; left: number; seed: number }

export function foundBones(): Bone[] {
  let state = 11;
  const r = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const out: Bone[] = [];
  // written down as in the photograph, then set to the size of this animal, with the thigh bone at its hips
  const add = (u: number, v: number, turn: number, kind: Kind, long: number, wide: number, left = 1) => {
    const [x, y, along] = lie(HIPS + (u - 0.606) * SIZE, v * SIZE);
    out.push({ x, y, turn: along + turn, kind, long: long * SIZE, wide: wide * SIZE, left, seed: r() });
  };
  const run = (from: number, count: number, v: number, tilt: number, tall: number, gone: number[] = []) => {
    for (let i = 0; i < count; i++) {
      const size = tall * (0.95 + 0.1 * r());
      add(from + i * 0.0112 + (r() - 0.5) * 0.001, v + tilt * i + (r() - 0.5) * 0.006, (r() - 0.5) * 0.1 + tilt * 9, 0, 0.0285, size, gone.includes(i) ? 0.15 : 0.8 + 0.2 * r());
    }
  };
  run(0.459, 8, 0.012, -0.0012, 0.061, [6]);
  run(0.612, 7, -0.03, 0.001, 0.056);
  run(0.7, 4, 0.006, -0.002, 0.049);
  // beyond the last run only prints
  run(0.7475, 3, 0.0, -0.002, 0.045, [0, 1, 2]);
  add(0.571, 0.0, 0.4, 1, 0.056, 0.054);
  add(0.5835, -0.135, 1.2, 1, 0.054, 0.05);
  add(0.603, -0.178, 2.2, 1, 0.052, 0.049, 0.7);
  // arches beside the first run, pushed over each other
  for (const [u, v, turn, long, wide] of [
    [0.464, 0.118, 1.35, 0.05, 0.017], [0.476, 0.152, 0.75, 0.062, 0.014], [0.487, 0.112, 1.9, 0.042, 0.018], [0.501, 0.172, 0.3, 0.056, 0.02], [0.512, 0.106, 2.5, 0.04, 0.016],
    [0.523, 0.148, 1.15, 0.05, 0.015], [0.545, 0.12, 1.7, 0.044, 0.019], [0.5745, 0.105, 1.2, 0.05, 0.018], [0.644, 0.078, 1.5, 0.036, 0.022], [0.668, 0.088, 1.65, 0.034, 0.008],
  ]) add(u, v, turn, 2, long, wide, 0.6 + 0.4 * r());
  // pieces of ribs below it
  for (const [u, v, turn, long, wide] of [
    [0.452, -0.13, -0.85, 0.06, 0.0125], [0.463, -0.155, -1.05, 0.052, 0.012], [0.478, -0.112, -0.35, 0.085, 0.0125], [0.492, -0.142, -0.55, 0.074, 0.012], [0.503, -0.205, -1.15, 0.045, 0.011],
    [0.514, -0.128, -0.3, 0.06, 0.013], [0.519, -0.195, -0.9, 0.05, 0.011], [0.538, -0.12, -1.2, 0.045, 0.0125], [0.655, -0.105, 0.05, 0.075, 0.012], [0.681, -0.125, -0.3, 0.05, 0.011],
  ]) add(u, v, turn, 2, long, wide, r() > 0.25 ? 0.9 : 0.3);
  // hip, thigh bone and the first bones of the flipper
  add(0.603, -0.29, -0.75, 4, 0.05, 0.036);
  add(0.595, -0.345, 0.3, 4, 0.034, 0.024, 0.6);
  add(0.628, -0.345, -0.92, 3, 0.082, 0.036);
  for (const [u, v, s, left] of [[0.65, -0.452, 0.026, 1], [0.6625, -0.44, 0.022, 0.9], [0.66, -0.492, 0.023, 1], [0.6735, -0.476, 0.019, 0.4]]) add(u, v, r() * 3, 4, s, s * 0.88, left);
  return out;
}
