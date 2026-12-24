# 03 - Data and honesty policy

This project exists because most popular visualizations of deep time blur the line between data and decoration. We draw the line explicitly.

## Four labels

Every visual element on the site carries exactly one of these labels. In the story a short line at the edge of the picture says it in plain words ("Ice from a computer model"), always and without a press. One press on that line opens the panel with the label itself, the note, the source and the licence. Each card has its own source note.

| Label | Meaning | Examples |
|---|---|---|
| **Observed** | Measured today. | LiDAR terrain, glacier outlines. |
| **Modeled** | Output of a published numerical model, cited with version. A calculation of our own is not a published model. | Ice thickness from an ice-sheet model, plate positions from a rotation model, paleo-topography rasters. |
| **Interpreted** | Drawn by researchers from field evidence, published in a paper or map. | Geological map units (a researcher's map drawn from field evidence) and their stratigraphic ages, including ages this project derives from them (legend joins, deposit-type rules); ages the project withholds are not shown as colour. A score this project derives from a published map also belongs here, if it says so wherever it appears: "interpreted, scored by this project" (ADR 0007, ADR 0010). Triassic platform-and-basin sketch maps, stratigraphic columns, restored cross-sections.Fault traces. |
| **Illustrative** | Artwork or a schematic with no claim to spatial accuracy. | Reef life reconstructions, block diagrams, cartoon volcanoes. The living animal of the Seceda and its sea, with the line "Invented scene, real find": the bones in the stone show only what was found, what completes the body is visibly not stone. |

Two qualifiers may be added to a label where they help: **dated** (an observed or interpreted item whose age comes from a chronometer with a quoted uncertainty, e.g. cosmogenic exposure ages) and **compiled** (a harmonized multi-source database such as a glacier inventory or a proxy compilation). They refine a label; they never replace it.

If an element cannot be placed in one of these classes with a source, it does not ship.

## Rules

1. **Every dataset has a manifest** in `data/manifests/` before it is used: source URL, authors, version, license, download date, checksum, and the exact processing applied. See `data/manifests/TEMPLATE.yaml`.
2. **Every number in the narrative has a citation** in the timeline YAML or narrative front matter. Rounded numbers keep the precision of the source ("about 30 Ma", not "31.2 Ma" unless the source says so).
3. **Redrawn figures cite the original** by author, year, figure number, and license. We only redraw figures whose license permits derivative works (CC BY, CC BY-SA, public domain) or where we have written permission. Redrawings live in `assets/figures-redrawn/` with a sidecar `.md` file.
4. **Model outputs keep the caveats of the model.** When we show ice from an ice-sheet model, the legend says which model, which run, and what resolution. When we show plate positions, the legend names the rotation model.
5. **Disagreement is content, not noise.** Where sources disagree materially (for example on the cause of Ladinian magmatism or the timing of uplift), the narrative or its source note presents the alternatives.
6. **No interpolation that creates false detail.** Upsampling a 1-degree paleogeography raster to look like 30 m terrain is fabrication. Coarse data is shown coarse, or is used only for context views at the scale it supports. Moving a slice with the published rotations of the plate model it belongs to is allowed and labelled "modeled" (the slice itself keeps its own label: interpreted, or observed for today); morphing shapes freely is not.
7. **Research notes carry verification tags.** In `research/`, each cited fact is tagged `[verified YYYY-MM-DD]` (source opened and checked), `[from search, not opened]`, or `[unverified - from memory]`. Unverified claims never reach `content/`.
8. **No fact is published while its check is pending.** The build refuses it (docs/04 section 5.2).
9. **A score is not a probability.** A ranked score is shown in classes with words, with the recipe open to the reader, and never as a percentage or a chance.
10. **Licenses are respected in full**, including attribution text and share-alike obligations. The license register in `research/sources/` lists every dataset with its license and required attribution string.

## Review

No chapter has been reviewed by a geologist yet, and the site says so under "About the data". When one is, the sign-off goes into `review` in the chapter's file in `content/timeline`.
