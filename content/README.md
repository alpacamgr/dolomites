# Content

Editorial content, kept apart from code so that a geologist can review it without touching the app. The format is defined in [docs/04](../docs/04-data-contracts.md), section 5; every claim with its source, page or quote is in [docs/ux/2026-12-v2-claims.md](../docs/ux/2026-12-v2-claims.md).

| Folder | What |
|---|---|
| `timeline/` | One YAML file per chapter: title, facts for the Source control, and the beats with camera, light, highlight, peak names and time. `_checks.yaml` holds the release switch |
| `narrative/<lang>/` | The words of the beats, one file per chapter and language, split by `<!-- beat:<id> -->`. `about-data.md` is the section before the Sources |
| `ui/` | Interface strings. `ui/{lang}.json` here, `ui/stage/`, `ui/play/` and `ui/crystals/` belong to their packages |
| `localities.yaml`, `peaks.yaml` | Places and summits, turned into map files by `data/scripts/content/` |

## Rules for a beat

- One claim, one change on the map, at least one source. At most 45 words in English, 55 in German and Italian; 1,900 English words in all.
- Citations are `[@key]`, with the key from `research/sources/bibliography.md`. The key must also be in the beat's `sources`.
- Every number in the text appears in a fact of the same beat, with unit and uncertainty, or with the words "no error margin".
- A number this project worked out itself says so in the fact.
- Open the source before you cite it. If it cannot be opened, or does not say it, the claim goes.
- Three native texts, not one text and two translations. German uses "du", Italian "tu". A technical word is explained in the same sentence.

## Building

A content problem fails `astro build`; the dev server only prints it. Ask for a review by a geologist before you change `review:` in a chapter file.
