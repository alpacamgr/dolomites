/**
 * The page's own code reads the grid as the pipeline wrote it. In every outline of places.geojson the browser must count the
 * same good and possible ground per kind, and the same rules, as the pipeline did. The protected sites must answer "monument".
 * The picture for "any" must colour the ground of the listed places and nothing else.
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
const coloured = new Set();
for (const p of places) {
  // every cell whose middle lies in the outline: a net of points finer than the cells finds them all
  const cells = new Set();
  const own = new Map([[p.id, outlines.get(p.id)]]);
  const flat = outlines.get(p.id).flat();
  const [w, e] = [Math.min(...flat.map((q) => q[0])), Math.max(...flat.map((q) => q[0]))];
  const [s, n] = [Math.min(...flat.map((q) => q[1])), Math.max(...flat.map((q) => q[1]))];
  const hits = new Map();
  for (let lon = w; lon <= e; lon += 8 / 76500) for (let lat = s; lat <= n; lat += 8 / 111300) {
    const spot = describe(grid, { places: [p], finds }, own, [lon, lat]);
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
    if (kind === 'pyrite') assert.ok(Math.abs(count(1) - marks.possible_ha) <= Math.max(0.3, 0.04 * marks.possible_ha), `${p.id}: ${count(1).toFixed(1)} ha possible in the browser, ${marks.possible_ha} in the file`);
    for (const i of cells) if (grid.cell(i).kinds[kind]) coloured.add(i);
  }
  const good = [...cells].map((i) => grid.cell(i)).filter((c) => c.kinds[p.best] === 2);
  const share = good.filter((c) => c.law === p.law.main).length / good.length;
  if (good.length > 50) assert.ok(Math.abs(share - p.law.shares[p.law.main]) < 0.08, `${p.id}: ${p.law.main} ${share.toFixed(2)} in the browser, ${p.law.shares[p.law.main]} in the file`);
}
for (const f of finds.filter((x) => x.display === 'ring')) {
  const c = grid.cell(grid.indexAt([f.lon, f.lat]));
  assert.equal(c.law, 'monument', f.id);
  assert.ok(c.unit, f.id);
  assert.equal(describe(grid, { places, finds }, outlines, [f.lon, f.lat]).site?.id, f.id);
}
globalThis.ImageData = class { constructor(w, h) { this.data = new Uint8ClampedArray(4 * w * h); } };
const drawn = (kind) => { const d = grid.draw(kind, false).data; return new Set(Array.from({ length: d.length / 4 }, (_, i) => i).filter((i) => d[4 * i + 3])); };
const any = drawn('all');
const langkofel = grid.indexAt([11.7361, 46.5256]);
for (const k of info.kinds) {
  const own = drawn(k).size, total = finder.totals.good_km2[k] + finder.totals.possible_km2[k];
  assert.ok(Math.abs(own * HA / 100 - total) < 0.02, `${k}: ${own * HA / 100} km2 drawn, ${total} in the file`);
}
assert.ok(drawn('reef').size > 2 * any.size / 3 && !any.has(langkofel), 'the overview colours ground that no place on the list owns');
const lost = [...coloured].filter((i) => !any.has(i)).length;
assert.ok(lost < 0.03 * coloured.size, `${lost} of ${coloured.size} cells of places have no colour in the overview`);
assert.equal(grid.indexAt([11.0, 46.5]), null, 'a point far outside must have no answer');
assert.equal(finds.filter((f) => f.display === 'text' && (f.lat !== null || f.lon !== null)).length, 0, 'a text record ships a point');
console.log(`${places.length} places: good ground and rules counted in the browser agree with the files, largest difference ${worst.toFixed(2)} ha`);
