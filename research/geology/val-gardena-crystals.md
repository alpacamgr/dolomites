# Crystals and collectable minerals in and around Val Gardena

Research note, 2026-12-24, corrected the same day after an adversarial check (section 10 lists what changed). Companion data: `val-gardena-crystal-occurrences.json` (45 records: 38 local, 7 benchmark; 29 with a point, 24 of them local; sections 1 to 10 describe the first 31, section 11 the 14 that were added for the finder).
Tags follow `docs/03-data-policy.md`: `[verified 2026-12-24]` means the source itself was opened; anything else is `[from search, not opened]`.
The scoring method, law and safety text are worked out in `crystal-prospectivity-method-and-law.md`; this note covers the mineral evidence.
Sentences marked **Inference** are this project's reading, not a source's statement.

## 1. What the evidence says

1. **The crystals are on the Seiser Alm / Alpe di Siusi, in Ladinian lava.** Every *located* zeolite, agate or geode site on the Val Gardena side is described from, or lies next to, the altered submarine basalt and its breccias and tuffs (CARG units VABa, VABc, VABd). VABa covers 13.5 km², 2.4% of the 551.8 km² that is mapped in the box.
2. **The open geological map says so itself.** VABa is the only unit in the box whose text names newly formed minerals in cavities.
3. **The pale dolomite holds only small things, but it is not barren.** No located collecting site was found for Odle/Geisler, Puez, Sassolungo/Langkofel or the Sella massif. Two dolomite records exist: calcite on dolomite from the Molignon, and Zepharovich 1859, p. 131, who reports many fallen dolomite blocks between St. Ulrich and the Grödner Joch with cavities lined by white, pearly crystals. Himmelbauer (p. 93) also passes on, as hearsay only ("sollen"), natrolite balls from the Langkofel.
4. **The records do not support a true probability.** They reduce to about six separate volcanic areas, all recorded by people who went where crystals were already known. Nobody recorded where they looked and found nothing. A map can honestly show *relative geological favourability*, not "x% chance of a crystal".
5. **Four crystal sites are official.** The province protects them as geological natural monuments and publishes their points. They are the best positions available, but the register states no host rock and no positional accuracy.
6. **Collecting needs a provincial permit**, and permits are not issued for nature parks or natural monuments (section 7).

## 2. How the crystals formed

Lava erupted under water about 238 million years ago trapped gas bubbles and left gaps between pillows. Water moving through the cooling and later weathering rock dissolved feldspar and augite and deposited new minerals in those spaces.

- Brandner et al. 2016 (Geo.Alp 13, stop 2.5): vesicles and gaps in the breccias "are filled by zeolite minerals (analcime, etc.)", and U-Pb dates bracket the volcanism near 238 Ma (238.0 Ma below it, 237.773 ± 0.052 Ma for an ash bed 24 m above it). [verified 2026-12-24]
- Richthofen 1857, pp. 345-346, names three settings: cavities in amygdaloidal lava and eruptive tuffs, fractures, and breccias whose matrix washed out. [verified 2026-12-24]
- Museum Gherdëina dates the lavas to 237-235 Ma. [verified 2026-12-24] This is slightly younger than the U-Pb date (237.773 ± 0.052 Ma for an ash bed *above* the volcanics), so use the Geo.Alp figure.
- The age of the *crystals* is not established by any source opened here. Do not write that the crystals are 238 million years old.

## 3. Documented local occurrences

Precision is this project's estimate of how far the true site may lie from the point. Only the four `monument-*` records have an official position; museum and gazetteer points mark an area. In the JSON, `role` separates local from benchmark records, and `carg_unit_at_point` and `carg_distance_to_vab_m` are measured from the CARG layer, not taken from a source. `host_units` are SIGLA codes assigned by this project; `host_basis` says whether the source at least names the rock type or whether the host is wholly inferred (all four monuments, the celestine, the Molignon cavity and Colfosco). `process` is a general explanation, not a statement by each source.

| id | names (de / it / lad) | minerals | host units | lat, lon | source |
|---|---|---|---|---|---|
| monument-lafreider-hoehl | Die Lafreider Höhl, Schlucht des Frötschbaches / La Lafreider Höhl gola del Rio Frötsch | analcime, apophyllite, natrolite | VABa | 46.51762, 11.59761 (±100 m) | [bz-natural-monument-033-p13](https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1872) (official_register) [verified 2026-12-24] |
| monument-tschapit-p14 | Tschapitfundstellen / Località mineralogica del Ciapit | calcite, natrolite, analcime, apophyllite, quartz, celadonite | VABa, WENa | 46.51846, 11.60598 (±100 m) | [bz-natural-monument-033-p14](https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1873) (official_register) [verified 2026-12-24] |
| monument-tschapit-p15 | Tschapitfundstellen / Località mineralogica del Ciapit | calcite, natrolite, analcime, apophyllite, quartz, celadonite | VABa | 46.51403, 11.60341 (±100 m) | [bz-natural-monument-033-p15](https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1874) (official_register) [verified 2026-12-24] |
| monument-schwarze-haenge | Fundstellen an den schwarzen Hängen / Località mineralogica | quartz | VABd, VABc | 46.50337, 11.65109 (±100 m) | [bz-natural-monument-033-p16](https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1875) (official_register) [verified 2026-12-24] |
| frommer-lahn | Frommer Lahn / conoide di Frommer / Fram | analcime, apophyllite | VABa | 46.53413, 11.5955 (±500 m) | [museum-gherdeina-ge0031](https://geo.museumgherdeina.it/en/obj/ge0031) (museum) [verified 2026-12-24] |
| frombach | Frombach (historical); probably today's Frommerbach / Torrente Fromm / Fram | analcime, apophyllite, calcite, natrolite | VABa | 46.53664, 11.59217 (±1500 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| cipit-tschapitbach | Cipit / Tschapitbach / Rio Ciapit / Cepëi | analcime, apophyllite, calcite, natrolite, chabazite, datolite, celadonite | VABa | 46.52062, 11.585 (±1000 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| cipit-celestine | Cipit / Tschapitbach / Rio Ciapit / Cepëi | celestine | limestone (unit not stated in source) | none | [zepharovich-1859](https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf) (historical_lexicon) [verified 2026-12-24] |
| pufler-loch | Pufler Loch (Planruf) / Planruf, Bulla / Strënt de Bula | chabazite, stilbite ("Puflerit"), thomsonite, analcime, heulandite, prehnite (disputed), calcite | VABa | 46.55422, 11.63297 (±500 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| puflatsch | Puflatsch / Bullaccia / Bulacia | thomsonite, natrolite, analcime, apophyllite | VABa | 46.55484, 11.61026 (±1500 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| nw-seiser-alm-pufels | Nordwestende der Seiser Alm gegen Pufels | analcime, apophyllite, thomsonite | VABa | none | [zepharovich-1859](https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf) (historical_lexicon) [verified 2026-12-24] |
| jenderbach | Jenderbach unter dem Zemmerloch / valle Jender, sotto la conca Zemmer / ruf de Iender | analcime, calcite, datolite | VABa | 46.54393, 11.69344 (±1000 m) | [museum-gherdeina-ge0026](https://geo.museumgherdeina.it/en/obj/ge0026) (museum) [verified 2026-12-24] |
| saltaria-barite | Saltaria / Saltaria | baryte, prehnite, analcime, apophyllite | VABa | none | [zepharovich-1859](https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf) (historical_lexicon) [verified 2026-12-24] |
| molignon-mahlknecht | Molignon / Mahlknecht (Mahlknechtjoch) / Passo Duron / Jëuf da Duron | calcite, quartz, apophyllite, stilbite, talc | VABd, VABc | 46.49751, 11.6536 (±1000 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| molignon-cavity | Molignonhöhle / cavità del Molignon / chëul dl Molignon | calcite, dolomite | CAT | none | [museum-gherdeina-ge0028](https://geo.museumgherdeina.it/en/obj/ge0028) (museum) [verified 2026-12-24] |
| groeden-dolomite-druses | Grödner Tal, Weg von St. Ulrich zum Grödner Joch | dolomite | dolomite rock (unit not stated in source) | none | [zepharovich-1859](https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf) (historical_lexicon) [verified 2026-12-24] |
| dialer-agate | Dialer / Dialer / Dialer | agate | VABa | 46.49987, 11.65985 (±700 m) | [museum-gherdeina-ge0029](https://geo.museumgherdeina.it/en/obj/ge0029) (museum) [verified 2026-12-24] |
| dialer-bohlen | Dialer Bohlen / Dialer Bohlen / Peles dl Dialer | quartz, celadonite, goethite | VABa | 46.50029, 11.65106 (±1500 m) | [museum-gherdeina-ge0030](https://geo.museumgherdeina.it/en/obj/ge0030) (museum) [verified 2026-12-24] |
| gardejea-curasoa | Gardejea-Curasòa / Gardejea-Curasòa / Gardejea-Curasòa | smoky quartz, calcite, goethite | VABa | 46.50616, 11.67192 (±1000 m) | [museum-gherdeina-ge0027](https://geo.museumgherdeina.it/en/obj/ge0027) (museum) [verified 2026-12-24] |
| alpe-di-siusi-zeolites | Seiser Alm / Alpe di Siusi / Mont de Sëuc | analcime, natrolite, mesolite, thomsonite, heulandite, clinoptilolite, chabazite, mordenite, dachiardite, laumontite | VABa, VABc | none | [vezzalini-alberti-1975](https://iris.unimore.it/handle/11380/738488) (primary_study) [verified 2026-12-24] |
| palaccia-dachiardite | Palatsch / La Palaccia / Palacia | dachiardite-Na | VABa, VABc | 46.50091, 11.68389 (±1500 m) | [webmineral-dachiardite-na](https://webmineral.com/data/Dachiardite-Na.shtml) (collector_database) [verified 2026-12-24] |
| prossliner-path | Weg zur Prossliner Schwaige / Malga Brusamolin | analcime, zeolite (unspecified), celadonite | VABa, VABc | 46.51918, 11.5995 (±1000 m) | [brandner-2016-geoalp13](https://www.natura.museum/wp-content/uploads/2020/05/GeoAlp_013_0007-0070.pdf) (primary_study) [verified 2026-12-24] |
| seiser-alm-bulla-road | Seiser Alm, oberhalb der Strasse nach Pufels / Alpe di Siusi, strada verso Bulla | zeolite (unspecified) | VABa | none | [coro-2010-thesis](https://thesis.unipd.it/retrieve/eeb792ae-d659-4f9e-b4a3-3597ceb81607/TESI_COMPLETA.pdf) (primary_study) [verified 2026-12-24] |
| colfosco-calcite | Kolfuschg / Colfosco / Calfosch | calcite | unknown (marly limestone) | 46.55438, 11.85485 (±2500 m) | [zepharovich-1859](https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf) (historical_lexicon) [verified 2026-12-24] |

Points that need care:

- **The official monuments overlap older records.** `monument-lafreider-hoehl` and both `monument-tschapit-*` records belong to the Cipit field; `monument-schwarze-haenge` is beside Dialer. They confirm those areas and are not extra ones.
- **"Molignon" means two places.** The nineteenth-century mineral site is the volcanic pass (Mahlknechtjoch / Passo Duron), described by Richthofen on pp. 346-347 as the Duron-Saltaria watershed. The dolomite peaks of the same name are 1.3-1.4 km south to south-west.
- **Two museum objects share one point** (46.50732, 11.70371). It lies 2.4 km east of the mapped place Gardejea and 4.1 km east of Dialer. The JSON uses OpenStreetMap points for both and keeps the museum values in the notes.
- **"Puflerit" is most likely stilbite**: prehnite for Richthofen (p. 370), but stilbite (Desmin) for Zepharovich (p. 500), Himmelbauer (p. 92, "eine radialfaserige Varietät des Desmin") and Museum Gherdëina. Do not present it as a prehnite site.
- **Celestine** at Cipit rests on one 1859 entry (Zepharovich p. 117), and it is in limestone, not lava. It has no point.
- **Old names**: Mesotyp = natrolite group, Comptonit = thomsonite, Desmin = stilbite. Richthofen's red "Stilbit" is the leafy zeolite that others called heulandite.
- **Dachiardite** at La Palaccia is a mass of thin parallel fibres (Alberti 1975, abstract), not a crystal a visitor would notice.
- **Point quality.** Of the 17 local points, four are official, four are the museum's own, and nine are gazetteer points for a stream, hut, pass, peak, alp, village or place name. The last group must not be drawn as find spots.

## 4. Benchmark areas

| id | names (de / it / lad) | minerals | host | lat, lon | source |
|---|---|---|---|---|---|
| teis-geodes | Teis (Teiser Kugeln) / Tiso / Tëies | chalcedony/agate, quartz, amethyst, calcite, prehnite, datolite, chabazite, stilbite, laumontite, heulandite | Permian andesite and basaltic andesite (not in the CARG layer on disk) | 46.65271, 11.62019 (±1500 m) | [schifferle-2017](https://opac.geologie.ac.at/ais312/dokumente/oemg_2017_77.pdf) (primary_study) [verified 2026-12-24] |
| drio-le-palle | Drio le Palle (Do' le Pale) / Do' le Pale | analcime, calcite, quartz, mordenite | Ladinian volcanic breccia, Trentino | 46.45532, 11.72671 (±1500 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| buffaure-giumela | Buffaure / Giumela / Giumela | agate, jasper, quartz, heulandite, apophyllite, laumontite, chabazite | Ladinian tuffs, Trentino | 46.4302, 11.72244 (±2500 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) (primary_study) [verified 2026-12-24] |
| val-duron | Val Duron / Duron | mordenite, agate, phillipsite | Ladinian volcanics, Trentino | 46.49256, 11.6928 (±3000 m) | [giordani-2022](https://ora.uniurb.it/retrieve/711d18ed-2fd1-40a2-a58b-171e8c5cf13c/49%20Giordani%20et%20al%202022%20MINERALS.pdf) (primary_study) [verified 2026-12-24] |
| monzoni | Monzoni / Munciogn | vesuvianite, fassaite, garnet, pyrite, quartz, chabazite, epidote, calcite | Monzoni intrusion and contact aureole, Trentino | none | [zepharovich-1859](https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf) (historical_lexicon) [verified 2026-12-24] |
| predazzo-bedovina | La Bedovina, Predazzo | scheelite, tourmaline, chalcopyrite, pyrite, sphalerite, galena, quartz | Predazzo intrusive complex, Trentino | 46.33087, 11.61911 (±500 m) | [frizzo-2010](https://opac.geologie.ac.at/ais312/dokumente/GeoALP_07_055_070.pdf) (primary_study) [verified 2026-12-24] |
| klausen-pfundererberg | Pfundererberg bei Klausen / Montefondoli, Chiusa | galena, sphalerite, chalcopyrite, pyrite, calcite | Klausen diorite, hornfels, quartz phyllite | none | [exel-1998](https://opac.geologie.ac.at/ais312/dokumente/BR0042_001_A.pdf) (primary_study) [verified 2026-12-24] |

- **Teis** is the best-studied benchmark. Ladurner and Purtscheller 1971 examined 85 geodes: chalcedony always comes first, then nearly always quartz; for most later minerals they found no fixed order. Schifferle et al. 2017 confirmed prehnite, datolite, chabazite and stilbite by Raman and X-ray diffraction. [verified 2026-12-24]
- **Teis cannot validate a model built on the CARG layer**: Teis, Laion and Klausen all fall in the gap of that layer. The host andesite would have to come from another map.
- **Val di Fassa** is the closest true analogue (same Ladinian volcanism), but lies outside the CARG layer too, in Trentino.
- **Monzoni and Predazzo** formed around intrusions. No comparable intrusion is mapped in Val Gardena, so they serve only as contrast. The Klausen mine lies inside the box, but in its unmapped part.

## 5. What the CARG unit texts say

Source: `data/raw/bz-geology-carg/GeologicalUnits-Detailed.geojson` (CC0). Method: all 123 distinct unit/deposit texts intersecting 11.50-11.95 E, 46.45-46.68 N were searched in Italian and German; areas are clipped to the box and computed in EPSG:25832. The box is 882.4 km², of which 551.8 km² is mapped and 231.2 km² is bedrock. The rest of the mapped area is Quaternary cover. Hyphens inside words are in the original. [verified 2026-12-24]

| SIGLA | unit | km² in box | topic | Italian text | German text |
|---|---|---|---|---|---|
| VABa | Lave | 13.49 | cavities + new minerals | "cavità di degas-samento con minerali di neoformazione (zeolite, feldspati, quarzo, solfati)" | "Entgasungsblasen mit Mineralneubildungen (Zeolithe, Feldspäte, Quarz, Sulfate; "Mandelsteinlaven")" |
| CAT | Formazione del Catinaccio | 26.38 | cement-filled cavities | "Tipiche cavità decimetriche riempite da cemento ("Evinospongae") al mar-gine della piattaforma e nella parte superiore della scarpata" | "Typische, dm-große, Ze-ment gefüllte Hohlräume ("Großoolithe") am Plattformrand und oberen Hang" |
| CAT1 | Membro di Ciamin | 2.30 | cavities | "dolomie microbiali con cavità di Stromatactis" | "mikrobielle Dolomite mit Stromatactis-Hohlräumen" |
| TRR | Formazione di denti di Terrarossa | 5.77 | cement-filled cavities | "croste microbialitiche e cavità riempite di cemento" | "mikro-biellen Krusten und Zement gefüllten Hohlräumen" |
| BSS | Filladi Quarzifere | 18.04 | veins | "Molto comuni sono vene e noduli, in generale concordanti, ma anche discordanti, di quarzo bianco lattiginoso" | "Konkordante, aber auch diskordante, milchig weiße Quarzadern und Quarzknollen sind sehr häufig" |
| NOV | Laccolite di Novale di Fiè | 0.03 | mineralisation | "presenza di alterazioni con mineralizzazioni a calcite e pirite lungo le fratture" | "Alterationserscheinungen, Mineralisationen von Kalzit und Pyrit entlang von Klüften" |
| fo | Filoni | 0.42 | contact aureoles | "Filoni e dicchi compatti, omogenei, a granulometria uniforme, verdi-neri con aureole di contatto (spessori da pochi metri fino ad alcune decine di metri)" | "Lagergänge und Dikes (wenige m bis 10er m dick) mit Kontaktaureolen" |
| WER3 | Orizzonte di Andraz | 0.49 | gypsum | "isolata presenza di gesso" | "Im W vereinzelt Gipsvorkommen" |
| TVZ | Formazione di Travenanzes | 0.08 | gypsum | "localmente presenti livelli evaporitici con gessi laminati" | "lokal treten evaporitische Abschnitte mit laminierten Gipsen auf" |
| BEL | Formazione a Bellerophon | 2.91 | vuggy rock | "dolomie terrose brune talora vacuolari" | "löchrigen bräunlichen Dolomiten" |
| HKS6 | Membro di Lagazuoi | 0.01 | vuggy rock | "dolomie chiare, vacuolari in banchi pluridecimetrici" | "hellen, eben geschichteten Dolomitbänken mit Hohlraumgefügen" |
| IGGa | Brecce piroclastiche e vulcanoclastiche | 0.04 | alteration | "matrice arenitica vulcanoclastica fortemente alterata" | "stark alterierter, arenitischer vulkanoklastischer Matrix" |
| GDC | Formazione di Gardenaccia | 0.45 | coarse crystalline rock | "Dolosparite grigio-verde da medio a macrocristallina" | "mittel- bis grobkristalline Dolosparite" |

Related volcanic units whose texts mention **no** cavity minerals: VABc 6.40 km², VABd 5.63 km², CAE 2.90 km², WENa 1.42 km². Finds are attributed to VABc and VABd by this project: Richthofen's black tuffs at the Molignon pass, and the points of Schwarze Hänge and La Palaccia. WENa is mapped as conglomerate of *volcanic* components with Cipit blocks, so it can carry reworked crystal-bearing lava.

All 26 quotes above were re-checked character by character against the file and match; the areas were recomputed independently. [verified 2026-12-24]

Words that look promising but are not:

- **"Cristalli" in ORA, ORA1, IGG, RTO, AGO and FIE** are 1-8 mm grains locked in solid volcanic rock, not free crystals.
- **"Quarzo" in WER6, ADZ and CGB** is sand or pebbles.
- **BEL** never mentions gypsum in its text, although Museum Gherdëina shows gypsum layers below Seceda.
- **fo** mentions contact aureoles but no contact minerals.

## 6. Rocks that rarely give crystals here

**Inference**, from the unit texts plus the absence of any record in the sources opened. Absence of a record is weak evidence, because collectors go to known places.

| Rocks | km² in box | Honest expectation |
|---|---|---|
| Dolomite and limestone platforms (DPR, SL, SLa, CAT, CATa, CAT1, TRR, TRRa, CTR, POR, PORa, SPS, DCS, DCSa) | 101.3 | No zeolites, agates or geodes documented. Small dolomite or calcite druses do occur (Zepharovich p. 131); the Molignon cavity, with calcite up to 50 cm, is exceptional. |
| Marl, limestone, sandstone and conglomerate (WEN, SCS, Werfen members, GAR, BUC, PUE and others) | 43.4 | Very low: single 1859 notes of celestine in limestone at Cipit and of calcite in marly limestone at Colfosco. Good for fossils, which may not be collected at all. |
| Permian volcanics (ORA, ORA1, IGG, RTO and others) | 33.4 | Very low. No cavity minerals described; only NOV (0.03 km²) mentions calcite and pyrite. |
| Quartz phyllite (BSS) | 18.0 | Milky vein quartz is common; clear crystals are not documented. |
| Moraine, scree and landslides | about 320 | Depends entirely on the rock uphill. |

**Debris matters, and the proof is in the texts, not in the points.** Zepharovich records datolite from blocks fallen from a lava wall into the Cipit stream (p. 122) and druses in fallen dolomite blocks (p. 131); Corò reports zeolites in scree beside a lava flow (p. 11). [verified 2026-12-24]

What the point-in-polygon check does and does not show:

- 16 local lava-hosted records have a point. Six fall on VABa, VABc or VABd, eight on Quaternary deposits 12 to 330 m away, and two are official monuments off the lava.
- The eight Quaternary hits are **not** evidence for debris sites. Five are gazetteer points (hut, pass, stream, place name), which naturally sit on covered ground; three are museum points with no stated accuracy. In the Seiser Alm rectangle (11.57-11.72 E, 46.49-46.57 N) 62% of all mapped ground lies within 500 m of these lavas and 84% within 1 km, so a match "within the stated precision" is nearly guaranteed.
- Only the four monuments can test the map, and even they carry no accuracy statement: two on VAB units, one 57 m off (P15, on TRR dolomite), one 233 m off (P14, on WENa volcanic conglomerate). P14 is a miss for a lava-only model, but not a contradiction of a volcanic host. [computed 2026-12-24]

## 7. Rules on collecting

Provincial Law 6/2010 (German consolidated text, amendments to 2022). [verified 2026-12-24] The official law portal was unavailable, so check the current version before publishing.

- Art. 24: collecting or extracting minerals in South Tyrol needs an authorisation. It is issued only to members of collectors' clubs or people with proven expertise, aged over 14.
- Art. 24(4): it cannot be issued for nature parks, biotopes, natural monuments or other protected areas, except for science and teaching.
- Art. 25(1): picking up single loose minerals does not count as collecting.
- Art. 23: collecting fossils is forbidden.
- The companion note reads Art. 24(4) as also ruling out permits on the whole Seiser Alm, which has its own landscape plan.

**Inference:** show areas, not pins at find spots. The museum already reports one site as exhausted by collectors.

## 8. Suggestions for the map

**Inference** throughout; label the layer `interpreted`.

- Follow the companion note for scoring, wording and its three classes. Show the reason on tap ("bubbly lava", "debris below lava", "dolomite: small druses at most").
- Rank VABa highest, then VABc and VABd, then debris directly downslope of them. The quartz and calcite of the Molignon pass and the Schwarze Hänge point to VABd and VABc, so VABd deserves more than a token weight; that rests on one author and one inferred host. Consider a low value for WENa on the strength of its unit text, not of point P14. Keep dolomite and Permian ignimbrite at the bottom, worded "rarely", not "never".
- Check it by leaving out one *area* at a time: Frommer/Frombach, Cipit/Prossliner, Puflatsch/Pufler Loch, Jender/Saltaria, Molignon/Dialer/Gardejea, Palaccia. Leaving out single records would test the model on its own neighbours. The four monuments fall in only two of these areas.
- Most records come from sources that also describe the lava as the host. A good score therefore partly repeats the input and must not be sold as proof.

## 9. Sources

Opened [verified 2026-12-24]:

- Provincial register of natural monuments, records 1872 to 1875 (https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1872) and the WFS layer `p_bz-TerritorialPlans:LandscapePlan-NaturalMonuments-Points`. Licence to be checked before the layer is used.
- Richthofen, F. v. 1857. Über die Bildung und Umbildung einiger Mineralien in Süd-Tirol. Sitzungsber. Akad. Wiss. Wien 27, 293-374. https://archive.org/download/biostor-222317/biostor-222317.pdf. Best primary source; age suggests public domain. The scan's text is OCR.
- Himmelbauer, A. 1910. Die Paragenesis der Zeolithe aus den Melaphyren Südtirols. Mitt. Naturwiss. Ver. Univ. Wien 8, 89-97. https://www.zobodat.at/pdf/MNVUniWien_8_0089-0097.pdf. Works from numbered museum specimens and names Frombach, Saltaria, Cipit, Tschabitbach, Pufflerloch and Ratzes. It warns that dealers gave false locality names (p. 90), which weakens every older record used here. Read from the copy fetched earlier the same day; the site refused a second download.
- Alberti, A. 1975. Sodium-rich dachiardite from Alpe di Siusi, Italy. Contrib. Mineral. Petrol. 49, 63-66. **Abstract only**: https://link.springer.com/article/10.1007/BF00371079
- Zepharovich, V. v. 1859. Mineralogisches Lexicon für das Kaiserthum Österreich. https://opac.geologie.ac.at/ais312/dokumente/Zepharovich_1859_Mineralogisches_Lexicon.pdf. Compilation, partly citing Richthofen and Liebener & Vorhauser, so not independent. Heavy OCR errors.
- Museum Gherdëina geoportal, objects ge0020 and ge0026 to ge0032. https://geo.museumgherdeina.it/. No reuse licence found; cite facts, ask before using photos.
- Vezzalini, G. & Alberti, A. 1975. Zeolites from Alpe di Siusi. Rend. SIMP 31, 711-719. **Abstract only**: https://iris.unimore.it/handle/11380/738488
- Brandner, R. et al. 2016. Geo.Alp 13, 7-70. https://www.natura.museum/wp-content/uploads/2020/05/GeoAlp_013_0007-0070.pdf
- OEGG Schlernexkursion 1982. https://opac.geologie.ac.at/ais312/dokumente/OEGG_Schlernexkursion_1982.pdf
- Corò, D. Magmatismo triassico delle Dolomiti occidentali. Bachelor thesis, Padova, academic year 2009-2010. https://thesis.unipd.it/handle/20.500.12608/14725
- Schifferle, L. et al. 2017. Mitt. Österr. Mineral. Ges. 163, 77. https://opac.geologie.ac.at/ais312/dokumente/oemg_2017_77.pdf
- Ladurner, J. & Purtscheller, F. 1971. Veröff. Ferdinandeum 51, 99-110. https://www.zobodat.at/pdf/VeroeffFerd_51_0099-0110.pdf
- Giordani, M. et al. 2022. Minerals 12, 627 (mordenite, Val di Fassa).
- Frizzo, P. et al. 2010. Geo.Alp 7, 55-70 (Bedovina).
- Wyhlidal, S. & Abart, R. 2006. PANGEO Austria, 372-373 (Monzoni aureole).
- Exel, R. 1998. Ber. Geol. Bundesanst. 42 (Pfundererberg).
- Webmineral, dachiardite-Na. Mineralienmuseum Teis website. Provincial Law 6/2010.
- OpenStreetMap place names and points: ODbL, attribution required if shown.

Not opened, worth getting by hand:

- Vezzalini & Alberti 1975, full text: the RRUFF archive should have it, but it returned HTTP 403. **Highest priority.**
- Alberti 1975, full text (paywalled); it may give the find spot at La Palaccia.
- Exel 1980, *Die Mineralien Tirols* 1: Südtirol und Trentino (Athesia); Gasser 1913, *Die Mineralien Tirols*; Gasser 1922 on Teis, *Der Schlern*. Print works, no full text found.
- CARG explanatory notes for sheets 027, 028, 029 and Bressanone: no PDF located.
- Naturmuseum Südtirol and the provincial catalogue of museum objects: no collection data obtained (the catalogue server timed out).
- Mindat pages for Seiser Alm, Teis and Lajen: HTTP 403.

**Mindat terms** [from search, not opened]: photographs belong to their uploaders, and the site describes an open licence for core data as planned. Cite single facts only; do not copy lists.

## 10. Adversarial check, 2026-12-24

Method: every cited source except those named here was downloaded again and the cited page read; doubtful OCR was checked on the page image; every point was compared with OpenStreetMap place names and tested against the CARG polygons with a separately written script. Ladurner and Purtscheller 1971, Himmelbauer 1910, Wyhlidal and Abart 2006 and the Teis museum website were read from copies fetched earlier the same day; the host of the first two now blocks scripts. Mindat still returns HTTP 403.

### Rows removed from the JSON

| id | was | why removed |
|---|---|---|
| laion-amethyst | amethyst, Laion | Never opened: only a search-result title, HTTP 403 again. Host unknown, point was the village centre. |
| groedner-joch-amygdales | calcite, 46.54982, 11.80839 | **Refuted by its own source.** Richthofen pp. 350-351 describes melted limestone fragments and says he separates them strictly from amygdales ("streng von den Mandelsteinen"). The pass point also lay on Wengen Fm, 962 m from the lavas, which are mapped 1 to 3 km west. |
| seceda-gypsum | gypsum, 46.59837, 11.7227 | A rock layer, not crystals. The point falls on the Siusi Member (WER4), not on Bellerophon Fm. |
| groeden-stream-sand | titaniferous iron ore, 46.59082, 11.52472 | Rounded grains washed downstream (Zepharovich p. 214), once sold as blotting sand. Not a place where crystals grew. |
| novale-di-fie | calcite and pyrite, 46.53415, 11.50172 | No specimen or find is documented. The row repeated the CARG unit text at a computed polygon point, so testing a CARG-based model on it would be circular. The quote stays in section 5. |

### Points withdrawn, record kept

| id | withdrawn point | why |
|---|---|---|
| saltaria-barite | 46.53205, 11.66935 | Modern hamlet on landslide deposits, 662 m from mapped lava. |
| cipit-celestine | 46.52477, 11.61521 | Place-name point on colluvium, 593 m from WEN; the host is limestone and the site unknown. |
| molignon-cavity | 46.50111, 11.65923 | Museum point on colluvium beside volcaniclastics, 942 m from CAT dolomite and 1.9 km from the nearest Molignon peak. |

### Other corrections

- **Added** `groeden-dolomite-druses`. The earlier claim of a single dolomite record was wrong.
- **Added** independent support from Himmelbauer 1910 for Frombach, Cipit, Pufler Loch and Saltaria, and thomsonite, analcime and heulandite at Pufler Loch.
- **Hosts softened**: the monuments' host is inferred; Dialer and Gardejea are VABa only, because the museum speaks of pillow lava or bubbly lava; Terrarossa (TRR) dropped for the Molignon cavity.
- **Citations fixed**: talc is on Richthofen p. 372 and Zepharovich p. 429; the Val Duron description mixed a general remark (p. 2) with the sample (p. 4).
- **Claim withdrawn**: that nine points on Quaternary ground show real sites lying in debris (see section 6).

### Checked and upheld

The four monument records and points; all museum facts, points and Ladin names; the Richthofen and Zepharovich passages for Frombach, Cipit, Pufler Loch, Puflatsch and Molignon ("3-4 Zoll" confirmed on the page image); all CARG quotes and areas; the quoted law articles; the Teis, Val Duron, Drio le Palle, Buffaure, Bedovina and Klausen benchmarks.

## 11. Added for the finder, 2026-12-24

Fourteen local records, all [verified 2026-12-24]: the source itself was opened and read. Points are places of the named summit, stream or hut, not find spots. "Place" is the id in `data/scripts/crystals/places.yaml`.

| id | names (de) | minerals | host units | lat, lon | source | place |
|---|---|---|---|---|---|---|
| frombach-munich | Frombach, Seiser Alm | analcime | VABa | 46.53664, 11.59217 (±1500 m) | [museum-mineralogia-munich](https://msm.snsb.de/dezember-2025-analcime/?lang=en) | frommer |
| saltaria-red-tuff | Hänge am Saltariabach | heulandite | VABd | 46.54393, 11.69344 (±1500 m) | [richthofen-1857](https://archive.org/download/biostor-222317/biostor-222317.pdf) | jender-west, jender-east |
| piz-sella-suns | Piz Sella | zeolite (unspecified), quartz | VABa | 46.53205, 11.75046 (±500 m) | [mutschlechner-1935](https://opac.geologie.ac.at/ais312/dokumente/JB0851_021_A.pdf) | piz-sella |
| pegnabach | Pegnabach unter dem Fassajoch | zeolite (unspecified), quartz | VABa | 46.5047, 11.7008 (±1000 m) | [mutschlechner-1935](https://opac.geologie.ac.at/ais312/dokumente/JB0851_021_A.pdf) | fassajoch |
| zallinger-amethyst | Südlich der Zallinger-Alpe | zeolite (unspecified), quartz | VABc | none | [mutschlechner-1935](https://opac.geologie.ac.at/ais312/dokumente/JB0851_021_A.pdf) | palacia-north |
| charlottenwandl-prehnite | Charlottenwandl, nordwestlich der Zallinger-Alpe | prehnite | VABa | none | [mutschlechner-1935](https://opac.geologie.ac.at/ais312/dokumente/JB0851_021_A.pdf) | none |
| cisles-almonds | Zwischen Cislesbach und La Poza; Weg zur Regensburger Hütte | calcite, zeolite (unspecified) | VABa | 46.5636, 11.74464 (±700 m) | [reithofer-1928-puez](https://opac.geologie.ac.at/ais312/dokumente/JB0781_257_A.pdf) | tubla |
| kerpatscha-druses | Kerpatscha, Grödner-Joch-Straße | zeolite (unspecified), calcite | VABa | none | [reithofer-1928-puez](https://opac.geologie.ac.at/ais312/dokumente/JB0781_257_A.pdf) | none |
| piz-culac-almonds | Piz Culac | zeolite (unspecified) | VABa | 46.5402, 11.7809 (±500 m) | [reithofer-1928-sella](https://opac.geologie.ac.at/ais312/dokumente/JB0783_529_A.pdf) | none |
| cuca-calcite | Aschkler Alm gegen den Cuca-Sattel | calcite | VABa | 46.5876, 11.7233 (±500 m) | [heissel-ladurner-1936](https://opac.geologie.ac.at/ais312/dokumente/JB0861_001_A.pdf) | none |
| schlern-south-zeolites | Südseite des Schlernplateaus, Tierser Alpl | zeolite (unspecified) | VABa | none | [heissel-ladurner-1936](https://opac.geologie.ac.at/ais312/dokumente/JB0861_001_A.pdf) | roterd |
| roterd-dolomite | Weg vom Tierser Alpl zur Roterdspitze | dolomite, goethite | CAT | none | [heissel-ladurner-1936](https://opac.geologie.ac.at/ais312/dokumente/JB0861_001_A.pdf) | roterd |
| cassian-celestine | Seiser Alm, Cassianer Schichten | celestine | SCS | none | [heissel-ladurner-1936](https://opac.geologie.ac.at/ais312/dokumente/JB0861_001_A.pdf) | schlern-foot |
| cipit-baryte | Cipitblöcke am Nordrand des Schlernmassivs | baryte | SCS | none | [oegg-1982](https://opac.geologie.ac.at/ais312/dokumente/OEGG_Schlernexkursion_1982.pdf) | cepei, schlern-foot |

- Mutschlechner 1935, Jahrb. Geol. Bundesanst. 85, pp. 30-31; Reithofer 1928, Jahrb. 78 (Puez, pp. 283-285; Sella, p. 538); Heissel & Ladurner 1936, Jahrb. 86, pp. 24 and 61; OEGG excursion guide 1982, pp. 88 and 93.
- Mutschlechner, p. 30, also names amethyst in cracks in the "Ghiarvennaschlucht" on the south side of the Plattkofel. We could not find that gorge on a map, so it is not a record.
- Kerpatscha and Cuca have no place in the finder: the first could not be located, the second has almost no good ground on our map.
- Mineral names marked "(unspecified)" are as vague in the source.
- **Outside the area, but legal and guided:** the Mineralienmuseum in Teis (Villnöss) runs guided searches for Teis geodes at an old dig site. [verified 2026-12-24 on the tourist office's pages: https://suedtirol.live/de/event/teiser-kugeln-suchen-mit-dem-sammler-fur-die-ganze-familie-e293331 and https://suedtirol.live/de/tour/wanderung-zum-schuerfstollen-in-teis-t23711] The pages showed no new dates; ask the museum. For readers who want to hold a crystal, this is the honest answer.
