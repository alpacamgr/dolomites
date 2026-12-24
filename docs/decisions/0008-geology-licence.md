# 0008 - The provincial geology is treated as CC BY-SA

Date: 2026-12-24 - Status: accepted, until the province answers in writing

## Context

The South Tyrol geology polygons were registered as CC0 because the open data portal flags them so. The province's own record for the layer `GeologicalMap:GeologicalUnits-Detailed` says CC BY-SA 3.0. The portal's flag is known to be wrong for at least one other dataset: the orthophotos, whose description says CC BY 4.0 ([open data note](../../research/elevation/2026-12-new-open-data.md), sections 0 and 11, checked 2026-12-24).

## Decision

1. Follow the stricter reading: CC BY-SA 3.0 for the source.
2. Publish what we derive from it under CC BY-SA 4.0, which Creative Commons lists as compatible with 3.0: the merged geology tiles and every file in `crystals/` except the photos.
3. Keep the crystal files in their own folder with their own notice, so that the scope of the share-alike condition is clear.
4. Credit the Ufficio Geologia e prove materiali, Provincia autonoma di Bolzano, link the licence, say "(modified)", and offer the derived files for download.
5. Remove "CC0" from every sentence about the provincial geology, in the manifests `bz-geology-carg` and `geology-dolomites` as well.
6. The owner asks the province for a written answer.

This is a reading of the metadata, not legal advice.

## Consequences

- Site code and texts keep their licences. Data of other sources keep theirs.
- If the province confirms CC0, only notices change. If it confirms CC BY-SA, nothing changes.
- No OpenStreetMap data goes into the crystal files, because its share-alike licence is a different one.
