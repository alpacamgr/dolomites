"""Build the moving globe: relief slices, the movement of the ground between them, and plate rotations.

The PaleoDEM has a map every 5 Myr. The app carries the ground of two neighbouring maps to the age it
shows, blends the ground itself (height, shading, distance to the coast) and colours the result once.
This script writes what that needs.

Output, app/public/data/globe/motion/ (contract: docs/04 section 1.4):
  relief/{age}.avif   lossy grey AVIF, four planes stacked: elevation code, shading, and the coast fields towards the
                      next younger and the next older map as their mean and their difference (older - younger + 128)
  overview/{n}.avif   the same four planes, small, eight maps to a file: what the globe shows until the full map is here
  flow.bin            gzip: where the ground of every map lies one map later, on a 2 degree grid
  ice.webp            grey WebP, share of ice-covered ground at 0 Ma (ETOPO 2022)
  rotations.bin       gzip Int16 quaternions of every plate, one per map
  index.json, meta.json

Movement (flow). Inside a plate polygon the ground turns with its plate. Between the polygons, on ocean floor
the model says nothing about, the rotation is the mean of all plates, weighted with 1 / distance^3. The field is
then smoothed over SMOOTH_DEG, so that it has no steps, and every grid point is followed through it for 5 Myr.
A smooth field cannot tear or fold: every place on the globe has exactly one origin in either map.

Coast field (phi). For a piece of ground with distance dA to the coast of map A and dB to that of map B,
phiA = +-dA / max(L, dA + dB) and phiB = +-dB / max(L, dA + dB), + on land. The app draws the coast where
(1 - f) phiA + f phiB = 0. At f = 0 and f = 1 that is the coast of the map; in between, ground that only one of the
maps has as land changes at f = dA / (dA + dB): the coast moves across it at an even speed. (coast_field() takes the
mean of that ratio and of a harmonic function between the two coasts, and evens out the area that changes per time.) Land that
the other map does not have at all shrinks from its rim to its middle over the whole step.

Grids are registered to the nodes of the PaleoDEM: column i lies at lon -180 + i * 360 / W and
row j at lat 90 - j * 180 / H. Column 180 and the south pole row are dropped (flow.bin keeps the pole).

Raw data is read from data/raw, or from the folder in DOLOMITES_RAW (worktrees have no raw data). Steps between
the parts are kept in data/processed/motion.

  python build_motion.py [--only 240,245] [--part flow,coast,relief,overview,rotations,meta] [--workers 6]
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
from concurrent.futures import ProcessPoolExecutor
from datetime import date
from functools import lru_cache
from pathlib import Path

import numpy as np
import pygplates
import rasterio.features
import rasterio.transform
import scipy.sparse
import scipy.sparse.linalg
import xarray as xr
from PIL import Image
from scipy.ndimage import convolve, gaussian_filter, label, map_coordinates, maximum, minimum
from scipy.spatial import cKDTree

REPO = Path(__file__).resolve().parents[3]
RAW = Path(os.environ.get("DOLOMITES_RAW", REPO / "data" / "raw"))
OUT = REPO / "app" / "public" / "data" / "globe" / "motion"
TMP = REPO / "data" / "processed" / "motion"
MODEL = RAW / "scotese-wright-2018-model" / "scotese_and_wright2018"
PALEO = RAW / "scotese-paleodem-2018-v2" / "nc"
ETOPO = RAW / "noaa-etopo2022-60s"
COASTLINES = RAW / "earthbyte-muller2019" / "pm_manager" / "muller2019" / "Coastlines" / "Muller_etal_2019_Global_Coastlines.gpmlz"

STEP = 5
AGES = list(range(0, 301, STEP))
# All grids. Coarser than the 0.1 degree source on purpose: its single-cell speckle averages out, a slice is
# about 100 kB, and the app draws the coast as a sharp line between the cells at any zoom.
GRID = (2048, 1024)
QUALITY = 34              # AVIF

# Elevation code: sea 0..SEA_TOP, land LAND_LOW..255. The gap keeps the noise of the lossy files and texture
# filtering from moving ground across sea level; the app draws the coast at COAST.
SEA_TOP, COAST, LAND_LOW = 116, 128, 140
DEEPEST, HIGHEST = 8000.0, 6500.0

# Movement of the ground
FLOW_GRID = (180, 91)
FIELD_GRID = (360, 181)
FLOW_UNIT = 4096          # flow.bin stores differences of unit vectors in 1 / FLOW_UNIT, 1.6 km
SMOOTH_DEG = 1.5

# Coast field
COAST_KM = 60.0           # L
EPS = 0.02                # phi is stored as asinh(phi / EPS): exact near the coast, coarse far from it

OVERVIEW = (320, 160)
OVERVIEW_AGES = 8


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


def keep_dry(z: np.ndarray, west: float, north: float, cell: float) -> np.ndarray:
    """Land of today that lies up to 10 m below the sea (the Netherlands, the coast at Venice) is not sea: ETOPO knows
    only heights, so today's coastlines decide. `west`, `north`: corner of the first cell, degrees."""
    rings = []
    for f in pygplates.FeatureCollection(str(COASTLINES)):
        for g in f.get_geometries():
            for part in pygplates.DateLineWrapper().wrap(pygplates.PolygonOnSphere(g)):
                ring = [(p.get_longitude(), p.get_latitude()) for p in part.get_exterior_points()]
                rings.append({"type": "Polygon", "coordinates": [ring + ring[:1]]})
    land = rasterio.features.rasterize(rings, out_shape=z.shape, transform=rasterio.transform.from_origin(west, north, cell, cell), dtype="uint8")
    return np.where((z <= 0) & (z > -10) & (land > 0), 1, z)


def elevation(age: int) -> np.ndarray:
    return np.nan_to_num(keep_dry(etopo("surface"), -180.05, 90.05, 0.1) if age == 0 else paleo(age))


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


def shading(z: np.ndarray, lat: np.ndarray | None = None, lon_step=360 / GRID[0], k=28.0) -> np.ndarray:
    """Relief shading, 128 = flat ground. Light from the north-west with a weaker one from the west and north.
    `lat` (radians) and `lon_step` (degrees): rows and columns of a map that is not global; k: vertical exaggeration of the shading only."""
    H, W = z.shape
    if lat is None:
        lat = np.radians(90 - np.arange(H) * 180 / H)
    dy = (lat[0] - lat[1]) * 6_371_000
    dx = np.radians(lon_step) * 6_371_000 * np.maximum(np.cos(lat), np.cos(np.radians(80)))[:, None]
    z = np.where(z > 0, z, z * 0.45)          # sea floor quieter than land
    zx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / (2 * dx)
    zy = np.empty_like(z)
    zy[1:-1] = (z[2:] - z[:-2]) / (2 * dy)     # + = higher to the south
    zy[0], zy[-1] = 0, 0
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
        data.save(tmp, **({"format": "AVIF", "speed": 3} if path.suffix == ".avif" else {"format": "WEBP", "method": 6}), **kw)
    tmp.replace(path)
    return path.stat().st_size


def planes(age: int) -> np.ndarray:
    zz = resize(elevation(age), GRID)
    younger, older = TMP / f"phi-{age}-younger.npy", TMP / f"phi-{age}-older.npy"
    y, o = (np.load(p if p.exists() else q).astype(int) for p, q in ((younger, older), (older, younger)))
    # mean and difference: smaller than the two fields, and noise in the mean moves the coast of both alike
    return np.stack([encode(zz), shading(zz), (y + o) // 2, np.clip(o - y + 128, 0, 255)]).astype(np.uint8)


def build_relief(age: int) -> str:
    if age == 0:
        z = etopo("surface")
        ice = resize(np.clip((z - etopo("bed") - 30) / 40, 0, 1), (1024, 512))
        save(OUT / "ice.webp", Image.fromarray(np.round(ice * 255).astype(np.uint8)), quality=85)
    p = planes(age)
    np.save(TMP / f"small-{age}.npy", np.stack([np.asarray(Image.fromarray(x).resize(OVERVIEW, Image.BOX)) for x in p]))
    return f"{age} {save(OUT / 'relief' / f'{age}.avif', Image.fromarray(np.vstack(p)), quality=QUALITY)}"


def build_overview() -> None:
    """Rows of four planes, one row per map. BOX averages whole cells: node j of the small grid is then half a small
    cell off, which the app takes into account."""
    for n in range(0, len(AGES), OVERVIEW_AGES):
        rows = [np.hstack(np.load(TMP / f"small-{a}.npy")) for a in AGES[n:n + OVERVIEW_AGES]]
        print("overview", n // OVERVIEW_AGES, save(OUT / "overview" / f"{n // OVERVIEW_AGES}.avif", Image.fromarray(np.vstack(rows)), quality=QUALITY))


# ------------------------------------------------------------------ plates

def load_model():
    rot = pygplates.RotationModel(str(MODEL / "Rotations" / "Scotese_Wright_PlateModel.rot"))
    polys = pygplates.FeatureCollection(str(MODEL / "ContinentalPolygons" / "Scotese_Wright_ContinentalPolygons.gpml"))
    return rot, polys, sorted({f.get_reconstruction_plate_id() for f in polys})


def grid_vectors() -> np.ndarray:
    W, H = GRID
    lo, la = np.meshgrid(np.radians(-180 + np.arange(W) * 360 / W), np.radians(90 - np.arange(H) * 180 / H))
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)


def plate_polygons(rot, polys, pids, age: float) -> np.ndarray:
    """Plate index (1-based position in pids) of every cell, 0 outside the polygons. The highest
    plate id wins where polygons overlap, at every age, so overlaps do not flicker."""
    W, H = GRID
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


def quaternion(q) -> np.ndarray:
    la, lo, an = np.radians(q.get_lat_lon_euler_pole_and_angle_degrees())
    s = np.sin(an / 2)
    v = np.array([np.cos(la) * np.cos(lo) * s, np.cos(la) * np.sin(lo) * s, np.sin(la) * s, np.cos(an / 2)])
    return v if v[3] >= 0 else -v


def rotations(rot, pids) -> np.ndarray:
    """(plates, 61, 4): x y z w of the rotation from today to each map, x to lon 0, z to the pole."""
    q = np.array([[quaternion(rot.get_rotation(float(t), p)) for t in AGES] for p in pids])
    flip = np.sign((q[:, 1:] * q[:, :-1]).sum(-1))
    q[:, 1:] *= np.cumprod(np.where(flip == 0, 1, flip), axis=1)[..., None]
    return q


# ------------------------------------------------------------------ movement

def unit(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def nodes(size: tuple[int, int]) -> np.ndarray:
    """Unit vectors of a grid that has both poles."""
    w, h = size
    lo, la = np.meshgrid(np.radians(-180 + np.arange(w) * 360 / w), np.radians(90 - np.arange(h) * 180 / (h - 1)))
    return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)


def cell(v: np.ndarray, size: tuple[int, int], pole=False) -> tuple[np.ndarray, np.ndarray]:
    lon, lat = np.degrees(np.arctan2(v[..., 1], v[..., 0])), np.degrees(np.arcsin(np.clip(v[..., 2], -1, 1)))
    return (90 - lat) / 180 * (size[1] - pole), (lon + 180) / 360 * size[0]


def sample(f: np.ndarray, v: np.ndarray, pole=False) -> np.ndarray:
    """Bilinear value of a global grid at the unit vectors v."""
    h, w = f.shape[:2]
    r, c = cell(v, (w, h), pole)
    r = np.clip(r, 0, h - 1)
    r0, c0 = np.minimum(np.floor(r).astype(int), h - 2), np.floor(c).astype(int)
    fr, fc = r - r0, c - c0
    if f.ndim == 3:
        fr, fc = fr[..., None], fc[..., None]
    c1, c0 = (c0 + 1) % w, c0 % w
    return (f[r0, c0] * (1 - fc) + f[r0, c1] * fc) * (1 - fr) + (f[r0 + 1, c0] * (1 - fc) + f[r0 + 1, c1] * fc) * fr


def nearest(f: np.ndarray, v: np.ndarray) -> np.ndarray:
    h, w = f.shape
    r, c = cell(v, (w, h))
    return f[np.minimum(np.round(r).astype(int), h - 1), np.round(c).astype(int) % w]


def turn(q: np.ndarray, v: np.ndarray) -> np.ndarray:
    t = np.cross(q[..., :3], v) + q[..., 3:] * v
    return v + 2 * np.cross(q[..., :3], t)


def rotation_vectors(q0: np.ndarray, q1: np.ndarray) -> np.ndarray:
    """Axis times angle of the turn from orientation q0 to q1, (n, 4) quaternions each."""
    a, b = q1, q0 * np.array([-1, -1, -1, 1])
    w = a[:, 3] * b[:, 3] - (a[:, :3] * b[:, :3]).sum(1)
    v = a[:, 3:] * b[:, :3] + b[:, 3:] * a[:, :3] + np.cross(a[:, :3], b[:, :3])
    v, w = v * np.where(w < 0, -1, 1)[:, None], np.abs(w)
    s = np.linalg.norm(v, axis=1)
    return v * np.where(s > 1e-12, 2 * np.arctan2(s, w) / np.maximum(s, 1e-12), 2)[:, None]


@lru_cache
def smoother():
    """Evenly spread points and the matrix that averages values at them onto FIELD_GRID with a Gaussian."""
    n = 120_000
    i = np.arange(n) + 0.5
    z, ph = 1 - 2 * i / n, np.pi * (1 + 5 ** 0.5) * i
    r = np.sqrt(1 - z * z)
    points = np.stack([r * np.cos(ph), r * np.sin(ph), z], -1)
    reach = 2 * np.sin(np.radians(3 * SMOOTH_DEG) / 2)
    m = cKDTree(nodes(FIELD_GRID).reshape(-1, 3)).sparse_distance_matrix(cKDTree(points), reach, output_type="coo_matrix").tocsr()
    m.data = np.exp(-0.5 * (np.degrees(2 * np.arcsin(m.data / 2)) / SMOOTH_DEG) ** 2)
    return points, scipy.sparse.diags(1 / np.asarray(m.sum(1)).ravel()) @ m


def velocity(ids: np.ndarray, omega: np.ndarray) -> np.ndarray:
    """Rotation vector per Myr on FIELD_GRID, from the plate under every cell (0 = none) and the plates' own."""
    points, mean = smoother()
    grid = nodes(FIELD_GRID)
    on_points, on_grid = nearest(ids, points), nearest(ids, grid)
    gap = on_grid == 0
    total, weight = np.zeros((gap.sum(), 3)), np.zeros(gap.sum())
    for p in np.unique(on_points[on_points > 0]):
        w = np.maximum(cKDTree(points[on_points == p]).query(grid[gap])[0], 0.004) ** -3.0
        total += w[:, None] * omega[p - 1]
        weight += w
    field = np.zeros(grid.shape)
    field[~gap] = omega[on_grid[~gap] - 1]
    field[gap] = total / weight[:, None]
    raw = np.where(on_points[:, None] > 0, omega[np.maximum(on_points, 1) - 1], sample(field, points, True))
    return (mean @ raw).reshape(grid.shape)


def flow(model, q: np.ndarray, age: int) -> np.ndarray:
    """Where the ground at every node of FLOW_GRID at `age` lies at age + STEP, minus the node."""
    n = age // STEP
    omega = rotation_vectors(q[:, n], q[:, n + 1]) / STEP
    x = start = nodes(FLOW_GRID)
    for k in range(STEP):
        field = velocity(plate_polygons(*model, age + k + 0.5), omega)
        for _ in range(2):   # midpoint rule, steps of 0.5 Myr
            mid = unit(x + 0.25 * np.cross(sample(field, x, True), x))
            x = unit(x + 0.5 * np.cross(sample(field, mid, True), mid))
    d = np.round((x - start) * FLOW_UNIT) / FLOW_UNIT
    assert not folds(start, d), f"the ground folds between {age} and {age + STEP} Ma"
    return d


def folds(start: np.ndarray, d: np.ndarray) -> int:
    """Triangles of the grid that turn over on the way: none, or the app would show a place twice."""
    n = 0
    for f in (0.25, 0.5, 0.75, 1.0):
        p = unit(start + f * d)
        a, b, c, e = p[:-1], np.roll(p, -1, 1)[:-1], p[1:], np.roll(p, -1, 1)[1:]
        n += int(((np.cross(c - a, b - a) * a).sum(-1)[1:] <= 0).sum() + ((np.cross(e - b, c - b) * b).sum(-1)[:-1] >= 0).sum())
    return n


def older(d: np.ndarray, v: np.ndarray) -> np.ndarray:
    return unit(v + sample(d, v, True))


def younger(d: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Inverse of older(): start at the nearest place that is known to end near v, then close the rest."""
    w, h = 1024, 513
    seeds = nodes((w, h)).reshape(-1, 3)
    x = seeds[cKDTree(older(d, seeds)).query(v)[1]]
    for _ in range(25):
        x = unit(x + 0.7 * (v - older(d, x)))
    return x


# ------------------------------------------------------------------ coast

def coast_distance(z: np.ndarray, vec: np.ndarray, wrap=True) -> tuple[np.ndarray, np.ndarray]:
    """Land mask, and the distance (radians) from every node to the coast, the line where the coded height crosses
    sea level between two nodes."""
    land = z > 0
    s = np.where(land, 1, -1) * np.maximum(np.sqrt(np.abs(z)), 0.5)
    points = []
    for axis in (0, 1):
        t, u = np.roll(s, -1, axis), np.roll(vec, -1, axis)
        m = (t > 0) != land
        if axis == 0:
            m[-1] = False
        elif not wrap:
            m[:, -1] = False
        k = (s[m] / (s[m] - t[m]))[:, None]
        points.append(vec[m] * (1 - k) + u[m] * k)
    return land, cKDTree(np.concatenate(points)).query(vec)[0]


def patches(m: np.ndarray, wrap: bool) -> tuple[np.ndarray, int]:
    """Connected patches of a mask; `wrap` joins them across the date line."""
    lab, n = label(m, np.ones((3, 3)))
    to = np.arange(n + 1)
    for i, j in zip(lab[:, 0], lab[:, -1]):
        if wrap and i and j:
            to[to == to[j]] = to[i]
    return to[lab], n


def spread(diff: np.ndarray, land: np.ndarray, cos: np.ndarray, wrap: bool) -> np.ndarray:
    """Harmonic function on the cells whose land differs between the maps: 0 at the coast of the own map, 1 at that of
    the other. `land`: land in the own map; `cos`: cosine of the latitude of each row."""
    H, W = diff.shape
    n = np.full(diff.shape, -1)
    n[diff] = np.arange(diff.sum())
    size = diff.sum()
    main, right = np.full(size, 1e-9), np.zeros(size)
    rows, cols, data = [], [], []
    for dr, dc in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        there = lambda f: np.roll(f, (-dr, -dc), (0, 1))
        ok = np.ones(diff.shape, bool)
        if dr:
            ok[-1 if dr > 0 else 0] = False
        elif not wrap:
            ok[:, -1 if dc > 0 else 0] = False
        weight = np.repeat((1 / np.maximum(cos, 0.05) if dc else cos)[:, None], W, 1)
        k = there(n)
        inside = diff & ok & (k >= 0) & (there(land) == land)
        rim = diff & ok & (k < 0)
        rows.append(n[inside]), cols.append(k[inside]), data.append(-weight[inside])
        np.add.at(main, n[inside | rim], weight[inside | rim])
        # a neighbour that is the same in both maps lies across the own coast if its land differs from ours in the own map
        far = rim & (there(land) == land)
        np.add.at(right, n[far], weight[far])
    m = scipy.sparse.coo_matrix((np.concatenate(data), (np.concatenate(rows), np.concatenate(cols))), (size, size)).tocsc()
    out = np.zeros(diff.shape)
    if size:
        out[diff] = np.clip(scipy.sparse.linalg.spsolve(m + scipy.sparse.diags(main, format="csc"), right), 0, 1)
    return out


def even(share: np.ndarray, lab: np.ndarray, cos: np.ndarray) -> np.ndarray:
    """Shift the times within every patch so that about the same area changes in every stretch of time."""
    at = np.flatnonzero(lab)
    order = at[np.lexsort((share.flat[at], lab.flat[at]))]
    patch = lab.flat[order]
    area = np.cumsum(np.maximum(cos, 1e-3)[order // lab.shape[1]])
    start = np.r_[True, patch[1:] != patch[:-1]]
    before = np.maximum.accumulate(np.where(start, np.r_[0, area[:-1]], 0))
    whole = np.zeros(lab.max() + 1)
    np.maximum.at(whole, patch, area - before)
    out = share.copy()
    out.flat[order] = 0.25 * share.flat[order] + 0.75 * (area - before) / whole[patch]
    return out


def coast_field(land: np.ndarray, d: np.ndarray, other_land: np.ndarray, other_d: np.ndarray, vec: np.ndarray,
                wrap=True) -> np.ndarray:
    """phi of a map (see the top of the file): `d` to its own coast, `other_d` to that of the other map at the same ground."""
    diff = land != other_land
    lab, n = patches(diff, wrap)
    ids = np.arange(n + 1)
    lat = np.arcsin(vec[:, 0, 2])
    rim = 1.5 * abs(lat[0] - lat[1])
    # a patch without a coast of one of the maps at its rim: its middle stands in for the missing coast
    single = np.zeros(n + 1, bool)
    distances = [d, other_d]
    for i, x in ((1, d), (0, other_d)):
        only = (minimum(distances[i], lab, ids) >= rim) & ~single
        only[0] = False
        far = maximum(x, lab, ids)
        middle = only[lab] & (x >= 0.8 * far[lab])
        if middle.any():
            away, k = cKDTree(vec[middle]).query(vec)
            distances[i] = np.minimum(distances[i], away + 0.1 * far[lab[middle]][k])
        single |= only
    d, other_d = distances
    both = np.maximum(d + other_d, 1e-9)
    # when ground changes: the plain ratio stands still where the nearest places of the two coasts are the same, the
    # harmonic function where only one coast is near; their mean does neither
    share = d / both
    share = np.where(single[lab], share, (share + spread(diff & ~single[lab], land, np.cos(lat), wrap)) / 2)
    share = np.where(single[lab], share, even(share, lab, np.cos(lat)))
    scale = np.minimum(1, both / (COAST_KM / 6371))
    phi = scale * np.where(diff, share, d / both)
    # the app draws the coast where a straight line between two cells crosses zero. So that this is the same place in
    # both fields of a map, phi must rise equally fast on both sides: cells next to a patch take over its slope
    slope = phi / np.maximum(d, rim / 30)
    around = np.ones((3, 3))
    mode = "wrap" if wrap else "nearest"
    count = convolve(diff.astype(float), around, mode=mode)
    beside = ~diff & (count > 0)
    phi[beside] = (np.maximum(d, rim / 30) * convolve(np.where(diff, slope, 0), around, mode=mode))[beside] / count[beside]
    return np.where(land, 1, -1) * np.minimum(phi, 1)


def build_step(age: int) -> str:
    """Movement between the maps at `age` and age + STEP."""
    model = load_model()
    np.save(TMP / f"flow-{age}.npy", flow(model, rotations(model[0], model[2]), age))
    return f"flow {age}"


def build_coast(age: int) -> str:
    """Coast fields of the maps at `age` and age + STEP towards one another."""
    d = np.load(TMP / f"flow-{age}.npy")
    vec = grid_vectors()
    a, b = (coast_distance(resize(elevation(x), GRID), vec) for x in (age, age + STEP))
    signed = lambda m: np.where(m[0], m[1], -m[1])
    for name, own, other, place in ((f"{age}-older", a, b, older(d, vec)), (f"{age + STEP}-younger", b, a, younger(d, vec))):
        there = sample(signed(other), place)
        phi = coast_field(*own, there > 0, np.abs(there), vec)
        np.save(TMP / f"phi-{name}.npy", np.round(128 + 127 * np.arcsinh(phi / EPS) / np.arcsinh(1 / EPS)).astype(np.uint8))
    return f"coast {age}"


def build_flow() -> None:
    d = np.stack([np.load(TMP / f"flow-{a}.npy") for a in AGES[:-1]])
    i = np.moveaxis(np.round(d * FLOW_UNIT).astype(np.int32), -1, 1)     # step, component, row, column
    for axis in (-1, -2):
        i = np.diff(i, axis=axis, prepend=0)
    # small numbers without a sign, all low bytes before all high bytes: compresses best
    i = np.where(i < 0, -2 * i - 1, 2 * i)
    assert i.max() < 65536
    print("flow", save(OUT / "flow.bin", gzip.compress((i & 255).astype(np.uint8).tobytes() + (i >> 8).astype(np.uint8).tobytes(), 9, mtime=0)))


# ------------------------------------------------------------------ main

def write_index(pids) -> None:
    alps = OUT.parent / "alps" / "index.json"      # build_alps.py
    save(OUT / "index.json", json.dumps({
        "ages_ma": AGES,
        "size": list(GRID),
        "relief_pattern": "globe/motion/relief/{age}.avif",
        "overview": {"pattern": "globe/motion/overview/{n}.avif", "size": list(OVERVIEW), "ages_per_file": OVERVIEW_AGES},
        "flow": {"path": "globe/motion/flow.bin", "size": list(FLOW_GRID), "unit": FLOW_UNIT},
        "phi_eps": EPS,
        "rotations": "globe/motion/rotations.bin",
        "ice": "globe/motion/ice.webp",
        "plate_ids": pids,
        "dolomites": {"lat": 46.5, "lon": 11.8, "plate_id": 307},
        "elevation_code": {"sea_top": SEA_TOP, "coast": COAST, "land_low": LAND_LOW,
                           "deepest_m": -DEEPEST, "highest_m": HIGHEST, "scale": "square root"},
        **({"alps": json.loads(alps.read_text())} if alps.exists() else {}),
    }, indent=1).encode())


def write_meta() -> None:
    check, alps = OUT / "check.json", OUT.parent / "alps" / "meta.json"
    save(OUT / "meta.json", json.dumps({
        "dataset_id": "scotese-wright-2018-model",
        "source_datasets": ["scotese-wright-2018-model", "scotese-paleodem-2018-v2", "noaa-etopo2022-60s", "earthbyte-muller2019"],
        "label": "modeled",
        "labels": {"relief at a full 5 Myr, 5-300 Ma": "interpreted", "relief at 0 Ma": "observed",
                   "movement between the slices": "modeled", "relief and coasts between the slices": "modeled"},
        "source_ref": ["scotese-2018", "noaa-etopo2022"],
        "attribution": {
            "0Ma": "NOAA National Centers for Environmental Information (2022), ETOPO 2022 Global Relief Model "
                   "(60 arc-second, ice-surface and bedrock), doi:10.25921/fd45-gt74. Public domain (modified: "
                   "averaged to 0.18 degrees; land below sea level is told from sea with the present-day coastlines of "
                   "Muller et al. 2019, doi:10.1029/2018TC005462, CC BY 4.0).",
            "5..300Ma": "Scotese, C. R. and Wright, N. M. (2018), PALEOMAP Paleodigital Elevation Models (PaleoDEMS) "
                        "for the Phanerozoic, 0.1 deg, Zenodo, doi:10.5281/zenodo.5460860. CC BY 4.0 (modified: resampled to 0.18 degrees, moved and "
                        "blended between the slices with the rotations of the PALEOMAP plate model).",
            **({"alps": json.loads(alps.read_text(encoding="utf-8"))["attribution"]} if alps.exists() else {}),
        },
        "license": "CC BY 4.0",
        "generated": date.today().isoformat(),
        "script": "data/scripts/plates/build_motion.py",
        "caveats": "At every full 5 Myr the picture is the slice itself. Everything in between is calculated: the ground "
                   "moves with the rotations of its plates, height and distance to the coast are blended, and a coast that "
                   "differs between two slices moves from one position to the other in even steps. No map or measurement "
                   "gives these positions in between. The model's polygons mark continental crust; between them the movement "
                   "is an average of the plates around, and it is smoothed over 1.5 degrees, a choice of this project. PaleoDEM names round the ages of the maps to "
                   "5 Myr (the '205 Ma' map states 204.9 Ma, the '50 Ma' map 52.2 Ma). Elevations are stored as 8-bit "
                   "codes for colour and shading and must not be read as measurements.",
        **({"check": json.loads(check.read_text())["summary"]} if check.exists() else {}),
    }, indent=1).encode())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--part", default="flow,coast,relief,overview,rotations,meta")
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    ages = [int(x) for x in a.only.split(",")] if a.only else AGES
    parts = a.part.split(",")
    TMP.mkdir(parents=True, exist_ok=True)
    rot, _, pids = load_model()
    if "rotations" in parts:
        q = np.round(rotations(rot, pids) * 32767).astype("<i2")
        # plane by plane (x, y, z, w), plates one after the other, as steps along time: compresses best
        d = np.diff(np.moveaxis(q, -1, 0), axis=-1, prepend=0).astype("<i2")
        print("rotations", len(pids), "plates", save(OUT / "rotations.bin", gzip.compress(d.tobytes(), 9, mtime=0)))
    with ProcessPoolExecutor(a.workers) as pool:
        if "flow" in parts:
            for line in pool.map(build_step, [x for x in ages if x < AGES[-1]]):
                print(line, flush=True)
            if not a.only:
                build_flow()
        if "coast" in parts:
            for line in pool.map(build_coast, [x for x in ages if x < AGES[-1]]):
                print(line, flush=True)
        if "relief" in parts:
            for line in pool.map(build_relief, ages):
                print("relief", line, flush=True)
    if "overview" in parts:
        build_overview()
    if "meta" in parts:
        write_index(pids)
        write_meta()


if __name__ == "__main__":
    main()
