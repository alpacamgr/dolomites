# Crystal map of Val Gardena

Writes `app/public/data/crystals/` (docs/04 section 7). Method and law: `research/geology/crystal-prospectivity-method-and-law.md`, decisions: ADR 0007 (first map), ADR 0010 (finder).

| Script | Does |
|---|---|
| `build_grid.py` | score, classes, rock units (`units.tsv`), zones. Stops when the numbers of the research note do not come out. About 30 s |
| `build_finds.py` | minerals (`minerals.yaml`) and photos |
| `fetch_layers_bz.py` | six open layers of the province: names, streams, trails, land use, biotopes, monuments |
| `build_ground.py` | bare ground from the photo, steep steps and gullies from the relief, `data/processed/crystals/ground.npz`. About 35 s |
| `build_finder.py` | the finder: score per kind (`finder.yaml`), places (`places.yaml`), finds (`finds.yaml`, `finds-more.yaml`), rules, the hide-one-area check. About 1 minute, needs `grid.bin` and `ground.npz` |
| `check_finder.py` | compares the finder's files with each other; with `en`, `de` or `it` it prints every place as text |
| `build_names.py` | official place names for the search and the town labels, `names.json` |
| `build_photo_overview.py` | one small picture of the whole aerial photo, `photo-overview.webp`, from the zoom 12 tiles |
| `check_browser.mjs` | runs the page's own `grid.ts` in Chrome and compares the area of every place with the stored one |
| `check_page.mjs` | opens the page in its own headless Chrome: every place in three languages with rules, reasons and sources, the full rules and the text about the map, kinds, switch, search, pressed spots on every sort of ground, the way back and the browser's history, blocked files, a lost 3D context, the honest answer for pyrite, rules on screen, sizes, keyboard, one finger, stopped flights, no JavaScript, privacy. About 5 minutes |
| `check_words.py` | banned words in three languages, in strings, data and (with a build folder) finished pages |

```
.venv/Scripts/python.exe -I data/scripts/crystals/build_grid.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_finds.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_ground.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_finder.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_names.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_photo_overview.py
.venv/Scripts/python.exe data/scripts/crystals/check_finder.py
node data/scripts/crystals/check_browser.mjs
.venv/Scripts/python.exe data/scripts/crystals/check_words.py app/dist
node data/scripts/crystals/check_page.mjs --url http://localhost:4346 --port 9346 [--only choice,spot] [--out <temporary folder>]
```

Raw data in `data/raw/`: `tinitaly-v1-1-10m`, `bz-geology-carg`, `pat-geology-carta-geologica`, `veneto-litologia-250k`,
`bz-natural-monuments`, `bz-landscape-zones`, `commons-mineral-photos`, `bz-ortho-2023`, `bz-dtm-25m`, `bz-geographical-names`, `bz-crystal-layers` (see the manifests). `--raw <folder>` adds another place to look.
