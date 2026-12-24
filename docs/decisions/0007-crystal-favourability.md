# 0007 - Crystal favourability is a ranked score with the label "interpreted"

Date: 2026-12-24 - Status: accepted; recipe, classes, check and the ban on place lists superseded by [ADR 0010](0010-crystal-finder.md)

## Context

The owner asked for a map of Val Gardena and the Seiser Alm that shows how likely crystals are. Finds were written down, but nobody recorded where people looked and found nothing, the records cluster in a few places, and locality names are unreliable. No probability can be calibrated from that ([method and law note](../../research/geology/crystal-prospectivity-method-and-law.md), sections A1 and A2).

The result also needs an honesty label. "Modeled" means the output of a *published* model (docs/03). This score is ours.

## Decision

1. **A ranked score in three classes plus "Not assessed":** favourable, possible, no known reason. No percentage, and the words probability, chance, validated and accuracy are not used.
2. **Recipe:** host rock x (0.4 + 0.6 x exposure), cuts at 0.20 and 0.45, in docs/04 section 7.1. Host values rest on what the provincial map says about each unit. Distance to known finds, faults and dykes stay out, so the map cannot confirm itself. Nobody tunes the weights to catch more sites.
3. **Label: interpreted**, always with "scored by this project". The precedent is the ages that this project derives from published maps. docs/03 now covers scores as well.
4. **The recipe is open.** The place card shows the sum with its numbers, and the browser repeats it from the published planes.
5. **The four official sites are a consistency check, not a test.** The text says that 3 of 4 have favourable ground within 100 m, that 1 does not, and that some descriptions come from the same places.
6. **Look, don't take.** Collecting rules and the danger note are always visible. No location button, no routes, no coordinates that the source does not state itself.

## Consequences

- Within 250 m of an official site the place card leads with the site: two of the four score 0 at their exact point.
- A geologist still has to review the host values (VABc, VABd, WENa above all). Until then the page says "not yet reviewed by a geologist".
- The first formula (0.6 + 0.4 x exposure) is not used: it put all lava in the top class, even under flat meadow.
- The rules carry the date of the check and need a new check every year.
