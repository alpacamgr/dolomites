# Tools

Maintenance and QA scripts that are not part of the data pipeline or the app.

| Tool | What it does | Run |
|---|---|---|
| `qa/serve.mjs` | Serves a finished build the way the host does: brotli and the `_headers` rules. The `qa` tools below read the pages it serves. | `node tools/qa/serve.mjs --dist app/dist --port 4343` |
| `qa/shoot-beats.mjs` | Pictures of every beat, cards and controls included, plus contact sheets of six. Use it for visual QA; the in-app browser pane returns blank screenshots when hidden. | `node tools/qa/shoot-beats.mjs --url http://localhost:4343 --port 9343 --out <dir> [--size 390x844] [--lang de] [--part 1/3]` |
| `qa/film-check.mjs` | Samples time and camera every 10 px of the story, without drawing, and fails when time stands still or rushes in the globe or ice chapters, or when the camera rests, dashes, jumps or cuts. Ten seconds. Run it after a change of a camera, a beat time or a card distance. | `node tools/qa/film-check.mjs --url http://localhost:4343 [--size 1440x900,390x844]` |
| `qa/perf-budget.mjs` | Reads the story with real wheel steps and finger swipes and compares bytes, frame times, smoothness, textures and layout shift with the budget; names the cause of every long frame. Three minutes; keep the machine quiet. | `node tools/qa/perf-budget.mjs --url http://localhost:4343 --port 9343 [--only desktop,phone,crystals] [--json <file>]` |
| `qa/interaction-checks.mjs` | Jumps, one-finger scrolling, lost WebGL contexts, the crystal hollow, the language switch, tap targets, text sizes, overflow. `--only faults` takes the network away, blocks files, loses a context out of view, turns the phone and jumps in time, and checks that the page says so and recovers; two minutes. | `node tools/qa/interaction-checks.mjs --url http://localhost:4343 --port 9343 [--only layout,mouse,touch,faults] [--part 1/3]` |
| `qa/make-posters.mjs` | Takes the still pictures in `app/public/posters/` from the running build. Run it after every change of a camera, a look or the data, then build again. | `node tools/qa/make-posters.mjs --url http://localhost:4343 --port 9343 [--only <chapter id or hollow>]` |
| `qa/make-share.mjs` | Takes the six link-preview pictures in `app/public/share/` (story and crystal page, three languages) from the running build. Run it after a change of the opening or the crystal map, then build again. | `node tools/qa/make-share.mjs --url http://localhost:4343 --port 9343` |
| `build_license_register.py` | Regenerates `research/sources/license-register.md` from `data/manifests/*.yaml` and lists manifests with a missing license, missing attribution, or invalid YAML. | `.venv/Scripts/python.exe tools/build_license_register.py` |
| `build_third_party_notices.mjs` | Writes `app/public/THIRD-PARTY-NOTICES.txt`: the licence texts of every npm package whose code reaches the browser, found with a trial build. Run it after every change of a dependency. | `node tools/build_third_party_notices.mjs` |

Planned:

- `validate-manifests` - check every manifest against the template fields and its checksum against `data/raw/`.
- `check-citations` - check that every `source_ref` and `[@key]` in `content/` exists in the bibliography.
- `check-links` - check that URLs in research notes and the bibliography still resolve.
