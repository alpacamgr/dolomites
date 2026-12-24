"""Build the moving globe: relief slices, plate maps and plate rotations.

Version 1 of the globe held every 5 Myr PaleoDEM slice still and then dissolved to the next one.
This script writes what the app needs to move the ground of a slice with the rotations of the
plate model the slices were made with (Scotese and Wright 2018, PALEOMAP), so that continents
glide and features of two neighbouring slices lie on top of each other.

Output, app/public/data/globe/motion/ (contract: docs/04 section 1.4):
  relief/{size}/{age}.webp  lossy grey WebP, two planes stacked: elevation code above, shading below
  ice.webp                  grey WebP, share of ice-covered ground at 0 Ma (ETOPO 2022)
  plates/{age}.bin          gzip, Uint8 plane: index of the plate that carries each cell, 0 = none
  rotations.bin             gzip, Int16 quaternions of every plate for every full Myr
  index.json, meta.json

Grids are registered to the nodes of the PaleoDEM: column i lies at lon -180 + i * 360 / W and
row j at lat 90 - j * 180 / H. Column 180 and the south pole row are dropped.

Raw data is read from data/raw, or from the folder in DOLOMITES_RAW (worktrees have no raw data).

  python build_motion.py [--only 240,245] [--part relief,plates,rotations,meta]
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
from datetime import date
from pathlib import Path

import numpy as np
import pygplates
import rasterio.features
import rasterio.transform
import xarray as xr
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

REPO = Path(__file__).resolve().parents[3]
RAW = Path(os.environ.get("DOLOMITES_RAW", REPO / "data" / "raw"))
OUT = REPO / "app" / "public" / "data" / "globe" / "motion"
MODEL = RAW / "scotese-wright-2018-model" / "scotese_and_wright2018"
PALEO = RAW / "scotese-paleodem-2018-v2" / "nc"
ETOPO = RAW / "noaa-etopo2022-60s"

STEP = 5
AGES = list(range(0, 301, STEP))
SIZES = {"3k6": (3600, 1800), "2k": (2048, 1024)}   # 3k6 = the native 0.1 degree grid
IDS = (2048, 1024)
QUALITY = 62

# Elevation code: sea 0..SEA_TOP, land LAND_LOW..255. The gap keeps WebP noise and texture
# filtering from moving ground across sea level; the app draws the coast at COAST.
SEA_TOP, COAST, LAND_LOW = 116, 128, 140
DEEPEST, HIGHEST = 8000.0, 6500.0

# Ground outside every plate polygon moves with the nearest plate: rock above SHELF_M at any
# distance, deep sea floor up to OCEAN_DEG. Checked against the next slice by check_motion.py.
SHELF_M = -1000.0
OCEAN_DEG = 8.0


# ------------------------------------------------------------------ elevation

def paleo(age: int) -> np.ndarray:
    """PaleoDEM slice on its own 0.1 degree nodes, (1800, 3600), north first."""
    f = next(p for p in PALEO.glob(f"*_{age}Ma.nc") if not p.name.startswith("._"))
    with xr.open_dataset(f, engine="netcdf4") as ds:
        z = ds["z"].values.astype(np.float32)
        if ds.latitude[0] < ds.latitude[-1]:
            z = z[::-1]
        assert z.shape == (1801, 3601) and abs(float(ds.longitude[0]) + 180) < 1e-3, f
    return z[:-1, :-1]


def etopo(name: str) -> np.ndarray:
    """ETOPO 2022 (1 arc minute cells) averaged over the 6 x 6 cells around every 0.1 degree node."""
    out = np.empty((1800, 3600), np.float32)
    with xr.open_dataset(ETOPO / f"ETOPO_2022_v1_60s_N90W180_{name}.nc", engine="netcdf4") as ds:
        z = ds["z"]
        south_first = float(ds.lat[0]) < 0
        for j in range(0, 1800, 100):
            a, b = max(0, j * 6 - 3), (j + 100) * 6 - 3
            rows = z[10800 - b:10800 - a].values[::-1] if south_first else z[a:b].values
            rows = np.pad(rows.astype(np.float32), ((600 - len(rows), 0), (0, 0)), "edge")
            rows = np.roll(rows, 3, axis=1)
            out[j:j + 100] = rows.reshape(100, 6, 3600, 6).mean(axis=(1, 3))
    return out


def elevation(age: int) -> np.ndarray:
    z = etopo("surface") if age == 0 else paleo(age)
    return np.nan_to_num(z)


def resize(z: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    W, H = size
    if z.shape == (H, W):
        return z
    k = z.shape[1] / W
    smooth = gaussian_filter(z, 0.4 * k, mode=("nearest", "wrap"))
    r, c = np.mgrid[0:H, 0:W].astype(np.float32) * np.float32(k)
    return map_coordinates(smooth, [r, c], order=1, mode="grid-wrap")


def encode(z: np.ndarray) -> np.ndarray:
    sea = SEA_TOP * (1 - np.sqrt(np.clip(-z, 0, DEEPEST) / DEEPEST))
    land = LAND_LOW + (255 - LAND_LOW) * np.sqrt(np.clip(z, 0, HIGHEST) / HIGHEST)
    return np.round(np.where(z > 0, land, sea)).astype(np.uint8)


def shading(z: np.ndarray) -> np.ndarray:
    """Relief shading, 128 = flat ground. Light from the north-west with a weaker one from the west and north."""
    H, W = z.shape
    lat = np.radians(90 - np.arange(H) * 180 / H)
    dy = np.radians(180 / H) * 6_371_000
    dx = dy * np.maximum(np.cos(lat), np.cos(np.radians(80)))[:, None]
    z = np.where(z > 0, z, z * 0.45)          # sea floor quieter than land
    zx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / (2 * dx)
    zy = np.empty_like(z)
    zy[1:-1] = (z[2:] - z[:-2]) / (2 * dy)     # + = higher to the south
    zy[0], zy[-1] = 0, 0
    k = 28.0                                   # vertical exaggeration of the shading only
    n = np.sqrt(1 + (k * zx) ** 2 + (k * zy) ** 2)
    s = 0.0
    alt = np.radians(42)
    for az, w in ((315, 0.6), (270, 0.2), (360, 0.2)):
        a = np.radians(az)
        lx, ly = np.sin(a) * np.cos(alt), -np.cos(a) * np.cos(alt)   # east, south
        s = s + w * (np.sin(alt) - k * zx * lx - k * zy * ly) / n
    s = s / np.sin(alt) - 1                    # 0 = flat
    fade = np.clip((90 - np.abs(np.degrees(lat))) / 10, 0, 1)[:, None]  # the source has streaks at the poles
    return np.clip(np.round(128 + 110 * np.tanh(1.1 * s * fade)), 0, 255).astype(np.uint8)


def save(path: Path, data: bytes | Image.Image, **kw) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    if isinstance(data, bytes):
        tmp.write_bytes(data)
    else:
        data.save(tmp, format="WEBP", method=6, **kw)
    tmp.replace(path)
    return path.stat().st_size


def build_relief(age: int, names: list[str]) -> list[int]:
    z = elevation(age)
    sizes = []
    for name in names:
        size = SIZES[name]
        zz = resize(z, size)
        sizes.append(save(OUT / "relief" / name / f"{age}.webp",
                          Image.fromarray(np.vstack([encode(zz), shading(zz)])), quality=QUALITY))
    if age == 0:
        ice = resize(np.clip((z - etopo("bed") - 30) / 40, 0, 1), (1024, 512))
        save(OUT / "ice.webp", Image.fromarray(np.round(ice * 255).astype(np.uint8)), quality=85)
    return sizes


# ------------------------------------------------------------------ plates

def load_model():
    rot = pygplates.RotationModel(str(MODEL / "Rotations" / "Scotese_Wright_PlateModel.rot"))
    polys = pygplates.FeatureCollection(str(MODEL / "ContinentalPolygons" / "Scotese_Wright_ContinentalPolygons.gpml"))
    return rot, polys, sorted({f.get_reconstruction_plate_id() for f in polys})


def grid_vectors(size=IDS) -> np.ndarray:
    W, H = size
    lo, la = np.meshgrid(np.radians(-180 + np.arange(W) * 360 / W), np.radians(90 - np.arange(H) * 180 / H))
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)


def plate_polygons(rot, polys, pids, age: int) -> np.ndarray:
    """Plate index (1-based position in pids) of every cell, 0 outside the polygons. The highest
    plate id wins where polygons overlap, at every age, so overlaps do not flicker."""
    W, H = IDS
    found = []
    pygplates.reconstruct(polys, rot, found, float(age))
    wrapper, shapes = pygplates.DateLineWrapper(), []
    for r in sorted(found, key=lambda r: r.get_feature().get_reconstruction_plate_id()):
        k = pids.index(r.get_feature().get_reconstruction_plate_id()) + 1
        for part in wrapper.wrap(r.get_reconstructed_geometry()):
            ring = [(p.get_longitude(), p.get_latitude()) for p in part.get_exterior_points()]
            if len(ring) > 2:
                shapes.append(({"type": "Polygon", "coordinates": [ring + ring[:1]]}, k))
    dx, dy = 360 / W, 180 / H
    # cell centres on the nodes: shift the grid by half a cell
    t = rasterio.transform.from_origin(-180 - dx / 2, 90 + dy / 2, dx, dy)
    return rasterio.features.rasterize(shapes, out_shape=(H, W), transform=t, fill=0, dtype="uint8")


def extend(ids: np.ndarray, z: np.ndarray, vec: np.ndarray) -> np.ndarray:
    """Give ground outside the polygons to the nearest plate (see SHELF_M, OCEAN_DEG)."""
    m = ids > 0
    edge = m & ~(np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1))
    d, k = cKDTree(vec[edge]).query(vec[~m])
    deg = np.degrees(2 * np.arcsin(np.minimum(1, d / 2)))
    near = np.where((deg <= OCEAN_DEG) | (z[~m] > SHELF_M), ids[edge][k], 0)
    out = ids.copy()
    out[~m] = near
    return out


def plate_map(rot, polys, pids, age: int, vec: np.ndarray) -> np.ndarray:
    return extend(plate_polygons(rot, polys, pids, age), resize(elevation(age), IDS), vec)


def quaternion(q) -> np.ndarray:
    la, lo, an = np.radians(q.get_lat_lon_euler_pole_and_angle_degrees())
    s = np.sin(an / 2)
    v = np.array([np.cos(la) * np.cos(lo) * s, np.cos(la) * np.sin(lo) * s, np.sin(la) * s, np.cos(an / 2)])
    return v if v[3] >= 0 else -v


def rotations(rot, pids) -> np.ndarray:
    """(plates, 301, 4): x y z w of the rotation from today to each full Myr, x to lon 0, z to the pole."""
    q = np.array([[quaternion(rot.get_rotation(float(t), p)) for t in range(AGES[-1] + 1)] for p in pids])
    flip = np.sign((q[:, 1:] * q[:, :-1]).sum(-1))
    q[:, 1:] *= np.cumprod(np.where(flip == 0, 1, flip), axis=1)[..., None]
    return q


# ------------------------------------------------------------------ main

def write_index(pids) -> None:
    save(OUT / "index.json", json.dumps({
        "ages_ma": AGES,
        "sizes": {k: list(v) for k, v in SIZES.items()},
        "relief_pattern": "globe/motion/relief/{size}/{age}.webp",
        "plates_pattern": "globe/motion/plates/{age}.bin",
        "plates_size": list(IDS),
        "rotations": "globe/motion/rotations.bin",
        "ice": "globe/motion/ice.webp",
        "plate_ids": pids,
        "dolomites": {"lat": 46.5, "lon": 11.8, "plate_id": 307},
        "elevation_code": {"sea_top": SEA_TOP, "coast": COAST, "land_low": LAND_LOW,
                           "deepest_m": -DEEPEST, "highest_m": HIGHEST, "scale": "square root"},
    }, indent=1).encode())


def write_meta() -> None:
    check = OUT / "check.json"
    save(OUT / "meta.json", json.dumps({
        "dataset_id": "scotese-wright-2018-model",
        "source_datasets": ["scotese-wright-2018-model", "scotese-paleodem-2018-v2", "noaa-etopo2022-60s"],
        "label": "modeled",
        "labels": {"relief at a full 5 Myr, 5-300 Ma": "interpreted", "relief at 0 Ma": "observed",
                   "movement between the slices": "modeled"},
        "source_ref": ["scotese-2018", "noaa-etopo2022"],
        "attribution": {
            "0Ma": "NOAA National Centers for Environmental Information (2022), ETOPO 2022 Global Relief Model "
                   "(60 arc-second, ice-surface and bedrock), doi:10.25921/fd45-gt74. Public domain (modified: "
                   "averaged to 0.1 degree).",
            "5..300Ma": "Scotese, C. R. and Wright, N. M. (2018), PALEOMAP Paleodigital Elevation Models (PaleoDEMS) "
                        "for the Phanerozoic, 0.1 deg, Zenodo, doi:10.5281/zenodo.5460860. CC BY 4.0 (modified: moved "
                        "between the slices with the rotations of the PALEOMAP plate model).",
        },
        "license": "CC BY 4.0",
        "generated": date.today().isoformat(),
        "script": "data/scripts/plates/build_motion.py",
        "extension": {"shelf_m": SHELF_M, "ocean_deg": OCEAN_DEG},
        "caveats": "At every full 5 Myr the picture is the slice itself. In between, each cell is moved with the "
                   "rotation of its plate and the two neighbouring slices are blended, so a coast that changes between "
                   "two slices fades from one to the other; no coastline is drawn that is in neither slice. The model's "
                   "polygons mark continental crust. Rock above -1000 m outside them, and sea floor within 8 degrees of "
                   "them, is moved with the nearest plate: a choice of this project, supported by the comparison in "
                   "check.json. Sea floor further out is blended in place. PaleoDEM names round the ages of the maps to "
                   "5 Myr (the '205 Ma' map states 204.9 Ma, the '50 Ma' map 52.2 Ma). Elevations are stored as 8-bit "
                   "codes for colour and shading and must not be read as measurements.",
        **({"check": json.loads(check.read_text())["summary"]} if check.exists() else {}),
    }, indent=1).encode())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--part", default="relief,plates,rotations,meta")
    ap.add_argument("--sizes", default=",".join(SIZES))
    a = ap.parse_args()
    ages = [int(x) for x in a.only.split(",")] if a.only else AGES
    parts = a.part.split(",")
    rot, polys, pids = load_model()
    if "rotations" in parts:
        q = np.round(rotations(rot, pids) * 32767).astype("<i2")
        # plane by plane (x, y, z, w), plates one after the other, as steps along time: compresses best
        d = np.diff(np.moveaxis(q, -1, 0), axis=-1, prepend=0).astype("<i2")
        print("rotations", len(pids), "plates", save(OUT / "rotations.bin", gzip.compress(d.tobytes(), 9, mtime=0)))
    vec = grid_vectors()
    for age in ages:
        line = [age]
        if "relief" in parts:
            line += build_relief(age, a.sizes.split(","))
        if "plates" in parts:
            line.append(save(OUT / "plates" / f"{age}.bin",
                             gzip.compress(plate_map(rot, polys, pids, age, vec).tobytes(), 9, mtime=0)))
        print(*line, flush=True)
    if "meta" in parts:
        write_index(pids)
        write_meta()


if __name__ == "__main__":
    main()
