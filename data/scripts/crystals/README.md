# Crystal map of Val Gardena

Writes `app/public/data/crystals/` (docs/04 section 7). Method and law: `research/geology/crystal-prospectivity-method-and-law.md`, decisions: ADR 0007 (first map), ADR 0010 (finder).

| Script | Does |
|---|---|
| `build_grid.py` | score, classes, rock units (`units.tsv`), zones. Stops when the numbers of the research note do not come out. About 30 s |
| `build_finds.py` | finds (`finds.yaml`), minerals (`minerals.yaml`), photos |
| `fetch_layers_bz.py` | six open layers of the province: names, streams, trails, land use, biotopes, monuments |
| `build_ground.py` | bare ground from the photo, steep steps and gullies from the relief, `data/processed/crystals/ground.npz`. About 35 s |
| `build_finder.py` | the finder: score per kind (`finder.yaml`), places (`places.yaml`), finds (`finds-more.yaml`), rules, the hide-one-area check. About 1 minute, needs `grid.bin` and `ground.npz` |
| `check_finder.py` | compares the finder's files with each other; with `en`, `de` or `it` it prints every place as text |
| `check_browser.mjs` | runs the page's own `score.ts` on every cell and compares it with the stored class; checks the four monuments |
| `check_page.mjs` | opens the page in its own headless Chrome: monuments in three languages, sources, rules on screen, keyboard, game, one finger, target sizes, no JavaScript, privacy |
| `check_words.py` | banned words in three languages, in strings, data and (with a build folder) finished pages |

```
.venv/Scripts/python.exe -I data/scripts/crystals/build_grid.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_finds.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_ground.py
.venv/Scripts/python.exe -I data/scripts/crystals/build_finder.py
.venv/Scripts/python.exe data/scripts/crystals/check_finder.py
node data/scripts/crystals/check_browser.mjs
.venv/Scripts/python.exe data/scripts/crystals/check_words.py app/dist
node data/scripts/crystals/check_page.mjs http://localhost:4346 <temporary folder>
```

Raw data in `data/raw/`: `tinitaly-v1-1-10m`, `bz-geology-carg`, `pat-geology-carta-geologica`, `veneto-litologia-250k`,
`bz-natural-monuments`, `bz-landscape-zones`, `commons-mineral-photos`, `bz-ortho-2023`, `bz-dtm-25m`, `bz-geographical-names`, `bz-crystal-layers` (see the manifests). `--raw <folder>` adds another place to look.
