"""Check the moving globe (build_motion.py) against the slices themselves.

For every pair of neighbouring slices the older one is moved 5 Myr with the plate rotations and
compared with the next one, next to the plain comparison without any movement. Differences that
remain are real changes in the PaleoDEM (flooding, new land), ground the model carries differently,
or map ages that were rounded to 5 Myr. Also checks that the Dolomites marker rides on the plate
that moves the ground under it.

Writes app/public/data/globe/motion/check.json; build_motion.py --part meta copies its summary.
"""
from __future__ import annotations

import json

import numpy as np

from build_motion import AGES, GRID, OUT, elevation, grid_vectors, load_model, plate_map, plate_polygons, quaternion, resize, save

W, H = GRID


def turn(q: np.ndarray, v: np.ndarray) -> np.ndarray:
    t = np.cross(q[..., :3], v) + q[..., 3:] * v
    return v + 2 * np.cross(q[..., :3], t)


def cell(v: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    lon, lat = np.degrees(np.arctan2(v[..., 1], v[..., 0])), np.degrees(np.arcsin(np.clip(v[..., 2], -1, 1)))
    return (np.minimum(np.round((90 - lat) / 180 * H).astype(int), H - 1), np.round((lon + 180) / 360 * W).astype(int) % W)


def main() -> None:
    rot, polys, pids = load_model()
    vec = grid_vectors()
    area = np.cos(np.radians(90 - np.arange(H) * 180 / H))[:, None] * np.ones((1, W))
    lat_of, lon_of = 90 - np.arange(H) * 180 / H, -180 + np.arange(W) * 360 / W
    rows, z1 = [], None
    for a in AGES:
        z2, p2 = resize(elevation(a), GRID), plate_map(rot, polys, pids, a, vec)
        inside2 = plate_polygons(rot, polys, pids, a) > 0
        dol = quaternion(rot.get_rotation(float(a), 307))
        lo, la = np.radians(11.8), np.radians(46.5)
        spot = turn(dol, np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)]))
        r, c = cell(spot)
        rides = pids[p2[r, c] - 1] if p2[r, c] else 0
        if z1 is not None:
            # move slice b = a - 5 to a: for each cell at a, where its plate was at b
            q = np.zeros((len(pids) + 1, 4)); q[0, 3] = 1
            for k, p in enumerate(pids):
                q[k + 1] = quaternion(rot.get_rotation(float(a - 5), p) * rot.get_rotation(float(a), p).get_inverse())
            rr, cc = cell(turn(q[p2], vec))
            there = p1[rr, cc] == p2
            moved = z1[rr, cc]
            land = area[z2 > 0].sum()
            rms = lambda d, m: float(np.sqrt((area * d ** 2)[m].sum() / area[m].sum()))
            flip = (moved > 0) != (z2 > 0)
            # largest connected-ish change: the 10 degree block with the most changed coast area
            blocks = (area * (flip & there))[:1020, :2040].reshape(17, 60, 34, 60).sum((1, 3))
            i, j = np.unravel_index(blocks.argmax(), blocks.shape)
            row = {
                "from_ma": a - 5, "to_ma": a,
                "carried_share": round(float(area[there].sum() / area.sum()), 3),
                "rms_m": {"in place": round(rms(z1 - z2, there)), "moved": round(rms(moved - z2, there))},
                "rms_outside_polygons_m": {"in place": round(rms(z1 - z2, there & ~inside2 & (p2 > 0))),
                                           "moved": round(rms(moved - z2, there & ~inside2 & (p2 > 0)))},
                "coast_changed_share_of_land": {
                    "in place": round(float(area[((z1 > 0) != (z2 > 0)) & there].sum() / land), 3),
                    "moved": round(float(area[flip & there].sum() / land), 3)},
                "largest_change_near": [round(float(lat_of[min(i * 60 + 30, H - 1)])), round(float(lon_of[min(j * 60 + 30, W - 1)]))],
                "marker_plate": rides,
            }
            rows.append(row)
            print(json.dumps(row), flush=True)
        z1, p1 = z2, p2
    med = lambda f: float(np.median([f(r) for r in rows]))
    worst = max(rows, key=lambda r: r["coast_changed_share_of_land"]["moved"])
    summary = {
        "what": "slice moved 5 Myr with the plate rotations, compared with the next slice; medians over 60 pairs",
        "rms_m": {k: med(lambda r: r["rms_m"][k]) for k in ("in place", "moved")},
        "rms_outside_polygons_m": {k: med(lambda r: r["rms_outside_polygons_m"][k]) for k in ("in place", "moved")},
        "coast_changed_share_of_land": {k: med(lambda r: r["coast_changed_share_of_land"][k]) for k in ("in place", "moved")},
        "largest": {k: worst[k] for k in ("from_ma", "to_ma", "coast_changed_share_of_land", "rms_m", "largest_change_near")},
        "pairs_where_moving_is_worse": [[r["from_ma"], r["to_ma"]] for r in rows if r["rms_m"]["moved"] > r["rms_m"]["in place"]],
        "ages_where_marker_is_not_on_its_plate": [r["to_ma"] for r in rows if r["marker_plate"] != 307],
    }
    save(OUT / "check.json", json.dumps({"summary": summary, "pairs": rows}, indent=1).encode())
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
