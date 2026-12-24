"""One small picture of the whole aerial photo, for the overview of the crystal page.

The photo tiles of the terrain engine start at zoom 12. Seen from further out, or far away in a tilted view, they are missing
and the photo would end in the middle of the alm. This script joins the 16 tiles of zoom 12 into one picture of 1536 px
(about 18 m per pixel). It adds nothing: the tiles come from data/scripts/terrain/build_ortho_tiles.py.

Aerial photo 2023: Autonomous Province of Bolzano, CC BY 4.0, modified (joined and made smaller).

Run: python -I data/scripts/crystals/build_photo_overview.py
"""

from pathlib import Path

from PIL import Image

DATA = Path(__file__).resolve().parents[3] / "app" / "public" / "data"
TILE, SIZE = 512, 1536

tiles = {(int(p.parent.name), int(p.stem)): p for p in (DATA / "terrain" / "ortho" / "12").glob("*/*.webp")}
xs, ys = sorted({x for x, _ in tiles}), sorted({y for _, y in tiles})
assert len(tiles) == len(xs) * len(ys) and len(xs) == len(ys), "the tiles no longer form a square"
joined = Image.new("RGBA", (TILE * len(xs), TILE * len(ys)))
for (x, y), path in tiles.items():
    joined.paste(Image.open(path).convert("RGBA"), ((x - xs[0]) * TILE, (y - ys[0]) * TILE))
out = DATA / "crystals" / "photo-overview.webp"
joined.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(out, quality=72, method=6)
print(f"{out.name}: {out.stat().st_size} bytes, tiles x {xs[0]}-{xs[-1]}, y {ys[0]}-{ys[-1]}")
