# 0010 - The crystal finder: named places from rock and finds, both visible

Date: 2026-12-24 - Status: accepted - Supersedes points 1, 2, 5 and 6 of [ADR 0007](0007-crystal-favourability.md) as listed below

## Context

The owner rejected the first page ("the game is bad") and asked for "a system or something to maybe try and get an idea on where to find crystals", above all for people from Val Gardena. The first map gave one score for "crystals" from rock and slope. It knew nothing of bare ground, did not name a place, did not say which crystal, and its method note advised against any list of places.

## Decision

1. **Still a ranking, still "interpreted".** No percentage, no probability. Point 1 and 3 of ADR 0007 stay in this respect.
2. **Five kinds instead of one score:** zeolites and apophyllite; geodes with quartz, agate and calcite; calcite and dolomite in reef rock; celestine and baryte in reef boulders; pyrite (point 8). The sources support no more. Each host level carries its evidence.
3. **What shows at the surface counts, and slope alone no longer does.** Bare ground comes from the aerial photo of 2023, steep steps from the 2.5 m relief. Steep relief counts half: by eye, 19 of 28 steep volcanic cells that look overgrown in the photo still showed some rock.
4. **Loose blocks are a reason of their own.** Ground below a cliff counts if a block falling 0.75 m per metre can reach it (lower end of the reach angles in Copons et al. 2009, doi 10.5194/nhess-9-2107-2009), or if a stream with more than 10 ha of catchment brings stones from the rock.
5. **Named places.** 28 places, each with rock mark (0 to 3) plus finds mark (0 to 3). Both marks are always shown; the card says the rock and the signs in one line, and the full reasons with their figures open with one press. Finds never enter the rock score. Weak ground with a strong find stays on the list and says so; good ground without a find also says so. This replaces the advice "no best-spots list".
6. **The law decides what the list may say.** Every place carries the rules of its ground, the strictest first. A second ranking covers only ground outside the protected areas. No routes, no coordinates to copy, no finder's names; the danger text now names gullies, scree and cliffs, because the reasons point there.
7. **Nobody tunes the numbers to catch more sites.** Changes to the recipe came from looking at the ground, not from the list of finds. But the check below was run several times while the finder was built, so it is not blind. Its misses are printed in the text.
8. **Pyrite, added the same day on the owner's wish ("those cubic gold looking materials").** Our research found two reports in Val Gardena itself, balls at Ciampinoi (1935) and lumps on the Puez plateau (1928), and no report of cubes. So the page says that first, then shows the two places, then names the nearest recorded cubes outside the map with distance and what they look like; source and what is allowed there open with one press. The host level is 0.4, never "good ground", and pyrite never lifts a place in the general list: Ciampinoi and Puez stand at its end. Adding it changed no mark, order or outline of the 26 places before it.
9. **"Any" colours only ground of places on the list.** Before, whole faces of the Langkofel shone as good ground for calcite without a word about them. Choosing one kind still shows all of its ground.

## Checks, with their failures

- **Bare ground, by eye.** 60 random cells on volcanic rock or its debris in the 20 cm photo, not used for setting the limits, labelled blind by one person (the assistant that built the map): of 30 cells called bare (25 % or more) 20 were right, of 30 called covered 30 were right. False alarms: building sites, roads, dead spruces, dry grass. Such a half-and-half sample is not an error rate for the whole map. Afterwards the 84 largest bare patches were looked at one by one and 21 false ones taken out by hand (`NOT_ROCK` in `build_ground.py`); the 60 cells were not labelled again.
- **Shadow.** The photo cannot tell for about a third of the volcanic ground, and for up to 96 % of a place on a north slope.
- **One area hidden at a time**, rock only, against 2,000 random spots near paths: 10 of 17 known places have more good ground around them than three out of four random spots; luck gives about 4. The 17 are not independent: they form 8 areas, and at least one hit falls in 6 of them (Cipit, Frommer, Puflatsch, Jender, Piz Sella, Tubla). Molignon and Dialer (4 records) and Cuca are missed, and so are the two points of the Tschapit monument.
- **The first map scores 12 of 17 in the same check.** The difference is two records and says nothing, but the finder is **not** shown to be better at pointing to known sites. It is better at saying which kind, where exactly, why, and what the ground looks like, and its good ground is 4 instead of 13 km2.
- Host levels were partly learned from descriptions of the same areas. Hiding an area removes its evidence, but 0.4 "same eruption" stays, and that was our judgement.

## Consequences

- Photo and fine relief are not used in part of Trentino. Three places there are less certain and say so.
- Building sites and felled forest change. A new photo needs a new look at the bare patches.
- A geologist still has to review the host levels.
- The rules need a new check every year, as in ADR 0007.
- The page replaces the first one completely; the game with three flags is gone, and so are its files `classes.geojson` and `finds.json`.
- The reports of cubes outside the map are 90 to 170 years old. Nobody of this project has checked whether cubes are still there, and the page says so.
