# Crystal map for Val Gardena: honest method, collecting law, safety text

Research note, 2026-12-24. Research only: no app code, data or manifests were changed.
Tags: `[verified 2026-12-24]` = I opened the source; `[from search, not opened]` = seen only in search results;
`[computed 2026-12-24]` = my own calculation on project data (throw-away scripts, section A7); `[judgement]` = my choice, no source.
**Second pass, 2026-12-24:** an independent check re-opened the laws and re-ran the prototype. It changed the scoring formula, downgraded the validation and closed the Seiser Alm question. Its changes are marked `[2nd pass]`.

**Superseded in part, 2026-12-24:** the recipe of A4, the check of A5 and the advice against lists of places (end of B5) describe the first map. The finder uses ADR 0010. Law (part B) and safety (part C) stay valid; the finder shows the longer safety text.

## Bottom line

1. **Do not use the word "probability".** Call it **crystal favourability**, a ranked score in three classes. With this few, clustered, collector-made records nobody can calibrate a probability.
2. **The map is a host-rock map with a terrain correction.** Ship two terms: host rock x exposure. The first formula, `0.6 + 0.4 x exposure`, was faulty: every lava cell came out "Favourable" even on flat, covered meadow. Use `0.4 + 0.6 x exposure`. [2nd pass]
3. **The comparison with known sites is a consistency check, not a validation.** 3 of 4 official crystal sites have top-class ground within 100 m, but the check is partly circular and the four sites are really two places (section A5). [2nd pass]
4. **About 88 % of the top-class ground inside South Tyrol lies where no collector permit can be issued** (nature park or Seiser Alm plan). The Seiser Alm plan also bans collecting in its own text (section B2). [2nd pass] This must be a "where crystals grew, and why" map, not a collecting guide.
5. South Tyrol: fossils are banned, minerals need a permit, and the law sets **no daily kilogram allowance**. The "5 kg a day" rule is Trentino's.
6. **Version of the South Tyrol law:** the province's portal (lexbrowser) is still down, but an archived copy of the official page from 14 April 2024 has Art. 23-25 and 30-32 word for word as quoted here, and an archived copy of Art. 24 from 8 August 2025 is identical. No later change of Art. 23-25 was found. Re-check once the portal is back. [3rd pass]

---

# PART A. Method

## A1. Which family of methods fits

| Approach | Needs | Fit here |
|---|---|---|
| Weights of evidence, logistic regression | Known points for training; logistic regression also needs absences or random "non-sites" | Poor. Too few points, clustered, no true absences |
| Fuzzy logic, index overlay, expert weights | Stated expert reasoning per layer, no training points | Good. Every weight can be shown to the visitor |

- Arc-SDM documentation: weights of evidence and logistic regression need a training-point theme; fuzzy logic does not, and its memberships rest on expert opinion. [verified 2026-12-24] https://www.ige.unicamp.br/sdm/doc/documentation/sdmthds.htm
- Data-driven work with few points has been published. Carranza (2004), Natural Resources Research 13, 173-187: 12 porphyry copper prospects in about 920 km2; the model marked 30 % of the area, with 83 % success rate and 73 % prediction rate. [verified 2026-12-24, abstract only] https://link.springer.com/article/10.1023/B:NARR.0000046919.87758.f5
- So "too few points" alone is not the argument. The argument is few **plus** clustered **plus** collector-biased.

## A2. Can "probability" be defended? No

1. **The number depends on the cell size.** Arc-SDM: "the values of probability will change with the choice of unit cell area." [verified 2026-12-24, same page] Here, 4 sites in 263.8 km2 give a prior of 0.000006 per 20 m cell but 0.00015 per 100 m cell. [computed 2026-12-24]
2. **Presence-only records cannot give a base rate.** Nobody recorded where they looked and found nothing.
3. **Collector bias is mixed into the pattern.** Phillips et al. (2009), Ecological Applications 19(1), 181-197: occurrence collection is often biased toward easily accessed areas; they propose background points with the same bias. [verified 2026-12-24] https://www.whoi.edu/cms/files/Phillips_EcolApp_2009_53454.pdf Botella et al. (2020), PLoS ONE 15(5), e0232078, find no background choice immune to estimation bias. [verified 2026-12-24] https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0232078
4. **Locality names are unreliable.** Himmelbauer, on the South Tyrol zeolites, says locality details are often imprecise and that local dealers gave false ones to protect their sites. [verified 2026-12-24] https://www.zobodat.at/pdf/MNVUniWien_8_0089-0097.pdf (pp. 89-97; the ZOBODAT record gives 1910, a search summary said 1908)
5. **Sites get worked out.** Museum Gherdëina says the pre-1900 datolite site near the Jender valley is depleted. [verified 2026-12-24] https://geo.museumgherdeina.it/en/node/193 A favourable rock is not a find today.

What the score can mean: Fabbri and Chung (2008), Natural Resources Research 17, 107-118, on predicted relative values: "The only meaning of such relative values is their rank." [verified 2026-12-24, abstract] https://link.springer.com/article/10.1007/s11053-008-9072-y

### Wording to use

| | Use | Avoid |
|---|---|---|
| EN | Crystal favourability | probability, chance, likelihood, "you will find" |
| DE | Kristall-Eignung (native check needed) | Wahrscheinlichkeit, Fundchance |
| IT | Favorevolezza per i cristalli (native check needed) | probabilità, possibilità di trovare |

One-line explainer: *"This map ranks places by rock type and by how much bare rock the slope is likely to show. Geologists describe crystal-lined cavities in some of these rocks. The map does not say you will find any."*
The earlier wording ("match the places where crystals are documented") suggested the map was fitted to finds. It was not. [2nd pass]

### Classes, uncertainty, label

- **Three classes: "No known reason", "Possible", "Favourable".** No percentages, no smooth rainbow ramp.
- **On a click, never show a bare "No known reason" next to a documented site.** At their exact points, two of the four official sites (P14, P15) score 0, one is "Possible" and only P13 is "Favourable". The mapped boundary and the site position both have errors, so the panel must also say what lies within 100 m, for example "Lava is mapped 57 m from here", and show the documented site. [2nd pass, computed]
- A fourth class ("very favourable") is not supported: when all weights were varied, the two upper classes of a 4-class map kept their class in only 53 % and 77 % of runs (first formula). Merged, the top class held in 89 % (both formulas). [computed 2026-12-24]
- **The middle class is soft** (68 % agreement; only 7 % of its cells are stable in at least 80 % of runs). Hatch it, or draw it lighter, and say "could move up or down". [computed 2026-12-24]
- Grey "not assessed" for unmapped ground. Never let missing data look like "no".
- **Label problem to settle.** docs/03-data-policy.md defines "Modeled" as output of a *published* model. This score is ours, so that label does not fit. The policy's "Interpreted" row already covers values this project derives from a published geological map (ages by legend join), which is the closest precedent, but a score is a step further. Suggest **Interpreted**, with the text "scored by this project from the provincial geological map and terrain", and record it in an ADR.

## A3. Inputs we really have

| Input | Source | State |
|---|---|---|
| Host-rock unit | CARG `GeologicalUnits-Detailed`, survey 1:10,000, CC0 | On disk, with unit text in DE and IT. It reaches past the province border onto the Trentino (Fassa) side (35 km2 of the test area), although the manifest caveat says South Tyrol only [2nd pass, computed] |
| Contacts, faults, thrusts | WFS `p_bz-GeologicalMap:StratigraphicAndTectonicBoundaries-Detailed` | Works. **One request over the whole area was silently capped at about 5,250 lines; fetch in tiles** (16 tiles gave 21,885) [verified 2026-12-24] |
| Dykes and laccoliths | CARG unit `fo` (polygons) | On disk, 0.28 km2 in the test area |
| Slope, streams | TINITALY 1.1, 10 m, CC BY 4.0 | On disk. A faint vertical seam shows in the hillshade; check it before display |
| Official mineral sites | WFS `p_bz-TerritorialPlans:LandscapePlan-NaturalMonuments-Points`, note "Mineralienfundstelle" | 6 in the area, 4 of them crystal sites |
| Parks, UNESCO, Seiser Alm plan | WFS `LandscapePlan-NationalAndNaturalParks`, `p_bz-Nature:UNESCO-Sites`, `LandscapePlan-Limits` (TYP_NUM 7) | Works [verified 2026-12-24] |

WFS base: https://geoservices1.civis.bz.it/geoserver/ows . The new layers need manifests and a licence check before use.

### The official crystal sites (all are protected natural monuments)

| Code | Name | Lon, lat | Minerals in the official record |
|---|---|---|---|
| 033_P13 | Die Lafreider Höhl, Schlucht des Frötschbaches | 11.59761, 46.51762 | analcime, apophyllite, natrolite |
| 033_P14 | Tschapitfundstellen | 11.60598, 46.51846 | calcite, natrolite, analcime, apophyllite, quartz, celadonite |
| 033_P15 | Tschapitfundstellen | 11.60341, 46.51403 | same as P14 |
| 033_P16 | Fundstellen an den schwarzen Hängen | 11.65109, 46.50337 | mainly quartz; the Italian text says druses and geodes with inclusions |

[verified 2026-12-24] Records: https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1872 (also 1873, 1874, 1875).
Not used: 110_P03 (bean ore) and 110_P01 (Monte Pez dolomite ruin), which are not crystal sites.

### Named finds with no coordinates (do not invent any)

Museum Gherdëina names: Frommer Lahn (66 cm analcime and apophyllite piece, found 1966), Jender valley (analcime, datolite), Pufler Loch / "Planruf" (chabazite, stilbite variety "puflerite"), Dialer (quartz and agate geodes), Gardejea-Curasòa (smoky quartz geode), Molignon (calcite up to 50 cm in a dolomite cavity). [verified 2026-12-24] https://geo.museumgherdeina.it/en/taxonomy/term/382
Himmelbauer adds Frombach, Cipit and Tschapitbach. Use these as text or as wide areas unless a source gives a position.

## A4. Scoring recipe (recommended version)

Grid 20 m, EPSG:25832. Test area E 697000-716000, N 5151500-5166000.

```
score = Host x (0.4 + 0.6 x Exposure)          range 0 to 1
class = "No known reason" < 0.20 <= "Possible" < 0.45 <= "Favourable"
```

**Why the formula changed [2nd pass, computed].** With `0.6 + 0.4 x Exposure`, lava (host 1.0) never scored below 0.60, which is above the 0.45 cut. So 100 % of the lava was "Favourable", 22 % of it with exposure exactly 0, and on ground with any host value the class matched a map without the exposure term in 94 % of cells. The panel would have shown a terrain sum that could not change the answer. With `0.4 + 0.6 x Exposure`, lava on ground with no exposure drops to 0.40 = "Possible" (24 % of the lava), and no top-class cell has zero exposure. The change was made for that reason, not to fit the sites: the same 3 of 4 sites are captured before and after.

**No double counting, with one caveat.** Host and exposure use different data (rock map, terrain). But the rock map already separates bedrock from loose cover, so "mapped as bedrock" and "steep" overlap in meaning. That is one more reason to call the result a rock map. Faults, dykes and nearby finds stay out, so no evidence enters twice there.

**Host, on mapped bedrock**

| Unit | Host | Evidence | Strength |
|---|---|---|---|
| VABa, lavas | 1.0 | The map's own text: "cavità di degassamento con minerali di neoformazione (zeolite, feldspati, quarzo, solfati)", i.e. gas cavities with zeolites, feldspars, quartz, sulphates. Himmelbauer lists zeolites from the same melaphyres | Strong |
| VABc, pillow breccias | 0.7 | Text names pillow breccias but no crystals | Inferred |
| VABd, hyaloclastites, tuffs, sandstones | 0.4 | Text names crystal tuffs, not cavities. Himmelbauer found 1 mm phillipsite in a melaphyre-tuff block (Durontal) | Weak |
| fo, dykes and laccoliths | 0.4 | Text says compact and homogeneous, with contact aureoles | Weak |
| everything else | 0 | No statement found | Means "no known reason", not "none" |

The unit texts were read in the CARG file on disk. [verified 2026-12-24] The numbers 1.0 / 0.7 / 0.4 are [judgement]; only their order rests on the evidence.

**Host, on loose ground (scree, fans, landslides, moraine):** `0.6 x the mean host value of the upslope catchment` (lava counts 1.0, tuff 0.4, other rock 0), using D8 flow on the 20 m terrain. Fill the terrain pits first: the prototype did not, and its largest streams broke off at 83 pits, although filling them changed the class of only 0.04 % of cells. [2nd pass, computed] This is how "fresh scree below host rock" enters. The 0.6 is [judgement]: the block has moved and its source is mixed. It misses glacier-carried blocks.

**Exposure, 0 to 1:** the larger of (a) slope, 0 at 15 degrees or less rising to 1 at 35 degrees or more, and (b) 1 within one cell of a stream with more than 10 ha of catchment. It stands in for "rock you can see". It is a proxy: forest and meadow on steep ground are not removed, and on loose ground a steep slope means scree, not exposed rock (loose ground is about 2 % of the top class). [judgement]

**Not in the score, on purpose**

- **Distance to documented sites.** It would make the map confirm itself. Show it as a separate line: "Documented site 420 m away".
- **Faults, dykes, lava contacts.** Tested below; no local source links them to the cavity crystals. Show as context lines only.
- **Reef cavities with calcite** (CAT, CAT1, TRR). The unit texts mention cement-filled cavities and the museum documents Molignon. This is a different process, with no official test point, so make it a **separate, unscored overlay**: "calcite cavities possible".
- **Theis (Tiso) geodes.** Outside the test area and in different volcanic rock; I did not verify the host unit. Needs its own row if the area grows.

### Four-term version, tested and rejected

Tested against the first two-term formula. Dropping terms because they did not help at the four sites is itself a choice made with the test points; the better reason is that no local source links them to the crystals.

`Host x (0.5 + 0.3 Exposure + 0.1 Fault + 0.1 Dyke-or-contact)`, where Fault falls from 1 to 0 over 200 m and the last term over 200 m from a dyke or 100 m from a lava edge.

| Change | Overlap with the four-term top 5 % of area |
|---|---|
| drop faults | 0.98 |
| drop dykes and contacts | 0.87 |
| drop exposure | 0.76 |
| drop faults and dykes (the recommended recipe) | 0.86 |

[computed 2026-12-24; Jaccard overlap, 1.0 = identical]

## A5. Consistency check on the prototype (not a validation) [2nd pass]

Mapped area 263.8 km2, of which 57.4 % is loose Quaternary ground. Lava polygons cover 12.7 km2. "Favourable" covers 5.1 % of the area (13.5 km2), "Possible" 3.5 %. [computed 2026-12-24]

**Capture of the 4 official sites by the top class.** Random ground gets the same search radius, which is the fair comparison. First-formula values in brackets.

| Search radius | Sites captured | Whole area captured | Seiser Alm plan captured |
|---|---|---|---|
| 0 m | 1 of 4 | 5.1 % (6.6) | 9.5 % (13.7) |
| 100 m | 3 of 4 | 14.2 % (15.0) | 24.8 % (27.2) |
| 200 m | 3 of 4 | 21.4 % (21.8) | 35.4 % (36.7) |
| 300 m | 4 of 4 | 27.6 % (27.8) | 43.9 % (44.5) |

- Getting 3 of 4 by luck at 100 m: about 1 % against the whole area, about 5 % against the Seiser Alm alone. The second is fairer. Both figures assume four independent sites, which is false.
- **There are two places, not four.** P13, P14 and P15 are 531 to 649 m apart; P16 is 3.8 km from the nearest. Two places both landing near top-class ground on the Seiser Alm by luck: about 6 %.
- **The check is partly circular.** Lava gets host 1.0 partly because Himmelbauer lists zeolites from Cipit and Tschapitbach. P14 and P15 are the Tschapit sites. The evidence that set the weight and the points that "confirm" it overlap.
- **The one site outside that overlap, P16, is not caught by lava at all.** With lava alone as the top class only P13 and P15 are captured; P16 is captured through a nearby pillow breccia, whose 0.7 is [judgement].
- **The honest miss:** P14 falls on Marmolada Conglomerate (WENa), 233 m from mapped lava, and scores 0. WENa was not added afterwards, because tuning to the test points would ruin the check.
- Terrain adds little: with the first formula, best rank within 100 m improves from 11.5 / 11.5 / 14.5 % (host only) to 7.7 / 7.7 / 13.3 % (P13 / P15 / P16). Slope alone does no better than about 53-61 %.

**What may be said in public:** "The rock types were chosen from geologists' descriptions. We then looked at 4 protected crystal sites: 3 have favourable ground within 100 m, 1 does not. Some of those descriptions come from the same places, so this is not a test of the map." Do not write "validated", "tested" or "accuracy".

**Before release**

1. **The occurrence list cannot supply an independent test yet.** In `val-gardena-crystal-occurrences.json` only the four monuments inside the test area have a stated error as small as 100 m, and that figure is this project's estimate because the register gives none; the other finds are named places with 500 to 3,000 m uncertainty, and many come from the same Seiser Alm sources that set the weights. Show them as context. [2nd pass, computed]
2. Skip the success-rate curve: with four points in two places it would look like proof and be none. Draw one only if about ten or more well-placed sites turn up that were not used to choose the weights. The number ten is [judgement].
3. Leave-one-out only matters once something is fitted; nothing is fitted here. If a proximity or data-driven layer is ever added, leave out whole **clusters** (for example 2 km blocks), not single points.
4. Use a bias-matched background: compare only with accessible ground, or with the Seiser Alm plan area.
5. Publish the count, the miss and the overlap, using the sentence above.

**Sensitivity.** 300 runs varied host values by +-40 %, the exposure share from 0.4 to 0.8, the loose-ground factor by +-50 % and the slope limits by 5 degrees. The three-class map kept its class in 100 % / 68 % / 89 % of cases (low / middle / top). The 100 % is built in, because almost all low cells have host value 0 in every run. This measures how much the weights matter, not whether the map is right. Do not quote the top-10 % overlap of 0.99: that slice nearly equals the host-rock area, so it is stable by construction. [computed 2026-12-24]

## A6. What a clicked point says

Store the parts, not only the total: unit code, host value, bedrock or loose, upslope share, slope, stream flag, class, permit zone. The panel rebuilds the sentence from them. Order: **class, reasons, what is unknown, law, safety.**

Real example, official site 033_P13:

> **Favourable** (interpreted)
> **Rock:** lava. The provincial map says its gas cavities hold zeolites, feldspars and quartz. *Host 1.0*
> **Ground:** 55 degree slope beside a stream, so rock is likely to be exposed. *Exposure 1.0*
> **Score:** 1.0 x (0.4 + 0.6 x 1.0) = 1.00
> **We don't know:** whether crystals are here now. Many old sites are worked out.
> **Law:** natural monument inside the Seiser Alm plan. No collecting. Look and photograph.
> **Danger:** steep ground, falling rock.

Real example, 033_P16: tuffs and hyaloclastites, host 0.4, exposure 1.0, score 0.40, **Possible**, although it is a documented quartz-geode site. Good teaching case: the map can be too low.

For "No known reason", say: "The map gives no hint of crystal cavities in this rock. That is not proof there are none."

## A7. Reproducing this

Scripts in `C:/Users/Supm3n/AppData/Local/Temp/claude/s/485322450243/scratchpad/method-law/`: `proto.py` (layers), `test2.py` (four-term test), `final.py` (recommended recipe, preview.png), `st.py` (permit overlap). Second pass: `../verify-law/chk.py`, `chk2.py`, `chk3.py` (new formula, pit filling, check table), `b.py` (split by province). `final.py` still holds the first formula. Temporary folder: port into `data/scripts/terrain/` if the feature goes ahead. Run time under two minutes. At this size the result can ship as small static tiles or vector polygons.

---

# PART B. Collecting law

Not legal advice. **Version caveat:** lexbrowser.provinz.bz.it still returns "Dieser Dienst ist derzeit ... nicht verfügbar" (2026-12-24, both passes). The South Tyrol text was compared in four copies:

- **Official page, archived 14 April 2024** (German, consolidated, with amendment notes). [verified 2026-12-24, 2nd pass] http://web.archive.org/web/20240414084543/http://lexbrowser.provinz.bz.it/doc/de/lp-2010-6/landesgesetz_vom_12_mai_2010_nr_6.aspx?view=1
- German consolidated copy on the Merano tourism site, notes up to January 2022. [verified 2026-12-24] https://merano-suedtirol.it/media/0fddde1c-4a83-4918-94c7-483cf00362af/d-4-1-landesgesetz-vom-12-05-2010-artenschutz-in-suedtirol.pdf
- Italian Official Bulletin text of 25 May 2010 in FAOLEX. [verified 2026-12-24] https://faolex.fao.org/docs/pdf/ita96706.pdf
- Italian consolidated copy at the Milan mineral club. [verified 2026-12-24, 2nd pass] https://www.gmlmilano.it/files/Trentino---Bolzano-Legge-provinciale-12-maggio-2010-,-n.-6.pdf

A newer archived official page holds Art. 24 only, 8 August 2025, identical to the text used here. [verified 2026-12-24, 3rd pass] http://web.archive.org/web/20250808182946/https://lexbrowser.provinz.bz.it/doc/de/lp-2010-6%c2%a7300%c2%a7320/landesgesetz_vom_12_mai_2010_nr_6/v_abschnitt_span_schutz_von_mineralien_und_fossilien_span/art_24_schutz_von_mineralien.aspx

Articles 23-25 agree in all four, apart from the Art. 25(1) wording noted below. No amendment note is attached to them.

**Amendments [2nd pass].** Up to April 2024 the notes list laws of 2011 (three), 2017, 2020 (two) and 2022; none changes Art. 23-25 or the mineral fines. Later, Provincial Law 14 July 2025, no. 8, Art. 29 changes only Art. 18 (hedges). [verified 2026-12-24] https://www.gazzettaufficiale.it/eli/gu/2026/04/18/16/s3/pdf **2026 [3rd pass].** Omnibus bill no. 71/26 proposed only a new Art. 4-bis (birds and glass surfaces) for this law. The published result, Provincial Law 13 July 2026, no. 7 (Official Bulletin, supplement 3 to no. 29 of 16 July 2026), does not mention Provincial Law 6/2010 at all. Provincial Law 12/2026 of 24 September 2026 changes the law on space and landscape (9/2018); the provincial news page about it does not mention 6/2010, but its text was not read. So no change of Art. 23-25 was found; this is not proof, because the consolidated text cannot be opened.
Official address to re-check: https://lexbrowser.provinz.bz.it/doc/de/lp-2010-6/landesgesetz_vom_12_mai_2010_nr_6.aspx The nature-park page still points to Art. 23 and 24 of this law. [verified 2026-12-24]

## B1. South Tyrol: Provincial Law 12 May 2010, no. 6 (nature protection law)

**The old law is gone.** Art. 36 repeals Provincial Law 12 August 1977, no. 33. Many web pages still describe it (two-year permit, fines from 28 euro). Do not copy them. [verified 2026-12-24]

| Point | Operative text (German) | In short |
|---|---|---|
| Fossils, Art. 23(1) | "Das Sammeln und der Abbau von Fossilien sind in Südtirol verboten." | Banned. Exceptions only for science, teaching, or work with the Museum of Nature |
| Minerals, Art. 24(1) | "Zum Sammeln und zum Abbau von Mineralien in Südtirol ist eine entsprechende Ermächtigung erforderlich." | Permit required |
| Who, Art. 24(2)-(3) | Members of a club in the provincial federation; members of outside clubs, through the federation and for a limited time; people with proven expertise | Personal, time-limited, age 14 and over |
| Land, Art. 24(2) | "Sofern kein Verbot seitens des Grundeigentümers besteht" | The landowner can forbid it |
| Where never, Art. 24(4) | No permit for "Naturdenkmäler, Biotope, von übergemeindlichen Gebietsplänen erfasste Gebiete, Naturparke oder Gebiete mit Sammelverbot" | The Italian text says "aree comprese nei piani paesaggistici sovracomunali". Exception only for science, teaching or museum work, with the museum's positive opinion |
| Chance finds, Art. 25(1) | "Das Auflesen einzelner frei aufliegender Mineralien und Fossilien gilt nicht als Sammeln." | Picking up a single loose piece is not "collecting" |
| Tools, Art. 25(2) | Hammers up to 5 kg, chisels up to 40 cm, shovels, picks, other hand tools | Drills, explosives and hydraulic lifting gear need approval |
| Restore, Art. 25(3) | Tidy the site and restore the plant cover before leaving | |
| Fines, Art. 31(13)-(15) | 300 euro for collecting fossils, for minerals without a permit or against its terms, and for not showing the permit on request; 200 euro for wrong tools; 300 euro for not restoring | Finds are confiscated; refusing to hand them over costs double (Art. 30) |

[verified 2026-12-24]

- **Daily quantity: none is set for minerals in Art. 24-25.** A permit may carry its own conditions. Do not print a kilogram figure for South Tyrol.
- **Careful with Art. 25(1).** The Italian text is narrower: "il rinvenimento accidentale sul terreno di singoli minerali e fossili" (an *accidental* find of single pieces). It does not say you may go out searching, and for fossils national heritage law also applies (B3). For the site, say "leave it, photograph it".
- **Art. 32** says these rules replace the mineral and fossil rules in the landscape protection plans. So on the Seiser Alm the plan's own ban (B2) is older law, and Art. 24(4) is the safer citation. Both lead to the same answer for a visitor.

## B2. The zones on our map

| Zone | Rule | Source |
|---|---|---|
| Nature parks Puez-Geisler/Puez-Odle, Schlern-Rosengarten/Sciliar-Catinaccio | Official code, rule 10: "Do Not Collect Minerals and Fossils". Special permits only for science, teaching or museum work | [verified 2026-12-24] https://nature-parks.province.bz.it/en/code-of-conduct-for-the-nature-parks |
| Seiser Alm / Alpe di Siusi | **Confirmed [2nd pass].** The official document is titled "Übergemeindlicher Landschaftsplan Seiser Alm / Piano paesaggistico sovracomunale dell'Alpe di Siusi", the very term used in Art. 24(4), so no collector permit can be issued. Its own Art. 13(1) also bans collecting: "Im gesamten Bereich ... ist das Sammeln von Mineralien und Fossilien untersagt", with special permits only for teaching and study. Art. 13(4) adds a 1979 extraction ban at Frommer (decree no. 68). Parts of Kastelruth, St. Christina and Wolkenstein: 6,705 ha in the text, 6,809 ha in the map layer | [verified 2026-12-24] https://newplan.civis.bz.it/newplan/api/newp/api/document/12920 (linked from WFS LandscapePlan-Limits) |
| Natural monuments | No permit, Art. 24(4). All four official crystal sites are monuments | [verified 2026-12-24] |
| UNESCO core and buffer | I found no separate collecting rule. In the map window about 99 % of both zones lies inside the nature parks, so the park rule covers them | [computed 2026-12-24] |
| Private land elsewhere | Permit, and the owner must not have forbidden it | Art. 24(2) |

A new Seiser Alm plan is being drawn up (first stakeholder meeting 3 March 2026). [from search, not opened: STOL; the page returned 404 on the second pass] Re-check the boundary each year.

**Overlap with the score** [2nd pass, computed 2026-12-24]: about 26 % of the "Favourable" ground in the test rectangle is outside South Tyrol, and all of it is in Trentino (the Fassa side); none is in Veneto. Of the 9.9 km2 inside South Tyrol, **87.7 % lies in a nature park or the Seiser Alm plan.** The province split was checked against the Trentino and Veneto geology files on disk. With the first formula the figures were 25 %, 13.0 km2 and 89.7 %.

## B3. Fossils, national law

Legislative Decree 42/2004: Art. 10(4)(a) includes things of palaeontological interest; Art. 90 requires chance finds to be reported within **24 hours** and left in place; Art. 91 gives objects found underground to the State. [verified 2026-12-24, ministry-hosted copy, version date not shown] https://mase.gov.it/sites/default/files/dlgs_22_01_04_42.pdf These rules cover things of cultural interest; whether every small fossil counts is a legal question I have not settled.
Local tourism pages say 48 hours. Prefer "report it at once" and give no number until checked on Normattiva.

## B4. Across the border

**Trentino (Fassa side).** Provincial Law 31 October 1983, no. 37, text updated to 16 December 2022. [verified 2026-12-24] https://www25.consiglio.provincia.tn.it/leggi/codice-provinciale/pagine/legge?id=1165

- Art. 3: extraction and collecting need an authorisation, except as Art. 10 allows.
- Read again in the official text on 2026-12-24 [3rd pass]: Art. 10 frees "minerali e fossili che si presentano in frammenti sciolti superficiali" and nothing else, so every language of the site must say "surface".
- Art. 10: collecting loose surface pieces "è libera su tutto il territorio provinciale", except in areas protected under Art. 5, "fino al limite ponderale di chilogrammi 5 al giorno per persona" (a single heavier piece is allowed). Above 5 kg the limits of Art. 9 apply. Art. 5 lets the province close areas even to loose pieces, and Art. 3 leaves the landowner's civil-law rights untouched.
- Art. 9, with authorisation: at most 10 specimens and 30 kg a day; hammers up to 3 kg, chisels up to 30 cm, other tools up to 1 m; no explosives or motor tools.
- Art. 4: no selling of finds.
- Permits: Decree 28 November 2022, no. 14-71/Leg. Calendar-year validity, a yearly maximum number, age 14 and over, no permit for anyone fined under this law in the last three years, and no answer within 30 days means refusal. [verified 2026-12-24] https://www25.consiglio.provincia.tn.it/leggi/codice-provinciale/pagine/legge?id=37186
- Sas de Roces: a large calcite-lined fissure in upper Val di Fassa is closed and protected. [verified 2026-12-24] https://www.provincia.tn.it/en/News/Insights/Minerals-and-Fossils-Protected-Areas

**Belluno (Veneto).** The test rectangle holds only 0.2 km2 of Veneto and no favourable ground there, so this matters only if the map grows. I found **no** regional law on hobby mineral collecting after six searches. That is not proof that none exists, and it does not mean collecting is free.

- Ampezzo Dolomites nature park, rule 4: "È vietata altresì la raccolta di fossili e minerali e la demolizione della roccia". [verified 2026-12-24] https://cortina.dolomiti.org/wp-content/uploads/2024/07/Regolamento-Parco-Naturale-1.pdf
- National parks, including Dolomiti Bellunesi: Law 394/1991 Art. 11(3)(b) forbids removing minerals. [verified 2026-12-24, copy updated to 2021] https://orbs.regione.sicilia.it/images/normativa_pdf/Legge_394_1991_agg_2021.pdf

## B5. Text for the site (EN; translate with a native check)

Always visible beside the map:

> **Look, don't take.** In South Tyrol fossils may not be collected, and minerals need a personal permit. In the nature parks and on the Seiser Alm, collectors cannot get one. Most of the favourable ground on this map is there. Other rules apply across the border in Trentino.

On a clicked point, one line by zone:

- Park, monument or Seiser Alm: "Protected. No collecting here."
- Elsewhere in South Tyrol: "Permit needed, and the landowner may refuse."
- Trentino: "Other rules: up to 5 kg a day of loose surface pieces, except in protected areas. Digging needs a permit."
- Veneto (only if the map grows): "Other rules. Ask the municipality or the park first."

Show "Rules checked: [date]" with links to the laws.

**Do not build:** routes or directions to sites, GPS export, or user-submitted find locations. (The first version also advised against lists of places. The owner asked for exactly that; ADR 0010 sets the limits.) Point visitors to Museum Gherdëina in Ortisei instead, where the real crystals are on show.

---

# PART C. Safety text

Short version for the map:

> **Steep ground, falling rock.** This map shows rock, not safe routes. Stay on marked paths. Don't enter gullies, scree or stream cuts to look for crystals. Keep moving under rock faces. Stay away from steep slopes in heavy rain and during snowmelt. In an emergency call **112**.

- Keep moving on exposed paths, and avoid steep slopes and exposed paths in heavy rain and snowmelt: WSL Institute for Snow and Avalanche Research SLF. [verified 2026-12-24] https://www.slf.ch/en/natural-hazards/rockfalls-rockslides-and-more-faq-and-dossier/ The same page names fresh impact marks, rock deposits and failure scars as warning signs.
- 112 covers mountain rescue in South Tyrol: provincial leaflet. [from search, not opened; the download failed] https://www.provinz.bz.it/sicherheit-zivilschutz/zivilschutz/downloads/112-folder-web.pdf
- The gully and scree advice is [judgement]. It matters because **the score rises with slope**: the most favourable cells are often the most dangerous (58 % of the top class is 30 degrees or steeper). [2nd pass, computed] Add the danger line automatically wherever slope is 30 degrees or more.

---

# Open points

1. Read Art. 23-25 on lexbrowser once it is back. No 2026 law that touches them was found; the text of Provincial Law 12/2026 was not read. [3rd pass] The Seiser Alm question is closed (B2). [2nd pass]
2. Find well-placed crystal sites that were not used to choose the weights. Until then there is no independent test.
3. Veneto rule on hobby collecting.
4. Decide the honesty label for a project-made score (ADR).
5. A geologist should review the host values, above all VABc, VABd and WENa.
