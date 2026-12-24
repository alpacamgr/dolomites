# Desktop audit and design direction (2026-12-24)

Scope: the live site at 1440x900, 1920x1080 and 1280x720, English only, headless Chrome on an RTX 5090
(so nothing here says anything about frame rate on normal hardware). No app code was changed.
Prototype pictures were made by changing paint values on the live page through its own `?debug=1` hook.

Captures: `C:/Users/Supm3n/AppData/Local/Temp/claude/s/485322450243/scratchpad/desktop/`
(`a1440`, `b1920`, `c1280` = current site; `proto`, `proto2`, `proto4` = prototypes; `refs` = other sites).
The scratchpad is temporary: copy anything worth keeping. Best three: `proto4/hero-title.jpg`,
`proto2/reefs-rock.jpg`, `proto4/vg-host.jpg`.

## 1. Short version

The data work is strong and the presentation hides it. The largest single gain is cheap: a darker rock palette,
one directional light, peak names, and one colour per chapter instead of the whole geological map.
All of that already renders in the installed MapLibre 6.7 with the existing tiles (see `proto2/sheet.jpg`).
After that: an opening screen, about half the words, a small key, and three things to play with.

Fix first, whatever the design:

1. **Chapter jumps land in the wrong place.** From the top, clicking "9" stops 1,344 px short, in chapter 8.
2. **The reef highlight is not the reefs.** It also paints lavas, tuffs and basin rocks.
3. **Six facts on the public page say "verification pending"**, which data-policy rule 7 does not allow.

## 2. First impressions, tested

| Impression | Verdict | Evidence |
|---|---|---|
| No opening moment | **True** | Page opens on a 1.7rem heading beside a map. `a1440/00-intro-p2.png` |
| No names on the mountains | **True, worse than stated** | `localities` exists as a layer, but no chapter lists it, and its CSS shows labels only on hover (`terrain/index.ts`, `.tg-marker-label{opacity:0}`). The text names Schlern, Latemar, Sella and Marmolada and the map shows none. |
| Muddy, plastic terrain | **True** | Causes: a green tint up to about 2,100 m, geology at 0.55 opacity over it, weak shadows (0.62 alpha), near-overhead light, pale fog. About 30% of the view is Quaternary yellow (measured in `2026-09-13-terrain-look.md`). |
| Legend covers a third of the stage | **Partly** | Legend is 360x369 px: 18% of stage area, 44-46% of its height. Legend plus time rail (600x160) cover **31%** of the stage. |
| Reads like a report | **True** | 1,960 narrative + 490 summary + 1,239 fact-card words = **3,689**. Most fact cards repeat the paragraph above them. |
| Terrain chapters look alike | **True for 1, 6, 7** | Same drape, same bearing (20), similar pitch. Chapters 8 and 9 differ. |
| Nothing to play with | **Mostly true** | Hovering a rock unit gives a good popup, and key rows highlight units. Nothing on screen says so, and there is no goal. |

## 3. Defects found on the way

**D1. Chapter jumps miss.** `section.chapter` uses `content-visibility: auto` with `contain-intrinsic-size: auto 1400px`,
but real heights at 1440 px are 1,395 to 2,096 px. Smooth scrolling aims at the estimated position.
Section top should land at y=56. On a fresh load, a jump to 9 settles at y=1400 with the counter at 8/9 (unchanged after 8 s),
and a jump to 6 settles at y=393. A second jump is right once the sections above have been rendered, so it is easy to miss
in testing. With `content-visibility: visible` injected, 9 and 6 both land at 56.
Fix: drop `content-visibility` on chapters. The text is small; the saving is not worth it.

**D2. Highlight against text.** Chapter 6 says colouring by unit "literally draws the reefs on the summits". The filter is by
age only (247-237 Ma). In the tiles around Val Gardena, 72 distinct unit records match, among them `Lave (VABa)`,
`Formazione di Wengen (WEN)`, `Formazione Buchenstein (BUC)` and `FORMAZIONE DEL MONTE FERNAZZA - Pillow-breccias`.
These are lavas and basin rocks, not platforms. Add an explicit unit list to the scene (candidates to be checked by a
geologist: Sciliar, Contrin, Catinaccio, and their members) and a second list for volcanics. This also makes a better
picture: reefs in one colour, lavas in another.

**D3. Pending facts are public.** Chapters 3 (1), 6 (2), 7 (1), 8 (2). Verify them or take them out.

**D4. Copy.** Chapter 8 opens "For the last chapter of the story", but chapter 9 follows. The first chapter spends most
of its 254 words on data sources before anything happens.

**D5. Tiny type.** Computed sizes: badges 9.3 px, chapter buttons 9.5 px, band names 10 px, ticks 10.2 px.
`--fg-faint` on the page background is 3.24:1. Floor for anything meant to be read: 12 px and 4.5:1.

**D6. Edge of the elevation data.** At pitch above about 65 a jagged pale band shows on the horizon: the page background
behind the end of the terrain. Setting the background colour to the fog colour removes it in the day look and
nearly removes it at dusk. Keep hero pitch at 66 or less, or cover the horizon with the title gradient.

**D7. Weight.** The first 9 seconds on the opening chapter moved about 9.5 MB in 92 requests, because the globe is
preloaded straight away. Load the opening terrain first; start the globe after the first scroll.

## 4. Comparable pieces

Opened in a browser on 2026-12-24 unless noted. NYT, Reuters Graphics and the Washington Post refused automated access,
and neal.fun showed a bot check, so **none of them were studied** and nothing below is attributed to them.

| Piece | What I saw | Take |
|---|---|---|
| [Life & Supercontinents](https://szupie.github.io/supercontinents) [verified 2026-12-24] | Quiet cream title page with a half-risen globe, then a dark stage. The three controls are written on the globe once. Names sit on the land. The age is one large number under the globe. | Title, then a change of ground. Teach the controls once, on the object. Age as display type. |
| [Its design notes](https://szupie.github.io/portfolio/life-and-supercontinents) [verified 2026-12-24] | Linear time with a magnified recent part; one colour reserved for interactive things; modern borders on old continents for orientation. | We already have the magnified axis. Adopt a reserved interaction colour, and today's coastline on the old globe. |
| [River Runner](https://river-runner.samlearner.com/) [verified 2026-12-24] | One instruction. A click drops rain and flies the camera to the sea, with a list of rivers and pause. | One verb per toy, and an answer that belongs to the place you clicked. Model for "Rock time machine". |
| [Ancient Earth](https://dinosaurpictures.org/ancient-earth) [verified 2026-12-24] | The question is the interface: "What did Earth look like [240 million] years ago?", plus city search. | Put a control inside a sentence. |
| [Human Terrain, The Pudding](https://pudding.cool/2018/10/city_3d/) [title screen only, verified 2026-12-24] | The real map sits faded behind a big title, two sentences and one button. | The opening uses the real map, not a stock picture. |
| [SRF: glacier loss on the map](https://www.srf.ch/news/schweiz/schmelze-in-den-alpen-so-zeigt-sich-der-gletscherschwund-auf-der-karte) [verified 2026-12-24] | Before/after sliders (1976/2021) in the text, years printed in the corners. | Swipe for Little Ice Age against today. |
| [Glaciers I Have Known](https://loomcollective.github.io/glaciers-field-sites/) [verified 2026-12-24] | Dark page, serif display, small terrain maps with peak names. | Even few labels make terrain a place. |
| [Rewind the Red Planet, how it was made](https://source.opennews.org/articles/how-we-made-rewind-red-planet/) [article, verified 2026-12-24] | Scroll position drives keyframes, one render loop, labels projected to the globe. | Several keyframes per chapter instead of one camera. |
| [Swiss-style shading, Jenny & Hurni 2006](https://mail.colororacle.org/berniejenny/pdf/2006_JennyHurni_SwissStyleShading.pdf) [verified 2026-12-24] | Colour depends on height **and** on exposure to light: yellowish sunlit slopes, cooler shadows, blue-green lowlands, contrast rising towards the summits. | The basis of the palette below. |

## 5. Art direction: "alpenglow on a printed relief map"

Two lights and no others. **Dusk** for the opening, the reef chapter and the crystal explorer. **Day** for uplift, ice and
today, where thin lines and ice must read. The light and tint are illustrative, so the key needs one line:
"Relief: observed. Light and colour: illustrative."

### Terrain values (tested, copy as they are)

```
DAY  color-relief stops
1 #4b5a50 | 400 #57665a | 900 #6d7867 | 1300 #868a74 | 1800 #a69f86 | 2100 #bfb096
2400 #d3c2a8 | 2700 #e2d5c0 | 3000 #efe7d9 | 3400 #fbf8f2
hillshade multidirectional, direction [315,270,45], altitude [38,45,60], exaggeration 0.62
highlight rgba(255,236,204,.55) (.12) (.05)   shadow rgba(38,44,72,.80) rgba(48,56,88,.28) (.12)
sky #9db3c6  horizon #e6dccd  fog and background #cfd3d6  blends .6/.6/.6

DUSK color-relief stops
1 #1d2730 | 400 #25313a | 900 #33404a | 1300 #46505a | 1800 #66686c | 2100 #8b7f78
2400 #b5988a | 2700 #d9b39b | 3000 #efcfb4 | 3400 #fdf0e2
hillshade multidirectional, direction [262,300,40], altitude [24,40,60], exaggeration 0.70
highlight rgba(255,190,140,.62) rgba(255,214,180,.10) rgba(255,255,255,.03)
shadow rgba(14,18,38,.85) rgba(20,26,50,.30) (.12)
sky #2b3a52  horizon #d9a183  fog and background #4a4552  blends sky .6, horizon-fog .35, ground .45
```

Keep exaggeration of the 3D surface at 1.0. Put both looks in `palette.ts` as `LOOKS.day` and `LOOKS.dusk`, with
`setLook(name)` in the engine and `look:` in each chapter's scene. Changing look between terrain chapters: 900 ms.
After any paint change call `releaseAllRTT()`, as the engine already does.

Recheck the ice ramp on the day palette; it was tuned against the old green.

### Geology: one idea per chapter

- Default: no drape. The rock colour is the relief.
- Chapter 6: reef units only, `#e0633a` at 0.78 (tested). Second beat: volcanic units in `#5fd0c5`.
- The full age map stays as one deliberate moment, "See every rock by age", which switches it on with its key.
- The official ICS colours stay where they are a standard: the time rail, the popup swatch and the full age map.

### Colour and type tokens

| Token | Value | Use |
|---|---|---|
| `--ink` | `#12151c` | page and panels |
| `--paper` | `#f4ede2` | text on ink (15.7:1) |
| `--paper-2` | `#b9b3a8` | secondary text (8.8:1) |
| `--glow` | `#f0a067` | only for things you can press (8.6:1) |
| `--crystal` | `#5fd0c5` | only crystals and their host rock (9.8:1) |

Sources and long reference text stay on a light ground: `#1d1f26` on `#f5f0e7`, 14.5:1.

Type: one serif for titles, age numerals and peak names; one sans for reading and controls. Suggested pair Source Serif 4
and Source Sans 3, self-hosted and subset (licence and Ladin glyph coverage not checked yet; need e with diaeresis).
Scale: hero 84/0.98, chapter title 44/1.08, age numeral 56/1.0 tabular, body 18/1.55, controls 14, notes 13. No tracked capitals.

## 6. Opening: `HeroIntro.astro`

Full viewport, real terrain, no header bar. Mock: `proto4/hero-title.jpg`.

- Camera: center 11.745, 46.545; zoom 11.3; pitch 66; bearing 170; dusk. View south over Seceda and Langkofel.
- Title, 64 px from the left, 72 px from the top: **"These mountains grew in a sea."** One sentence below:
  "Scroll through 300 million years, or go straight to Val Gardena and look for crystals."
- Two controls: "Start the story" (glow, filled) and "Find crystals in Val Gardena" (outline, crystal colour).
- Bottom left, 13 px: the relief source and the "light is illustrative" note.
- Hide peak labels that fall under the title; in the mock Marmolada and Piz Boè collide with it.
- Motion: bearing 176 to 170 over 6 s, once. None with reduced motion.
- First paint: a pre-rendered AVIF of the same camera (target under 180 KB), swapped for the live map when its tiles are in.
- On scroll the title fades over the first 40% of the viewport, the camera rises, and time runs back on the way to the globe.

The present chapter 1 goes. Its data-source text moves to an "About the data" section before Sources; the four labels are
taught by the key the first time each one appears.

## 7. Reading rhythm

Full-bleed stage. Text sits in a 400 px column, 64 px from the left, as separate cards on `rgba(18,21,28,.90)`, 28 px padding.
No `backdrop-filter`: it is expensive over a constantly redrawn canvas.

| Width | Card column | Clear stage |
|---|---|---|
| 1280 | 360 px, left 40 | 880 px |
| 1440 | 400 px, left 64 | 976 px |
| 1920 | 440 px, left 96 | 1,384 px |

A chapter is one title card and 3 or 4 **beats**. A beat is at most 45 words, one claim, and one change on the map.
Leave 70vh between beats so the picture is alone for a moment. Target 1,700 to 1,900 words overall, from 3,689.
Camera targets must be offset for the card column with MapLibre `padding: { left: 480 }`.

Scene format: `scene.beats: [{ id, camera, look, layers, highlight, labels, time }]`. The controller already finds the active
section; let it find `[data-beat]` the same way.

Example, chapter 6 "Platforms turned to mountains":

1. Dusk, whole massif, names on. "Schlern, Latemar, Sella, Marmolada: each began as a platform in a warm sea."
2. Reef units light up. Labels limited to the platforms named.
3. Fly to Schlern, zoom 12, pitch 62. About 800 m of preserved thickness, drawn as a bar against the slope (source pending, see D3).
4. Lavas light up in crystal colour. "Between the reefs, lava ran into the sea. Its gas bubbles are where the crystals grew." Button: "Look for them".
   The second sentence needs a source before it ships.

Fact cards become a **SourceNote**: one small "Source" control per beat, opening the citation, the exact value and its uncertainty.

## 8. Map labels: `peak-labels` layer

A MapLibre symbol layer. It rendered in 6.7 with a local font and no glyph server (`text-font: ['Georgia']`), so no external request is needed.
`symbol-height-offset` (since 6.6) lifts names off the rock.

```
text-field name + "\n" + height; text-size z9 12, z11 15, z13 18; text-anchor bottom; text-offset [0,-1.2]
symbol-height-offset 120; colour #fff8ee; halo rgba(18,22,34,.75) 1.4 blur .6; symbol-sort-key by rank
```

- Names in the page language with the Ladin name second in Val Gardena ("Langkofel / Saslonch").
- At most 8 names per beat, chosen in the scene, plus a one-pixel leader line to the summit.
- Not tested: whether names on the far side of a ridge are hidden. Check before shipping.

Coordinates: `content/localities.yaml` has 11 places, only a few of them summits. Wikidata has German, Italian and Ladin names, positions and
heights for about 30 summits around Val Gardena [verified 2026-12-24, SPARQL query], for example Langkofel/Sassolungo/Saslonch
Q1805312 (46.524722, 11.735278, 3181 m), Seceda Q2263528 (46.600588, 11.725794, 2519 m), Sass Rigais Q1935898
(46.608869, 11.767022, 3025 m). Some have two positions, and Pisciadu has two heights (2985 and 2817 m), so each needs a check against the DEM.

## 9. Key and time rail

**`MapKey.svelte`** replaces the open legend. One line at bottom right, 36 px high: the 1 or 2 colours in use, their names, and the label
word ("Middle Triassic reefs, interpreted"). Clicking opens a 320 px sheet with sources, scale notes and, on the full
age map only, the period rows. Target: at most 3% of the stage closed. "Data & credits" moves into the same sheet.

**`TimeRail`** becomes a full-width bar along the bottom, 44 px high: period band, marker, chapter stops at 24 px hit size.
Ticks and the globe/terrain lanes appear on hover or focus. The age leaves the bar and becomes a 56 px serif numeral at top right with the
period name below. Keep the broken axis, the stepper and the keyboard handling; they are good.

**Header**: transparent over the hero, then 48 px: site name, "Val Gardena crystals", Sources, language.

## 10. Things to play with

1. **Rock time machine** (build first). Click any mountain: "This rock formed 247-237 million years ago. Go there."
   The globe opens at that age with the Dolomites marker. Uses the existing unit ages, popup and globe. Undated or withheld units say
   so and offer no jump. Outside the 300 Ma window: say it is older than the story. Show the interval and never a single year.
2. **Guess the latitude** (chapter 3). Drag the Dolomites along a line of latitude for 240 million years ago, then reveal the answers.
   The narrative already holds them: about 1, 7 and 12 degrees north from three models, 16 to 18 from rock magnetism. No single winner:
   the lesson is that science disagrees, which suits the honesty policy.
3. **How deep was the ice here?** (chapter 8). Point at a place, drag time, and an ice column rises to its modelled thickness.
   Read from the published frames. Always "about", always "model, 1 km grid", and never sampled finer than the grid.
4. **Then and now** (chapter 9). A swipe handle: Little Ice Age outline on one side, today on the other, years in the corners.
   The outline is interpreted; do not draw invented 1850 ice surfaces, only the area.

Keep a small "field notebook" (localStorage, no account): rocks opened, guesses made, minerals found. It gives the toys a common thread.
Each toy needs a keyboard path and must work without hover.

## 11. Val Gardena crystal explorer: `/[lang]/val-gardena/`

A separate page sharing the terrain engine, so the story stays light. Entrances: the hero button, beat 4 of chapter 6, the header, and the end of the story.
Entering from chapter 6 keeps the camera: fly 2.4 s from the reef view to the explorer view, the text column becomes the panel.

**Say "favourability", not "probability".** A percentage would need a systematic record of searches with and without finds, which
we do not have. Show 4 classes with words: *low, some, good, best documented*. If the data team can calibrate a real
probability, the design holds and the words change.

Why it is credible here: the Museum Gherdëina's geology site describes specimens by place [verified 2026-12-24,
[page 1](https://geo.museumgherdeina.it/index.php/en/taxonomy/term/380), [page 2](https://geo.museumgherdeina.it/index.php/en/taxonomy/term/381)]:
analcime and apophyllite at Frommer Lahn, agate and quartz geodes in pillow lavas at Dialer, chabazite at Pufler Loch, analcime at Jender valley,
calcite on dolomite at Molignon. The site calls Jender depleted by collectors. Our tiles already map the volcanic units around Seiser Alm
(`proto4/vg-host.jpg`; units matched by name, VAB and Fernazza, to be confirmed by a geologist).

Layout at 1440:

- Full-bleed dusk terrain; center 11.665, 46.545; zoom 11.7; pitch 58; bearing 160 (looking south from above the valley).
- `CrystalPanel`, left, 380 px: heading "Where could crystals be?", mineral chips (All, Analcime, Quartz and agate, Chabazite, Calcite ...).
- `FavourabilityLayer`: `#1f4a52`, `#2f7f80`, `#5fd0c5`, `#c8f5e6` at 0.70 over the relief. Low is nearly invisible so the mountain stays visible.
  Areas with weak evidence get a hatch: low evidence is not low chance.
- `WhyHere` card on click: class in words; host rock and its map scale (interpreted); documented finds nearby (observed, source); slope and scree from the
  DEM (observed); and "What we do not know". Each line shows its contribution as a small bar.
- Finds are drawn as named soft areas, not pins, because the sources name places and give no coordinates. This also protects sites.
- `RulesNote`, always visible: collecting rules, nature park, private land, rockfall. A 1977 provincial law (no. 33) reportedly requires a permit
  [from search, not opened]. **Get the current law from the province before launch.** The page is for looking, not a route guide.
- Play: "Hunt": choose a mineral, place three flags, then reveal the layer and the reason for each flag. Score by class, never by "you found one".
- Specimen pictures: ask the museum. Until then use drawings labelled illustrative.

**Detail needed.** Elevation tiles stop at zoom 12 (about 13 m per pixel here), so slopes go soft in this view. Add zoom 13 for
11.55-11.90 E, 46.48-46.66 N: roughly 63 tiles, about 12 MB on disk at the present average size. The 10 m source supports it.

## 12. Transitions

- Terrain to globe: keep the two-phase fade, but fade to `--ink`, 260 + 380 ms, and run the age numeral through it.
- Between beats: 1,400 ms ease in-out for near moves, 2,200 ms for flights over about 20 km, at most one move per beat.
- Highlights fade in over 500 ms after the camera arrives, then labels over 250 ms.
- Reduced motion: cut the camera, keep the fades at 150 ms or less.

## 13. Remove

- The open legend with its 12 rows, its amber scale note and the "Data & credits" button.
- All 35 fact cards as cards; the summary paragraph above each chapter, which repeats the text below it.
- The all-ages drape on chapters 1 and 7, the hatched gaps and the dashed extent line in the story (keep both on the full age map).
- The tagline, `--fg-faint`, tracked capitals, panel blur and `content-visibility` on chapters.
- `.tg-marker` dots with hover-only names.
- The hypsometric green.

## 14. Order of work and checks

| Step | Done when |
|---|---|
| 1. D1-D4 | Jumps to all 9 chapters land within 2 px; no "pending" text; reef list reviewed |
| 2. Looks, single highlight, peak names | Captures match `proto2/sheet.jpg`; at least 4 names in every terrain beat |
| 3. `MapKey` and bottom rail | Overlays cover at most 12% of the stage (now 31%); nothing under 12 px |
| 4. Hero | Title readable before WebGL is ready; no pale band at the horizon at the three sizes |
| 5. Beats and shorter copy in en/de/it | At most 1,900 English words; no beat over 45 |
| 6. Rock time machine, then latitude guess | Works by mouse, touch and keyboard |
| 7. Crystal explorer | Every line in `WhyHere` has a label and a source; rules checked with the province |

Not covered: frame rate on ordinary laptops, German and Italian lengths, screen readers, Safari and Firefox.
