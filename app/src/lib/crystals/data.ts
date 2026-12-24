/** Loads the crystal files. Finds and minerals come with the page; the grid follows once the map is on its way. */
import { CrystalGrid } from './score';
import type { CrystalMeta, Unit } from './types';

export const DATA = '/data/crystals';

async function get(file: string): Promise<Response> {
  const r = await fetch(`${DATA}/${file}`);
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r;
}

export async function loadGrid(): Promise<CrystalGrid> {
  const [meta, units, bin] = await Promise.all([
    get('meta.json').then((r) => r.json() as Promise<CrystalMeta>),
    get('units.json').then((r) => r.json() as Promise<Unit[]>),
    get('grid.bin'),
  ]);
  const plain = new Response(bin.body!.pipeThrough(new DecompressionStream('gzip')));
  return new CrystalGrid(new Uint8Array(await plain.arrayBuffer()), units, meta);
}
