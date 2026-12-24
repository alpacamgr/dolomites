# Version 2 foundations: how each package uses them

Written by WP0 on 2026-12-24 for the builders of WP-A to WP-F. The plan is the [brief](2026-12-v2-brief.md), the file formats are in [docs/04](../04-data-contracts.md).
Everything named here is frozen: if you need a change, put it in your report. A live demo of all of it is `/en/dev/foundations/` on the dev server (removed from the build).

## What exists

| Part | File | For |
|---|---|---|
| Colours, type, buttons, focus ring, light ground | `app/src/styles/tokens.css` (loaded by `BaseLayout` before `global.css`) | A, C, F |
| Engine contract | `app/src/lib/scene-api.ts`, docs/04 section 6 | A, B, C, F |
| Beats: format, checks, resolved list | `app/src/lib/content/beats.ts`, docs/04 section 5.2 | A, D |
| Interface strings from four files | `app/src/lib/content/ui-strings.ts`, docs/04 section 5.3 | A, C, D, F |
| Sheet, header, language switch, label badge | `app/src/components/ui/` | A, F |
| Serif font | `/fonts/source-serif-4-400.woff2`, `-600.woff2`, licence `/fonts/OFL.txt` | A, B, F |
| Reference pictures | `docs/ux/img/v2/hero-title.jpg`, `sheet.jpg`, `vg-host.jpg` | B |

**The release switch: `content/timeline/_checks.yaml`, `strict: false`.** WP-D sets it to `true` as the last step.

**Building and serving**

- `astro check` has to run inside `app/`; from the repository root it asks to install packages. It reports 0 errors and one hint, the deprecated `emphasis` in the terrain engine, until WP-B removes it.
- `--outDir` must be on the same drive as the repository. A folder on C: fails with `EXDEV: cross-device link not permitted`. Use a folder inside your own `app/`, or the default `dist`.
- `astro dev` started by an agent goes to the background at once. Stop it with `npx astro dev stop` in the same `app/`.
- Content problems fail `astro build`. The dev server only prints them, so you can look at half-finished work: read its log.

## Tokens

Use the variables, not the hex values. Type roles are complete `font` values: `font: var(--type-title)`. They change at 900 px by themselves.

- `.btn` is the secondary button, `.btn .btn-primary` the primary one. Both are at least 44 px high.
- `.read` is the light ground for Sources and About the data. It also sets link, focus and badge colours.
- `--glow` marks what can be pressed. `--reef` is for the map and its swatch, not for text: 4.2:1 on a card.
- `--card-w` and `--card-left` follow the table in section 4.1 of the brief. `--z-*` gives the stacking order.
- The old names (`--bg`, `--fg`, `--accent`, `--panel-*`, `--header-h`, `--label-*`) are still in `global.css` for the old pages. WP-A removes them.

Contrast, computed 2026-12-24. "Card" is the worst case, the 92 % card over pure white:

| Colour | On ink | On a card | | Light ground | On `--read-bg` |
|---|---|---|---|---|---|
| `--paper` | 15.7 | 12.7 | | `--read-fg` | 14.5 |
| `--paper-2` | 8.8 | 7.1 | | `--read-link` | 7.2 |
| `--glow` (also ink on glow) | 8.6 | 7.0 | | | |
| Observed `#a9cf8c` | 10.4 | 8.5 | | `#2d6b4f` | 5.6 |
| Modeled `#9dbcf5` | 9.5 | 7.7 | | `#345ea1` | 5.7 |
| Interpreted `#e6cd74` | 11.6 | 9.4 | | `#7d4800` | 6.6 |
| Illustrative `#dba9dd` | 9.3 | 7.6 | | `#6b5a86` | 5.4 |

Label colours keep away from `--glow`, `--reef` and `--crystal`, so a badge never looks like a button or a map colour.

## Motion (brief section 14)

Smooth motion is a release blocker, and three packages meet here, so the split is fixed in docs/04 section 6:

| Who | Does |
|---|---|
| WP-A | Runs the only easing loop. From the eased scroll position it works out time and camera and calls `engine.setTime(unit, value)` and `engine.setCamera(camera)` once per frame while something changes. The camera rests while a card is at the reading position and travels through the gap to the next one |
| WP-B, WP-C | Draw what they are given, in that frame. `setState` places `state.camera` at once. Fades of look, highlight and names belong to the engine and can turn round at any moment |
| WP-F | Has no scroll: uses `engine.setCamera(camera, 1400)` for single flights; a gesture or the next call ends them |

```ts
// WP-A, inside its one requestAnimationFrame loop; from and to are two entries of loadBeats()
engine.setTime(unit, timeAt(eased));
engine.setCamera(mix(from.camera, to.camera, eased));   // bearing the short way round
```

Today's terrain engine still flies on `setState` and eases `setCamera`; WP-B changes that. Until both are merged the camera can look wrong in the other package's build.

## Sheet

```svelte
<script lang="ts">
  import Sheet, { type SheetHeight } from '@/components/ui/Sheet.svelte';
  let height = $state<SheetHeight>('closed');
  let cover = $state({ right: 0, bottom: 0 });
</script>

<button class="btn" onclick={() => (height = 'half')}>{uiStrings['stage.key.open']}</button>
<Sheet bind:height title={uiStrings['stage.key.title']} {uiStrings} oncover={(c) => (cover = c)}>
  <p>First line: this is all that shows at peek, 48 px high.</p>
</Sheet>
```

- Up to 900 px wide it is a bottom sheet with `peek`, `half` and `full`. Wider, **and on landscape phones**, every height except `closed` is the same 340 px panel at the right.
- `title` stays visible at peek. On the crystal page it is the name of the place, or the answer for the pressed spot; the rule stands at the top of the content.
- `oncover` gives the covered pixels for `SceneState.padding`. At `full` it stays at the half value, because nothing of the map is visible then.
- `grabFocus={false}` when a press on the map opens it. Otherwise the focus moves in, and goes back to the button on close.
- It moves itself to the end of `<body>`, so it lies above stage and cards from wherever you mount it. Style your content in your own component.
- Panel position: set `--sheet-top` (default 60 px) and `--sheet-bottom` (default 16 px) on `:root`, for example `--sheet-bottom: 60px` to keep the time rail free.
- `uiStrings` needs the keys `sheet.*`.

## Strings

```ts
import { loadUi, pickUi } from '@/lib/content/ui-strings';          // Astro pages only, it reads files
const strings = loadUi(locale);                                     // strings['crystals.rules.title']
const forIsland = pickUi(strings, ['crystals.', 'sheet.', 'label.', 'nav.']);
```

`content/ui/crystals/en.json` with `{ "rules": { "title": "Look, don't take." } }` becomes `crystals.rules.title`. Pass islands only the prefixes they show; the full list is in the HTML otherwise.

## WP-A Story shell

```astro
---
import SiteHeader from '@/components/ui/SiteHeader.astro';
import { loadBeats } from '@/lib/content/beats';
---
<SiteHeader locale={locale} overOpening />
<section class="opening" data-opening> ... </section>
{chapters.map((ch) => loadBeats(ch, locale).map((beat) => (
  <article data-beat={beat.id}><Fragment set:html={beat.html} /></article>
)))}
```

- `data-opening` on the opening makes the header transparent over it. At 900 px and narrower the header scrolls away with the page; repeat its links in the sheet.
- `loadBeats` returns complete states: nothing is left to inherit. Send the state to the client and leave `html` in the page. `cameraPhone: null` means: derive it.
- `beat.facts` fills the Source control: `text[locale]`, `value` (string, number or `{ en, de, it }`), `label`, `method`, `source_ref`. The numbers in `html` are positions in `beat.sources`.
- Time between the anchors: docs/04 section 5.2. You know the card positions, so the interpolation of time and camera is yours.
- Chapter 0 stays a chapter without beats. The opening's words go into `content/ui/stage/`.
- "About the data": `loadNarrative('about-data', locale)`, null until WP-D adds the file. Add its `citations` to the Sources list.
- To put Astro markup into an island (language switch in the sheet), pass a named slot; Svelte receives it as a snippet: `<Stage client:load><LanguageSwitcher slot="languages" locale={locale} /></Stage>`, then `{@render languages?.()}`.
- The language links copy the current hash at the click, so `history.replaceState` with `#chapter-<id>` is enough.
- Delete `app/src/components/LanguageSwitcher.astro` when the old header goes; the new one is in `ui/`.

## WP-B Terrain engine

```ts
setState({ view: 'terrain', time: { unit: 'ma', value: 0 }, camera, layers,
  look: 'dusk', highlight: 'reefs', labels: ['schlern', 'latemar'], padding: { top: 0, right: 0, bottom: 44, left: 490 } });
```

- All new fields can be absent: no look = your default, no highlight, no names, no padding.
- Unit codes: docs/04 section 2.5. Peaks: section 2.6; ignore unknown ids and a missing `peaks.geojson`. Tiles: section 2.1; no `detail_bbox` means no detail window.
- Ice frames change to `encoding: "alpha"` (section 2.3). Alpha means the same as today, so code that reads only alpha works with the old and the new files.
- Font in the style: `'font-faces': { 'Source Serif 4': '/fonts/source-serif-4-600.woff2' }` with `'text-font': ['Source Serif 4']`. Tested on 2026-12-24 in the installed MapLibre 6.7 on a flat map in Chrome: the woff2 file is fetched and "Secëda / Fünffingerspitze" and "Große Cirspitze" draw without a glyph server. Not tested on terrain or in other browsers.
- WP-F relies on `createTerrainEngine({ maxTileZoom })` and `getMap()`.

## WP-C Globe and toy

```ts
engine.latitudeGuess?.(true, (lat) => (guess = lat));
engine.showLatitudes?.([{ lat: 27.5, err: 4, label: uiStrings['play.rock_magnetism'] }]);
```

- Movement of the continents between the slices: docs/04 section 1.4 holds only the fixed points; send the lead your final format, and the sentence for ADR 0005.
- The toy opens on the beat with `action: latitude-guess`. WP-A mounts `LatitudeGuess.svelte`; it gets the engine and `uiStrings` with `play.` and `label.`.
- Every answer shows a `LabelBadge` and its source.

## WP-D Words and facts

```yaml
# content/timeline/05-triassic-reefs.yaml
facts:
  - text: { en: "...", de: "...", it: "..." }
    value: { en: "about 800 m", de: "rund 800 m", it: "circa 800 m" }
    label: interpreted
    source_ref: brandner-keim-2011
    beat: schlern-depth
scene:
  look: dusk
  beats:
    - { id: names-on, labels: [schlern, latemar, marmolada, rosengarten], sources: [bosellini-2003] }
    - { id: schlern-depth, camera: { lon: 11.58, lat: 46.51, zoom: 12, pitch: 62, bearing: 20 }, sources: [brandner-keim-2011] }
```

(The numbers above only show the form.) A complete example with all fields: `app/src/lib/content/fixtures/timeline/02-fixture-beats.yaml` and `fixtures/narrative/<lang>/02-fixture-beats.md`.

- Convert one chapter at a time: YAML and all three texts together. Old chapters keep building.
- Add bibliography rows before you cite them; an unknown key stops the build.
- Peak ids are fixed in docs/04 section 2.6, so you need not wait for WP-E.
- Built-in strings you can override in `content/ui/{lang}.json`: `nav.*`, `sheet.*`. The German and Italian ones need the native check too.
- Last step: `strict: true` in `content/timeline/_checks.yaml`, then a build.

## WP-E Terrain data

```json
{ "minzoom": 6, "maxzoom": 14, "detail_min_zoom": 13, "detail_bbox": [11.55, 46.47, 11.86, 46.63] }
```

- Contracts: docs/04 sections 2.1 (detail, rounding), 2.2 (merged polygons, licence), 2.3 (ice), 2.6 (peaks), 2.7 (aerial photo).
- `content/peaks.yaml` has the top level `peaks:` with an `id` per entry; the strict check reads it.
- Please also cache `/fonts/*` for a year in `_headers`. The files never change under their names.

## WP-F Crystal explorer

```astro
<BaseLayout locale={locale} title={strings['crystals.page_title']}>
  <SiteHeader locale={locale} path="/crystals/" phone={false} />
  <main> ... <CrystalPage client:load uiStrings={pickUi(strings, ['crystals.', 'sheet.', 'label.', 'nav.'])} /> </main>
</BaseLayout>
```

- `path` keeps the language links on this page, and they carry your `#p=...` hash along. `phone={false}` leaves room for your own back button and title chip.
- File formats, planes, bits and the fitted polynomial: docs/04 section 7. Label and wording: ADR 0007 and ADR 0010.
- A map press opens the sheet with `height = 'half'` and `grabFocus={false}`; pass `cover.bottom` to the map as bottom padding.

## Changed from the brief, and why

| Brief | Now | Why |
|---|---|---|
| Sheet at 900 px and narrower | Landscape phones get the side panel | 46 % of a 390 px high screen would be 180 px of sheet across the map |
| Sheet over the full width | At most 640 px wide, centred | On a portrait tablet the lines would be too long |
| Facts without a place in the beat format | `facts[].beat`, `label`, `method`, `value` per language | The Source control must show value and uncertainty, and `sources[]` alone cannot |
| Font stack `"Source Serif 4", Georgia` | Georgia scaled by 107.4 % in between | Georgia runs 7 % narrower on the opening titles, so the swap could rewrap them |
| - | Content folders no longer depend on `--outDir` | A build into another folder would have shown placeholder chapters without an error |
