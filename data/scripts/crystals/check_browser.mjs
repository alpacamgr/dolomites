/**
 * The browser's class equals the stored class in every cell, and the four monuments answer as the pipeline says.
 * Runs the page's own code (app/src/lib/crystals/score.ts) in Node 24:  node data/scripts/crystals/check_browser.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CrystalGrid, metresBetween } from '../../../app/src/lib/crystals/score.ts';

const dir = new URL('../../../app/public/data/crystals/', import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const meta = json('meta.json'), units = json('units.json'), finds = json('finds.json');
const grid = new CrystalGrid(new Uint8Array(gunzipSync(readFileSync(new URL('grid.bin', dir)))), units, meta);

const count = [0, 0, 0, 0];
let wrong = 0;
for (let i = 0; i < grid.cols * grid.rows; i++) {
  const c = grid.cell(i);
  count[c.class ?? 3]++;
  if ((c.class ?? 0) !== c.stored || (c.class === null) !== (c.unit === null) || (c.unit && c.unit.loose !== c.loose)) wrong++;
}
assert.equal(wrong, 0, `${wrong} cells differ`);
const km2 = (n) => Math.round(n * 0.0004 * 10) / 10;
assert.deepEqual(
  { mapped: km2(count[0] + count[1] + count[2]), favourable: km2(count[2]), possible: km2(count[1]), not_assessed: km2(count[3]) },
  meta.areas_km2,
);

for (const s of meta.site_check) {
  const f = finds.find((x) => x.id === s.id);
  const i = grid.indexAt([f.lon, f.lat]);
  const c = grid.cell(i);
  assert.equal(c.class, s.class, s.id);
  assert.equal(Math.round(c.score * 100) / 100, s.score, s.id);
  assert.equal(grid.nearest(i, 100, (j) => grid.storedClass(j) === 2) !== null, s.favourable_within_100m, s.id);
  assert.ok(c.zone === 'park' || c.zone === 'seiser-alm', `${s.id} must be in a protected zone, is ${c.zone}`);
  console.log(s.register_code, 'score', c.score.toFixed(2), 'class', c.class, 'zone', c.zone, 'unit', c.unit?.code, 'slope', c.slope);
}

// lngLat undoes indexAt to better than a metre, also in the corners
for (const [c, r] of [[0.5, 0.5], [949.5, 0.5], [0.5, 724.5], [949.5, 724.5], [475.5, 362.5]]) {
  assert.equal(grid.indexAt(grid.lngLat(c, r)), Math.floor(r) * grid.cols + Math.floor(c));
}
assert.ok(Math.abs(metresBetween(grid.lngLat(100, 100), grid.lngLat(101, 100)) - 20) < 0.1);
assert.equal(finds.filter((f) => f.display === 'text' && (f.lat !== null || f.lon !== null)).length, 0, 'a text record ships a point');
console.log(`${grid.cols * grid.rows} cells: the browser's class equals the stored class in every one`);
