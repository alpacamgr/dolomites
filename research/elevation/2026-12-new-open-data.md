# New open data for Val Gardena and the Dolomites

Research date: 2026-12-24. Test window: Val Gardena, 11.55-11.95 E, 46.45-46.68 N.

Refutation pass 2026-12-24 (second reader): corrections are marked **[rechecked]**, **[corrected]** or **[not confirmed]**. Details in section 11.

Tags: `[verified 2026-12-24]` = request run or page opened in this pass. `[from search, not opened]` = seen only in search results.
Samples: `C:/Users/Supm3n/AppData/Local/Temp/claude/s/485322450243/scratchpad/open-data/` (called `S/` below, 159 MB, temporary folder: copy anything worth keeping).

## 0. Read first: a licence conflict that affects the live site

The South Tyrol geology polygons already shipped are registered as CC0 (`data/manifests/bz-geology-carg.yaml`, "portal-wide CC0"). The province publishes two different answers `[verified 2026-12-24]`:

| Layer | Geocatalogue record (per layer) | Open data portal licence flag |
|---|---|---|
| GeologicalMap:GeologicalUnits-Detailed (in use) | **CC BY-SA 3.0** | cc-zero on the CARG OGC service entry |
| Other GeologicalMap layers, landslides, rock glaciers | **CC BY-SA 3.0** | cc-zero |
| Orthophotos 2020 and 2023 | **CC BY 4.0** | cc-zero, but the entry's own description says CC BY 4.0 |
| DTM / DSM 2.5 m, DTM 0.5 m | CC0 1.0 | cc-zero |
| Names, trails, ropeways, lakes, rivers, UNESCO, parks, natural monuments, quarries | CC0 1.0 | not checked one by one |

- Record in use: https://geonetwork1.civis.bz.it/geonetwork/srv/api/records/p_bz:GeologicalMap:GeologicalUnits-Detailed
- The orthophoto entries show that the portal's CC0 flag can be wrong (description and flag contradict each other). For geology, the portal descriptions I read do not mention BY-SA, so which one is right is **not settled**.
- Safe course: treat geology as CC BY-SA 3.0 (credit the Ufficio Geologia e prove materiali, link the licence, offer the derived geology tiles under BY-SA), and ask the province for a written answer. This is a reading of the metadata, not legal advice.
- It matters more now: a crystal likelihood map built from these polygons and faults may itself be an adaptation under BY-SA.

Per-layer licence check that works: `https://geonetwork1.civis.bz.it/geonetwork/srv/api/records/p_bz:<Workspace>:<Layer>/formatters/xml` with `Accept: application/xml`.

## 1. Terrain

### 1.1 South Tyrol DTM and DSM 2.5 m - USE (biggest visible gain)

- WCS 2.0.1: `https://geoservices9.civis.bz.it/geoserver/ows`; coverages `p_bz-Elevation__DigitalTerrainModel-2.5m`, `p_bz-Elevation__DigitalElevationModel-2.5m`. EPSG:25832, Float32, nodata -9999. `[verified 2026-12-24]`
- Request that worked (5 x 5 km, 16.8 MB, 6-38 s):
  `?service=WCS&version=2.0.1&request=GetCoverage&coverageId=p_bz-Elevation__DigitalTerrainModel-2.5m&SUBSET=E(708000,713000)&SUBSET=N(5153000,5158000)&format=image/tiff` (`&SCALEFACTOR=0.1` gives an overview).
- One of four first downloads arrived truncated with HTTP 200. Check the byte count and retry.
- Licence CC0 1.0. Courtesy credit: "Provincia autonoma di Bolzano - Alto Adige, DTM 2.5 m".
- Seen: `S/bz-elev/compare-tinitaly10_vs_dtm2.5.png`. Today's 10 m source turns Sassolungo into soft lumps; at 2.5 m the towers, gullies, scree cones and boulders are there. Differences to TINITALY in that window: median +0.8 m, RMSE 15 m.
- Gap: data stop at the province border, 20.5 % of the test window (south of Sella and Sassolungo). Fill with 1.2, feather the seam.
- Zoom: the project's 0.7 x source rule allows z14 (3.3 m/px), not z15.
- Size: 90 tiles at z13 + 323 at z14. Measured lossless WebP: 175-197 KB per tile at 0.1 m height steps, 276-322 KB at 1/256 m. About 80 MB with 0.1 m steps. Site has 5,499 files now; the Workers limit is 20,000.
- Survey years and accuracy: not found (the old technical page now redirects to a home page). The portal's date 2006-06-30 is a release date.

### 1.2 Trentino LiDAR 0.5 m - USE for the southern gap

- Tile index, WFS: `https://siat.provincia.tn.it/geoserver/stem/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=stem:inqlid2014_dtm_asc&outputFormat=application/json&srsName=EPSG:25832&bbox=708000,5147000,716000,5153000,urn:ogc:def:crs:EPSG::25832` (250 tiles of 500 x 500 m). `[verified 2026-12-24]`
- Download: POST `{"files":["<location from the index>"]}` to `https://siat.provincia.tn.it/stem/services/merge`, poll `services/file/info?id=..&token=..`, then GET `services/file?id=..&token=..`. One tile came back: 1000 x 1000 cells, 0.5 m, ESRI ASCII, 2.2 MB zipped.
- Filling the southern part of the test window needs several hundred tiles (rough estimate 1-2 GB): fetch politely, resample to 2.5 m.
- Hillshade WMS: `https://siat.provincia.tn.it/geoserver/stem/wms`, layers `dtm_315_wg`, `dtm_135_wg`, `dsm_315_wg`. Sample `S/tn/tn-dtm315.png`, excellent.
- Licence CC BY 4.0, read from the province's record for the LiDAR 2014/2018 tile index. **[not confirmed]** The refutation pass could not reopen that record (the INSPIRE geoportal host did not resolve). What it did confirm: the Trentino open-data portal lists the older LiDAR 2006-2008 as CC BY 4.0 (dati.trentino.it API), and the province's LiDAR news page states no licence. Treat 2014/2018 as CC BY 4.0 only after the record is read again. Credit "Provincia autonoma di Trento, LiDAR PAT 2014/2018, CC BY 4.0".

### 1.3 Others

- South Tyrol DTM 0.5 m - SKIP for mountains: 97.9 % empty around Sassolungo (settled areas only). CC0.
- Veneto LiDAR 1-2 m, 5 m DTM - MAYBE, for Marmolada and Cortina. `[from search, not opened]`; no request tested.

## 2. Imagery

### 2.1 South Tyrol orthophoto 2023, 20 cm - USE

- WMS `https://geoservices.buergernetz.bz.it/mapproxy/ows`, layer `p_bz-Orthoimagery:Aerial-2023-RGB` (also 2020, near-infrared, and 1982-85 onwards), EPSG:25832 and EPSG:3857. `[verified 2026-12-24]`
- Worked: `?service=WMS&version=1.1.1&request=GetMap&layers=p_bz-Orthoimagery:Aerial-2023-RGB&styles=&srs=EPSG:25832&bbox=708800,5155200,710300,5156200&width=1200&height=800&format=image/jpeg`
- Seen: `S/bz-ortho/2023-RGB-val.jpg` (whole valley), `2023-RGB-detail.jpg` (bedding, scree fans and paths on Sassolungo). Cloud-free and evenly coloured, with real shadows on north faces. White outside the province.
- Licence CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Credit "Orthophoto 2023: Provincia autonoma di Bolzano - Alto Adige, CC BY 4.0 (modified)".
- Size: about 67-84 KB per 512 px WebP tile. z13-14: 413 files, about 31 MB. Adding z15 (1.65 m/px): 1,184 more files, about 80 MB.
- The server allows cross-origin use, but bake our own tiles: faster, and it does not lean on their server.
- 2015 Trentino orthophoto exists for the south (`stem:qu_ortofoto_2015`); image not tested.

### 2.2 Sentinel-2, one cloud-free day: 19 September 2025 - USE

- STAC: `https://earth-search.aws.element84.com/v1/search`, collection `sentinel-2-c1-l2a`; public COGs, no login. `[verified 2026-12-24]`
- All 12 MGRS tiles over the core area (10.3-12.7 E, 45.8-47.2 N) come from one pass with 0.00-0.05 % cloud. No patchwork mosaic needed. Runner-up: 2023-09-10 (0.7 % mean over the six main tiles).
- A sliver of the north-west corner is outside the swath (0.4 % of the core). For the ring 9-14 E, 45-48 N this pass covers 74.8 %, so the ring needs a second date.
- Seen: `S/s2/core-2025-09-19.jpg`, `S/s2/val-gardena-bands-toned.jpg`.
- Do **not** use the ready-made TCI file: it burns the pale dolomite to white. Build from B04/B03/B02 (reflectance = DN x 0.0001 - 0.1) with a soft curve; script `S/_scripts/s2bands.py` clipped only 0.2 % of pixels and kept the rock texture. Forests still need lifting.
- Sun 43.5 degrees high, azimuth 162: real shadows are baked in, so soften the live hillshade over it.
- Licence: free reproduction, distribution and adaptation. Notice "Contains modified Copernicus Sentinel data 2025". https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice
- Size: core z6-12 = 958 tiles x about 45 KB = about 43 MB WebP.

### 2.3 EOX Sentinel-2 cloudless - SKIP

Licence text inside the WMTS capabilities (`https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml`) `[verified 2026-12-24]`: **2016 and 2017 are CC BY 4.0; 2018 to 2025 are CC BY-NC-SA 4.0.** The older note in `dem-and-geological-map-sources.md` (2016-2020 "typically CC BY") is wrong. Our own mosaic is newer and unrestricted. No EOX image was inspected.

### 2.4 ESA WorldCover 2021, 10 m - MAYBE

`https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N45E009_Map.tif`, EPSG:4326 `[verified 2026-12-24]`. Test window: 48.8 % trees, 39.2 % grass, 6.7 % bare. CC BY 4.0, credit "(c) ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium". Use: "how much rock can you actually see here" in the crystal model.

### 2.5 Then and now: 1858, 1982-85, 2023 - USE (delight)

Same WMS as 2.1: `p_bz-Cadastre-Historical:Cadastre1858-Map` (CC BY 4.0), `p_bz-Orthoimagery:Aerial-1982-1985-BW` (CC0). `[verified 2026-12-24]` Sample `S/hist/then-now.jpg` near Santa Cristina: hand-coloured Habsburg cadastre, black-and-white air photo, today. A bare landslide scar in the 1980s is partly overgrown in 2023. A three-way slider would need only a few small images.

## 3. Geology and hazards (South Tyrol)

WFS `https://geoservices1.civis.bz.it/geoserver/ows`. Pattern that worked for all layers:
`?service=WFS&version=2.0.0&request=GetFeature&typeNames=p_bz-<Layer>&outputFormat=application/json&srsName=EPSG:4326&bbox=46.45,11.55,46.68,11.95,urn:ogc:def:crs:EPSG::4326` (latitude first). Samples in `S/bz-wfs/`. `[verified 2026-12-24]` Licence of this group: see section 0 (treat as CC BY-SA 3.0).

| Layer | In the window | Verdict |
|---|---|---|
| GeologicalMap:StratigraphicAndTectonicBoundaries-Detailed | 26,517 line pieces; 3,129 are faults, thrusts, Triassic palaeo-faults or volcano-tectonic collapse lines (1.4 MB GeoJSON, `faults-vg.geojson`) | **USE**: far finer than DISS; input for the crystal model |
| GeologicalMap:ParticularGeologicalProcesses | 195 polygons: 180 slides of the Triassic volcanic phase, 15 crushed-rock zones | **USE** |
| GeologicalMap:StructuralData | 1,572 bedding dips | MAYBE: tilted-layer symbols |
| GeologicalMap:Geomorphology-Lines / -Symbols | 83 moraine ridges, 77 slide scarps; 1,442 scree cone lines | USE for the ice chapter |
| Geology:IdroGEO-Landslides-Events-Areas | 1,674 polygons, each linked to a national report | MAYBE |
| Geology:RockGlaciers | 45 (5 active, 5 inactive, 35 relict) | **USE**: good hover story |
| Geology:Permafrost (WMS only) | modelled extent, `S/perma/perma.png`; purple on Sella and Sassolungo | MAYBE: label "modeled"; layer record also says CC BY-SA 3.0 |

- Survey status: 4 of 8 sheet areas in the window are published, 3 not started, 1 in progress. Show gaps as gaps.
- I found no separate dyke layer. Dykes may be in the polygon layer; not checked.
- ISPRA geosites: `https://sinacloud.isprambiente.it/arcgisgeo/rest/services/Geositi/Geositi_new_version/MapServer/0/query` works and returns one site in the window, but it is a star: the **Stuores section, global reference point (GSSP) for the base of the Carnian**, at 11.9295 E, 46.5334 N. Licence not found, so use the fact with a citation, not the dataset.

## 4. Protection and natural monuments - USE (needed for the crystal map)

Same WFS, CC0 `[verified 2026-12-24]`: `TerritorialPlans:LandscapePlan-NationalAndNaturalParks` (3), `-Natura2000` (5), `-ProtectedAreas`, `-Biotopes` (13), `Nature:UNESCO-Sites` (6: core and buffer separate), `TerritorialPlans:LandscapePlan-NaturalMonuments-Points` (91) and `-Polygons` (54).

Officially listed **mineral sites** ("Localita mineralifera") on and around the Seiser Alm: 033_P14 and 033_P15 (Tschapit), 033_P16 (Schwarze Haenge), 033_P13 (Lafreider Hoehl), 110_P03 (bean-iron ore on the Schlern plateau), 110_P01 (Monte Pez). Also fossil sites 110_P02, 033_P12, 017_P02, 017_P03, and the Seceda rock wall 085_G08.

- They give the crystal model independent, official ground truth.
- They are protected. Show them as "look, do not collect", never as treasure pins. The exact collecting rules were not researched here and must be checked first.

## 5. Names, huts, lifts, trails, water

| Source | Result in the window | Licence | Verdict |
|---|---|---|---|
| Province `GeographicalNames:Points` | 208 peaks and passes, all with height; German 122, Italian 147, **Ladin 135** | CC0 | **USE as the main source** |
| Province `Hydrology:Watercourses`, `Hydrology:Lakes` | 492 streams, 19 lakes | CC0 | USE |
| Province `TransportNetwork:Routes-HikingTrails` | 632 routes, 7 MB | CC0 | USE simplified |
| Province `TerritorialPlans:SkiPlan-Ropeways` | 138 lifts | CC0 | MAYBE |
| Wikidata, `https://query.wikidata.org/sparql` box query | 48 mountains, 41 with height, 44 with a photo link, 37 with a Ladin label | CC0 | USE as the bridge to photos |
| OpenStreetMap via `https://overpass.openstreetmap.fr/api/interpreter` | 738 objects: 351 peaks (69 Ladin names), 58 huts, 31 springs, 7 caves | ODbL | MAYBE: huts and springs only |

All `[verified 2026-12-24]`. The main Overpass server returned 502 on every try in this pass. GeoNames not tested; the province's list makes it unnecessary here.

**OpenStreetMap share-alike in plain words.** A map picture made from OSM can carry our own licence, but we must credit "(c) OpenStreetMap contributors" and offer the underlying database. If we ship OSM data as GeoJSON or vector tiles, that file is a database and must stay under ODbL; anything merged into it follows. So keep OSM in its own file, never mixed with CC0 or BY-SA geology. (https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline)

## 6. Earthquakes - MAYBE

`https://webservices.ingv.it/fdsnws/event/1/query?starttime=1985-01-01&format=text&minlatitude=46.2&maxlatitude=46.9&minlongitude=11.2&maxlongitude=12.3&minmagnitude=1` returned 220 events, largest M 3.6 (1985). Core area with M >= 2: 1,081 events, largest M 4.8 (2001-07-17, near Plaus). CC BY 4.0 per https://terremoti.ingv.it/en/webservices_and_software `[verified 2026-12-24]`. Benefit: "the mountains still move" as quiet pulses. Small file (126 KB as text).

## 7. Fossils: Paleobiology Database - USE (surprise find)

- `https://paleobiodb.org/data1.2/occs/list.json?lngmin=11.55&lngmax=12.1&latmin=46.4&latmax=46.7&show=coords,attr,loc,strat,class&limit=5000`. The answer hit the 5,000 limit; within the Val Gardena window alone it holds 4,078 records from 482 collections. The API counts 494 collections there. `[verified 2026-12-24]`
- Licence: the API states CC0 for its data (GBIF lists CC BY 4.0, `[from search, not opened]`). Credit the database and the original paper anyway.
- Stars: *Cymbospondylus* (ichthyosaur, scree under the north wall of Seceda), a theropod record on the Puez plateau, *Metoposaurus* (giant amphibian, north of Santa Cristina), a nothosaur, and hundreds of Cassian ammonoids.
- Each record has an age range, so finds can appear on the map in step with the time rail. Label "observed" for the find, "interpreted" for the age.
- Many positions are rounded to a minute of arc, so draw soft circles, not pins.

## 8. Photographs of the real minerals - USE

Wikimedia Commons API, `generator=categorymembers`, `prop=imageinfo`, `iiprop=url|extmetadata|size`. `[verified 2026-12-24]` Contact sheet `S/commons/sheet.jpg`, full list with links `S/commons/minerals.json`. Slow down to one request every 3 s or it returns 429.

| Category | Best files | Author, licence |
|---|---|---|
| Minerals of Seis Alp (8) | `Analcime-206372.jpg`, `Analcime-Apophyllite-189250.jpg`, `Clinoptilolite-209885.jpg` (700-800 px) | Robert M. Lavinsky, CC BY-SA 3.0 |
| | `Coelestin - Im grossen Graben ... Seiser Alm` (4161 px; exact title in the JSON) | Jan Czeczotka, CC BY-SA 4.0 |
| | `Stilbit.jpg` (Pufler Loch, 5259 px) | Kaethe17, CC BY-SA 4.0 |
| Minerals of Villnoesstal (2) | Teis geode, datolite and quartz (4688 px); `Datolith-calcit.jpg` (5477 px) | Elena Ternovaja, CC BY-SA 3.0; Kaethe17, CC BY-SA 4.0 |
| Minerals of Fassa Valley / Monzoni Mts (11) | `Fassaite.jpg` (type locality, 6143 px), red heulandite, natrolite spray | Didier Descouens, R. M. Lavinsky, Aangelo; CC BY-SA |

- Every one is share-alike: credit author and licence beside each picture; a cropped or retouched picture stays BY-SA. The page around it is not affected.
- Peaks: Wikidata P18 links photos for 44 of 48 mountains; check licence per file.
- No open thin sections or 3D scans of local specimens turned up in the few searches that ran before the rate limit. Not an exhaustive check.
- Commons also holds Ladin radio recordings and wood-turning video from Museum Gherdeina (CC BY-SA 3.0).

## 9. Real crystal structures: Crystallography Open Database - USE (delight)

- `https://www.crystallography.net/cod/result?text=analcime&format=json`, then `https://www.crystallography.net/cod/9000642.cif`. `[verified 2026-12-24]` Text hits: analcime 31, heulandite 60, datolite 40, dolomite 89, celestine 19, stilbite 19 (include near matches such as baryte: filter by mineral name).
- Licence: the home page dedicates all data to the public domain under CC0 and asks to credit authors **[rechecked]**. Some files (like the analcime one, from the AMCSD) carry an older note about scientific use with attribution to the paper: prefer entries without it, or cite the paper.
- Benefit: tap a mineral, spin its true atomic lattice in the three.js engine we already ship. A few KB each. Label "observed".

## 10. Looked at, not used

- European Ground Motion Service: free, but download needs an EU login; 100 m vertical motion grid. `[from search, not opened]` We already have ALPS2017 uplift.
- Province quarries layer: 62 gravel, porphyry and granite permits. No crystal mines. SKIP.

## Suggested order

1. Settle section 0.
2. Val Gardena close-up: DTM 2.5 m + orthophoto 2023, z13-14 (about 830 files, about 110 MB), Trentino fill in the south.
3. Sentinel-2 of 19 September 2025 for the whole core (about 43 MB).
4. Crystal system inputs: tectonic lines, volcanic slides, mineral monuments, parks, WorldCover, plus mineral photos.
5. Names in German, Italian and Ladin; fossils on the time rail.
6. Delights: 1858/1982/2023 slider, spinning crystal lattices.

Phones: about 180 KB per terrain tile plus about 75 KB per photo tile is heavy on mobile data. Load the close-up only when its chapter opens, and stop at z13 on small screens.

## 11. Refutation pass (2026-12-24)

Method: repeated live requests and read licence records myself. Temp files: `C:/Users/Supm3n/AppData/Local/Temp/claude/s/485322450243/scratchpad/verify-data/`.

### Confirmed on repeat `[verified 2026-12-24]`

| Claim | Result |
|---|---|
| Per-layer licences (section 0) | GeologicalUnits-Detailed, StratigraphicAndTectonicBoundaries-Detailed, ParticularGeologicalProcesses: **CC BY-SA 3.0** (deed links in the record XML). Orthophoto 2023: **"Creative Commons BY 4.0"** in text and link. DTM 2.5 m: **CC0 1.0** (publicdomain/zero/1.0). |
| DTM WCS | 1 km request returned HTTP 200, 640,404 bytes, valid TIFF header (400 x 400 Float32 = 640 KB, so complete). Truncation risk stays: compare bytes to cols x rows x 4. |
| Orthophoto WMS | 1200 x 800 JPEG, HTTP 200, 244 KB. |
| Sentinel-2, 19 Sep 2025 | 12 tiles over 10.3-12.7 E, 45.8-47.2 N; cloud cover 0.000-0.051 % per tile (T32TNT highest). Claim holds. Tile ids start `S2C_` (Sentinel-2C). |
| Faults WFS | Works; fields `TESTO_DE`/`TESTO_IT` give the line type in German and Italian. |
| PBDB | Licence field in the API reply: "Creative Commons CC0"; 494 collections in the window. |
| EOX | 2016-2017 CC BY 4.0, 2018-2025 CC BY-NC-SA 4.0 (read in the WMTS capabilities). SKIP stands. |
| Commons | Category Minerals of Seis Alp: Lavinsky files CC BY-SA 3.0, Czeczotka (Coelestin) and Kaethe17 (Stilbit) CC BY-SA 4.0. The Coelestin file name contains "gro\u00dfen" and "H\u00fctte": use the exact title from the JSON, not an ASCII copy. |
| COD analcime file 9000642 | Header says it may be used "within the scientific community so long as proper attribution is given to the journal article" (Mazzi and Galli 1978, Am. Mineral. 63). That is narrower than CC0: cite the paper, or choose an entry without that note. |
| Trentino tile index | WFS answers; 25,201 tiles in the whole index (the window sample count was not repeated). |

### Corrected

- **Trentino LiDAR licence** downgraded to not confirmed (section 1.2 note).
- **COD "CC0" wording**: the database home page says CC0, but the per-file note above can restrict reuse. Do not ship a CIF unless its header has no such note.
- **Sentinel notice**: the legal-notice PDF was downloaded (115 KB) but not read in this pass. The wording "Contains modified Copernicus Sentinel data 2025" matches what EOX uses for the same data, which is supporting evidence only, not the source.

### Share-alike and redistribution of derived tiles from our own host

This is a reading of the licences, not legal advice.

| Source | Baked tiles on our host allowed? | Condition |
|---|---|---|
| DTM 2.5 m (CC0) | Yes | None. Credit as courtesy. |
| Orthophoto 2023 (CC BY 4.0) | Yes | Credit, licence link, state it was modified (resampled, re-encoded, toned). No share-alike. |
| Sentinel-2 (Copernicus) | Yes | The notice; do not imply ESA endorsement. |
| Geology polygons, faults, slides (CC BY-SA 3.0 per record) | Yes, but any adaptation (clipped, simplified, re-coloured tiles, a model score built from them) must be released under BY-SA 3.0 or a licence CC lists as compatible (BY-SA 4.0 is listed for 3.0 material). | Credit "Ufficio Geologia e prove materiali, Provincia autonoma di Bolzano", licence link, indicate changes, publish the derived layer files under the same licence. Keep the geology layer in its own file so the share-alike scope is clear. Whether a map that only overlays it is a "collection" or an "adaptation" is a legal question: ask the province and a lawyer. |
| Commons photos (CC BY-SA 3.0/4.0) | Yes | Author and licence beside each picture; a crop stays BY-SA. |
| OSM (ODbL) | Yes | Credit, offer the data, keep derived OSM data under ODbL in its own file. |
| Natural monuments, parks, names, hydrology (CC0 per record, not all rechecked) | Yes | None. |

Effect on the product: the site code and text can keep their own licence, but the geology tiles, fault GeoJSON and the crystal-likelihood grid (if computed from BY-SA polygons) should ship as separate BY-SA 3.0 or 4.0 files with a visible notice. Mixing in CC0 or CC BY inputs is fine; BY-SA inputs force BY-SA on the result.

### Still open

1. Written answer from the province on the geology licence (portal flag says CC0, record says BY-SA).
2. Trentino 2014/2018 LiDAR record: reread.
3. Natural monuments, parks and names records: not individually reopened here.
4. Veneto, GeoNames, EGMS, INGV licence page: not touched in this pass.
