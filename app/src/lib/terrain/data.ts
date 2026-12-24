/**
 * Runtime detection of pipeline outputs. Every probe is best-effort: a missing
 * file returns null and the caller leaves that layer off.
 *
 * Tilesets are served as individual static tiles described by TileJSON (ADR 0006).
 * Their `tiles` templates are relative to the data base, so they are resolved here
 * rather than handing MapLibre the TileJSON URL.
 */

import { AJAXError } from 'maplibre-gl';

export type Bounds = [number, number, number, number];

export interface ResolvedTileJson {
  /** absolute tile URL template, e.g. https://host/data/terrain/elevation/{z}/{x}/{y}.webp */
  tiles: string;
  minzoom: number;
  maxzoom: number;
  bounds: Bounds;
  attribution: string;
  encoding?: 'mapbox' | 'terrarium';
  tileSize?: number;
  /** tiles from this zoom on exist only where they touch `detailBounds` (contract 2.1) */
  detailMinZoom: number | null;
  detailBounds: Bounds | null;
  /** the only tiles that exist, as "z/x/y"; null when the file does not list them */
  present: Set<string> | null;
}

export interface DetectedTerrain extends ResolvedTileJson {
  encoding: 'mapbox' | 'terrarium';
  tileSize: number;
  label: string;
  /** true when the global stand-in tiles are used instead of the project DEM */
  fallback: boolean;
  /**
   * Inner "core" bbox where high-zoom tiles exist. Outside this, tiles are only built up to
   * `ringMaxZoom`; the engine short-circuits requests for higher zooms so MapLibre falls
   * back to the parent tile without a 404 round trip. Null when the meta does not declare a ring.
   */
  coreBounds: Bounds | null;
  ringMaxZoom: number | null;
}

interface TerrainMeta extends Meta {
  core_bbox_wgs84?: number[];
  ring_max_zoom?: number;
}

export interface IceIndex {
  ages_ka: number[];
  path_pattern: string;
  bounds: Bounds;
  size?: [number, number];
  render_scale?: number;
  run?: string;
  /** [thickness_m, [r, g, b, a 0..255]] used to colourise the published frames */
  thickness_stops_m?: Array<[number, unknown]>;
}

export interface Meta {
  dataset_id?: string;
  label?: string;
  source_ref?: string | string[];
  attribution?: string;
  license?: string;
}

/** Contract 2.1 bbox, used when a TileJSON lacks bounds. */
export const DOLOMITES_BBOX: Bounds = [10.3, 45.8, 12.7, 47.2];

const TILEZEN_ATTRIBUTION =
  'STAND-IN elevation: AWS Terrain Tiles by Tilezen/Mapzen (SRTM, GMTED, EU-DEM, ETOPO1 and national sources; ' +
  'github.com/tilezen/joerd/blob/master/docs/attribution.md)';

export async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/** Plain text from a TileJSON attribution, which may contain entities and links. */
function plainText(html: string): string {
  const el = document.createElement('div');
  el.innerHTML = html;
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Read `${dataBase}/${path}` (a TileJSON 3.0 file) and resolve its first tile
 * template against the data base. Returns null when the file is missing or unusable.
 */
export async function readTileJson(dataBase: string, path: string): Promise<ResolvedTileJson | null> {
  const tj = await fetchJson<{
    tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: number[];
    attribution?: string; encoding?: 'mapbox' | 'terrarium'; tileSize?: number;
    detail_min_zoom?: number; detail_bbox?: number[]; tiles_present?: string[];
  }>(`${dataBase}/${path}`);
  const template = tj?.tiles?.[0];
  if (!tj || !template) return null;
  // String concatenation, not new URL(template, base): URL() would percent-encode {z}/{x}/{y}.
  const base = new URL(`${dataBase.replace(/\/$/, '')}/`, location.href).href;
  const rel = template.replace(/^\{base\}\//, '').replace(/^\.?\//, '');
  const tiles = /^[a-z]+:\/\//i.test(template) ? template : base + rel;
  return {
    tiles,
    minzoom: tj.minzoom ?? 0,
    maxzoom: tj.maxzoom ?? 22,
    bounds: asBounds(tj.bounds) ?? DOLOMITES_BBOX,
    attribution: tj.attribution ? plainText(tj.attribution) : '',
    encoding: tj.encoding,
    tileSize: tj.tileSize,
    detailMinZoom: tj.detail_min_zoom ?? null,
    detailBounds: asBounds(tj.detail_bbox),
    present: tj.tiles_present ? new Set(tj.tiles_present) : null,
  };
}

function asBounds(b: number[] | undefined): Bounds | null {
  return b?.length === 4 && b[2] > b[0] && b[3] > b[1] ? (b as Bounds) : null;
}

export async function detectTerrain(dataBase: string): Promise<DetectedTerrain> {
  const [tj, meta] = await Promise.all([
    readTileJson(dataBase, 'terrain/elevation/tiles.json'),
    fetchJson<TerrainMeta>(`${dataBase}/terrain/dolomites-terrain.meta.json`),
  ]);
  const coreBounds = asBounds(meta?.core_bbox_wgs84);
  const ringMaxZoom = typeof meta?.ring_max_zoom === 'number' ? meta.ring_max_zoom : null;
  if (tj) {
    return {
      ...tj,
      encoding: tj.encoding ?? 'mapbox',
      tileSize: tj.tileSize ?? 512,
      attribution: meta?.attribution ?? tj.attribution,
      label: meta?.label ?? 'observed',
      fallback: false,
      coreBounds,
      ringMaxZoom,
    };
  }
  console.info('[terrain] terrain/elevation/tiles.json unavailable; using AWS Terrain Tiles as a stand-in');
  return {
    tiles: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    encoding: 'terrarium',
    tileSize: 256,
    minzoom: 0,
    maxzoom: 12,
    bounds: DOLOMITES_BBOX,
    attribution: TILEZEN_ATTRIBUTION,
    label: 'observed',
    fallback: true,
    coreBounds: null,
    ringMaxZoom: null,
    detailMinZoom: null,
    detailBounds: null,
    present: null,
  };
}

/** Thrown instead of a request: MapLibre goes on as after a missing file and draws the parent tile. */
export const noTile = (url: string) => new AJAXError(404, 'no such tile', url, new Blob());

/**
 * MapLibre asks for every tile inside the source bounds, but the finest elevation tiles exist only in windows:
 * above `ringMaxZoom` in the core box, from `detailMinZoom` in the detail box. A request outside them fails here
 * as "404", without a network round trip, and MapLibre draws the parent tile. (An empty answer would not do: it
 * counts as a tile of one pixel, 10 km below the sea, and its neighbours fail with "dem dimension mismatch".)
 */
export function checkElevationTile(t: DetectedTerrain): (url: string, z: number, x: number, y: number) => void {
  const windows: Array<[fromZoom: number, box: Bounds]> = [];
  if (t.coreBounds && t.ringMaxZoom != null) windows.push([t.ringMaxZoom + 1, t.coreBounds]);
  if (t.detailBounds && t.detailMinZoom != null) windows.push([t.detailMinZoom, t.detailBounds]);
  const lon = (x: number, n: number) => (x / n) * 360 - 180;
  const lat = (y: number, n: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return (url, z, x, y) => {
    const n = 2 ** z;
    const outside = windows.some(([from, [w, s, e, north]]) => z >= from
      && (lon(x + 1, n) <= w || lon(x, n) >= e || lat(y, n) <= s || lat(y + 1, n) >= north));
    if (outside) throw noTile(url);
  };
}
