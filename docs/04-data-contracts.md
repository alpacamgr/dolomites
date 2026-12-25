# 04 - Data contracts between pipeline and app

Status: accepted 2026-09-06, extended for version 2 on 2026-12-24 (sections 2.1 to 2.7, 5.1 to 5.3, 6 and 7; "v2" marks what is new). Pipeline scripts write exactly these files; the app reads exactly these files. Change this document first, then both sides.

All paths are relative to `app/public/data/`. All JSON is UTF-8, no BOM. Coordinates are WGS84 lon/lat unless stated. Ages: `ma` = million years before present (float), `ka` = thousand years before present (integer).

Every dataset directory contains a `meta.json` with: `dataset_id` (matches `data/manifests/<id>.yaml`), `label` (observed | modeled | interpreted | illustrative), `source_ref` (bibliography key), `attribution` (display string), `license`, `generated` (ISO date), and `script` (path of the generating script).

## 1. Globe

### 1.1 Paleogeography textures — `globe/textures/`

Version 1. The version 2 globe draws `globe/motion/` (section 1.4) instead, and the published site leaves this folder out (`NOT_SERVED` in `app/astro.config.mjs`).

- `index.json`:
  ```json
  {
    "ages_ma": [0, 5, 10, "...", 300],
    "sizes": { "4k": [4096, 2048], "2k": [2048, 1024] },
    "format": "webp",
    "path_pattern": "globe/textures/{size}/{age}.webp",
    "modern": { "age_ma": 0, "dataset_id": "noaa-etopo2022-60s", "label": "observed" },
    "paleo": { "dataset_id": "scotese-paleodem-2018-v2", "label": "interpreted" },
    "palette": { "sea_level_m": 0, "stops": [[-8000, "#0b1d3a"], ["...", "..."]] }
  }
  ```
- `{size}/{age}.webp`: equirectangular, lon -180..180 left to right, lat 90..-90 top to bottom, hypsometric tint with hillshade multiplied in, no labels, no graticule, sRGB, quality 85. `age` is an integer in Ma with no padding (`0.webp`, `5.webp`, ...). The 0 Ma texture comes from ETOPO 2022; all others from the PaleoDEM, both rendered with the same palette and light direction so the crossfade to today is seamless.
- Optional `{size}/{age}-normal.webp`: tangent-space normal map derived from the same elevation, for lighting on the sphere.

### 1.2 Reconstructed geometry — `globe/plates/`

- `index.json`: `{ "ages_ma": [0, 1, 2, "...", 300], "path_pattern": "globe/plates/{age}.json", "model": "scotese_and_wright2018 (PALEOMAP frame)", "simplify_deg": 0.25 }`
- `{age}.json`: GeoJSON FeatureCollection, WGS84, polygons split at the antimeridian, coordinates rounded to 3 decimals. Feature `properties.kind` is one of:
  - `continent` (polygon; from the model's continental polygons), with `plate_id` (int) and `name` if the model has one;
  - `landmass` (polygon or multipolygon; the union of all `continent` polygons at that age, holes smaller than 0.5 deg^2 removed, simplified at 0.1 deg). Optional detail layer, off by default: the model's continental polygons mark continental crust, not shorelines, so they do not follow the painted coastline of the PaleoDEM texture (checked at 240, 100 and 20 Ma). The texture's sea-level colour step is the coastline the globe shows. Added 2026-09-12;
  - `coastline` (polygon or line; from the model's coastlines; absent in the PALEOMAP model);
  - `boundary` (line; from resolved topologies) with `type` in `subduction | ridge | transform | other` and, for subduction, `polarity` in `left | right | unknown`;
  - `dolomites` (point) with `lat`, `lon`, `paleolat`.
  Target size after simplification: under 200 kB per file.
- The app does not load these files and the published site leaves them out; they are the input of the next step. The app reads the boundaries of all ages from `globe/motion/boundaries.bin` (0.2 MB), packed by `data/scripts/plates/build_boundaries.py`, which describes the format.

### 1.3 Dolomites trajectory — `globe/dolomites-path.json`

`{ "reference_point": { "lat": 46.5, "lon": 11.8 }, "plate_id": 0, "model": "...", "samples": [ { "ma": 0, "lat": 46.5, "lon": 11.8 }, { "ma": 1, "lat": "...", "lon": "..." } ] }` for every integer Ma 0..300. `plate_id` is the plate that the reference point was assigned to at 0 Ma.

### 1.4 Movement between the maps (v2)

The PaleoDEM has a map every 5 Myr. Between two maps the app carries the ground of both to the age it shows, blends the ground itself (height, shading, distance to the coast) and colours the result once. At every exact 5 Myr age the picture equals the original map. The relief at a full 5 Myr is interpreted, at 0 Ma observed (ETOPO 2022); movement, heights and coasts in between are modeled. Written to `globe/motion/` by `data/scripts/plates/build_motion.py` and `build_boundaries.py`:

- `index.json`: `ages_ma`, `size`, the path patterns, `phi_eps`, `plate_ids`, `elevation_code`, and the content of `globe/alps/index.json`.
- `relief/{age}.avif`: four stacked grey planes of 2048 x 1024: elevation code (sea 0-116, coast 128, land 140-255), shading, and the coast fields towards the next younger and the next older map as their mean and their difference (older - younger + 128).
- `overview/{n}.avif`: the same planes side by side at 320 x 160, eight maps below one another. Drawn until the full map is there.
- `flow.bin`: gzip; where the ground of every map lies one map later, on a 2 degree grid (format in `app/src/lib/globe/flow.ts`). The field is smooth, so nothing tears or folds; the script stops if it does.
- `rotations.bin`: gzip Int16 quaternions, 150 plates at the 61 maps. The marker turns evenly between two maps, together with the ground.
- `boundaries.bin`: the boundaries of section 1.2, all ages in one file, with the movement of every point.
- `ice.webp`, `meta.json` (labels, attributions, caveats) and `check.json` (how well moved maps match their neighbours, ADR 0005).

**Coast field.** For ground at distance dA from the coast of map A and dB from that of map B, phiA = dA / max(60 km, dA + dB) and phiB likewise, positive on land. The coast at the share f of the way is where (1 - f) phiA + f phiB = 0: one line that moves from its place in A to its place in B. Within every area that changes between land and sea the times are spread so that about the same area changes in every step. Stored as 128 + 127 asinh(phi / eps) / asinh(1 / eps).

### 1.5 Sharper relief of today around the Alps (v2)

`globe/alps/{desktop,phone}-{n}.avif`, three pictures inside one another that refine the 0 Ma map of section 1.4 on the way down to the Dolomites: Europe (14 W-40 E, 30-62 N, ETOPO 2022), the Alps (3-21 E, 41.5-51.5 N, ETOPO 2022), the Dolomites (9.4-13.9 E, 45.2-47.8 N, Copernicus GLO-30 and GLO-90 at about 230 m; sea floor ETOPO 2022). Four stacked grey planes: elevation code, shading, unused, coast field towards the 5 Ma map. Label observed. Written by `data/scripts/plates/build_alps.py`; `index.json` holds the boxes, `meta.json` the attribution, which the app shows while the maps are on screen. Loaded from 100 Ma on, so that they are sharp before the globe and the terrain cross-fade, and kept while the globe rests behind the terrain; every picture fades in at its edge and where the coarser one would show its cells.

## 2. Terrain (Dolomites)

### 2.1 Elevation — served as `terrain/elevation/{z}/{x}/{y}.webp` + `terrain/elevation/tiles.json`

Served layout (ADR 0006, 2026-09-12): individual lossless WebP tiles under `terrain/elevation/`, described by a TileJSON 3.0 file `tiles.json` (`tiles: ["{base}/terrain/elevation/{z}/{x}/{y}.webp"]` with a path relative to the data base, plus `minzoom`, `maxzoom`, `bounds`, `attribution`, `encoding: "mapbox"`, `tileSize: 512`). Heights are written in the 0.1 m Terrain-RGB encoding. The PMTiles archive `data/processed/terrain/dolomites-terrain.pmtiles` is the pipeline intermediate the tiles are exported from and is not shipped.

Tile properties: 512 px tiles, EPSG:3857, Mapbox Terrain-RGB encoding (`height = -10000 + (R * 65536 + G * 256 + B) * 0.1`), zoom 6 to 12. Bounding box 9.0 E to 14.0 E, 45.0 N to 48.0 N (widened 2026-09-13, docs/ux/2026-09-13-terrain-ring.md). Two nested coverage areas:

- **Core** 10.3-12.7 E / 45.8-47.2 N: tiles at z6-12 (512 px tiles at z12 give 13 m per pixel at 46.5 N, the finest level the 10 m source supports without upsampling). Source priority: TINITALY 10 m inside Italy, Copernicus GLO-30 for voids and areas outside Italy.
- **Ring** 9.0-14.0 E / 45.0-48.0 N: tiles at z6-9 only (a 90 m source is honesty-capped at z9 by the 0.7 x source guideline). Source priority: TINITALY > GLO-30 > Copernicus GLO-90. GLO-90 fills the two outer strips (9-10 E and 13-14 E) that lie outside the GLO-30 raw tiles. z10-12 tiles are only emitted inside the core bbox; MapLibre falls back to the parent DEM tile for the missing z10-12 outside the core.

All three sources are recorded in `meta.json`; the archive also carries `core_bbox` (as [minLon, minLat, maxLon, maxLat]) and `ring_max_zoom` (9) for clients that want to know which z10-12 tiles to short-circuit. Metadata in the archive: `attribution`, `encoding: mapbox`, `minzoom`, `maxzoom`, `bounds`, `core_bbox`, `ring_max_zoom`, `source_datasets`, `seam_feather_m`.

**v2, rounding.** Heights are rounded to 0.8 m at z10 and twice as much for every zoom below it (z9 1.6 m, z8 3.2 m, z7 6.4 m, z6 12.8 m), 0.5 m at z11 and 0.1 m from z12 on. One step between two pixels is then a slope of 0.9 degrees at z6-10, less than at z11. The meta states it as `height_step_m`, by zoom.

**v2, detail window.** z10-12 inside 11.50-11.95 E / 46.45-46.68 N are rebuilt from the South Tyrol DTM 2.5 m. z13-14 exist only for 11.55-11.86 E / 46.47-46.63 N. TINITALY 10 m fills the Trentino side, feathered at the province border. `tiles.json` announces it:

```json
{ "minzoom": 6, "maxzoom": 14, "detail_min_zoom": 13, "detail_bbox": [11.55, 46.47, 11.86, 46.63] }
```

A client must not request tiles from `detail_min_zoom` on that do not touch `detail_bbox`, and shows the parent tile there. Without `detail_bbox` there is no detail window and `maxzoom` is 12. The story caps itself at z12, the crystal page at z14, or z13 on touch devices.

### 2.2 Geology — served as `terrain/geology/{z}/{x}/{y}.pbf` + `terrain/geology/tiles.json`

Served layout (ADR 0006): individual MVT tiles exported from `geology-dolomites.pmtiles` (pipeline intermediate in `data/processed/terrain/`), described by TileJSON `terrain/geology/tiles.json` with `vector_layers: [{ id: "units" }]`. Tiles are gzip-free raw MVT so any static host serves them without content-encoding configuration.

**v2, licence.** The provincial geology is treated as CC BY-SA (ADR 0008). The merged tiles are published under CC BY-SA 4.0: `meta.license` says so, the attribution names the Ufficio Geologia e prove materiali with a link to the licence and "(modified)", and no public text calls the layer CC0.

**v2, merged polygons.** Within one tile, polygons with identical attributes are one feature. Coverage and the set of units stay the same; clients must not count features.

Coverage finding 2026-09-12: the South Tyrol layer contains only the province's published CARG sheets (66,133 features, equal to the server's numberMatched). It covers Schlern/Sciliar, Sella, Rosengarten, Seiser Alm, Geisler/Odle, Drei Zinnen and Prati di Stuores, but not Latemar, Marmolada, Bletterbach, Bolzano, Brixen, or anything in Trentino or Belluno.

Vector PMTiles (MVT), layer `units`, zoom 8 to 13, merged from every open vector geological map whose licence permits redistribution of derived tiles. Each feature carries `source` (dataset id). Priority, where a lower source only fills area that no higher source covers (so no area has double polygons): 1 `bz-geology-carg` South Tyrol CARG (treated as CC BY-SA 3.0, 1:25,000 from 1:10,000 survey), 2 `pat-geology-carta-geologica` Trentino (CC BY 4.0, 1:10,000), 3 `veneto-litologia-250k` Veneto lithology (IODL 2.0, 1:250,000), 4 `swisstopo-geocover` swisstopo GeoCover (swisstopo OGD terms, 1:25,000; Swiss strip), 5 `ispra-geologia-100k-inspire` ISPRA Carta Geologica d'Italia 1:100,000 (CC BY 4.0; South Tyrol outside the CARG sheets, Lombardy and Friuli edges), 6 `geosphere-geologicunits-500k` GeoSphere Austria (CC BY 4.0, 1:500,000; Austria). The meta lists each source with `scale`, `scale_denominator` and a `scale_note` for maps coarser than 1:25,000, whose polygons must not be read as detailed mapping at z11-13.

Geometry (2026-09-12): all sources form one polygon coverage (boundaries noded together, each face given to the highest-priority polygon containing it), so neighbouring units share edges and no polygon is dropped. z13 is unsimplified; at z8-z12 units smaller than about one tile pixel are merged into the neighbour with the longest shared edge (the area stays covered and shows that neighbour's attributes) and the coverage is simplified topologically (`shapely.coverage_simplify`). Tiles are clipped with a 16/4096-unit buffer. `data/scripts/terrain/check_geology_tiles.py` samples random points on the served tiles and reports per zoom covered, dated, missing versus z13 and tile bytes; the meta embeds its before/after results under `verification.served_tiles_check`.

`terrain/geology-coverage.geojson`: one dissolved polygon per source (simplified 0.005 deg) with `source`, `attribution`, `license`, `scale`, `scale_denominator`, `label: interpreted`. The terrain view draws its outline so unmapped areas read as "no open vector geology" rather than as missing data.

`terrain/geology-gaps.geojson`: the terrain DEM bbox (bounds of `terrain/elevation/tiles.json`) minus the union of all source coverage, one Polygon feature per part (largest first) with `properties: { kind: "no_open_geology", area_km2, mean_width_m }`, where `mean_width_m` = 2 × area / perimeter in EPSG:25832 (rounded to 0.0001 km2 and 1 m). Thin parts are mostly seams along sheet and source borders; they are kept as gaps (neighbouring geology is not extended into them) so a viewer can style or filter them by `mean_width_m`. Slivers narrower than about 15-20 m (morphological opening, 0.0001 deg) and parts under about 800 m2 are omitted; simplified 0.0001 deg. The meta names the file under `coverage.gaps_file` and gives part counts and areas by width class under `coverage.gaps`.

Until the merged archive exists, `geology-suedtirol.pmtiles` stays in place with the same layer and properties. Properties: `unit_name`, `unit_code`, `age_min_ma` (younger bound) and `age_max_ma` (older bound), both in Ma, null unless the unit is dated; `age_label`, the source's own age text, present when `age_basis` is `source` or `withheld` and null otherwise; `age_basis`, one of `source` (dated with the age stated by the polygon's own map), `legend_join` (the map names formations without a usable age, dated by joining the formation names to another cited legend, envelope of their ages), `class_rule` (dated by a deposit-type rule with a cited basis, e.g. Veneto Quaternary deposit classes), `withheld` (the source states an age that this site does not use for colour) or `none` (the source gives no usable age: no age, water, ice, anthropic or unmappable ground); `age_withheld_reason`, only for `withheld` (else null), one of `metamorphic_event` (the stated age is a metamorphic, deformation or subduction event: ISPRA metamorphicProcess/faulting, GeoSphere subduction), `contradiction` (the source's attributes contradict each other: the per-unit ISPRA review by `data/scripts/terrain/review_ispra_100k_units.py`, swisstopo descriptions or legends that contradict the age fields), `young_bedrock` (ISPRA gives a Cenozoic or Quaternary age to volcanic, plutonic, dyke, metamorphic or lithified bedrock, e.g. the Bolzano porphyries as 'Cenozoic'), `unmappable_interval` (no ICS chart interval for the stated younger bound, e.g. 'Terziario (?)', 'frühes Paläozoikum', 'Unknown') or `open_range` (an age open on one side or spanning eons, e.g. 'pre-Permiano', Proterozoikum-Känozoikum); `lithology`; `color` (hex, official ICS colour of the younger interval of a dated unit; null for `withheld` and `none`); `source`. Numbers and colour of withheld units stay null. Ages are derived from the sources' stage names via the ICS chart and the mapping table `data/scripts/terrain/geology_age_mapping.json`, which lists the cited `authorities`, the evidence of every join and rule and the `age_basis_contract`; the maps themselves carry no numeric ages. The geology layer is labelled `interpreted` (docs/03): a geological map is drawn by researchers from field evidence, and its ages are derived by this project. Other provinces stay WMS overlays in v0.1, listed in `terrain/wms.json`.

### 2.3 Ice surface — `terrain/ice/`

Height of the modelled ice surface every 1,000 years, 119 to 0 ka, on a grid of 383 x 334 cells of about 1 km in Web Mercator (rows from north, 9-14° E, 45-48° N: the whole relief, so the ice has no edge of its own). Written by `data/scripts/quaternary/build_ice_surface.py`; label `modeled`. The files belong together and are rewritten together.

- `index.json`: `{ "run", "bounds": [minLon, minLat, maxLon, maxLat], "crs": "EPSG:3857", "size": [w, h], "native_resolution_m", "step_m": 6, "tolerance_m": 12, "base": "base.bin", "flow": { "file", "size": [w, h], "ages_ka": [...] }, "parts": [{ "file": "part-0.bin", "ages_ka": [119, "...", 110] }, "..."] }`. Ages run from old to young, without gaps.
- All `.bin` files: zlib. Unpacked, one byte per symbol; 255 means that the value is the next of the 16-bit little-endian numbers that follow the bytes. `zigzag` maps 0, -1, 1, -2 ... to 0, 1, 2, 3 ...
- `base.bin`: `w * h` symbols, zigzag of the difference to the cell above and then to the left. In `step_m`: the height at which the first ice of the cell appears.
- `part-<n>.bin`: `w * h` symbols per age. Per row, 0 = the cell has not changed since the age before in the same file; otherwise zigzag of (change minus the change of the cell to the left) plus 1. The sum of the changes is the height of the surface above `base` in `step_m`, 0 = no ice. The first age of a file counts from 0.
- `flow.bin`: velocity at the ice surface, every 5,000 years, 3 km cells: per age the plane of the east, then of the south component, -127..127, zigzag of the difference to the age before. The vector points along the flow; its length is `asinh(v / 10) / asinh(600) * 127` with v in metres per year.

What the height is: from 300 m of ice on, the ground of the model plus its thickness. Up to 80 m, the same volume of ice filled into the finer relief of this map within the cell, lowest places first; in between a mix of both. Without this every ravine would drown under ice that is a few metres thick in the model. `meta.json` compares the volume (`ice_volume_check_ka`). The ground is taken without the sinking under the ice (up to 162 m in the file). Every height lies within `tolerance_m` of this rule.

What the app draws (`app/src/lib/terrain/ice.ts`): a surface in space that meets the relief by depth. Between two snapshots the height, not the picture, is interpolated in a straight line, with the corner at a snapshot rounded over 250 years on both sides, where it can miss the snapshot by a sixteenth of the change of slope. Outside the ice the surface goes on below the ground, so that the edge travels; its path between two snapshots is interpolated, not modelled. 120 ka shows the first snapshot, 119 ka. **A peak that stands out of the ice does so because the map's relief is higher there than the ground of the model.** The model itself covers, for example, the Langkofel cell with 72 m at 24 ka. The stripes follow the modelled direction of flow and are strongest where the ice is fast; a single stripe is drawn noise, not a crevasse or moraine. The light on the surface exaggerates its slope.

### 2.4 Vector overlays — `terrain/`

- `glaciers-rgi7.geojson`: RGI 7.0 region 11 outlines clipped to the terrain bbox; `properties.name`, `area_km2`.
- `glaciers-lia.geojson`: Little Ice Age outlines (Reinthaler and Paul 2025) clipped; `properties.year_ref`.
- `glaciers/{z}/{x}/{y}.pbf` + `tiles.json`: both sets of outlines as vector tiles (layers `rgi` and `lia`, z7-11, no attributes), which the app draws instead of the two GeoJSON files; those are the input and are not published. Built by `data/scripts/terrain/build_glacier_tiles.py`. `tiles_present` lists the tiles that exist.
- `lgm-extent.geojson`: LGM ice extent polygon(s) clipped to the Alps; source in `meta.json`.
- `faults.geojson`: DISS 3.3.1 sources clipped; `properties.name`, `type`.
- `localities.geojson`: hand-curated points from `content/localities.yaml` (GSSPs, geosites, viewpoints); `properties.id`, `kind`, `name`, `source_ref`. Built by `data/scripts/content/build_localities.py`; entries without `source_url` and `verified` are skipped. Metadata in `localities.meta.json`.

### 2.5 Rock groups for the highlights (v2)

`SceneState.highlight` paints units by code, never by age. This list is the source of truth: `data/scripts/terrain/build_rock_groups.py` reads it and cuts the polygons out of the geology tiles into `terrain/rock-groups/` (layers `reefs` and `volcanics`), which the app draws. Run it again after a change here. Computed 2026-12-24 from the z11 tiles, 11.3-12.3 E, 46.25-46.75 N; not yet reviewed by a geologist.

```
reefs:                          (--reef at .88)
  bz-geology-carg:              SCI, SCIa, CTR, CAT, CATa, CAT1, TRR, TRRa
  pat-geology-carta-geologica:  SCI, SCII, SCIIa, SCIS, SCISa, SCIb, CTR
  veneto-litologia-250k:        "20"   (mixed class, also holds younger Cassian dolomite: draw at .45, note in the key)
  ispra-geologia-100k-inspire:  GU_667, GU_668, GU_680, GU_1179
volcanics:                      (--crystal at .72)
  bz-geology-carg:              VAB, VABa, VABc, VABd
  pat-geology-carta-geologica:  IMFb, IMFc, IMFd, IMFe, IMFf, IMFg
  veneto-litologia-250k:        "22 b"
  ispra-geologia-100k-inspire:  GU_671
```

Key text for the reefs: "Reef rock of the Middle Triassic, interpreted". The upper part of the Sella is younger and stays dark.

### 2.6 Peak names — `terrain/peaks.geojson` (v2)

Built from `content/peaks.yaml` (top level `peaks:`, a list of entries with `id`, names, coordinates, `source_url` and `verified`). One Point feature per summit, properties:

| Property | Content |
|---|---|
| `id` | from the list below |
| `name_de`, `name_it` | names in full, abbreviations of the official list written out; both always filled |
| `name_lld` | Ladin name, only for summits in and around Val Gardena; otherwise null |
| `ele_m` | integer, or null when the official height and the highest 2.5 m cell within 60 m differ by more than 15 m |
| `rank` | 1 = most important; the smaller rank wins when names collide |
| `town`, `name_en` | only on `bolzano`, the one town, which the cards about the ice name: no height, and its own name on English pages |

Four of a beat's names are shown, three on a phone, the first ones that fit. On a wide screen a name that would touch the age or the timeline stays hidden, on an upright phone one that would stand under a card. A name is there or not, never half dissolved: `terrain/labels.ts` looks along the line of sight itself and hides a summit behind a ridge. MapLibre's own test, which draws the whole relief a second time, is switched off in the story and stays on the crystal page.

Label text: the name in the page language (English pages use the German name). Only the first name of the beat, the peak the card is about, has its height on a second line. The Ladin name (`name_lld`) and the height of every peak stand in the card of a pressed rock near the summit ("Langkofel / Sas Lonch, 3181 m").

Ids that scenes may use. WP-E delivers all of them or reports the ones it cannot verify; engines ignore unknown ids:

`schlern`, `santnerspitze`, `rosengarten`, `vajolettuerme`, `latemar`, `marmolada`, `langkofel`, `plattkofel`, `grohmannspitze`, `fuenffingerspitze`, `zahnkofel`, `piz-boe`, `pisciadu`, `sassongher`, `grosse-cirspitze`, `puezspitze`, `piz-duleda`, `col-dala-pieres`, `sass-rigais`, `furchetta`, `seceda`, `peitlerkofel`, `tullen`, `raschoetz`, `puflatsch`, `monte-parei`, `bolzano`

The letters come from `/fonts/source-serif-4-600.woff2`, a Latin-1 subset: it has ë, ä, ö, ü, ß, à, è, ì, ò, ù, but not ć, ń, š or ž.

### 2.7 Aerial photo — `terrain/ortho/{z}/{x}/{y}.webp` (v2)

Aerial photo 2023 of the Province of Bolzano, z12-14 in the detail window of section 2.1, 512 px WebP, transparent outside South Tyrol. `tiles.json` as in section 2.1 with `bounds`. Label `observed`, licence CC BY 4.0, "(modified)". Loaded only when the reader switches it on. The package may be dropped: a client treats a missing `tiles.json` as "no photo" and hides the button.

## 3. Curves — `curves/`

Each file: `{ "dataset_id": "...", "label": "modeled", "x": "ma" | "ka", "unit": "degC", "series": [ { "name": "gmst_p50", "values": [[x, y], ...] }, ... ] }` sorted by x descending (oldest first). Every file also carries `source_ref`, `attribution` (meeting the source licence, with "(modified: ...)" where values are derived), `license` and `license_url`.

- `phanda-gmst.json` (Judd et al. 2024; p05, p50, p95), `phanda-co2.json`
- `cenogrid-d18o.json` (Westerhold et al. 2020, benthic d18O, decimated to 10 kyr)
- `spratt-lisiecki-sealevel.json` (800 ka to 0)
- `alps2017-uplift.json`: a single number and grid cell for the Dolomites reference point, with uncertainty

## 4. Time axis — `ics-chart.json`

`{ "version": "ICS 2026/06", "source_ref": "ics-2026", "intervals": [ { "name": "Ladinian", "type": "age", "parent": "Middle Triassic", "start_ma": 241.464, "end_ma": 237.0, "color": "#B3A3C4" }, ... ] }` for eons, eras, periods, epochs, ages from 300 Ma to 0. Colors are the official ICS colors. Boundary ages copied from the chart itself.

## 5. Content — built from `content/` at build time

### 5.1 Chapters

`content/timeline/*.yaml` (schema in `app/src/lib/content/schema.ts`; files that start with `_` are not chapters; the `scene` block is below) is read by Astro at build time; no runtime YAML parsing. Scene block:

```yaml
scene:
  view: globe | terrain
  time:
    unit: ma | ka
    start: 300        # time at chapter entry
    end: 250          # time at chapter exit; it runs with the scroll, see Time in 5.2
  camera:
    globe:   { lat: 20, lon: 15, distance: 2.6 }                      # distance in Earth radii
    terrain: { lon: 11.8, lat: 46.5, zoom: 10, pitch: 60, bearing: 20 }
  layers:
    - { id: "scotese-paleodem-2018-v2", label: interpreted, source_ref: "scotese-2018" }
    - { id: "earthbyte-muller2019", label: modeled, source_ref: "muller-2019", style: "boundaries" }
```

**v2:** `scene.look: day | dusk` sets the terrain light of the chapter. `scene.lead` is the least way to its title from the last card of the chapter before, in screens (see `lead` in 5.2). `scene.title_card: false` runs on from the chapter before without a title. `scene.labels` are names on the title's picture, as in a beat. `scene.emphasis` is deprecated; beats use `highlight`.

Optional `emphasis` (added 2026-09-12): `emphasis: { age_start_ma: 247.0, age_end_ma: 237.0 }` (older bound first). The terrain view emphasises geological units whose mapped age range (`age_min_ma`..`age_max_ma`) lies entirely within the interval and dims the rest; the geology key names it "Rocks mapped as <interval>". Containment, not overlap, is deliberate: units with very wide envelopes (for example "Paleozoico (?) - Mesozoico (?)", 66-538.8 Ma) overlap almost any interval and would otherwise be painted as rocks of that age. Engines without age-coloured data ignore it.

`source_ref` on a layer (in `scene.layers` and `map_state.layers`) is a bibliography key or, for a layer merged from several sources, a list of keys (added 2026-09-12; a plain string stays valid). The legend shows the single short cite, or "n sources" linking to the Sources section with every short cite in its tooltip and accessible name; the Sources section lists every key.

### 5.2 Beats (v2)

A chapter is a title card and a few beats. A beat is one claim, at least one source and one change on the map. The state is in the YAML, the text in the three narrative files.

```yaml
scene:
  view: terrain
  time: { unit: ka, start: 120, end: 0 }
  look: day
  camera: { terrain: { lon: 11.45, lat: 46.45, zoom: 8.9, pitch: 55, bearing: 20 } }
  layers: [ ... ]
  beats:
    - id: ice-at-24-ka                 # lower-case words with hyphens, unique in the chapter
      camera: { lon: 11.35, lat: 46.5, zoom: 10, pitch: 60, bearing: 20 }   # flat; globe: { lat, lon, distance }
      camera_phone: { ... }            # optional; without it terrain zoom is 0.7 lower, on screens with less free room lower still
                                       # terrain cameras may add `elevation` (m): the middle of the view, for views of the sea
      look: dusk                       # day | dusk
      highlight: null                  # reefs | volcanics | null
      labels: [schlern, langkofel]     # peak ids of section 2.6, most important first, at most 8; phones show 4
      layers: [ ... ]                  # replaces the whole list
      time: 24                         # anchor, in scene.time.unit
      lead: 2.8                        # least way from the card before, in screens: room for a scene in between
      subject_age_ma: [13, 7]          # the past interval the card is about where the map shows today; without it the chapter's
      sources: [seguinot-2018]         # bibliography keys, at least one
      swimmer: { act: sea, at: 0.3 }   # a close scene, below
      action: crystals                 # crystals | time-machine
```

Only `id` and `sources` are required. **A field that is left out keeps what the previous beat showed**; the first beat starts from the chapter's scene, with no highlight and no names. `highlight: null` and `labels: []` switch off again. A new `camera` without `camera_phone` also ends the previous beat's phone camera. `time`, `subject_age_ma`, `lead`, `sources`, `action`, `opening`, `hollow` and `swimmer` are never carried over.

**The ending** (last chapter) uses two more fields. `opening: true` gives a beat the opening's camera, exactly: the path passes through it while the light goes from dusk over the last glow to night. `hollow: { width_cm, pitch, bearing, grow }` puts a beat inside a bubble in the lava below the last `camera` (`app/src/lib/hollow`): `width_cm` is the width of the free part of the picture, `grow` (0 to 1) how far the crystals have grown when the card is read. The first such beat has the way down before it (`--plunge` in `global.css`). Its layer is `lava-hollow`, label `illustrative`: the rock on the way down, hollow, size, light and places are invented, the shapes of the crystals and their order follow `himmelbauer-1910`.

**Under water and at the find.** `swimmer: { act, at }` puts a beat in a scene of `app/src/lib/swimmer`: `act` is `dying`, `sea` or `find`, `at` (0 to 1) how far it has come when the card is read. Neighbouring beats of one act are one scene, and the scroll runs through it. `track.ts` says where it covers the picture (`JOINS`, `FIND`); meanwhile the beat's `camera` is the picture behind it as it closes. The camera of `find` is `findCamera` in `lib/swimmer/findWay.ts`: the map follows it, so that both have the same scale where both are seen. Only one close scene, this or the hollow, is on the graphics card (`lib/story/closeSlot.ts`). Layers: `swimmer-scene`, label `illustrative`.

**Time.** A beat with `time` is an anchor: the clock reads about that time when its card is at the reading position. Time never stands still in a chapter with a clock. Neighbouring chapters of one unit share one clock, a smooth curve through their anchors (`app/src/lib/story/track.ts`), and the page gives more scroll to a gap in which more time passes (`--ma` and `--ka` in `global.css`, pixels per million and per thousand years). Where the cards of a screen size stand too close for an even speed, their times give way by a few steps, so a text must hold for a few million years around its anchor (a few thousand in the ice ages). Give two beats different times. `tools/qa/film-check.mjs` fails when the fastest turn of the wheel passes more than three times as much time as the slowest.

`scene.time.tail` shares out the scroll between the last beat of a chapter and its end, where an even clock would tell the wrong story. In the ice ages nearly all the ice of the model melts between 17 and 14 ka and nothing is left to melt after it, so `tail: [{ time: 14, scroll: 32 }, { time: 11, scroll: 7 }, { time: 0, scroll: 12 }]` gives these 3,000 years as much scroll as 32,000 years get elsewhere, and the last 14,000 as much as 19,000. The colours, layers and names of the last beat, and what the edge line says, stay until the last stretch, and the age numeral counts on to the end over the title of the next chapter. `film-check.mjs` measures the evenness of this chapter up to the beat before the tail, and after it that the melting keeps its scroll and the clock changes its pace gently.

**One age at a time.** The numeral never grows after the oldest age. The globe's clock ends at 40 Ma over the light point (`LANDFALL` in `app/src/lib/story/sea.ts`). Its map has land there and a small sea beside it: on the way down water comes over the land from the light point on (`flood` in `track.ts` and `globe/shaders.ts`; drawn, the source note says so), the terrain takes over when the screen is all water, and the numeral runs on from 40 to the 35 of the next title. A title without a clock reads the older bound of its chapter, its cards their `subject_age_ma`.

**Text.** In `content/narrative/<lang>/<file>.md`, matched by the front matter `chapter`:

```markdown
---
chapter: ice-ages
---

<!-- beat:ice-at-24-ka -->
In the model, about 2,150 m of ice lay above Bolzano 24,000 years ago [@seguinot-2018].
```

Citations keep the form `[@key]` or `[@a; @b]`. In a beat the printed number is the position of the key in the beat's `sources`.

**Facts.** What the Source control shows. Each entry of the chapter's `facts` names its beat with `beat: <id>`, and its `source_ref` must be one of that beat's `sources`. New optional fields: `label` (honesty label), `method` (how a value computed by this project was obtained), and `value` may be `{ en, de, it }` where it contains words. `value` holds the exact number with unit and uncertainty.

**Checks.** They fail `astro build`; the dev server prints them. For every chapter with beats: beat ids equal and in the same order in the YAML and all three languages; no text before the first beat; no empty beat; at most 45 words in English, 55 in German and Italian (citations do not count); every source in the bibliography; every cited key in the beat's `sources`; cameras match the view; anchors in order and inside `scene.time`; every fact has a beat, text in three languages and is not pending. `strict: true` in `content/timeline/_checks.yaml` adds: no pending fact in any chapter, at most 1,900 English words in all beats together, every peak id in `content/peaks.yaml`.

**About the data.** The former first chapter is `content/narrative/<lang>/about-data.md` with `chapter: about-data`, without beats and without a timeline file. Pages read it with `loadNarrative('about-data', locale)`.

### 5.3 Interface strings (v2)

| File | Prefix in the app | Owner |
|---|---|---|
| defaults in `app/src/lib/content/ui-strings.ts` | none (`nav.*`, `sheet.*`, `label.*`) | frozen |
| `content/ui/{lang}.json` | none; wins over the defaults | WP-D |
| `content/ui/stage/{lang}.json` | `stage.` | WP-A |
| `content/ui/crystals/{lang}.json` | `crystals.` | WP-F |

The JSON may be nested; keys become dot paths, so `{ "key": { "open": "Key" } }` in `stage/en.json` is `stage.key.open`. Do not write the prefix in the file. A key that is missing or empty in one of the three languages fails the build. The only exception is `ics_names`: the English names come from the chart itself.

## 6. Component API — `app/src/lib/scene-api.ts`

Both engines implement `SceneEngine` from that file. The story controller only talks to that interface.

**v2.** All additions are optional members, so callers test for them (`engine.onPick?.(...)`).

| Member | Engine | Meaning |
|---|---|---|
| `SceneState.look`, `highlight`, `labels`, `ageMap` | terrain | light, painted rock group (section 2.5), peak ids (section 2.6), full age map with its key |
| `SceneState.padding` | both | pixels covered at each edge; the camera centres in the rest |
| `onPick` | terrain | the rock under a press, or null when the pick is cleared |
| `onContext` | both | WebGL context `lost`; globe only: base data `failed` to load; `restored` after either |
| `GlobeCamera.pitch`, `bearing` | globe | as in MapLibre, around the point in the middle; both engines look through the same field of view (36.87 degrees), so the same camera gives the same picture |
| `GlobeCamera.padding`, `TerrainCamera.padding` | both | like `SceneState.padding`, for a caller that moves it with the camera |
| `TerrainCamera.elevation`, `.aloft` | terrain | height of the middle of the view in m instead of the ground, and how far it counts (0 to 1, for the way between the two kinds of camera) |
| `setLayerProgress` | terrain | strength of a light or layer, set by the caller (below) |
| `setSea` | terrain | the drawn-in sea and the height of the relief, on every frame if need be (below) |

**One motion clock.** The caller (the story shell, or the crystal page) runs the only loop that eases scroll into time and camera. On every frame in which something changes it calls `setTime` and `setCamera(camera)` with the values for that frame. Engines draw them as they are: no easing, no flight started by `setState`. `GlobeCamera.distance` is drawn as it is; the story fits the whole Earth into the free part of the screen itself. Between globe and terrain the story flies one camera and cross-fades the two pictures (`engineManager.ts`). Two things stay in the engine: the short fades of look, layers, highlight and names, which can turn round at any moment, and `setCamera(camera, durationMs)` for a single flight, for example on the crystal page.

A caller that wants a layer to follow the scroll itself calls `setLayerProgress(id, 0..1)` on the terrain engine, on every frame if need be, for a dataset id, a highlight, `look`, `space` (1 = the light and colours of the globe, for the cross-fade) or `evening` (dusk goes on: 0.5 = the last glow, 1 = night). The globe has `night`: how much of it the dark of space hides, all but the point of light. The story does so for all of them; `null` gives the layer back to the engine's own fade.

**Heavy work waits.** The globe and the terrain are made once and stay. Every shader is compiled before the title begins its slow turn (`rehearsal()` in `engineManager.ts`), also those of tiled layers that come later. The next close scene is made in a pause of the reader; who never pauses gets it when the film, at the pace of the last seconds, is `MAKE_MS` away from it (`keepClose()` in `controller.ts`). If it is still late the map waits where it is sharp. Nothing is made during the first swipe of the page (`busy`). While one covers the picture the map behind it changes once per card. The line "Loading" is only for a reader who has stopped, after two seconds. A jump shows the still picture of its place at once.

**What the edge line says inside a close scene** can follow the act: `actWords` in `app/src/lib/story/key.ts`. At the find it is "drawn after the real bones" over bare stone and "invented scene, real find" while the water is back.

**The drawn sea** (`app/src/lib/terrain/sea.ts`; when it comes and goes: `app/src/lib/story/sea.ts`) is an illustration on today's relief and carries that label in the key. `setSea({ level, relief })`: `level` is the height of the shore in metres on today's mountains, at -80 and below there is no water; `relief` scales all heights (1 = today) and takes the shore with it. The reef sea stands at 2,480 m. That is a choice, not a measurement: there the high plain of the Schlern (2,350 to 2,560 m) lies up to about 130 m under water with only its top out, Rosengarten, Latemar and Marmolada are islands, and the middle of the Seiser Alm (1,860 m) lies some 620 m deep. The later shore stands at 2,600 m, the height of the shore rocks on Monte Parei. The pace of the rise follows the scroll; no source gives heights over time. Names are hidden while the relief is lowered. Like the ice, the layer uses parts of MapLibre that are public but undocumented: check it after an update.

`RockPick` copies the tile attributes of section 2.2: `ageBasis` is `age_basis`; both ages are null for `withheld` and `none`. The interval is always shown as an interval, never as one year.

Engine options are engine-specific. Agreed between WP-B and WP-F: `createTerrainEngine({ maxTileZoom })` (12 in the story, 14 on the crystal page, 13 there on touch devices) and `getMap()` on the terrain engine for the crystal layers.

## 7. Crystals of Val Gardena — `crystals/` (v2)

Written by `data/scripts/crystals/`, read by `/[lang]/crystals/`. Decisions and label: ADR 0010, and ADR 0007 where 0010 does not replace it. **7.1 to 7.5 are the first map (one score), 7.6 to 7.12 are the finder, 7.13 are the names and the overview photo.** The page shows the finder only. From the first set it still reads `units.json`, `zones.geojson`, `minerals.json`, `photos/`, the grid position in `meta.json` and the `unit` plane of `grid.bin`. No page reads the other planes of `grid.bin` any more; `build_finder.py` still needs them. `classes.geojson` and `finds.json` are no longer written. Every file in this folder is CC BY-SA 4.0 (ADR 0008), except the photos, which keep their own licence. Area: E 697000-716000, N 5151500-5166000, EPSG:25832.

### 7.1 Score

```
score    = host x (0.4 + 0.6 x exposure)
class    = 0 "no known reason" below 0.20 | 1 "possible" from 0.20 | 2 "favourable" from 0.45
host     = bedrock: value of the unit (VABa 1.0, VABc 0.7, VABd 0.4, fo 0.4, all others 0)
           loose ground: 0.6 x mean host value of the ground uphill
exposure = the larger of (slope - 15) / 20, clamped to 0..1, and 1 within one cell of a stream with more than 10 ha of catchment
```

Outside mapped geology there is no score: "not assessed". Slope and uphill share are rounded to their stored steps **before** scoring, so the browser can repeat the sum exactly.

### 7.2 Files

| File | Content |
|---|---|
| `meta.json` | the standard fields plus those below |
| `grid.bin` | gzip bytes (read with `DecompressionStream`; the file has no content encoding of its own). Four Uint8 planes of `cols x rows`, row 0 at the north, in the order of `meta.grid.planes` |
| `units.json` | `[{ i, code, name_de, name_it, name_en, host, strength, quote_de, quote_it, loose }]`; `strength` is `strong | inferred | weak | none`; quotes are literal from the map or null |
| `zones.geojson` | `properties: { zone: "park" | "seiser-alm" | "trentino", name_de, name_it }`, simplified to 10 m |
| `minerals.json` | `[{ id, name: { en, de, it }, formula, photo, photo_credit: { author, license, url }, note: { en, de, it } }]`; `photo` and `photo_credit` are null without a local open photo |
| `photos/*.webp` | `<name>-480.webp`, the largest size on hand without upscaling; `photo` in `minerals.json` is `<name>` |

`meta.json`:

```json
{
  "dataset_id": "crystal-favourability-v1", "label": "interpreted", "license": "CC BY-SA 4.0",
  "source_ref": "...", "attribution": "...", "generated": "YYYY-MM-DD", "script": "data/scripts/crystals/...",
  "recipe": { "host": { "VABa": 1.0, "VABc": 0.7, "VABd": 0.4, "fo": 0.4 }, "loose_factor": 0.6,
              "base": 0.4, "exposure_weight": 0.6, "slope_deg": [15, 35], "stream_ha": 10, "cuts": [0.2, 0.45] },
  "grid": { "cols": 950, "rows": 725, "cell_m": 20, "epsg": 25832, "origin": [697000, 5166000],
            "planes": ["unit", "slope", "upslope", "flags"],
            "lonlat_to_colrow": { "lon0": 0, "lat0": 0, "col": [0, 0, 0, 0, 0, 0], "row": [0, 0, 0, 0, 0, 0] },
            "fit_error_m": 0 },
  "areas_km2": { "mapped": 0, "favourable": 0, "possible": 0, "not_assessed": 0 },
  "site_check": [ { "id": "...", "score": 0, "class": 0, "favourable_within_100m": true } ],
  "rules_checked": "2026-12-24"
}
```

(The zeros stand for numbers the script writes.)

- `grid.origin`: easting of the west edge, northing of the north edge.
- `lonlat_to_colrow`: with x = lon - `lon0` and y = lat - `lat0`, col = c0 + c1 x + c2 y + c3 x² + c4 xy + c5 y², the same for row. (0, 0) is the north-west corner of the first cell; the cell is `floor(col)`, `floor(row)`. The largest error `fit_error_m` stays under 2 m.

### 7.3 Planes

| Plane | Value |
|---|---|
| `unit` | `i` in `units.json`; 0 = no mapped unit |
| `slope` | degrees, rounded to 2-degree steps |
| `upslope` | 0-200 = mean host value uphill x 200 |
| `flags` | bits 0-1 class; bit 2 within one cell of a stream; bit 3 loose ground; bit 4 mapped; bits 5-7 zone |

Zone: 0 South Tyrol elsewhere, 1 nature park, 2 Seiser Alm plan, 3 Trentino, 4 Veneto. A park wins over the plan where they overlap. Monuments are not a zone here; `finder.bin` has them in its `law` plane.

### 7.4 How a find may be shown

The finds are in `documented.json` (7.9).

| `display` | Which | Coordinates |
|---|---|---|
| `ring` | the four official monuments 033_P13 to 033_P16 | from the register, `radius_m: 100`, called "our estimate" because the register gives no accuracy |
| `area` | frommer-lahn 500 m, pufler-loch 500 m, dialer-agate 700 m, jenderbach 1,000 m | the museum's own point, soft circle |
| `text` | every other local record | `lat`, `lon` and `radius_m` are null; no gazetteer point is shipped |

### 7.5 Checks

Before rounding the script must give: mapped 263.8 km2, favourable 13.5 (5.1 %), possible 9.3 (3.5 %), not assessed 11.7; 033_P13 = 1.00, 033_P16 = 0.40, 033_P14 and 033_P15 = 0 at the exact point; 3 of 4 sites with favourable ground within 100 m. After rounding, which is what is published: favourable 13.4 km2, possible 9.4 km2, the four sites unchanged. One edge case: 113 cells of loose ground (0.045 km2, 0.017 % of the mapped area) are fully exposed and have a mean host value of 0.75 uphill. Their score is 0.6 x 0.75 = 0.45, exactly the limit, but the computer holds the product as 0.44999999999999996, so they are "possible" although the place card shows 0.45. Script and browser agree, and the difference is far below the accuracy of the map. A test recomputes the class of every cell from the planes and `meta.recipe` and compares it with the stored bits.

### 7.6 The finder: two ingredients, never merged silently

```
rock score = host level x (0.3 + 0.7 x see)                      on bedrock
             0.8 x share x (0.3 + 0.7 x see)                     on loose ground that blocks or a stream can reach
see        = the larger of  bare share / 0.5, at most 1          aerial photo 2023
                            0.5 x (steep share / 0.5, at most 1) relief 2.5 m, steeper than 45 degrees
share      = host level of the rock that shows uphill, averaged over all rock that shows uphill
class      = 2 "good" from 0.45 | 1 "possible" from 0.20 | 0

rock mark  = 3 from 5 ha good ground in the place | 2 from 1 ha | 1 less, or only possible ground
finds mark = 3 a site that a register or museum names | 2 named in a report | 1 old or vague | 0 none on record
rank       = rock mark + finds mark; same sum: more good ground first
```

There is one score per kind of crystal. Host levels with their evidence are in `finder.json`, `kinds[].host`. Finds never enter the rock score. Where only the 10 m relief exists (part of Trentino), `see` = 0.5 x (slope - 25) / 20, clamped to 0..0.5.

**Show both marks, always.** Do not show the sum alone, do not turn it into a percentage. Texts come from the files; only the interface words around them live in `content/ui/`.

| File | Bytes | Load | Content |
|---|---|---|---|
| `finder.json` | 29 kB | first view | rules, kinds, texts, rankings, results of the checks |
| `places.geojson` | 89 kB | first view | the named places, best first |
| `documented.json` | 34 kB | first view or on tap | the documented finds |
| `finder.bin` | 364 kB | with the map | six planes, 20 m cells |

Attribution for all four: `finder.json`, `attribution`.

### 7.7 `finder.json`

```json
{
  "dataset_id": "crystal-finder-v2", "label": "interpreted", "source_ref": "crystal-finder-v2", "license": "CC BY-SA 4.0",
  "attribution": "...", "generated": "2026-12-24", "script": "...", "rules_checked": "2026-12-24",
  "recipe": { "base": 0.3, "see_weight": 0.7, "cuts": [0.2, 0.45], "rock_marks_ha": [5, 1], "host": { "zeolite": { "VABa": 1.0, "VABc": 0.7, "VABd": 0.4 } } },
  "grid": { "cols": 950, "rows": 725, "cell_m": 20, "planes": ["kinds", "reasons", "bare", "origin", "law", "more"],
            "laws": ["permit", "park", "seiser-alm", "trentino", "veneto", "monument", "biotope"],
            "reason_bits": ["bare", "step", "gully", "blocks", "stream", "photo_blind", "coarse", "over_30_deg"],
            "corners": [[11.57303, 46.618619], [11.820897, 46.612771], "south-east", "south-west"] },
  "kinds": [ { "id": "zeolite", "name": { "en": "Zeolites and apophyllite", "de": "...", "it": "..." }, "minerals": ["analcime", "apophyllite"],
               "look": { "en": ["Round holes in dark, crumbly lava, ...", "Analcime: milky balls ..."], "de": [], "it": [] }, "look_source": "...",
               "host": { "VABa": [ { "level": 1.0, "source": "Geological map CARG, text of unit VABa: ..." } ] },
               "answer": null, "words": null, "reasons": {}, "elsewhere": [] } ],
  "levels": { "rock": { "3": { "en": "Much good ground" } }, "finds": { "3": { "en": "Known crystal site" } } },
  "rule": { "en": "We add two marks from 0 to 3: ..." },
  "reasons": { "step": { "en": "The relief shows steep rock steps, about {ha} ha. ..." } },
  "law": { "park": { "en": "Nature park: look only, no collecting." }, "single": {}, "danger": {} },
  "ranking": { "all": ["strent-bula"], "zeolite": [], "geode": [], "reef": [], "cipit": [], "pyrite": [], "outside": ["piz-sella"] },
  "totals": { "good_km2": { "zeolite": 4.03 }, "possible_km2": {}, "volcanic_good_protected_share": 0.881, "volcanic_good_outside_ha": 43.0 },
  "photo_check": { "called_bare": 30, "called_bare_right": 20, "called_covered": 30, "called_covered_right": 30, "en": "..." },
  "check": { "sentence": { "en": "..." }, "hits": 10, "total": 17,
             "finds": [ { "find": "frommer-lahn", "group": "frommer", "radius_m": 500, "good_share": 0.177, "against": "alm", "random_median": 0.002, "beats": 0.98, "hit": true } ] }
}
```

- Kinds: `zeolite`, `geode`, `reef`, `cipit`, `pyrite`. No others: the sources support no more.
- `pyrite` is weaker than the rest: two old reports in the valley, three more around the Schlern, no map text. Its host level is 0.4, so its ground is "possible" and never "good". Places that are here for pyrite alone stand at the end of `ranking.all`, whatever their marks.
- Four fields are filled for `pyrite` only. `answer`: what a visitor who wants golden cubes must hear first, the first sentence stands out; `answer_source` says where it comes from. `words`: more words for the search. `reasons`: sentences that replace the general ones of the same code where this kind is the `best` of a place. `elsewhere`: recorded cubes outside the map, nearest first: `[{ id, year, name, found, allowed, km, source, source_ref, source_url, tours? }]`. `km` is the straight line from Ortisei to the named place, rounded. No coordinates: the sources give no find spot. Always show `allowed`.
- `reasons` holds the sentences; `{pct}` and `{ha}` are filled from the place's own reason. The rock reasons carry `share` (0 to 1), which no sentence uses.
- `law`: one sentence per rule of `grid.laws`, the strictest first, plus `single` (the one loose piece) and `danger`. `danger` belongs beside every place, in full.
- `ranking.outside`: places with at least 1 ha of good ground outside all protected areas in South Tyrol, ranked on that ground alone. A place of `places.yaml` with `cells: rock` (7.8) counts with its rock. "Outside" still means: a personal permit is needed.
- `totals.volcanic_*`: good ground for zeolites or geodes, South Tyrol only.
- `grid.corners`: north-west, north-east, south-east, south-west, for an image source. A picture stretched to them is off by 12 m at most.
- `beats`: share of 2,000 random spots near paths that have less good ground around them. A hit is 0.75 or more.

### 7.8 `places.geojson`

One feature per place, sorted by rank. The geometry is a Polygon or MultiPolygon, drawn around the good ground and smoothed. One exception, `cells: rock` in `places.yaml`, today only `ciampinoi`: the report names the rock, but almost nothing of it shows, so the outline holds all mapped rock of the kind near the name, also under grass. Such a place has rock mark 0.

```json
{ "type": "Feature", "id": 7, "geometry": { "type": "MultiPolygon", "coordinates": [] }, "properties": {
  "rank": 7, "id": "tubla",
  "names": { "lad": "Tubla", "de": "Tubla, über dem Cislesbach", "it": "Tubla, sopra il Rio Cisles", "en": "Tubla, above the Cisles stream" },
  "point": [11.74217, 46.56672], "size_ha": 23.6, "good_ha": 6.3, "best": "zeolite",
  "kinds": { "zeolite": { "rock": 3, "finds": 2, "sum": 5, "good_ha": 6.3, "possible_ha": 6.4 }, "geode": { "rock": 3, "finds": 2, "sum": 5, "good_ha": 6.3, "possible_ha": 6.4 } },
  "reasons": [ { "code": "VABa", "share": 1.0 }, { "code": "step", "ha": 6 }, { "code": "shadow", "pct": 26 } ],
  "finds": ["cisles-almonds"],
  "height_m": [1620, 1890], "facing": ["S", "W"], "slope_deg": 45, "over_30_deg": 1.0, "bare_pct": 0, "photo_pct": 74,
  "landmark": { "lad": "Plan da Tieja", "de": "Plan da Tieja", "it": "Plan da Tieja", "metres": 1050, "side": "NE" },
  "trails": { "codes": ["26"], "metres": 0 }, "streams": [ { "de": "Cisles bach", "it": "Rio Cisles" } ],
  "law": { "shares": { "permit": 1.0 }, "main": "permit" },
  "outside": { "zeolite": { "rock": 3, "finds": 2, "sum": 5, "good_ha": 6.3 } } } }
```

- `names.lad` is null where we found no official Ladin name. Say nothing then; do not translate.
- `point` is the middle of the good ground, for a label. It is **not a find spot** and must not be shown as coordinates.
- `kinds` is sorted best first. `size_ha` is the outline, `good_ha` the good ground of the best kind inside it.
- `height_m`, `facing`, `slope_deg`, `bare_pct`, `photo_pct` and `law` describe the good ground (or the possible ground where there is almost no good one). `facing`: up to two of N, NE, E ... `bare_pct` is the share of bare ground where the photo can tell, null where it can tell nowhere; `photo_pct` is how much of the ground that is.
- `landmark`: nearest official name that is not the place itself. The place lies `metres` to the `side` of it. The register abbreviates some names.
- `trails`: numbers of marked trails at or nearest to the good ground; `metres` 0 = a trail touches it; codes empty = none within 1 km in our data (South Tyrol only). Not a route.
- `law.shares`: share of the good ground per rule. Show every rule that occurs, the strictest first (the order of `law` in `finder.json`). `main` is the largest one.
- Reasons `nofind` ("no recorded find") and `findonly` ("the rock shows little here") must always be shown when present.

### 7.9 `documented.json`

```json
{ "id": "frommer-lahn", "names": { "de": "Frommer Lahn", "it": "conoide di Frommer", "lad": "Fram" }, "minerals": ["analcime", "apophyllite"], "kinds": ["zeolite"],
  "grade": "site", "year": 1966, "places": ["frommer"], "display": "area", "lat": 46.53413, "lon": 11.5955, "radius_m": 500,
  "source": "Museum Gherdëina", "source_ref": "museum-gherdeina", "source_url": "https://...", "statement": { "en": "In 1966 a piece 66 cm wide was found here ...", "de": "...", "it": "..." } }
```

- `display` as in 7.4: `ring` 100 m, `area` the museum's soft circle, `text` no point (lat, lon and radius are null).
- `grade`: `site` 3, `named` 2, `area` 1. `year` is the year of the find, or of the report, or null.
- `places` can be empty: the record is real, but we cannot say on which ground it lies, or the map has no ground there. List these separately.
- A finder's name never appears, also when the source gives one.

### 7.10 `finder.bin`

gzip, six Uint8 planes of `cols x rows` in the order of `grid.planes`, row 0 at the north, same cells as `grid.bin`. `lonlat_to_colrow` is in `meta.json`.

| Plane | Value |
|---|---|
| `kinds` | two bits per kind, in the order of `kinds`, for the first four: class 0, 1 or 2. Example: byte 6 = zeolite 2, geode 1 |
| `reasons` | bits of `grid.reason_bits`. `photo_blind` = shadow or no photo; `coarse` = only the 10 m relief |
| `bare` | bare ground in per cent; 0 where `photo_blind` |
| `origin` | on loose ground: `i` in `units.json` of the rock uphill that the blocks come from; 0 elsewhere |
| `law` | index in `grid.laws`, the strictest rule wins. `monument` is any natural monument: bogs, springs and cliffs too. Crystal sites are only the four `ring` finds of `documented.json` |
| `more` | bits 0-1: class of the fifth kind, pyrite. Bit 2: the cell lies inside the outline of a place on the list |

`reasons` and `origin` describe the first four kinds; where only pyrite is known they describe pyrite.

The page colours, for one kind, all of its ground, and for "Any" only ground of listed places (`more` bit 2). So a rock face without a name on the list never looks like a tip.

```js
const bytes = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
const n = cols * rows, cell = row * cols + col;
const zeolite = bytes[cell] & 3, geode = (bytes[cell] >> 2) & 3, blocks = (bytes[n + cell] >> 3) & 1, law = laws[bytes[4 * n + cell]], pyrite = bytes[5 * n + cell] & 3;
```

### 7.11 Limits to say on the page

- Places in shadow (north slopes, morning light in the west) are judged by the relief alone. `photo_pct` says how much.
- The photo ends at the province border; east of the Passo Duron the Trentino side has only the 10 m relief.
- The ground checks and the result of hiding one area at a time are in `photo_check` and `check`. Show both sentences.

### 7.12 Checks

`check_finder.py` compares the four files with each other (ranking, sums, laws, links, planes, size) and prints every place as text: `check_finder.py de`. `check_words.py` reads the new files too. `build_finder.py` stops when a name is not in the official registers or when the list of misses in the check no longer matches its sentence. `check_browser.mjs` draws the places with the page's own `grid.ts` and compares their areas with `places.geojson`, and checks that "Any" colours no other ground; `check_page.mjs` opens the page.

### 7.13 `names.json` and `photo-overview.webp`

`names.json`, written by `build_names.py`: `[{ kind: "town" | "hamlet" | ..., lad, de, it, at: [lon, lat] }]`. Official names of the province (CC0 1.0) for the search field and the town labels, abbreviations written out; a language the register does not give is null. The page works without this file, the search then finds only places of the list.

`photo-overview.webp`, written by `build_photo_overview.py`: the zoom 12 tiles of the aerial photo of 2023 joined to one picture of 1536 px, about 18 m per pixel, for views from further out. CC BY 4.0, Autonomous Province of Bolzano, modified.
