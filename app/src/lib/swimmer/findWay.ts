/**
 * The way down to the find, and back out of the rock: a camera for every place in the scroll. Pure, so that the story
 * can put the relief under the same camera while the rock comes in over it.
 */
import type { ViewPadding } from '../scene-api';

export interface FindCamera {
  /** size of a pixel in the middle of the picture, metres */
  scale: number;
  pitch: number;
  bearing: number;
  /** what lies in the middle of the free part, metres on the slab */
  at: [x: number, y: number];
}
export interface Screen { width: number; height: number; padding: ViewPadding }

/** The museum's coordinates of the find (geo.museumgherdeina.it, object ge0007). */
export const FIND_AT = { lon: 11.72929, lat: 46.60106 };
/** Metres per pixel at both ends: the relief of the map still holds there. */
const FAR = 8;
/** Lengths that have to fit into the free part, metres along and across the animal: the found bones, and all of it. */
const BONES = { at: [-0.06, 0.07], along: 1.46, across: 0.8 };
const BODY = { at: [0.42, -0.2], along: 5.5, across: 2.5 };

const hermite = (keys: number[][], x: number, k: number) => {
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]];
  const h = b[0] - a[0];
  const t = Math.min(1, Math.max(0, (x - a[0]) / h));
  // slope that never overshoots, as in story/track.ts; even at both ends, where the story's own way goes on
  const slope = (j: number) => {
    const secant = (m: number) => (keys[m + 1][k] - keys[m][k]) / (keys[m + 1][0] - keys[m][0]);
    if (j === 0) return secant(0);
    if (j === keys.length - 1) return secant(j - 1);
    const [l, r] = [secant(j - 1), secant(j)];
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  return a[k] + h * slope(i) * t + (3 * (b[k] - a[k]) - h * (2 * slope(i) + slope(i + 1))) * t * t + (h * (slope(i) + slope(i + 1)) - 2 * (b[k] - a[k])) * t ** 3;
};

/**
 * The story runs through the act at an uneven pace (FIND in story/track.ts). What happens here is written down by the
 * scroll instead: 0 at the card, 1 at the next one. So the water has the room that it needs.
 */
const PACE = [[0, -0.555], [0.097, -0.4], [0.246, -0.2], [0.385, 0], [0.44, 0.1], [0.603, 0.25], [0.79, 0.42], [0.898, 0.6], [0.945, 0.7], [0.982, 0.8], [1, 0.86]];
export const wayOf = (t: number) => hermite(PACE, t, 1);

/** t: 0 to 1 through the act `find`. On an upright screen the animal lies upright too (find.ts turns the slab). */
export function findCamera(t: number, { width, height, padding: p }: Screen): FindCamera {
  const upright = height > width;
  const [w, h] = [width - p.left - p.right, height - p.top - p.bottom];
  const fit = (o: { along: number; across: number }) => Math.log2(Math.max(o.along / (upright ? h : w), o.across / (upright ? w : h)));
  // on an upright screen the bones lie lower than the middle, clear of the header and the scale bar, until the card comes
  const [far, bones, body] = [Math.log2(FAR), fit(BONES) + (upright ? 0.14 : 0), fit(BODY)];
  const lower = (px: number, scale: number) => [BONES.at[0] - (upright ? px * 2 ** scale : 0), BONES.at[1]];
  const keys = [
    // way, scale, pitch, bearing, x, y
    [-0.555, far, 46, 190, ...BONES.at],
    [-0.155, bones + 0.4, 25, 199, ...lower(90, bones + 0.4)],
    [0.02, bones, 19, 201, ...lower(28, bones)],
    [0.25, body, 8, 201, ...BODY.at],
    [0.5, body + 0.05, 4, 201, ...BODY.at],
    // it begins to rise while the animal is over us, or the long way up would be a dash
    [0.56, body + 0.28, 5, 200, ...BODY.at],
    [0.6, body + 0.95, 6, 200, ...BODY.at],
    [0.64, body + 2.35, 16, 196, ...BODY.at],
    [0.72, (body + 2.35 + far - 1.9) / 2 + 0.05, 41, 184, ...BONES.at],
    [0.8, far - 1.9, 49, 180.5, ...BONES.at],
    [0.86, far, 50, 180, ...BONES.at],
  ];
  const [scale, pitch, bearing, x, y] = [1, 2, 3, 4, 5].map((k) => hermite(keys, wayOf(t), k));
  return { scale: 2 ** scale, pitch, bearing, at: [x, y] };
}
