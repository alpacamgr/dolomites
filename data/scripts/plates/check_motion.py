"""Check the movement of the globe (build_motion.py) against the maps themselves.

For every pair of neighbouring maps the younger one is carried 5 Myr back along the flow and compared with the older
one, next to the plain comparison without any movement. Differences that remain are real changes in the PaleoDEM
(flooding, new land), ground the model carries differently, or map ages that were rounded to 5 Myr. Also measures how
far the ground under the Dolomites marker ends up from the marker, which turns with its plate.

Reads data/processed/motion, so build_motion.py --part flow comes first. Writes app/public/data/globe/motion/check.json;
build_motion.py --part meta copies its summary.
"""
from __future__ import annotations

import json

import numpy as np

from build_motion import AGES, GRID, OUT, STEP, TMP, elevation, grid_vectors, load_model, nearest, older, quaternion, resize, save, turn, younger

W, H = GRID


def main() -> None:
    rot, _, _ = load_model()
    vec = grid_vectors()
    area = np.cos(np.radians(90 - np.arange(H) * 180 / H))[:, None] * np.ones((1, W))
    lat_of, lon_of = 90 - np.arange(H) * 180 / H, -180 + np.arange(W) * 360 / W
    rms = lambda x: float(np.sqrt((area * x ** 2).sum() / area.sum()))
    lo, la = np.radians(11.8), np.radians(46.5)
    today = np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])
    marker = lambda t: turn(quaternion(rot.get_rotation(float(t), 307)), today)
    rows, z1 = [], resize(elevation(0), GRID)
    for a in AGES[1:]:
        z2 = resize(elevation(a), GRID)
        d = np.load(TMP / f"flow-{a - STEP}.npy")
        moved = nearest(z1, younger(d, vec))
        land = area[z2 > 0].sum()
        flip = (moved > 0) != (z2 > 0)
        # the 10 degree block with the most changed ground
        blocks = (area * flip)[:1020, :2040].reshape(17, 60, 34, 60).sum((1, 3))
        i, j = np.unravel_index(blocks.argmax(), blocks.shape)
        ground = older(d, marker(a - STEP)[None])[0]
        rows.append({
            "from_ma": a - STEP, "to_ma": a,
            "rms_m": {"in place": round(rms(z1 - z2)), "moved": round(rms(moved - z2))},
            "coast_changed_share_of_land": {"in place": round(float(area[(z1 > 0) != (z2 > 0)].sum() / land), 3),
                                            "moved": round(float(area[flip].sum() / land), 3)},
            "largest_change_near": [round(float(lat_of[i * 60 + 30])), round(float(lon_of[j * 60 + 30]))],
            "marker_off_its_ground_deg": round(float(np.degrees(np.arccos(np.clip(ground @ marker(a), -1, 1)))), 3),
        })
        print(json.dumps(rows[-1]), flush=True)
        z1 = z2
    med = lambda f: float(np.median([f(r) for r in rows]))
    worst = max(rows, key=lambda r: r["coast_changed_share_of_land"]["moved"])
    off = [r["marker_off_its_ground_deg"] for r in rows]
    summary = {
        "what": "map moved 5 Myr along the flow, compared with the next map; medians over 60 pairs",
        "rms_m": {k: med(lambda r: r["rms_m"][k]) for k in ("in place", "moved")},
        "coast_changed_share_of_land": {k: med(lambda r: r["coast_changed_share_of_land"][k]) for k in ("in place", "moved")},
        "largest": {k: worst[k] for k in ("from_ma", "to_ma", "coast_changed_share_of_land", "rms_m", "largest_change_near")},
        "pairs_where_moving_is_worse": [[r["from_ma"], r["to_ma"]] for r in rows if r["rms_m"]["moved"] > r["rms_m"]["in place"]],
        "marker_off_its_ground_deg_per_step": {"median": float(np.median(off)), "max": max(off), "at_ma": rows[int(np.argmax(off))]["to_ma"]},
    }
    save(OUT / "check.json", json.dumps({"summary": summary, "pairs": rows}, indent=1).encode())
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
