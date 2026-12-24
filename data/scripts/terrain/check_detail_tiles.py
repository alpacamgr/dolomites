"""
Check the served elevation tiles z10-14 of the detail window (docs/04-data-contracts.md 2.1).

  edges     Across every edge between two neighbouring tiles the height may change no more than between the pixel
            columns (rows) next to it. Ratio of the median steps; flagged above 1.25.
  border    Along the edge of the South Tyrol DTM 2.5 m the tiles fade to TINITALY 10 m. A step would show as a peak
            of the slope in the pixels at the edge; the slope there must stay below 1.15 x the higher of its two sides
            (75-300 m inside and outside), for the median and the 99th percentile.
  source    More than 200 m inside the DTM, the tile must equal the DTM averaged over the tile pixel (z10-13) or
            interpolated (z14); median and 99th percentile of the difference are printed.
  rounding  Heights are multiples of the step promised for the zoom.

Interpreter: E:/Projects/Dolomites/.venv/Scripts/python.exe
Usage: check_detail_tiles.py [--tiles DIR]; exit code 1 if a check fails.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.warp import Resampling, reproject, transform_bounds
from scipy.ndimage import distance_transform_edt

from build_terrain_pmtiles import (DETAIL_BBOX_LL, DTM_NODATA, OUT_DIR, TILE_PX, decode_terrain_rgb, height_step_m,
                                   load_dtm_mosaic, tile_bounds_m, tile_range)

WINDOW_LL = (11.50, 46.45, 11.95, 46.68)


def mosaic(tiles: Path, z: int) -> tuple[np.ndarray, tuple[float, float, float, float]]:
    x0, y0, x1, y1 = tile_range(z, WINDOW_LL if z < 13 else DETAIL_BBOX_LL)
    out = np.empty(((y1 - y0 + 1) * TILE_PX, (x1 - x0 + 1) * TILE_PX), dtype=np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            rgb = np.asarray(Image.open(tiles / str(z) / str(x) / f"{y}.webp").convert("RGB"))
            r, c = (y - y0) * TILE_PX, (x - x0) * TILE_PX
            out[r:r + TILE_PX, c:c + TILE_PX] = decode_terrain_rgb(rgb)
    nw, se = tile_bounds_m(z, x0, y0), tile_bounds_m(z, x1, y1)
    return out, (nw[0], se[1], se[2], nw[3])


def edge_ratio(h: np.ndarray) -> float:
    """Largest median step across a tile edge, relative to the median step of the columns beside it."""
    worst = 0.0
    for a in (h, h.T):
        for c in range(TILE_PX, a.shape[1], TILE_PX):
            step = [float(np.median(np.abs(a[:, k] - a[:, k - 1]))) for k in (c - 2, c - 1, c, c + 1, c + 2)]
            worst = max(worst, step[2] / max(np.mean(step[:2] + step[3:]), 1e-6))
    return worst


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tiles", default=str(OUT_DIR / "elevation"))
    args = ap.parse_args()
    dtm, transform, crs = load_dtm_mosaic()
    failed = False
    for z in range(10, 15):
        h, bounds = mosaic(Path(args.tiles), z)
        grid = rasterio.transform.from_bounds(*bounds, h.shape[1], h.shape[0])
        ref = np.full(h.shape, DTM_NODATA, dtype=np.float32)
        reproject(dtm, ref, src_transform=transform, src_crs=crs, dst_transform=grid, dst_crs="EPSG:3857",
                  resampling=Resampling.average if z < 14 else Resampling.bilinear,
                  src_nodata=DTM_NODATA, dst_nodata=DTM_NODATA)
        lat = np.radians((WINDOW_LL[1] + WINDOW_LL[3]) / 2)
        px = grid.a * np.cos(lat)
        valid = ref != DTM_NODATA
        inside = distance_transform_edt(valid) * px
        outside = distance_transform_edt(~valid) * px

        ratio = edge_ratio(h)
        step = height_step_m(z)
        off_step = float(np.abs(h / step - np.rint(h / step)).max())
        dy, dx = np.gradient(h, px)
        slope = np.degrees(np.arctan(np.hypot(dx, dy)))
        edge = (inside <= max(20, 1.5 * px)) & (outside <= max(20, 1.5 * px))
        rows = {"edge": edge, "inside": (inside > 75) & (inside < 300), "outside": (outside > 75) & (outside < 300)}
        q = {k: np.percentile(slope[m], [50, 99]) for k, m in rows.items()}
        peak = max(q["edge"] / np.maximum(q["inside"], q["outside"]))
        d = np.abs(h - ref)[inside > 200]
        bad = ratio > 1.25 or peak > 1.15 or off_step > 0.02
        failed |= bad
        print(f"z{z}: {px:5.1f} m/px  tile edges x{ratio:.2f}  border slope median/p99 "
              + "  ".join(f"{k} {v[0]:.1f}/{v[1]:.1f}" for k, v in q.items())
              + f"  (x{peak:.2f})  minus DTM median {np.median(d):.2f} m p99 {np.percentile(d, 99):.2f} m"
              + ("  FAILED" if bad else ""))
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
