/** The files the browser loads itself. Places, finds and texts come with the page. */
import { FinderGrid } from './grid';
import type { GridInfo, MapName, Unit } from './types';

export const DATA = '/data/crystals';

async function get(file: string): Promise<Response> {
  const r = await fetch(`${DATA}/${file}`);
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r;
}
const unzip = async (r: Response) => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

export async function loadGrid(info: GridInfo): Promise<FinderGrid> {
  const [planes, rock, units] = await Promise.all([
    get('finder.bin').then(unzip), get('grid.bin').then(unzip), get('units.json').then((r) => r.json() as Promise<Unit[]>),
  ]);
  return new FinderGrid(planes, rock, units, info);
}

export const loadOutlines = () => get('places.geojson').then((r) => r.json() as Promise<GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>>);
export const loadNames = () => get('names.json').then((r) => r.json() as Promise<MapName[]>);
