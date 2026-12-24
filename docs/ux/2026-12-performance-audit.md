# Performance audit, December 2026

Measured 2026-12-24 on the live site and on the current build in `app/dist` (it is newer than all sources, so nothing was rebuilt).
No app code was changed. "Trial" means the built bundle or data was patched in a temporary copy and measured again.

## Summary

- The page text appears fast (LCP 0.8 s), but the stage stays empty for about 7 s on an emulated phone, and the finished first view takes 11 to 13 s.
- The first view costs 11.3 MB on desktop and 8.3 MB on a phone. A full read costs 57 MB on desktop. The ice chapter alone is 20 MB of that.
- Five trial changes together cut the first view to 4.3 MB (desktop) and 3.3 MB (phone), with no visible difference in the first-chapter screenshots.
- On a phone, a swipe that starts on the terrain does not scroll the page. The stage covers 55% of the screen.
- Idle behaviour is good: no draw calls and no animation frames once a chapter has settled. Keep it that way.

## Method and limits

- Headless Chrome over the DevTools protocol, own profile. Desktop 1440x900 at 1x, "hidpi" the same at 2x. Phone 412x915 at 2.625x, 4x CPU slowdown, Fast 4G (8.1 Mbit/s down, 165 ms latency).
- Host GPU is an RTX 5090 with a 240 Hz frame clock. CPU slowdown does not slow the GPU, so all frame times are a best case. Test on a real mid-range phone before release.
- "Useful view" = chapter 1 at its own camera, geology layer present, all tiles in view loaded.
- Full read = wheel scroll at about 1100 px/s with a 1.3 s pause per chapter. A slower reader finishes downloads that this run aborts.
- Live byte counts exclude aborted partial downloads, so they are a lower bound. GPU memory is computed from texture sizes, not read from the driver.
- Phone runs scrolled with wheel input, because the synthetic touch gesture did not move the page. Most results are 1 to 3 runs. Other work ran on the machine, so treat time differences under about 10% as noise.

## Baseline

| Measure | Desktop live | Phone live | Desktop local | Desktop 2x local |
|---|---|---|---|---|
| First contentful paint = LCP (a text paragraph) | 0.76 s | 0.83 s | 0.62 s | 0.50 s |
| Useful view | 11.8 s | 11.2 / 11.4 / 12.3 s | 1.8 to 2.5 s | 1.7 s |
| Bytes, requests to useful view | 11.3 MB, 103 | 8.3 MB, 86 | 11.5 MB, 103 | 12.6 MB, 103 |
| Full read | 56.9 MB, 472 | 16.7 MB finished, 395 (82 ice frames still loading at the end) | 73.0 MB, 721 | 74.6 MB, 596 |
| CLS over the full read | 0.246 | 0.062 | 0.247 | 0.247 |
| Slowest tested interaction | 16 ms | 216 ms | 24 ms | 48 ms |
| Longest main-thread task | 150 ms | 322 ms | 394 ms | 394 ms |

The live desktop time is limited by this connection to Cloudflare; the local time shows the page's own cost.

By type, live desktop, first view then full read: elevation 8.4 / 23.5 MB, ice 0 / 20.4 MB, globe colour textures 0.6 / 4.5 MB, geology 1.6 / 4.1 MB, GeoJSON 0.07 / 2.5 MB, plates 0 / 1.0 MB, JS 0.47 / 0.47 MB, normals 0.12 / 0.35 MB.

### Scrolling (frame times in ms)

| Chapter | Desktop 1x p50 / p95 / max | Desktop 2x p95 / max | Phone (local) p50 / p95 / max |
|---|---|---|---|
| Permian globe | 4.2 / 8.5 / 108 | 46 / 100 | 21 / 58 / 321 |
| Triassic globe | 4.2 / 8.4 / 25 | 46 / 129 | 29 / 92 / 100 |
| Jurassic-Cretaceous globe | 4.2 / 12.5 / 21 | 46 / 96 | 17 / 33 / 46 |
| Cenozoic globe | 4.2 / 8.5 / 17 | 33 / 79 | 21 / 46 / 100 |
| Reefs terrain | 4.2 / 16.7 / 33 | 17 / 25 | 8 / 29 / 83 |
| Collision terrain | 4.2 / 12.5 / 58 | 17 / 63 | 8 / 21 / 96 |
| Ice ages | 8.4 / **54** / 88 | **100** / 129 | 21 / 42 / 92 |
| Today | 8.2 / 12.5 / 29 | 21 / 38 | 13 / 21 / 79 |

Ice chapter, one 2 s scroll on unthrottled desktop: `getImageData` 521 ms, MapLibre's own premultiply loop 388 ms, `recolor` 79 ms, all on the main thread.

### Memory

| | Globe textures | Terrain textures | Both, end of read |
|---|---|---|---|
| Desktop 1x | 157 MB active, 45 MB paused | 156 MB (intro) to 323 MB (today) | 368 MB |
| Desktop 2x | 313 MB active, 112 MB paused | 160 to 311 MB | 422 MB |
| Phone | 157 MB active, 45 MB paused | 112 to 170 MB | 215 MB |

- Both WebGL contexts stay alive for the whole visit. The paused globe frees most textures; the paused terrain frees none.
- Of the terrain textures, 7 to 11 are 2048x2048 drape targets of 17 MB each (117 MB at the intro on desktop, 84 MB on the phone).
- JS heap 65 MB at the intro, up to 362 MB in the last chapter (desktop, before garbage collection); 25 to 60 MB when settled. MapLibre worker 38 MB.
- Idle, sampled for 2 s: 0 draws and 0 animation frames in 7 of 9 chapters. Reefs and collision were still finishing tiles and the geology key 3.8 s after a jump.

### JavaScript

| File | Raw | Live transfer | Unused after first view |
|---|---|---|---|
| terrain (MapLibre + engine) | 1010 kB | 275 kB | 59% |
| globe (three.js + engine) | 582 kB | 155 kB | 57% |
| MapLibre worker | 486 kB | 138 kB | 68% |
| Svelte client + Stage | 73 kB | 30 kB | about 40% |

Most of the unused part is library code that tree shaking cannot remove. Loading later helps more than trimming.
The MapLibre CSS is downloaded twice (`terrain.CKRTiAqP.css` in the page head, `terrain.PxdK6UrK.css` with the engine, 10.5 kB each).

### Tiles in view per chapter camera (desktop, settled)

| Chapter | Elevation for tint and shading | Elevation for the 3D mesh | Geology |
|---|---|---|---|
| Intro, z9.7 | 14 (z8 to 11) | 11 (z6 to 9) | 11 (z8 to 10) |
| Reefs, z10.4 | 18 (z9 to 11) | 10 (z6 to 10) | 10 (z8 to 11) |
| Collision, z8.9 | 11 (z8 to 9) | 11 (z6 to 8) | 11 (z8 to 9) |
| Ice ages, z8.9 | 16 (z8 to 10) | 11 (z6 to 8) | none |
| Today, z12 | 13 (z10 to 12) | 15 (z6 to 12) | none |

- Elevation tiles are lossless WebP, 512 px, up to 351 kB each (z8). Typical size 190 to 300 kB.
- Largest geology tiles, raw then live transfer: 10/544/363 is 882 kB, 383 kB. It holds 18,219 features but only 223 distinct units. 37% of the bytes are repeated attribute tags.

### Headers and hosting

- Live JS and CSS with a hash in the name are sent `max-age=0, must-revalidate`. `app/public/_headers` has no rule for `/_astro/*`.
- Data files get `max-age=86400`. Text types, `.pbf` and `.geojson` arrive zstd-compressed. HTTP/3 is used. There are no preloads.
- A repeat visit on the emulated phone takes 3.7 s and 37 kB, but 13 assets are revalidated in three waves of about 195 ms.
- Cloudflare Workers static assets: 20,000 files per version on Free, 100,000 on Paid, 25 MiB per file, 100 `_headers` rules [verified 2026-12-24, https://developers.cloudflare.com/workers/platform/limits/]. The build has 5,335 files (432.8 MB) and its largest file is 5.6 MB, so about 14,600 files are left on Free.
- When two `_headers` rules match, their values are joined with a comma; detach with `! Cache-Control` before setting a narrower value [verified 2026-12-24, https://developers.cloudflare.com/workers/static-assets/headers/].

## Trials

Useful view on the emulated phone, local server, 2 to 3 runs each:

| Trial (cumulative) | Time | Bytes | Requests |
|---|---|---|---|
| Baseline | 11.6, 12.9 s | 8.2 MB | 86 |
| A. Map starts at the chapter camera | 10.4, 10.5 s | 6.8 MB | 74 |
| B. + globe loads after the first view | 9.8, 9.9 s | 5.9 MB | 60 |
| C. + one elevation source instead of two | 7.3, 7.7 s | 3.9 MB | 47 |
| C + module preload and JSON preload | 7.9, 7.9 s | 3.9 MB | 47 |
| D. C + lighter data + default tile cache | 7.1, 7.9, 8.9 s | 3.3 MB | 47 |
| E. D + drape quality 1 on phones | 6.5, 6.5, 8.2 s | 3.3 MB | 47 |

Preload hints gave no measurable gain. Do not add them on this evidence.

Full read with trial D (desktop) and E (phone):

| | Before | After |
|---|---|---|
| Desktop first view | 11.5 MB, 103 requests | 4.3 MB, 61 requests |
| Desktop full read | 73.0 MB | 30.9 MB |
| Desktop ice chapter p95 | 54 ms | 12.6 ms |
| Desktop textures at the end | 368 MB | 301 MB |
| Phone first view | 8.8 MB | 3.3 MB |
| Phone ice frames delivered during the read | 1.6 MB of 20 MB | all of them, 2.9 MB |
| Phone textures at the end | 215 MB | 120 MB |

Phone frame times did not improve in trial E (globe chapters p95 38 to 96 ms). The overlay cost in fix 5 is separate and was not part of it.

## Fixes, ranked by measured gain

1. **Shrink the ice frames.** `data/scripts/quaternary/build_ice_frames.py:167` writes 640x465 lossless RGBA, but `app/src/lib/terrain/ice.ts:143-158` uses only the alpha channel, and the frames are rendered at 2x scale (`render_scale: 2`). All 120 frames: 20.4 MB now, 8.5 MB alpha only, 2.9 MB alpha only at 320x232. Check the look of the ice edge before adopting the smaller size.
2. **Use one elevation source.** `app/src/lib/terrain/index.ts:696-697` declares `dem` and `dem-terrain`. One source took the desktop first view from 39 to 22 elevation requests (6.7 to 3.0 MB). The code comment says MapLibre recommends two; the first-chapter screenshots match, the other chapters were not compared.
3. **Start the map at the chapter camera.** `app/src/lib/terrain/index.ts:1065-1070` opens at the centre of the data at zoom 8.3 and waits for `load` (line 1115) before the chapter camera applies. The wrong view is visible for a moment. Saves 1.5 MB and about 2 s on the phone.
4. **Load the globe after the first view.** `app/src/lib/story/controller.ts:170-171` and `199-203` mount it at once. Saves 0.85 MB and about 0.6 s on the phone. Creating the three.js context blocks the main thread for 400 to 475 ms on this host, so do it in an idle moment.
5. **Remove the blur behind the stage panels.** `app/src/styles/global.css:144-145`. Under phone emulation, globe scrolling went from 33.5 to 26.5 ms and from 25.7 to 18.8 ms mean per frame. Hiding the whole overlay gave 15 to 16 ms, so the time rail is worth a second look; `app/src/lib/i18n/client.ts:44,64` also builds a number formatter on every frame.
6. **Recolour ice frames in a worker.** `app/src/lib/terrain/ice.ts:143-158` and `239`. Pass MapLibre an ImageBitmap so that it can skip its own premultiply loop (not tested). About 1 s of main-thread work per 2 s of ice scrolling at today's frame size. Also cancel frames the reader has passed.
7. **Lower the drape quality on phones.** Set `map.terrain.qualityFactor = 1` after `load` (`app/src/lib/terrain/index.ts:1115`). Terrain textures at the intro went from 99.6 to 36.7 MB. It is a public but undocumented MapLibre property, so pin the version.
8. **Drop `maxTileCacheSize: 300`** (`app/src/lib/terrain/index.ts:1082`). Together with fixes 1 and 2, end-of-read textures fell by 67 MB on desktop. Not measured alone.
9. **Merge geology polygons per unit and tile.** `encode_tile` in `data/scripts/terrain/build_geology_pmtiles.py` (line 1181 on). Merging identical attributes drops nothing: 18,219 to 223 features in 10/544/363, raw size about half over 33 tiles, first-view transfer 1.55 to 1.27 MB.
10. **Round elevation to 1 m up to z9 and 0.5 m above.** 103 tiles: 26.5 to 21.3 MB (20% less). State the rounding in the dataset meta.
11. **Simplify the glacier outlines** by about 5 m. Lia: 5.6 to 2.5 MB raw; RGI: 2.6 to 1.7 MB raw. Together 1.9 to about 1.1 MB compressed. Scripts: `data/scripts/quaternary/build_lia.py`, `build_rgi7.py`.
12. **Cache hashed assets for a year.** Add `/_astro/*` with `Cache-Control: public, max-age=31536000, immutable` to `app/public/_headers`. Removes 13 revalidations; expected saving about 0.6 s on a phone repeat visit (estimated from the request timings).

Not measured as gains, but needed:

- **Let swipes on the terrain scroll the page.** `app/src/lib/terrain/index.ts:1090` sets `touch-action: pan-x pan-y` on the outer element, but MapLibre's CSS sets `none` on the inner canvas. A 250 px swipe starting on the stage moved the page 0 px; the same swipe on the text moved it 364 px.
- **Show a still image of the first view** until the map is ready. A WebP of the stage is 49 to 63 kB (phone) or 80 to 103 kB (desktop). It would fill the 7 s gap. Label it like the live view.
- **Stop the legend from shifting.** `app/src/styles/global.css:136,258`. The legend and `overlay-bottom` appear in 6 of the 8 desktop layout shifts.
- **Cut globe texture slots on phones** from 10 to 6 (`app/src/lib/globe/index.ts:207`): about 45 MB less, calculated.

## Budget for the next version

Same method and machine. "Shown" means a trial already reached it; "target" means it has not been tested.

| Measure | Desktop 1x | Phone emulation | Basis |
|---|---|---|---|
| LCP text | 1.0 s | 1.2 s | shown |
| Stage shows an image (poster) | 1.5 s | 2.5 s | target |
| Useful view | 2.5 s local | 7.5 s | shown (phone median) |
| Bytes, requests to useful view | 4.5 MB, 65 | 3.5 MB, 50 | shown |
| Full read | 31 MB | 17 MB | shown |
| Largest single chapter, first read | 7 MB | 4.5 MB | shown |
| CLS over the full read | 0.1 | 0.1 | target on desktop, shown on phone |
| Slowest interaction | 100 ms | 200 ms | shown on desktop, target on phone |
| Scrolling, p95 frame | 16.7 ms | 33 ms | desktop within 0.1 ms of shown, phone target |
| Longest task after the first view | 100 ms | 200 ms | target |
| Textures, peak for both engines | 310 MB | 200 MB | shown |
| Idle | 0 draws, 0 frames | 0 draws, 0 frames | shown on desktop |
| Files in the build | 15,000 of 20,000 | same | leaves room for a crystal layer |
| Largest file | 5 MB | same | target |

New layers for the crystal map must fit inside these numbers. Load them only when their chapter is near.
