/**
 * The page's own code reads the grid as the pipeline wrote it. In every outline of places.geojson the browser must count the
 * same good and possible ground per kind, and the same rules, as the pipeline did. The protected sites must answer "monument".
 * Runs app/src/lib/crystals/grid.ts and spot.ts in Node 24:  node data/scripts/crystals/check_browser.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FinderGrid } from '../../../app/src/lib/crystals/grid.ts';
import { describe } from '../../../app/src/lib/crystals/spot.ts';

const dir = new URL('../../../app/public/data/crystals/', import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const unzip = (f) => new Uint8Array(gunzipSync(readFileSync(new URL(f, dir))));
const finder = json('finder.json'), features = json('places.geojson').features, finds = json('documented.json');
const info = {
  ...finder.grid, kinds: finder.kinds.map((k) => k.id), reasons: finder.grid.reason_bits,
  lonlat_to_colrow: json('meta.json').grid.lonlat_to_colrow,
};
const grid = new FinderGrid(unzip('finder.bin'), unzip('grid.bin'), json('units.json'), info);

const outlines = new Map(features.map(({ properties: p, geometry: g }) => [p.id, (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat()]));
const places = features.map((f) => f.properties);
const HA = info.cell_m ** 2 / 1e4;
let worst = 0;
for (const p of places) {
  // every cell whose middle lies in the outline: a net of points finer than the cells finds them all
  const cells = new Set();
  const own = new Map([[p.id, outlines.get(p.id)]]);
  const flat = outlines.get(p.id).flat();
  const [w, e] = [Math.min(...flat.map((q) => q[0])), Math.max(...flat.map((q) => q[0]))];
  const [s, n] = [Math.min(...flat.map((q) => q[1])), Math.max(...flat.map((q) => q[1]))];
  const hits = new Map();
  for (let lon = w; lon <= e; lon += 8 / 76500) for (let lat = s; lat <= n; lat += 8 / 111300) {
    const spot = describe(grid, [p], own, [lon, lat]);
    if (!spot) continue; // the outline touches the edge of the area
    const i = grid.indexAt([lon, lat]);
    const h = hits.get(i) ?? [0, 0];
    h[spot.near.metres === 0 ? 0 : 1]++;
    hits.set(i, h);
  }
  for (const [i, [inside, outside]] of hits) if (inside > outside) cells.add(i);
  for (const [kind, marks] of Object.entries(p.kinds)) {
    const count = (level) => [...cells].filter((i) => grid.cell(i).kinds[kind] === level).length * HA;
    const off = Math.abs(count(2) - marks.good_ha);
    worst = Math.max(worst, off);
    assert.ok(off <= Math.max(0.3, 0.04 * marks.good_ha), `${p.id} ${kind}: ${count(2).toFixed(1)} ha good in the browser, ${marks.good_ha} in the file`);
  }
  const good = [...cells].map((i) => grid.cell(i)).filter((c) => c.kinds[p.best] === 2);
  const share = good.filter((c) => c.law === p.law.main).length / good.length;
  if (good.length > 50) assert.ok(Math.abs(share - p.law.shares[p.law.main]) < 0.08, `${p.id}: ${p.law.main} ${share.toFixed(2)} in the browser, ${p.law.shares[p.law.main]} in the file`);
}
for (const f of finds.filter((x) => x.display === 'ring')) {
  const c = grid.cell(grid.indexAt([f.lon, f.lat]));
  assert.equal(c.law, 'monument', f.id);
  assert.ok(c.unit, f.id);
}
assert.equal(grid.indexAt([11.0, 46.5]), null, 'a point far outside must have no answer');
assert.equal(finds.filter((f) => f.display === 'text' && (f.lat !== null || f.lon !== null)).length, 0, 'a text record ships a point');
console.log(`${places.length} places: good ground and rules counted in the browser agree with the files, largest difference ${worst.toFixed(2)} ha`);
