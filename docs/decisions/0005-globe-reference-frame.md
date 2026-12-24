# 0005 - Globe geometry uses the PALEOMAP frame (Scotese and Wright 2018), superseding ADR 0003 for the globe

Date: 2026-09-06 - Status: accepted. Supersedes the "global backbone" clause of ADR 0003 for the globe view only.

## Context

The first plates build used Muller et al. 2019 (250-0 Ma, mantle reference frame) plus Matthews et al. 2016 (300-251 Ma). Overlaying its continent outlines on the PaleoDEM textures showed a mismatch of roughly ten degrees of latitude at 240 Ma and a visible rotation at 100 Ma: the PaleoDEM is built in the PALEOMAP reference frame, the Muller model in an optimised mantle frame. The model switch at 250 Ma also produced a 7 degree jump of the Dolomites marker. Measured Dolomites paleolatitude at 240 Ma: Muller 2019 1.4 N, Muller 2022 8.6 N, Merdith 2021 11.8 N, Scotese and Wright 2018 7.3 N; paleomagnetic measurements on Dolomites rocks give 27.5 N ± 4 (Maron et al. 2019).

## Decision

Everything drawn on the globe (paleogeography raster, continent and coastline outlines, plate boundaries, the Dolomites marker and its paleolatitude readout) comes from one model: **Scotese and Wright 2018 / PALEOMAP** (rotations, static polygons, continental polygons, topologies; CC BY 4.0; obtained via gplately's PlateModelManager as `scotese_and_wright2018`), for the whole 300-0 Ma range. The raster and the vectors then share a reference frame by construction.

Muller et al. 2019 and Le Breton et al. 2021 stay cited in the narrative for the Alpine kinematics (Adria, Piemont-Liguria) and remain available in `data/raw/` for future regional views. ADR 0003 stands for those uses.

## Consequences

- The paleolatitude readout is labeled "PALEOMAP model" and the Triassic chapter states that paleomagnetic data from the Dolomites themselves place the region about ten degrees further north than the displayed model. Disagreement is content, per the data policy.
- No model switch, no jump; one attribution line for the globe.
- Plate boundaries come from PALEOMAP topologies. The model has no topologies older than 100 Ma, so the globe shows no plate boundaries before 100 Ma, and the legend says so. Boundaries from another model are not substituted, because they would sit in a different reference frame than the continents (decided 2026-09-12 after the rebuild).
- The model has no subduction polarity and no separate coastline layer, so the globe draws no subduction teeth.
- Continental polygons (and their union, `landmass`) mark continental crust, not shorelines; at 240 Ma they cut through the painted land of the PaleoDEM. The globe therefore draws no continent outlines by default; the coastline visible on the globe is the sea-level colour step of the PaleoDEM texture (decided 2026-09-12 after inspecting overlays at 240, 100 and 20 Ma). Amended 2026-09-13: the plate-tectonic chapters (`content/timeline/01`-`04`) opt in to a faint `landmass` outline (opacity 0.28) to give the blurry PaleoDEM texture definition; it is continental crust from the same PALEOMAP model, labelled modeled and cited with the plate model. Block outlines remain an optional detail layer.
- The Dolomites trail shows only the last 30 Myr of drift before the displayed age (presentation choice, 2026-09-12). The full 300 Myr path is in an absolute frame; drawn in full over a young globe it ran across Africa and suggested the region had been there. Untyped ("other") model boundaries are drawn faint for the same reason: they are model edges, not mapped faults.
- Measured after the rebuild: Dolomites paleolatitude 7.28 N at 240 Ma, 28.67 N at 100 Ma, -9.93 at 300 Ma. Plate files are 27-83 KB each.

## Addition of 2026-12-24: movement between slices

The relief now moves between two 5 Myr PaleoDEM slices with the rotations of the same PALEOMAP plate model, instead of standing still and dissolving. At an exact 5 Myr age the picture is the original slice (interpreted; 0 Ma is ETOPO 2022, observed); the movement in between is modelled.

- Each cell belongs to its nearest plate; where the model has no plate, the two slices blend in place. No landmass outline is drawn. The change-over between two slices sits in the middle of the interval. Plate boundaries are shown only back to 100 Ma.
- Check over 60 pairs of slices, medians: RMS height difference 724.5 m in place, 447.5 m moved; changed coast 17.8 % in place, 11.0 % moved. The largest mismatch is 70 to 75 Ma near 11 N 78 E (34.3 % of land). Moving is worse than standing still only for 120 to 125 and 200 to 205 Ma.
- Where two slices disagree (Greater India near 50 Ma, Cimmeria at 200 to 205 Ma) a double coast is visible for a short time in the middle of the interval.

## Addition of 2026-12-24 (2): the ground is blended, the coast moves

Replaces the addition above. Its change-over in the middle of the interval was visible as a jump every 5 Myr, and nearest plates left double coasts. The rule that no coast is drawn which neither map has is lifted: a coast between two maps is computed, and labelled so.

- Between the plate polygons the movement is the mean of the plates around (weight 1 / distance^3), smoothed over 1.5 degrees, and the ground follows this field for 5 Myr. The width and the weight are choices of this project. Height, shading and the coast are blended, then coloured once. At an exact 5 Myr age the picture is still the original map.
- The way of the coast between two maps (docs/04 section 1.4) is the simplest one: evenly from one position to the other. It says nothing about when an area was really flooded. Large areas do change between neighbouring maps, for example 245 to 235 Ma around the Tethys, because the maps differ.
- The marker and the ground turn evenly between two maps. Inside an interval this is up to 0.65 degrees off the rotation model for the Dolomites plate (223 Ma); at every map it is exact. Until now the marker followed the model at every full Myr.
- Check over 60 pairs of maps, medians: RMS height difference 733 m in place, 469.5 m moved; changed coast 18.4 % in place, 11.2 % moved. The largest mismatch is 70 to 75 Ma near 11 N 78 E (34.7 % of land). Moving is worse than standing still only for 200 to 205 Ma. The ground under the marker stays within 0.10 degrees of it per interval.
- Measured in the picture (720 x 450, camera 20 N 25 E, 3000 steps of 0.1 Myr): largest mean change per step 0.64 of 255 levels, before 3.17; largest area that changes strongly 0.48 % of the picture, before 5.74 %; steps more than 1.5 times as strong as their neighbours 0, before 166.
- Land below sea level (Netherlands, Po delta) is told from sea with the present-day coastlines of Muller et al. 2019, in the 0 Ma map only. A mask, not a change of the reference frame.
- Sharper relief of today around the Alps comes from ETOPO 2022 and Copernicus GLO-30 and GLO-90 (docs/04 section 1.5).
