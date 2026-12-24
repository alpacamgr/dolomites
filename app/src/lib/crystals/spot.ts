/** "What about here?": what we know of one point, from the grid and the places around it. */
import type { Cell, FinderGrid } from './grid';
import type { Find, Finder, LngLat, Place } from './types';

export interface Near { place: Place; metres: number; side: string }
export interface Spot {
  lngLat: LngLat;
  cell: Cell;
  /** kinds with good ground here, or, where there is none, with possible ground */
  kinds: string[];
  level: number;
  /** the place this point lies in (metres 0) or the nearest one */
  near: Near;
  /** the nearest place with a recorded find, when `near` has none */
  find: Near | null;
  /** the official crystal site whose ring this point lies in */
  site: Find | null;
}

const RAD = Math.PI / 180;
const SIDES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
type Outlines = Map<string, LngLat[][]>;

/** Metres from a point to an outline, 0 inside, and the compass side the outline lies on. */
function reach([lon, lat]: LngLat, rings: LngLat[][]): { metres: number; side: string } {
  const kx = 111320 * Math.cos(lat * RAD);
  let best = Infinity, at = [0, 0], inside = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = [(ring[i - 1][0] - lon) * kx, (ring[i - 1][1] - lat) * 111320];
      const [bx, by] = [(ring[i][0] - lon) * kx, (ring[i][1] - lat) * 111320];
      if (ay > 0 !== by > 0 && ax + ((bx - ax) * -ay) / (by - ay) > 0) inside = !inside;
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const x = ax + t * dx, y = ay + t * dy, d = Math.hypot(x, y);
      if (d < best) { best = d; at = [x, y]; }
    }
  }
  return { metres: inside ? 0 : best, side: SIDES[Math.round((Math.atan2(at[0], at[1]) / RAD + 360) / 45) % 8] };
}

/** null = outside the area of the map */
export function describe(grid: FinderGrid, { places, finds }: Pick<Finder, 'places' | 'finds'>, outlines: Outlines, lngLat: LngLat): Spot | null {
  const index = grid.indexAt(lngLat);
  if (index === null) return null;
  const cell = grid.cell(index);
  const level = Math.max(...Object.values(cell.kinds));
  const near = places.map((place) => ({ place, ...reach(lngLat, outlines.get(place.id)!) })).sort((a, b) => a.metres - b.metres);
  const site = finds.find((f) => f.display === 'ring' && Math.hypot((f.lon! - lngLat[0]) * 111320 * Math.cos(f.lat! * RAD), (f.lat! - lngLat[1]) * 111320) <= f.radius_m!) ?? null;
  return {
    lngLat, cell, level, kinds: level ? Object.keys(cell.kinds).filter((k) => cell.kinds[k] === level) : [],
    near: near[0], find: near[0].place.finds.length ? null : near.find((n) => n.place.finds.length)!, site,
  };
}

/** Distances no finer than a 20 m grid and a drawn outline allow. */
export const roundMetres = (m: number) => (m < 1000 ? Math.max(50, Math.round(m / 50) * 50) : Math.round(m / 100) * 100);
