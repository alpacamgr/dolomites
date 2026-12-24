"""Height of the modelled ice surface over the relief of the map, every 1,000 years (contract 2.3).

Input: thickness (thk) and ground height (topg) of the 1 km run alpcyc.1km.epic.pp of Seguinot et al. 2018, and the
published elevation tiles of this site.

The model's ground is smooth at 1 km, the map's is not, so "ground + thickness" alone would drown every ravine under
ice that is only a few metres thick in the model. The surface is therefore placed like this:

  * more than THICK m of ice: the model's own surface, topg + thk;
  * less than THIN m: the same amount of ice, spread within its square kilometre over the fine relief, lowest places
    first (`level_for`); in between the two are mixed.

topg is taken from the first snapshot, before the ice presses the ground down (up to 162 m in this file): the relief
of the map is today's, without that load.

The direction and speed of the flow at the surface (uvelsurf, vvelsurf) every 5,000 years are kept as well, for the
faint stripes on the ice.

Files: base.bin holds, per cell, the height at which the first ice of the cell appears; part-<n>.bin hold the height of
the surface above it for ten snapshots each, 0 = no ice. To save bytes a cell is written again only when it has changed
by more than TOLERANCE m, so every value lies within that of the model's. flow.bin holds the flow. index.json says how to read them.
"""
from __future__ import annotations

import json
import sys
import zlib
from pathlib import Path

import numpy as np
import xarray as xr
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import map_coordinates, uniform_filter

sys.path.insert(0, str(Path(__file__).parent))
from common import GENERATED
sys.path.insert(0, str(Path(__file__).parents[1] / 'terrain'))
from export_tiles import folder_checksum, swap_in

ROOT = Path(__file__).parents[3]
NC = Path('E:/Projects/Dolomites/data/raw/seguinot2018-alps-1km/alpcyc.1km.epic.pp.ex.1ka.nc')
TERRAIN = ROOT / 'app/public/data/terrain'
OUT_DIR = TERRAIN / 'ice'
PART_DIR = OUT_DIR.with_name('ice.part')

BBOX = (9.0, 45.0, 14.0, 48.0)      # all of the map's relief: the ice has no edge of its own inside it
WIDTH = 383                         # 1 km at 46.5 N
UTM0 = (150000.0, 4820000.0)        # first cell of the model's grid
FINE_ZOOM = 9                       # 105 m
SUB = 10                            # fine samples per cell and direction

MIN_ICE = 5.0                       # m; less than this is no ice
THIN, THICK = 80.0, 300.0           # m of ice, see above
STEP = 6                            # m per unit in the files
TOLERANCE = 12.0
SNAPSHOTS_PER_PART = 10

FLOW_WIDTH = 128                    # 3 km
FLOW_STEP = 5                       # snapshots
FLOW_SCALE = (10.0, 6000.0)         # m per year: linear below the first, logarithmic up to the second

to_utm = Transformer.from_crs('EPSG:4326', '+proj=utm +zone=32 +a=6378137 +rf=298.257223563 +units=m +no_defs', always_xy=True)


def merc_y(lat):
    """Web Mercator, -1 (south) .. 1 (north)."""
    return np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) / np.pi


X0, X1 = BBOX[0] / 180, BBOX[2] / 180
Y0, Y1 = merc_y(BBOX[1]), merc_y(BBOX[3])
HEIGHT = round(WIDTH * (Y1 - Y0) / (X1 - X0))


def fine_relief() -> np.ndarray:
    """The map's relief at the centres of SUB x SUB squares per cell."""
    n = 2 ** FINE_ZOOM * 512
    px = lambda m: (m + 1) / 2 * n
    left, right, top, bottom = px(X0), px(X1), px(-Y1), px(-Y0)
    tx0, tx1, ty0, ty1 = int(left // 512), int((right - 1) // 512), int(top // 512), int((bottom - 1) // 512)
    relief = np.empty(((ty1 - ty0 + 1) * 512, (tx1 - tx0 + 1) * 512), np.float32)
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            rgb = np.asarray(Image.open(TERRAIN / f'elevation/{FINE_ZOOM}/{tx}/{ty}.webp').convert('RGB')).astype(np.int64)
            metres = -10000 + (rgb[..., 0] * 65536 + rgb[..., 1] * 256 + rgb[..., 2]) * 0.1
            relief[(ty - ty0) * 512:(ty - ty0 + 1) * 512, (tx - tx0) * 512:(tx - tx0 + 1) * 512] = metres
    xs = left - tx0 * 512 + (np.arange(WIDTH * SUB) + 0.5) / (WIDTH * SUB) * (right - left) - 0.5
    ys = top - ty0 * 512 + (np.arange(HEIGHT * SUB) + 0.5) / (HEIGHT * SUB) * (bottom - top) - 0.5
    return map_coordinates(relief, np.meshgrid(ys, xs, indexing='ij'), order=1, mode='nearest')


def on_cells(field: np.ndarray, at: np.ndarray) -> np.ndarray:
    return map_coordinates(np.nan_to_num(field).astype(np.float32), at, order=1).reshape(HEIGHT, WIDTH)


def on_fine(cells: np.ndarray) -> np.ndarray:
    """Bilinear between the cell centres."""
    at = lambda n: (np.arange(n * SUB) + 0.5) / SUB - 0.5
    return map_coordinates(cells, np.meshgrid(at(HEIGHT), at(WIDTH), indexing='ij'), order=1, mode='nearest')


def level_for(relief: np.ndarray, thickness: np.ndarray) -> np.ndarray:
    """Level up to which each cell's fine relief (sorted, along the last axis) has to be filled to hold `thickness` on average."""
    n = relief.shape[-1]
    total = np.cumsum(relief, -1)
    held = (np.arange(1, n + 1) * relief - total) / n        # mean depth when the level stands at each sample
    last = np.clip((held <= thickness[..., None]).sum(-1) - 1, 0, n - 1)
    return (thickness * n + np.take_along_axis(total, last[..., None], -1)[..., 0]) / (last + 1)


def smoothstep(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def zigzag(v: np.ndarray) -> np.ndarray:
    return ((v << 1) ^ (v >> 31)).astype(np.uint32)


def pack(symbols: np.ndarray) -> bytes:
    """One byte per symbol, 255 = the value follows in the list of 16-bit numbers behind them."""
    small = np.minimum(symbols, 255).astype(np.uint8)
    return zlib.compress(small.tobytes() + symbols[symbols >= 255].astype('<u2').tobytes(), 9)


def grid(width: int) -> tuple[int, np.ndarray, np.ndarray, np.ndarray]:
    """Height of a grid of this width, longitudes and latitudes of its cells, and their places in the model's grid."""
    height = round(width * (Y1 - Y0) / (X1 - X0))
    lon = (X0 + (np.arange(width) + 0.5) / width * (X1 - X0)) * 180
    lat = np.degrees(2 * np.arctan(np.exp((Y1 - (np.arange(height) + 0.5) / height * (Y1 - Y0)) * np.pi)) - np.pi / 2)
    lon, lat = np.meshgrid(lon, lat)
    ux, uy = to_utm.transform(lon.ravel(), lat.ravel())
    return height, lon, lat, np.stack([(uy - UTM0[1]) / 1000, (ux - UTM0[0]) / 1000])


def flow_field(ds: xr.Dataset, ages: list[int]) -> tuple[bytes, list[int], int]:
    """East and south component per cell, -127..127: the direction, as long as the speed on the scale FLOW_SCALE."""
    height, lon, lat, at = grid(FLOW_WIDTH)
    turn = np.radians(lon - 9) * np.sin(np.radians(lat))        # the grid's north against true north
    picks = [i for i, a in enumerate(ages) if a % FLOW_STEP == 0]
    out = []
    for i in picks:
        # mean over the 3 km of a cell; no ice counts as standstill
        u, v = (map_coordinates(uniform_filter(np.nan_to_num(ds[k].isel(time=i).values), 3), at, order=1).reshape(height, FLOW_WIDTH)
                for k in ('uvelsurf', 'vvelsurf'))
        east, north = u * np.cos(turn) - v * np.sin(turn), u * np.sin(turn) + v * np.cos(turn)
        speed = np.hypot(east, north)
        size = np.arcsinh(speed / FLOW_SCALE[0]) / np.arcsinh(FLOW_SCALE[1] / FLOW_SCALE[0]) * 127 / np.maximum(speed, 1e-9)
        out.append(np.rint(np.clip([east * size, -north * size], -127, 127)).astype(np.int32))
    field = np.stack(out)
    return pack(zigzag(np.concatenate([field[:1], np.diff(field, axis=0)]))), [ages[i] for i in picks], height


def main() -> None:
    ds = xr.open_dataset(NC, decode_times=False)
    ages = [round(-t / 31536000 / 1000) for t in ds['time'].values]
    assert ages == list(range(119, -1, -1))

    assert (float(ds.x[0]), float(ds.y[0])) == UTM0
    at = grid(WIDTH)[3]

    topg = on_cells(ds.topg.isel(time=0).values, at)
    fine = fine_relief()
    bumps = (fine - on_fine(topg)).reshape(HEIGHT, SUB, WIDTH, SUB).transpose(0, 2, 1, 3).reshape(HEIGHT, WIDTH, SUB * SUB)
    bumps = np.sort(bumps, -1)
    base = np.rint((topg + bumps[..., 0]) / STEP).astype(np.int32)

    thk = np.stack([on_cells(ds.thk.isel(time=i).values, at) for i in range(len(ages))])
    ice = thk >= MIN_ICE
    model = np.empty_like(thk)      # metres above `base`
    for i, t in enumerate(thk):
        w = smoothstep(THIN, THICK, t)
        model[i] = topg + level_for(bumps, t) * (1 - w) + t * w - base * STEP
    units = np.where(ice, np.maximum(1, np.rint(model / STEP)), 0).astype(np.int32)
    for i in range(1, len(ages)):
        keep = (np.abs(model[i] - units[i - 1] * STEP) <= TOLERANCE) & (ice[i] == ice[i - 1])
        units[i] = np.where(keep, units[i - 1], units[i])

    PART_DIR.mkdir(parents=True, exist_ok=True)
    for f in PART_DIR.iterdir():
        f.unlink()
    left = lambda a: np.concatenate([a[..., :1], np.diff(a, axis=-1)], -1)
    (PART_DIR / 'base.bin').write_bytes(pack(zigzag(left(np.concatenate([base[:1], np.diff(base, axis=0)])))))
    parts = []
    for n, first in enumerate(range(0, len(ages), SNAPSHOTS_PER_PART)):
        block = units[first:first + SNAPSHOTS_PER_PART]
        change = np.concatenate([block[:1], np.diff(block, axis=0)])
        (PART_DIR / f'part-{n}.bin').write_bytes(pack(np.where(change == 0, 0, zigzag(left(change)) + 1)))
        parts.append(ages[first:first + SNAPSHOTS_PER_PART])

    flow, flow_ages, flow_height = flow_field(ds, ages)
    (PART_DIR / 'flow.bin').write_bytes(flow)

    error = np.abs(units * STEP - model)[ice]
    # what is drawn: mean depth of ice over the fine relief, against the model's thickness
    check = {}
    for ka in (100, 69, 24, 17, 15, 12):
        i = ages.index(ka)
        depth = np.clip(on_fine((base + units[i]) * STEP) - fine, 0, None).reshape(HEIGHT, SUB, WIDTH, SUB).mean((1, 3))
        check[ka] = {'model_mean_m': round(float(thk[i][ice[i]].mean()), 1), 'drawn_mean_m': round(float(depth[ice[i]].mean()), 1)}
    print('rounding: max %.1f m, mean %.1f m' % (error.max(), error.mean()))
    print('ice volume over cells with ice', json.dumps(check))

    (PART_DIR / 'index.json').write_text(json.dumps({
        'run': 'alpcyc.1km.epic.pp', 'bounds': BBOX, 'crs': 'EPSG:3857', 'size': [WIDTH, HEIGHT], 'native_resolution_m': 1000,
        'step_m': STEP, 'tolerance_m': TOLERANCE, 'base': 'base.bin',
        'flow': {'file': 'flow.bin', 'size': [FLOW_WIDTH, flow_height], 'ages_ka': flow_ages},
        'parts': [{'file': f'part-{n}.bin', 'ages_ka': a} for n, a in enumerate(parts)],
    }, indent=1), encoding='utf-8')
    (PART_DIR / 'meta.json').write_text(json.dumps({
        'dataset_id': 'seguinot2018-alps-1km',
        'label': 'modeled',
        'source_ref': 'seguinot-2018',
        'attribution': ('Seguinot J., Ivy-Ochs S., Jouvet G., Huss M., Funk M., Preusser F. (2018). Modelling last glacial cycle ice '
                        'dynamics in the Alps. The Cryosphere 12, 3265-3285. Continuous-variables dataset: Zenodo 1423176 (CC BY 4.0), '
                        'file alpcyc.1km.epic.pp.ex.1ka.nc; modified: reprojected, surface height computed from ground and thickness, '
                        'thin ice spread over the finer relief of this map, surface velocity averaged to 3 km.'),
        'license': 'CC BY 4.0',
        'generated': GENERATED,
        'script': 'data/scripts/quaternary/build_ice_surface.py',
        'run': 'alpcyc.1km.epic.pp',
        'run_choice_rationale': ('EPICA-Dome-C temperature forcing plus palaeo-precipitation reduction is the reference configuration used '
                                 'in the paper figures; 1 km is the finest published resolution. Chosen over GRIP and MD01-2444 forcings so '
                                 'the temperature timing matches the CENOGRID / PhanDA curves the site already ships.'),
        'source_crs': 'UTM 32N (WGS84 sphere, PISM run definition)',
        'source_resolution_m': 1000,
        'time_step_kyr': 1,
        'time_range_ka': [ages[0], ages[-1]],
        'target_crs': 'EPSG:3857',
        'surface': {
            'thicker_than_m': THICK, 'is': 'ground of the model (first snapshot, without ice load) + thickness',
            'thinner_than_m': THIN, 'then': 'the same volume, filled into the relief of this map (105 m) within each cell, lowest places first',
            'no_ice_below_m': MIN_ICE,
        },
        'flow': {'from': 'uvelsurf, vvelsurf', 'every_kyr': FLOW_STEP, 'cell_km': 3, 'scale_m_per_year': FLOW_SCALE},
        'rounding_m': {'max': round(float(error.max()), 1), 'mean': round(float(error.mean()), 1)},
        'ice_volume_check_ka': check,
        'content': folder_checksum(PART_DIR, 'bin'),
        'caveats': ('Ice-sheet model output, not observation. The model knows the relief only in squares of 1 km: a peak that stands out of '
                    'the drawn ice does so because the relief of the map is higher there than the ground of the model, not because the model '
                    'leaves it free. The sinking of the ground under the ice (up to 162 m in this file) is left out. Snapshots are 1,000 years '
                    'apart, 119 to 0 ka; between them the app interpolates the height of the surface.'),
    }, indent=2), encoding='utf-8')
    swap_in(PART_DIR, OUT_DIR)
    print('bytes', sum(f.stat().st_size for f in OUT_DIR.iterdir()))


if __name__ == '__main__':
    main()
