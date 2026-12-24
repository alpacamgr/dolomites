"""Sharper relief of today around the Alps, for the flight from space down to the Dolomites.

Three pictures inside one another, each finer than the one around it. They refine the 0 Ma map of build_motion.py
and hold the same planes (height code, shading, coast field towards the 5 Ma map), so the app reads them in the same way.

  0  Europe      14 W - 40 E, 30 - 62 N     ETOPO 2022, 3 arc minutes
  1  Alps         3 - 21 E, 41.5 - 51.5 N   ETOPO 2022, 1 arc minute
  2  Dolomites    9.4 - 13.9 E, 45.2 - 47.8 N  Copernicus GLO-30 and GLO-90, about 220 m; the sea floor from ETOPO 2022

Output: app/public/data/globe/alps/{desktop,phone}-{n}.avif, index.json and meta.json (contract: docs/04 section 1.5).
Run build_motion.py first: it leaves the movement between 0 and 5 Ma in data/processed/motion.

  python build_alps.py
"""
from __future__ import annotations

import json
from datetime import date

import numpy as np
import rasterio
import rasterio.transform
import rasterio.warp
import xarray as xr
from PIL import Image

from build_motion import (COAST_KM, ETOPO, GRID, OUT, RAW, STEP, TMP, EPS, coast_distance, coast_field, elevation, encode,
                          grid_vectors, keep_dry, older, resize, sample, save, shading)

DIR = OUT.parent / "alps"
#        west, south, east, north; columns and rows for desktop and phone
BOXES = [((-14, 30, 40, 62), (1080, 640), (1080, 640)),
         ((3, 41.5, 21, 51.5), (1080, 600), (1080, 600)),
         ((9.4, 45.2, 13.9, 47.8), (1620, 1248), (1080, 832))]
QUALITY = {"desktop": 55, "phone": 48}


def etopo_window(box) -> np.ndarray:
    """ETOPO 2022 surface in its own 1 arc minute cells, north first."""
    w, s, e, n = box
    with xr.open_dataset(ETOPO / "ETOPO_2022_v1_60s_N90W180_surface.nc", engine="netcdf4") as ds:
        z = ds["z"].sel(lat=slice(s, n), lon=slice(w, e)).sortby("lat", ascending=False).values.astype(np.float32)
    assert z.shape == (round((n - s) * 60), round((e - w) * 60)), z.shape
    return keep_dry(z, w, n, 1 / 60)


def warp(z, box, size, method) -> np.ndarray:
    out = np.zeros((size[1], size[0]), np.float32)
    rasterio.warp.reproject(z, out, src_transform=rasterio.transform.from_bounds(*box, z.shape[1], z.shape[0]), src_crs="EPSG:4326",
                            dst_transform=rasterio.transform.from_bounds(*box, *size), dst_crs="EPSG:4326", resampling=method)
    return out


def copernicus(box, size) -> tuple[np.ndarray, np.ndarray]:
    """GLO-30 where it is on disk, GLO-90 around it, averaged onto the picture's cells; and the share of open sea in
    each cell, which Copernicus stores as exactly 0 (land below sea level is not)."""
    total, sea, hits = np.zeros((size[1], size[0]), np.float32), np.zeros((size[1], size[0]), np.float32), np.zeros((size[1], size[0]), bool)
    to = rasterio.transform.from_bounds(*box, *size)
    for folder in ("copernicus-dem-glo30", "copernicus-dem-glo90"):
        for f in sorted((RAW / folder).glob("*_DEM.tif")):
            with rasterio.open(f) as src:
                raw = src.read(1)
                part, wet = (np.full(total.shape, np.nan, np.float32) for _ in range(2))
                for a, b in ((raw, part), ((raw == 0).astype(np.float32), wet)):
                    rasterio.warp.reproject(a, b, src_transform=src.transform, src_crs="EPSG:4326", dst_transform=to, dst_crs="EPSG:4326",
                                            dst_nodata=np.nan, resampling=rasterio.warp.Resampling.average)
            new = np.isfinite(part) & ~hits
            total[new], sea[new] = part[new], wet[new]
            hits |= new
    assert hits.all(), "tiles are missing"
    return total, sea


def main() -> None:
    flow = np.load(TMP / "flow-0.npy")
    vec = grid_vectors()
    land5, dist5 = coast_distance(resize(elevation(STEP), GRID), vec)
    signed5 = np.where(land5, dist5, -dist5)
    for n, (box, *sizes) in enumerate(BOXES):
        for name, size in zip(("desktop", "phone"), sizes):
            z = warp(etopo_window(box), box, size, rasterio.warp.Resampling.average if n == 0 else rasterio.warp.Resampling.cubic)
            if n == 2:
                fine, water = copernicus(box, size)
                z = np.where(water > 0.5, np.minimum(z, -0.5), np.maximum(fine, 0.5))
            w, s, e, north = box
            lon = np.radians(w + (np.arange(size[0]) + 0.5) * (e - w) / size[0])
            lat = np.radians(north - (np.arange(size[1]) + 0.5) * (north - s) / size[1])
            lo, la = np.meshgrid(lon, lat)
            v = np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)
            there = sample(signed5, older(flow, v))
            cell = np.radians((north - s) / size[1])
            land, dist = coast_distance(z, v, wrap=False)
            phi = coast_field(land, dist, there > 0, np.abs(there), v, wrap=False)
            # the finer the cells, the steeper the slopes: less exaggeration keeps the shading in the range of the globe
            k = 28 * (cell * 6371 / 19.5) ** 0.55
            code = np.round(128 + 127 * np.arcsinh(phi / EPS) / np.arcsinh(1 / EPS)).astype(np.uint8)
            planes = [encode(z), shading(z, lat, (e - w) / size[0], k), np.full_like(code, 128), code]
            print(name, n, size, f"k {k:.1f}", save(DIR / f"{name}-{n}.avif", Image.fromarray(np.vstack(planes)), quality=QUALITY[name]), flush=True)
    save(DIR / "index.json", json.dumps({
        "pattern": "globe/alps/{size}-{n}.avif", "sizes": ["desktop", "phone"],
        "boxes": [box for box, *_ in BOXES]}).encode())
    save(DIR / "meta.json", json.dumps({
        "dataset_id": "copernicus-dem-glo30",
        "source_datasets": ["noaa-etopo2022-60s", "copernicus-dem-glo30", "copernicus-dem-glo90", "earthbyte-muller2019"],
        "label": "observed",
        "source_ref": ["noaa-etopo2022", "copernicus-dem"],
        "attribution": "NOAA National Centers for Environmental Information (2022), ETOPO 2022 Global Relief Model (60 arc-second, "
                       "ice-surface), doi:10.25921/fd45-gt74, public domain; produced using Copernicus WorldDEM-30 and WorldDEM-90 (c) DLR e.V. 2010-2014 and "
                       "(c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights "
                       "reserved (both modified: averaged, stored as 8-bit codes); coastlines for land below sea level: Muller et al. (2019), CC BY 4.0.",
        "license": "public domain (ETOPO 2022); Copernicus DEM licence (GLO-30, GLO-90)",
        "generated": date.today().isoformat(),
        "script": "data/scripts/plates/build_alps.py",
        "caveats": "Heights are stored as 8-bit codes for colour and shading and must not be read as measurements. The coast field "
                   "is only a help for drawing the coast between 0 and 5 Ma.",
    }, indent=1).encode())


if __name__ == "__main__":
    main()
