/** Everything the place card says about one point, worked out from the grid and the documented finds. */
import { metresBetween, type Cell, type CrystalGrid, type LngLat } from './score';
import type { Find } from './types';

export type RuleZone = 'protected' | 'south-tyrol' | 'trentino' | 'veneto';
export interface NearbyFind { find: Find; metres: number; inside: boolean }

export interface Place {
  lngLat: LngLat;
  index: number;
  cell: Cell;
  /** a protected monument within 250 m: the card leads with it (docs/04 section 7.4) */
  site: NearbyFind | null;
  nearby: NearbyFind[];
  /** metres to favourable ground or mapped lava within 100 m, only where the spot itself is lower */
  favourableAt: number | null;
  lavaAt: number | null;
  rule: RuleZone;
}

const SITE_M = 250;
const NEARBY_M = 500;
const LAVA = 'VABa';

/** null = outside the area of the map */
export function describe(grid: CrystalGrid, finds: Find[], lngLat: LngLat): Place | null {
  const index = grid.indexAt(lngLat);
  if (index === null) return null;
  const cell = grid.cell(index);
  const nearby = finds
    .filter((f) => f.lat !== null && f.lon !== null)
    .map((find) => {
      const metres = metresBetween(lngLat, [find.lon!, find.lat!]);
      return { find, metres, inside: metres <= find.radius_m! };
    })
    .filter((n) => n.inside || n.metres <= NEARBY_M)
    .sort((a, b) => a.metres - b.metres);
  const site = nearby.find((n) => n.find.display === 'ring' && n.metres <= SITE_M) ?? null;
  const favourable = cell.class === 2;
  return {
    lngLat, index, cell, site,
    nearby: nearby.filter((n) => n !== site),
    favourableAt: favourable ? null : grid.nearest(index, 100, (i) => grid.storedClass(i) === 2),
    lavaAt: favourable || cell.unit?.code === LAVA ? null : grid.nearest(index, 100, (i) => grid.unitAt(i)?.code === LAVA),
    rule: site?.inside || cell.zone === 'park' || cell.zone === 'seiser-alm' ? 'protected' : cell.zone,
  };
}

export type Strength = 'strong' | 'medium' | 'weak' | 'none';
export const strength = (v: number): Strength => (v >= 0.75 ? 'strong' : v >= 0.45 ? 'medium' : v > 0 ? 'weak' : 'none');

/** How much of the ground above a loose deposit is crystal rock, as a word. */
export const uphill = (c: Cell) => (c.uphill >= 0.5 ? 'much' : c.uphill >= 0.02 ? 'some' : 'none');

/** Distances rounded so they do not look finer than a 20 m grid and a hand-placed point allow. */
export const roundMetres = (m: number) => Math.max(10, Math.round(m / 10) * 10);
