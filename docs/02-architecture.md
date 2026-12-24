# 02 - Architecture proposal

Status: accepted for v0.1 (2026-09-06). The rendering and site stack is fixed in [decisions/0004-rendering-and-site-stack.md](decisions/0004-rendering-and-site-stack.md) with registry-verified versions; the file formats between pipeline and app are fixed in [04-data-contracts.md](04-data-contracts.md). Scope note: the globe chapters cover the whole Earth (the plate models and PaleoDEM are global); the terrain chapters cover the Dolomites.

Version 2 (2026-12-24, [ADR 0009](decisions/0009-beats-and-full-bleed-stage.md)) replaces the split layout with a full-bleed stage and beats, and adds a second page, `/[lang]/crystals/`. The plan is [ux/2026-12-v2-brief.md](ux/2026-12-v2-brief.md); how the shared parts are used is in [ux/2026-12-v2-foundations.md](ux/2026-12-v2-foundations.md).

## Principles

1. **Static site, no backend.** All data is precomputed into files a browser can fetch directly. This keeps hosting cheap and the site archivable.
2. **Scenes are data, not code.** Each chapter in `content/timeline/*.yaml` declares which layers are visible, at what time, with which camera. The app is a player for that description.
3. **Every layer carries its honesty label and source id** in the scene description, and the legend renders both. A layer without a label cannot be declared.
4. **Coarse data stays coarse.** The plate chapters run on a globe or regional view; the Dolomites chapters run on high-resolution terrain. The app never zooms a 10 km-cell paleogeography raster to street level.
5. **Multilingual from the first commit.** German, Italian, English routes; content keyed by chapter id.

## Two views, one scroll

```
+-------------------------------------------------------------+
|  Stage (sticky, fills the screen)                            |
|  +-----------+   A) Globe: plate chapters, coarse            |
|  | beat card |   B) Terrain: Dolomites chapters, fine        |
|  +-----------+                                               |
|  cards scroll over the stage                    key (sheet)  |
|  time rail: bottom on desktop, top on phones                 |
+-------------------------------------------------------------+
```

**Globe / regional view (A)** shows reconstructed continent outlines, plate boundaries, and, as a labeled interpretive background, Scotese PaleoDEM paleogeography at 5 Myr steps. A marker tracks the future Dolomites. Chapters: Permian to Paleogene.

**Terrain view (B)** shows present-day terrain (TINITALY 10 m or the Bolzano 2.5 m DTM where licensed) with switchable overlays: geological units, faults, glacier outlines, the Seguinot ice surface, GSSP and geosite markers, restored sketch maps. Chapters: Triassic detail, Alpine uplift, glaciation, today.

The scroll position drives a single `time` value. A beat can anchor it to a time, and two beats with the same time hold it (docs/04 section 5.2).

**Crystal page** (`/[lang]/crystals/`): the terrain engine alone, no globe, no page scroll. It is a finder: 26 named places, ranked by this project from rock and documented finds, each with its reasons, sources and rules; any other spot can be pressed or searched (ADR 0010, docs/04 section 7).

## Data pipeline (Python, in `data/scripts/`)

| Input (manifest id) | Tool | Output in `data/processed/` | Label |
|---|---|---|---|
| Scotese and Wright 2018 PALEOMAP plate model (rotations, polygons, topologies; see ADR 0005) | gplately / pygplates | GeoJSON per time step (1 Myr, 300-0 Ma): continent polygons, plate boundaries, position of a Dolomites reference point, paleolatitude | modeled |
| Scotese PaleoDEM 0.1 deg NetCDF (5 Myr steps) | xarray, rasterio | One PNG or COG per time slice, regional extent, no upsampling | interpreted |
| TINITALY 10 m, Copernicus GLO-30 | rasterio, Pillow, pmtiles, export_tiles.py | Terrain-RGB tiles: PMTiles intermediate, shipped as lossless WebP `{z}/{x}/{y}` + TileJSON | observed |
| South Tyrol CARG geology (treated as CC BY-SA, ADR 0008), Trentino PAT geology (CC BY 4.0), Veneto lithology 1:250,000 (IODL 2.0) | shapely, mapbox-vector-tile, pmtiles, export_tiles.py | Merged vector tiles of geological units with ICS ages and colours, shipped as raw MVT `{z}/{x}/{y}` + TileJSON, plus a coverage outline | observed |
| Seguinot 2018 continuous NetCDF (1 km, 1 kyr snapshots) | xarray | Ice-thickness PNG frames clipped to the Alps bbox, 120-0 ka; a JSON index | modeled |
| RGI 7.0, Reinthaler & Paul 2025 LIA outlines, GLACIMONTIS LGM extent | ogr2ogr | GeoJSON | observed / interpreted |
| PhanDA, CENOGRID, Spratt & Lisiecki, Sanchez 2018 velocities | pandas | Small JSON curves for the side rail | modeled / observed |
| ICS chart | manual | `content/ics-chart.json` with stage boundaries and colors | reference |

Every output file name embeds the manifest id, and every script writes the checksum back into the manifest.

## Rendering stack (decided, see ADR 0004)

- **Map engines:** three.js for the whole-Earth globe (ADR 0004) and MapLibre GL JS for the Dolomites terrain, with raster-dem terrain, hillshade and colour relief.
- **Time-varying rasters** (paleogeography slices): two textures or image sources crossfaded per time step. The crossfade is presentation only and is documented as such in the legend. The ice is not a picture but a surface: its height is interpolated between the snapshots (docs/04 section 2.3).
- **Scroll control:** IntersectionObserver-based steps (Scrollama or equivalent) mapping chapter progress to `time`.
- **Site framework:** Astro static output with built-in i18n routing; the map is one island component.
- **Hosting:** everything static as Cloudflare Workers static assets, deployed by Workers Builds from github.com/alpacamgr/dolomites (ADR 0006, amended). Map tiles are exported from PMTiles build intermediates into individual `{z}/{x}/{y}` files with TileJSON descriptors: terrain as lossless WebP with heights rounded by zoom level (docs/04 section 2.1), geology as raw MVT compressed at the edge. No object storage, no Worker script.

Alternatives considered: CesiumJS gives true 3D and time-dynamic layers out of the box but is heavier and pushes toward Cesium Ion terms; three.js gives full control at the cost of building terrain streaming ourselves. Either can replace the map engine without changing the data pipeline or content schema, which is the point of principle 2.

## Content schema

Chapters, beats and interface strings: docs/04 section 5. The build rejects a layer without a label, a beat without a source or with a missing language, and an interface string that lacks a translation.

## Decisions made since the proposal

1. Globe engine: three.js (ADR 0004); globe geometry and textures in the PALEOMAP frame (ADR 0005).
2. CARG vector data: no downloadable vector databases exist for the Dolomites sheets outside South Tyrol; Trentino and Veneto open maps are used instead (docs/04 section 2.2).
3. Terrain and data hosting: static tiles as Cloudflare Workers static assets (ADR 0006).
4. Ladin appears in peak names only; there is no Ladin interface (version 2 brief).
5. The crystal page ranks named places from rock and finds, interpreted, without percentages (ADR 0007, ADR 0010); provincial geology is treated as CC BY-SA (ADR 0008); beats and full-bleed stage (ADR 0009).
