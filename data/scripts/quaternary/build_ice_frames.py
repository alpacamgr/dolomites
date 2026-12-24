"""Reproject Seguinot et al. 2018 alpcyc.1km.epic.pp ice-thickness snapshots
(120 records, 1 kyr apart) onto a Web Mercator grid over the Alpine ice
window, save one alpha-only WebP per snapshot for the map layer (the app
colours it) and one 16-bit grayscale PNG per snapshot for numeric readouts.

Contract 2.3 (docs/04-data-contracts.md).

All frames are written to ice.part and swapped in when complete.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import xarray as xr
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import map_coordinates

sys.path.insert(0, str(Path(__file__).parent))
from common import BBOX_ICE, GENERATED
sys.path.insert(0, str(Path(__file__).parents[1] / 'terrain'))
from export_tiles import folder_checksum, swap_in

NC = Path('E:/Projects/Dolomites/data/raw/seguinot2018-alps-1km/alpcyc.1km.epic.pp.ex.1ka.nc')
OUT_DIR = Path('E:/Projects/Dolomites/app/public/data/terrain/ice')
PART_DIR = OUT_DIR.with_name('ice.part')
THK_DIR = PART_DIR / 'thickness'
PREVIEW_DIR = Path('E:/Projects/Dolomites/data/processed/quaternary/preview')

FRAME_W = 320                            # native 1 km resolution, frames and thickness alike
BBOX = BBOX_ICE                          # (minLon, minLat, maxLon, maxLat)

# [thickness_m, (r,g,b,a)]. Only the alpha goes into the frames, fully transparent
# below 10 m; the colours are the ramp the app starts from (index.json).
PALETTE_STOPS = [
    (0,     (255, 255, 255,   0)),
    (10,    (240, 245, 250,  60)),
    (50,    (225, 236, 246, 130)),
    (150,   (206, 224, 240, 180)),
    (400,   (176, 205, 228, 215)),
    (1000,  (140, 178, 210, 235)),
    (2500,  (100, 148, 188, 245)),
]


def build_colormap():
    """Return uint8 LUT of shape (T, 4) where T = MAX_THICK_M+1.

    Linear interpolation between the PALETTE_STOPS.
    """
    max_t = 3000
    lut = np.zeros((max_t + 1, 4), dtype=np.uint8)
    stops = PALETTE_STOPS
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]
        t1, c1 = stops[i + 1]
        ns = t1 - t0
        for k in range(ns + 1):
            f = k / max(ns, 1)
            rgba = tuple(int(round(c0[j] * (1 - f) + c1[j] * f)) for j in range(4))
            lut[t0 + k] = rgba
    # extend flat above the last stop
    lut[stops[-1][0]:] = stops[-1][1]
    # anything below 10 m is fully transparent
    lut[:10] = (255, 255, 255, 0)
    return lut


def target_grid_wgs_to_utm(transformer, target_w):
    """Return per-target-pixel UTM32N (x, y) arrays for the WebMerc target grid."""
    to_merc = Transformer.from_crs('EPSG:4326', 'EPSG:3857', always_xy=True)
    to_wgs  = Transformer.from_crs('EPSG:3857', 'EPSG:4326', always_xy=True)
    minx, miny, maxx, maxy = BBOX
    mx1, my1 = to_merc.transform(minx, miny)
    mx2, my2 = to_merc.transform(maxx, maxy)
    w = target_w
    h = int(round(w * (my2 - my1) / (mx2 - mx1)))
    # pixel centres in Web Mercator
    xs = np.linspace(mx1, mx2, w, endpoint=False) + (mx2 - mx1) / w / 2.0
    ys = np.linspace(my2, my1, h, endpoint=False) - (my2 - my1) / h / 2.0
    mx, my = np.meshgrid(xs, ys)
    # Web Mercator -> WGS84 -> UTM32N
    lon, lat = to_wgs.transform(mx.ravel(), my.ravel())
    ux, uy = transformer.transform(lon, lat)
    ux = ux.reshape(h, w)
    uy = uy.reshape(h, w)
    return w, h, (mx1, my1, mx2, my2), ux, uy


def year_to_ka(year_val) -> int:
    """cftime year -> integer thousands-of-years-BP (0..119)."""
    try:
        y = int(year_val.year)
    except AttributeError:
        y = int(year_val)
    return int(round(-y / 1000))


def main():
    THK_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)

    lut = build_colormap()
    ds = xr.open_dataset(NC)
    xs_src = ds['x'].values         # UTM32N x, meters, len 901
    ys_src = ds['y'].values         # UTM32N y, meters, len 601
    dx = float(xs_src[1] - xs_src[0])
    dy = float(ys_src[1] - ys_src[0])
    print('source grid dx,dy:', dx, dy, 'nx,ny:', len(xs_src), len(ys_src))

    # UTM32N transformer (WGS84 -> +proj=utm +zone=32 +a=6378137 +rf=298.2572)
    utm = Transformer.from_crs('EPSG:4326', '+proj=utm +zone=32 +a=6378137 +rf=298.257223563 +towgs84=0,0,0 +units=m +no_defs', always_xy=True)

    w, h, merc_bbox, ux, uy = target_grid_wgs_to_utm(utm, FRAME_W)
    print(f'target: {w} x {h}')

    # Convert UTM (m) -> source pixel indices for map_coordinates.
    # PISM source y axis is monotonic increasing (bottom -> top); the source
    # grid has y[0]=4820000 (south) ... y[-1]=5420000 (north).
    row = (uy - ys_src[0]) / dy
    col = (ux - xs_src[0]) / dx
    valid = (row >= 0) & (row < len(ys_src) - 1) & (col >= 0) & (col < len(xs_src) - 1)
    coords = np.stack([row.ravel(), col.ravel()], axis=0)

    times = ds['time'].values
    ka_list = [year_to_ka(t) for t in times]
    print(f'first snap ka={ka_list[0]}, last snap ka={ka_list[-1]}, n={len(ka_list)}')

    preview_targets = {120, 25, 20, 15, 10, 0}

    for t_idx, ka in enumerate(ka_list):
        thk_src = ds['thk'].isel(time=t_idx).values.astype(np.float32)
        # PISM `thk` may carry NaN outside its ice mask; reset to 0 so the
        # bilinear resample stays finite everywhere.
        thk_src = np.nan_to_num(thk_src, nan=0.0, posinf=0.0, neginf=0.0)

        thk = map_coordinates(thk_src, coords, order=1, cval=0.0, mode='constant').reshape(h, w)
        thk = np.nan_to_num(thk, nan=0.0, posinf=0.0, neginf=0.0)
        thk[~valid] = 0.0

        # 16-bit grayscale metres
        thk16 = np.clip(thk, 0, 65535).astype(np.uint16)
        Image.fromarray(thk16, mode='I;16').save(THK_DIR / f'{ka}.png', optimize=True)

        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[..., 3] = lut[np.clip(thk16, 0, lut.shape[0] - 1), 3]
        frame = Image.fromarray(rgba, mode='RGBA')
        frame.save(PART_DIR / f'{ka}.webp', format='WEBP', lossless=True, method=6, exact=True)

        if ka in preview_targets:
            Image.fromarray(lut[np.clip(thk16, 0, lut.shape[0] - 1)], mode='RGBA').save(PREVIEW_DIR / f'ice-{ka:03d}ka.png')
        print(f'  {ka:>3} ka: ice px >= 10 m = {int((thk16 >= 10).sum()):>7}  max thk = {float(thk.max()):>7.1f} m')

    # index.json (contract 2.3)
    minx, miny, maxx, maxy = BBOX
    index = {
        'ages_ka': sorted(set(ka_list), reverse=True),
        'path_pattern': 'terrain/ice/{ka}.webp',
        'thickness_path_pattern': 'terrain/ice/thickness/{ka}.png',
        'bounds': [minx, miny, maxx, maxy],
        'crs': 'EPSG:3857',
        'size': [w, h],
        'thickness_size': [w, h],
        'encoding': 'alpha',
        'native_resolution_m': 1000,
        'render_scale': 1,
        'thickness_stops_m': [[s, list(c)] for s, c in PALETTE_STOPS],
        'run': 'alpcyc.1km.epic.pp',
        'note_step': 'One frame per 1 kyr; the file for age N contains the model state at year -N kyr (rounded).',
    }
    (PART_DIR / 'index.json').write_text(json.dumps(index, indent=2), encoding='utf-8')

    meta = {
        'dataset_id': 'seguinot2018-alps-1km',
        'label': 'modeled',
        'source_ref': 'seguinot-2018',
        'attribution': ('Seguinot J., Ivy-Ochs S., Jouvet G., Huss M., Funk M., Preusser F. '
                        '(2018). Modelling last glacial cycle ice dynamics in the Alps. '
                        'The Cryosphere 12, 3265-3285. Continuous-variables dataset: Zenodo '
                        '1423176 (CC BY 4.0), file alpcyc.1km.epic.pp.ex.1ka.nc; '
                        'modified: reprojected, thickness turned into transparency.'),
        'license': 'CC BY 4.0',
        'generated': GENERATED,
        'script': 'data/scripts/quaternary/build_ice_frames.py',
        'run': 'alpcyc.1km.epic.pp',
        'run_choice_rationale': ('EPICA-Dome-C temperature forcing plus palaeo-precipitation '
                                 'reduction is the reference configuration used in the paper '
                                 'figures; 1 km is the finest published resolution. Chosen over '
                                 'GRIP and MD01-2444 forcings so the temperature timing matches '
                                 'the CENOGRID / PhanDA curves the site already ships.'),
        'source_crs': 'UTM 32N (WGS84 sphere, PISM run definition)',
        'source_resolution_m': 1000,
        'time_step_kyr': 1,
        'time_range_ka': [max(ka_list), min(ka_list)],
        'target_bounds': list(BBOX),
        'frame_size_px': [w, h],
        'thickness_size_px': [w, h],
        'target_crs': 'EPSG:3857',
        'transparency_below_m': 10,
        'content': {'webp': folder_checksum(PART_DIR, 'webp'), 'thickness_png': folder_checksum(PART_DIR, 'png')},
        'resampling_method': 'bilinear',
        'caveats': ('Ice-sheet model output, not observation. The 1 km resolution captures '
                    'trunk-glacier geometry well but under-represents thin plateau ice. '
                    'Snapshots are dated by their nearest 1-kyr marker on the PISM time axis '
                    '(cftime year rounded to kyr); the model was initialised at 120 ka and '
                    'the first written snapshot is labelled 119 ka (see time_range_ka).'),
    }
    (PART_DIR / 'meta.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')
    swap_in(PART_DIR, OUT_DIR)
    print('wrote index.json and meta.json')


if __name__ == '__main__':
    main()
