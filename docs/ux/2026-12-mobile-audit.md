# Mobile and tablet audit, 2026-12-24

Scope: phone and tablet experience of the live site (`https://dolomites.alpacamgr.workers.dev/`), one
recommended layout, and the phone design for the Val Gardena crystal explorer. No app code was changed.

## How it was measured, and what that cannot tell

- Headless Chrome with `mobile: true`, Android user agent, real touch events over CDP, CPU throttled 4x.
  Viewports: 360x740, 390x844, 430x932 (DPR 3), 844x390 (DPR 3), 820x1180 (DPR 2).
- The GPU was a desktop RTX 5090. CPU throttling does not slow the GPU, so frame rates below are a best case
  for a phone. Nothing here was run on a real iPhone or Android phone; Safari was not tested.
- CDP emulation has no address bar, so resize jumps are reasoned from the code and one calculation.
- Other headless browsers were running on the same machine during some runs, so timings are indicative.
- Texture memory is an estimate from hooked WebGL calls (4 bytes per texel, 4/3 for mipmaps).
- The visible scrollbar in the older `mob.png` is an artefact: that script runs with `mobile: false`.
- "Prototype" means CSS and DOM changes injected into the live page, not a build.

## Verdict

The site looks good on a phone and has no horizontal overflow at any size. It is let down by one blocking bug
(the terrain map traps the scrolling finger), by panels designed for a mouse, and by a landscape layout that
barely shows a map. Fix the first list before any redesign.

## Findings

### Must fix

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | One finger on a terrain chapter moves the map, not the page. Five of nine chapters are terrain, including the first screen. | Settled scene: 4 of 4 vertical drags left `scrollY` at 8443 while the map centre moved; same on the intro. MapLibre's CSS computes `touch-action: none` on its canvas; the `pan-x pan-y` set on the container (`app/src/lib/terrain/index.ts:1090`) cannot loosen it. During the reveal fade the touch falls through and does scroll, so the bug looks intermittent. | `cooperativeGestures: true` and `.maplibregl-cooperative-gesture-screen { display: none }`. Tested live: one finger scrolled 135 px and left the map still; two-finger pan and pinch still worked. A `touch-action` override alone does not work. |
| 2 | Geology contact lines and the highlight outline never draw, on any device. | Live `map.getLayer('geology-line')` is false. Console: "Only one zoom-based step or interpolate subexpression may be used in an expression." Source: `geologyLineWidth` and `geologyLineOpacity`, `terrain/index.ts:536-553`. | Put `interpolate` on zoom outermost and the `case` inside each stop. |
| 3 | WebGL context loss leaves a blank stage and no message. | Forced loss: globe stage black, terrain stage white, panels still showing. No `webglcontextlost` handler in `app/src`. Both engines recovered after `restoreContext()`. | Handle lost and restored on both canvases; show a still image with its label and a "Reload map" button. |
| 4 | Without WebGL the reader sees developer text: "globe engine placeholder". Data & credits also disappears. | Capture with `getContext('webgl*')` returning null. | A labelled still per chapter, translated copy, credits kept. |
| 5 | GPU memory is high for phones and higher for tablets. | Estimated textures, both contexts: 256 MB on a 390 px phone in globe chapters, 439 MB at 820x1180, where the 4k set is chosen when `deviceMemory` is undefined, as in Safari. | See "Memory budget". |
| 6 | The unit popup hides behind the time rail and loses its title; in landscape it runs 141 px below the stage. | 390 and 360 captures; 844x390 measurement. | Replace popups with a bottom sheet on touch. |
| 7 | Landscape phones get a strip of map. | 844x390: stage 215 px, rail 96 px (45%), about 70 px of clear map, 6.5 lines of text. Open credits start 8 px above the screen. | Side-by-side layout below. |

### Should fix

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 8 | Tap targets are too small. | At 390, in the reef chapter: all 7 visible targets are under 44 px in height, 5 under 24 px (3 of those are citation links). Chapter arrows 20x20, legend rows and badges from 16 px, legend button 27 px high. | 44x44 for controls, 44 px legend rows. |
| 9 | Honesty badges do nothing on touch. The label's meaning and, in the terrain legend, the layer citation exist only in that tooltip. | Tap on a badge: no tooltip. CSS uses `:hover` and `:focus-visible` (`global.css:342`). | Print the definition and citation in the sheet. |
| 10 | The globe is nearly inert on touch. | Pinch out has no effect at the chapter camera (already at minimum distance); a two-finger drag does not rotate it (`controls.ts:193-198`). | Rotate by the two-finger midpoint; allow a closer minimum distance during a gesture. |
| 11 | Links in the credits panel are almost unreadable. | `#7a3f24` on the dark panel: 1.2:1 to 2.3:1 (computed). WCAG AA asks for 4.5:1. | `#e8b48f` or similar on dark panels. |
| 12 | Muted text on the glass panels depends on the map behind it. | 4.35:1 over ice, 4.6:1 over light terrain; dimmed legend rows about 3.3:1. Popup source text 4.0:1. | Panel alpha 0.76 to 0.92 on touch, muted alpha 0.64 to 0.78. |
| 13 | Panel type is tiny. | 10 to 11.8 px for the timeline, map line, legend and credits. Body text (17/27.2 px, 44 to 53 characters per line on phones) is fine. | 12 px minimum, 13 px for anything to be read. |
| 14 | Open panels cover the stage. | Legend 34 to 42% of the stage and scrolls inside it (222 of 495 px visible at 360). Credits nearly fill it and cover the rail. | One bottom sheet for both. |
| 15 | Changing language sends the reader back to the start. | From chapter 6 (`scrollY` 8443) to `/de/`, `scrollY` 0, chapter 1. The switcher keeps the hash, but nothing ever sets one. | `history.replaceState` with `#chapter-<id>` on chapter change. |
| 16 | The ice chapter is the slowest. | 4x CPU: 18.5 fps, median frame 54 ms, p95 125 ms. Globe chapter 49.8 fps. Unthrottled, all above 200 fps. | Fewer ice frame changes while scrolling (one per 100 ms) on touch. |
| 17 | The phone downloads both engines and all their first assets on the intro. | 6.2 MB and 76 requests before scrolling; 27 long tasks, the worst 267 ms. At least 21.5 MB for the whole story (tiles fetched in the MapLibre worker may be missing from this count). LCP 756 ms, one layout shift of 0.062. | Preload the globe on first scroll, not at load. |
| 18 | Screen readers get a weak structure. | No `main`, no skip link, no live region. The map canvas is a focusable region named "Map" inside `role="img"`. Only some chapter headings appeared in the CDP tree, perhaps because of `content-visibility: auto`: check with TalkBack and VoiceOver. | `main`, a skip link, a polite live region for the chapter, `role="region"` on the stage. |

### Checked and fine

- No horizontal overflow at any of the five sizes. German rail text fits at 390 px.
- `prefers-reduced-motion`: the terrain camera jumps, no flight. It is read once at load, so a change needs a reload.
- `55svh` keeps the stage height still when the address bar moves. Progress still uses `innerHeight`: for a 60 px bar
  the calculation gives a step of up to about 1.7 Ma near the end of the Triassic chapter, eased by the damping. Use the measured
  height of a `100svh` element instead.
- `viewport-fit` is not set, so nothing sits under a notch today. A full-bleed stage needs it, plus safe-area padding.

## Patterns from other products

Opened at 390x844 with touch on 2026-12-24.

| Product | What it does | What to take |
|---|---|---|
| [Macrostrat map](https://macrostrat.org/map) [verified 2026-12-24] | Full-screen geological map. A tap drops a pin and opens a panel over about 70% of the screen: age chip, lithology, source. | Tap, pin, sheet. The closest model for the explorer. |
| [swisstopo map viewer](https://map.geo.admin.ch/) [verified 2026-12-24] | Full-screen map, round buttons in one column on the right, layers button bottom left. | One control column, very little chrome. |
| [Ancient Earth](https://dinosaurpictures.org/ancient-earth) [verified 2026-12-24] | Globe fills the screen; date and a large-thumb timeline sit at the bottom. | Time control within thumb reach. |
| [Windy](https://www.windy.com/) [verified 2026-12-24] | Map stays full screen; weather detail lives in a panel over the bottom half. | Detail never replaces the map. |
| [Mapbox storytelling demo](https://labs.mapbox.com/storytelling/) [verified 2026-12-24, first screen only] | Text cards laid over a full-screen map. | Cards over a fixed stage. |
| [River Runner](https://river-runner.samlearner.com/) [verified 2026-12-24] | One sentence says what to do: tap anywhere. | One plain instruction. |

- The Pudding advises against swipe or tap replacements for scrolling and against `vh` for step heights, and says to
  drop hover ([source](https://pudding.cool/process/responsive-scrollytelling/)) [verified 2026-12-24]. It gives no advice on text over graphics.
- `svh` is the height with browser bars showing; `dvh` changes with them and does not update at 60 fps
  ([web.dev](https://web.dev/blog/viewport-units)) [verified 2026-12-24]. So use `svh` for the stage, never `dvh`.
- WCAG 2.2: targets at least 24x24 px (AA), 44x44 px (AAA); drag and multi-finger actions need a single-tap
  alternative ([W3C](https://www.w3.org/TR/WCAG22/)) [verified 2026-12-24].
- Android's bottom sheets open partly, then expand or dismiss ([docs](https://developer.android.com/develop/ui/compose/components/bottom-sheets-partial)) [verified 2026-12-24].
- An open WebKit report describes texture-heavy WebGL pages being killed and reloaded in a loop on iOS, with no
  `webglcontextlost` event first ([bug 300782](https://bugs.webkit.org/show_bug.cgi?id=300782)) [verified 2026-12-24]. It gives no memory figures.
- Not used: Reuters Graphics (consent wall, not accepted) and Esri StoryMaps (no working story link found).

## Recommended layout: full-bleed stage, short cards

The map fills the screen and short text cards scroll over it. Prototyped on the live page at 360, 390 and 820 px.

**Portrait, up to 900 px wide**

| Part | Value |
|---|---|
| Grid | `.split` one column; stage and narrative share cell `1 / 1` (the stage comes after the text in the DOM, so stacking alone fails) |
| Stage | `position: sticky; top: 0; height: 100svh; z-index: 1` |
| Narrative | `z-index: 2; pointer-events: none`; cards `pointer-events: auto` |
| Card | margin 12 px each side, max width 520 px, padding 16 px 18 px, radius 14 px, background `rgba(246,243,238,.96)`, no backdrop blur |
| Card text | 17/27 px, heading 23/28 px, one idea per card, at most 45svh (about 90 words at 390 px) |
| Gaps | 24svh between cards, 50svh of clear map before each chapter |
| Rail | separate layer, `z-index: 30`, top `max(8px, env(safe-area-inset-top))`, height 64 px: age, period, 44x44 arrows, 14 px timeline. The map line moves to the sheet. Cards pass under it. |
| Buttons | one 48x48 "Layers" button, right 12 px, bottom `calc(12px + env(safe-area-inset-bottom))`; opens the sheet with legend, label definitions and credits |
| Camera | terrain padding: top 72 px, bottom 40svh. Globe: fit to width, centre at 38% of the height |
| Pixel ratio | cap 1.5 on touch: 585x1266 is 2% more pixels than today's 780x928 |
| Head | `viewport-fit=cover`; `theme-color` `#0e1216` |

**Landscape phone** (`orientation: landscape` and `max-height: 500px`): text 44%, stage 56%, stage `100svh`, header static,
rail one 44 px row without the timeline. The prototype showed a whole globe beside readable text.

**Tablet**: portrait up to 900 px uses the cards, 520 px wide and centred. Wider than 900 px keeps the desktop split.

**What it costs**

- Text must be edited. Chapters are 2.0 to 3.2 screens long at 390 px, so one card per chapter would hide the map.
  Splitting by paragraph gave 47 cards, median height 33% of the screen, but doubled the story from 17 to 36 screens
  with 34svh gaps. Target three cards per chapter plus a closed "Evidence" card: my estimate is 21 to 24 screens.
- `readingBand()` in `controller.ts` treats a stage above the text as covering it. With a full-height stage it would
  clamp to 80 px from the bottom, so the band must be set explicitly: top 72 px, reading line at 60% of the height.
- The globe is cropped until its camera fits to width. That is part of the work, not optional polish.

If time is short, keep 55svh and ship fixes 1 to 9 plus the landscape rule. That is most of the benefit.

## Memory budget on touch devices

1. Never load 4k globe textures when `(pointer: coarse)` matches, whatever `deviceMemory` says.
2. Globe cache on touch: 4 colour and 2 normal textures at 2k, instead of 10 and 4. Estimate: about 65 MB, not 149.
3. Dispose the globe two chapters after the last globe chapter; build it again on the way back.
4. MapLibre: pixel ratio 1.5, `maxTileCacheSize` 60 instead of 300.
5. Crash-loop guard, since iOS may give no event: write a flag to `sessionStorage` when the engine starts and clear it
   on `pagehide`. Two unclean starts in a row load the still version with a "Load 3D anyway" button.

Target: under 150 MB of textures on phones, under 200 MB on tablets.

## The crystal explorer on a phone

Its own page, `/[lang]/crystals/`, with one WebGL context and no page scroll. One finger can then pan the map as people
expect, and the story keeps the opposite rule. Link to it from the last chapter.

**Screen, 390x844**

- Map `100svh`. Top left: 44x44 back button. Top centre: a chip with the active mineral, 44 px high; it opens the filter.
- Right column above the sheet, 48x48 buttons, 8 px apart: locate, 2D/3D, layers. All within reach of the right thumb.
- First visit: one line in the sheet, "Tap a slope to see its rocks and what has been reported nearby."

**Bottom sheet, three heights**

| State | Height | Content |
|---|---|---|
| Peek | 96 px + safe area | Place or rock name, the likelihood in words, its honesty label |
| Half | 46svh | Why: rock unit, evidence for and against, number of documented finds, confidence |
| Full | `calc(100svh - 56px)` | Sources with links, collecting rules, access and safety, method |

- The sheet is not modal; the map stays usable at peek and half. Set the map's bottom padding to the sheet height so the pin stays visible.
- Drag only from a 48 px handle area, so content scrolling and sheet dragging never compete. The handle is also a
  button that steps through the heights, with Expand and Close buttons beside it. Escape closes. Move with
  `transform`, 220 ms; no animation with reduced motion.
- On tap: a pin and an outline of the rock unit, and the sheet opens at peek. Use a 22 px search radius for find markers.
  A tap on empty ground says "No data here", never "low".

**Honesty in the interface**

- Use words before colour: "Reported here", "Same rock as reported finds", "Possible", "No evidence". Never a bare
  percentage unless the model is validated and shows its error.
- Label the likelihood layer "modeled" or "interpreted" and documented finds "observed", as docs/03 requires.
- Three to five steps in the colour scale, readable without colour vision, with hatching for "no data".
- Blur sensitive or protected sites to the rock unit. Collecting rules need their own verified source; none was checked here.

**Location, opt in**

- Ask only when the locate button is tapped, never on load. First show, in the sheet: "Show where you are on this map.
  Your position stays on this phone." with "Use my location" and "Not now".
- One `getCurrentPosition` call, `enableHighAccuracy: false`, `timeout: 10000`, `maximumAge: 60000`. No tracking, no storage,
  no network request carrying the position. The usual tile requests still show roughly which area is viewed.
- Outside Val Gardena say so and leave the camera alone. If refused, offer place search. The whole tool works without it.

**Also needed**: a list view of the same results for screen readers and anyone who prefers it; a shareable URL holding the
mineral and map position but never the user's location; clear offline behaviour, as mountain coverage may be patchy.

## Order of work

1. Fixes 1 and 2: a few lines each. Then 11, 9, 8, 15.
2. Context loss, still images, memory budget (3, 4, 5).
3. The bottom sheet. It replaces popup, legend and credits on touch, and the explorer reuses it.
4. Landscape rule, then full-bleed cards together with the text edit.
5. Test on a real iPhone, a mid-range Android phone and an iPad before release. This audit cannot replace that.

## Acceptance checks

- One-finger drag of 150 px on the stage scrolls the page in all nine chapters; map centre unchanged.
- `map.getLayer('geology-line')` is true and the console shows no style errors.
- Every control on the stage is at least 44x44 px at 360 px width; no stage text under 12 px.
- Forcing context loss shows the still image within one second.
- Texture estimate under 150 MB at 390x844 and under 200 MB at 820x1180.
- At 844x390 at least 60% of the stage height is clear of panels.

Measuring scripts and captures (temporary): `C:/Users/Supm3n/AppData/Local/Temp/claude/s/485322450243/scratchpad/mobile/`.
