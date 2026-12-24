"""
Aerial photo 2023 of the Province of Bolzano as tiles for the detail window (docs/04-data-contracts.md 2.7).

Interpreter: E:/Projects/Dolomites/.venv/Scripts/python.exe

Source: WMS layer p_bz-Orthoimagery:Aerial-2023-RGB (20 cm, CC BY 4.0), one 1024 px PNG with transparency per tile,
kept in data/raw/bz-ortho-2023/{z}/{x}/{y}.png. The download is resumable: a file is kept only if the picture decodes
completely. Output: app/public/data/terrain/ortho/{z}/{x}/{y}.webp, 512 px, z12-14, averaged from the 1024 px picture,
colours unchanged, transparent outside South Tyrol. Tiles without any photo are written too (a few bytes), so the
client meets no missing file. Written to ortho.part and swapped in when complete.
"""
from __future__ import annotations

import hashlib
import io
import json
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
import requests
from PIL import Image

from build_terrain_pmtiles import DETAIL_BBOX_LL, OUT_DIR, TILE_PX, tile_bounds_m, tile_range
from export_tiles import folder_checksum, swap_in

RAW = Path(r"E:/Projects/Dolomites/data/raw/bz-ortho-2023")
OUT = OUT_DIR / "ortho"
PART = OUT.with_name("ortho.part")
WMS = "https://geoservices.buergernetz.bz.it/mapproxy/ows"
LAYER = "p_bz-Orthoimagery:Aerial-2023-RGB"
ZOOMS = range(12, 15)
QUALITY = 78
WORKERS = 3
ATTRIBUTION = ("Orthophoto 2023: Provincia autonoma di Bolzano - Alto Adige, "
               "<a href='https://creativecommons.org/licenses/by/4.0/'>CC BY 4.0</a> (modified)")


def fetch(tile: tuple[int, int, int]) -> Path:
    z, x, y = tile
    path = RAW / str(z) / str(x) / f"{y}.png"
    if path.exists():
        return path
    params = {"service": "WMS", "version": "1.1.1", "request": "GetMap", "layers": LAYER, "styles": "",
              "srs": "EPSG:3857", "bbox": ",".join(f"{v:.4f}" for v in tile_bounds_m(z, x, y)),
              "width": 2 * TILE_PX, "height": 2 * TILE_PX, "format": "image/png", "transparent": "true"}
    for attempt in range(1, 7):
        try:
            r = requests.get(WMS, params=params, timeout=180)
            r.raise_for_status()
            img = Image.open(io.BytesIO(r.content))
            img.load()  # raises if the reply was cut off
            if img.size != (2 * TILE_PX, 2 * TILE_PX):
                raise OSError(f"size {img.size}")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(r.content)
            return path
        except (requests.RequestException, OSError) as err:
            print(f"{z}/{x}/{y} attempt {attempt}: {err}", flush=True)
            time.sleep(4 * attempt)
    raise SystemExit(f"{z}/{x}/{y}: no complete reply")


def halve(img: Image.Image) -> Image.Image:
    """2 x 2 average with colours weighted by opacity, so the province border gets no white or black rim."""
    a = np.asarray(img.convert("RGBA"), dtype=np.float32).reshape(TILE_PX, 2, TILE_PX, 2, 4)
    alpha = a[..., 3:].sum((1, 3))
    rgb = (a[..., :3] * a[..., 3:]).sum((1, 3)) / np.maximum(alpha, 1)
    return Image.fromarray(np.rint(np.concatenate([rgb, alpha / 4], axis=-1)).astype(np.uint8), "RGBA")


def main() -> int:
    tiles = []
    for z in ZOOMS:
        x0, y0, x1, y1 = tile_range(z, DETAIL_BBOX_LL)
        tiles += [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    if PART.exists():
        shutil.rmtree(PART)
    sums = {}
    with ThreadPoolExecutor(WORKERS) as pool:
        for i, (tile, path) in enumerate(zip(tiles, pool.map(fetch, tiles)), 1):
            z, x, y = tile
            sums[f"{z}/{x}/{y}.png"] = hashlib.sha256(path.read_bytes()).hexdigest()
            out = PART / str(z) / str(x) / f"{y}.webp"
            out.parent.mkdir(parents=True, exist_ok=True)
            halve(Image.open(path)).save(out, format="WEBP", quality=QUALITY, method=6)
            if i % 25 == 0:
                print(f"{i}/{len(tiles)}", flush=True)
    (RAW / "checksums.json").write_text(json.dumps(sums, indent=2, sort_keys=True) + "\n")
    common = {"attribution": ATTRIBUTION, "bounds": list(DETAIL_BBOX_LL), "minzoom": ZOOMS[0], "maxzoom": ZOOMS[-1]}
    content = folder_checksum(PART, "webp")
    (PART / "tiles.json").write_text(json.dumps({
        "tilejson": "3.0.0", "name": "Aerial photo 2023, South Tyrol", "tiles": ["terrain/ortho/{z}/{x}/{y}.webp"],
        **common, "tileSize": TILE_PX, "format": "webp", "script": "data/scripts/terrain/build_ortho_tiles.py",
    }, indent=2), encoding="utf-8")
    (PART / "meta.json").write_text(json.dumps({
        "dataset_id": "bz-ortho-2023", "label": "observed", "source_ref": "bz-ortho-2023", **common,
        "license": "CC BY 4.0", "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "modifications": "resampled to Web Mercator tiles of 512 px (3.3 m per pixel at z14), compressed as WebP; colours unchanged",
        "note": "Transparent outside South Tyrol. Real shadows of the day of the flight are in the picture.",
        "generated": date.today().isoformat(), "script": "data/scripts/terrain/build_ortho_tiles.py",
        "content": content,
    }, indent=2), encoding="utf-8")
    swap_in(PART, OUT)
    print(content)
    return 0


if __name__ == "__main__":
    sys.exit(main())
