"""What the ground looks like, per 20 m cell: bare rock or scree from the aerial photo 2023, steepness and form from the
2.5 m relief. Writes data/processed/crystals/ground.npz for build_finder.py. Method and error rate: ADR 0010.

Photo (South Tyrol only), on pixels averaged to 2.5 m:
    shadow  brightest channel below 70: the photo cannot tell
    bare    excess green (2G - R - B) / (R + G + B) below 0.05, brightest channel from 75, in patches of at least 5 x 5 m
    roads and built-up ground (land use map, classes 1xxxx) do not count
Relief: cliff = share of 2.5 m pixels steeper than 45 degrees; gully = share lying 4 m or more below the mean height within
40 m. The 2.5 m relief stops at the Trentino border: there TINITALY 10 m fills in and `fine` is 0.

Run with the project venv, about 1.5 minutes:
  .venv/Scripts/python.exe -I data/scripts/crystals/build_ground.py --raw E:/Projects/Dolomites/data/raw
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as ndi
from shapely.geometry import shape

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_grid import CELL, H, ROOT, T, W, X0, X1, Y0, Y1  # noqa: E402

PX = 2.5
K = int(CELL / PX)
FINE = (H * K, W * K)
FT = from_origin(X0, Y1, PX, PX)
OUT = ROOT / "data/processed/crystals/ground.npz"
SHADOW, BRIGHT, GREEN = 70, 75, 0.05
STEEP, GULLY_M, GULLY_R = 45, 4, 40
LANDUSE = {"built": (10000, 20000), "forest": (31000, 32000), "grass": (32000, 33000), "rock": (41000, 42000), "scree": (42000, 43000)}


def raw_finder(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", action="append", default=[], type=Path)
    roots = [ROOT / "data/raw", *ap.parse_args(argv).raw]

    def raw(rel):
        for r in roots:
            if (r / rel).exists():
                return r / rel
        raise SystemExit(f"missing raw file {rel}; looked in {[str(r) for r in roots]}")
    return raw


def cells(a):
    """Mean of a 2.5 m raster per 20 m cell."""
    return a.reshape(H, K, W, K).mean((1, 3), dtype="f8").astype("f4")


def relief(raw):
    z = np.full(FINE, np.nan, "f4")
    for p in sorted(raw("bz-dtm-25m").glob("dtm25_*.tif")):
        with rasterio.open(p) as s:
            b = s.bounds
            if b.right < X0 or b.left > X1 or b.top < Y0 or b.bottom > Y1:
                continue
            d = np.full(FINE, np.nan, "f4")
            reproject(rasterio.band(s, 1), d, dst_transform=FT, dst_crs="EPSG:25832", src_nodata=-9999, dst_nodata=np.nan,
                      resampling=Resampling.bilinear)
        z = np.where(np.isnan(z), d, z)
    fine = ~np.isnan(z)
    tiles = [rasterio.open(raw(f"tinitaly-v1-1-10m/{n}_s10.tif")) for n in ("w51570", "w51565")]
    m, mt = merge(tiles, bounds=(X0 - 200, Y0 - 200, X1 + 200, Y1 + 200))
    coarse = np.empty(FINE, "f4")
    reproject(m[0], coarse, src_transform=mt, src_crs="EPSG:32632", dst_transform=FT, dst_crs="EPSG:25832", resampling=Resampling.bilinear)
    return np.where(fine, z, coarse), fine


def photo(raw):
    """RGB at 2.5 m and a mask of covered pixels, from the zoom 14 pictures."""
    r = math.pi * 6378137
    t = 2 * r / 2 ** 14
    cx, cy = Transformer.from_crs(25832, 3857, always_xy=True).transform([X0, X1, X0, X1], [Y0, Y0, Y1, Y1])
    x0, x1 = int((min(cx) + r) // t), int((max(cx) + r) // t)
    y0, y1 = int((r - max(cy)) // t), int((r - min(cy)) // t)
    big = np.zeros((4, (y1 - y0 + 1) * 1024, (x1 - x0 + 1) * 1024), "u1")
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            im = Image.open(raw(f"bz-ortho-2023/14/{x}/{y}.png")).convert("RGBA")
            big[:, (y - y0) * 1024:(y - y0 + 1) * 1024, (x - x0) * 1024:(x - x0 + 1) * 1024] = np.asarray(im).transpose(2, 0, 1)
    out = np.zeros((4, *FINE), "u1")
    reproject(big, out, src_transform=from_origin(-r + x0 * t, r - y0 * t, t / 1024, t / 1024), src_crs="EPSG:3857",
              dst_transform=FT, dst_crs="EPSG:25832", resampling=Resampling.average)
    s = out[:3].astype("i2").sum(0)
    frame = ndi.binary_opening((out[3] < 128) | (s < 6) | (s > 758), iterations=4)  # black and white frame around the province
    return out[:3], ~frame


def main():
    raw = raw_finder()
    z, fine = relief(raw)
    gy, gx = np.gradient(z, PX)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    size = 2 * int(GULLY_R / PX) + 1
    gully = z - ndi.uniform_filter(z, size) < -GULLY_M

    rgb, covered = photo(raw)
    r, g, b = (c.astype("f4") for c in rgb)
    top = np.maximum(np.maximum(r, g), b)
    shadow = covered & (top < SHADOW)
    bare = covered & (top >= BRIGHT) & ((2 * g - r - b) / np.maximum(r + g + b, 1) < GREEN)
    bare = ndi.binary_opening(bare, np.ones((2, 2), bool))

    use = {k: [] for k in LANDUSE}
    for f in json.loads(raw("bz-crystal-layers/land-use.geojson").read_text("utf-8"))["features"]:
        code = f["properties"]["CODE"]
        for k, (lo, hi) in LANDUSE.items():
            if lo <= int(code) < hi:
                use[k].append(shape(f["geometry"]))
    burn = lambda geoms: rasterize([(q, 1) for q in geoms], FINE, transform=FT, dtype="u1") > 0
    built = burn(use["built"])
    bare &= ~built

    zc = cells(z)
    ey, ex = np.gradient(ndi.gaussian_filter(zc, 1), CELL)
    aspect = (np.degrees(np.arctan2(-ex, ey)) + 360) % 360  # 0 north, 90 east: where the slope looks
    layers = {
        "z": zc, "slope": cells(slope), "aspect": aspect.astype("f4"), "cliff": cells(slope > STEEP), "gully": cells(gully),
        "fine": cells(fine), "photo": cells(covered), "shadow": cells(shadow), "bare": cells(bare), "built": cells(built),
        **{k: cells(burn(v)) for k, v in use.items() if k != "built"},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(OUT, **layers)
    print({k: round(float(v.mean()), 3) for k, v in layers.items()})


if __name__ == "__main__":
    main()
