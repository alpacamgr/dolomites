/** The files the browser loads itself. Places, finds and texts come with the page. */
import { fetchData } from '../fetch-data';
import { FinderGrid } from './grid';
import type { GridInfo, MapName, Unit } from './types';

export const DATA = '/data/crystals';

const get = <T>(file: string, read: (r: Response) => Promise<T>) => fetchData(`${DATA}/${file}`, read);
const json = <T>(r: Response) => r.json() as Promise<T>;
const unzip = async (r: Response) => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

export async function loadGrid(info: GridInfo): Promise<FinderGrid> {
  const [planes, rock, units] = await Promise.all([
    get('finder.bin', unzip), get('grid.bin', unzip), get('units.json', json<Unit[]>),
  ]);
  return new FinderGrid(planes, rock, units, info);
}

export const loadOutlines = () => get('places.geojson', json<GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>>);
export const loadNames = () => get('names.json', json<MapName[]>);
