"""Pack the plate boundaries of all 101 ages into one small file for the globe.

Input:  app/public/data/globe/plates/{0..100}.json (build.py; the model has no boundaries before 100 Ma)
Output: app/public/data/globe/motion/boundaries.bin, gzip, Int16 little-endian, for every full Myr from 0 on:
  number of lines, then per line: kind (index in KINDS), number of points, first point, and the step from each
  point to the next, all as lon, lat in units of 0.01 degree (1.1 km; one screen pixel of the globe is 5 km or more),
  then the same for the movement of each point in 1 Myr towards the past, as x, y, z in units of 0.0001 Earth radii
  (0.6 km), with the ground around it (build_motion.py, which must run first). So the lines of two neighbouring ages
  meet while one fades into the other, and no boundary is seen twice.

The JSON files hold the boundaries together with polygons that the app does not draw, which made 3 MB for the
reader instead of 0.2 MB.

  python data/scripts/plates/build_boundaries.py
"""
from __future__ import annotations

import gzip
import json
from pathlib import Path

import numpy as np

from build_motion import STEP, TMP, sample, unit

DATA = Path(__file__).resolve().parents[3] / "app" / "public" / "data" / "globe"
KINDS = ["subduction", "ridge", "transform", "other"]
OLDEST = 100


def drift(line: np.ndarray, age: int) -> np.ndarray:
    """Movement of points (lon, lat) in 1 Myr towards the past, as the globe moves its ground."""
    lo, la = np.radians(line).T
    v = np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1)
    steps = []
    for a in {max(0, age - 1) // STEP * STEP, age // STEP * STEP}:   # at the age of a map: the mean of both sides
        flow, f = np.load(TMP / f"flow-{a}.npy"), (age - a) / STEP
        x = v
        for _ in range(12):
            x = unit(x + 0.7 * (v - unit(x + f * sample(flow, x, True))))
        steps.append(sample(flow, x, True) / STEP)
    return np.mean(steps, axis=0)


def main() -> None:
    out: list[int] = []
    for age in range(OLDEST + 1):
        features = json.loads((DATA / "plates" / f"{age}.json").read_text(encoding="utf-8"))["features"]
        lines = []
        for f in features:
            if f["properties"]["kind"] != "boundary":
                continue
            c = f["geometry"]["coordinates"]
            for line in c if f["geometry"]["type"] == "MultiLineString" else [c]:
                lines.append((KINDS.index(f["properties"]["type"]), line))
        out.append(len(lines))
        for kind, line in lines:
            q = np.round(np.asarray(line) * 100).astype(int)
            out += [kind, len(q), *np.diff(q, axis=0, prepend=[[0, 0]]).ravel().tolist()]
            m = np.round(drift(np.asarray(line), age) * 10_000).astype(int)
            out += np.diff(m, axis=0, prepend=[[0, 0, 0]]).ravel().tolist()
    raw = np.asarray(out, dtype=np.int64)
    if np.abs(raw).max() > 32767:
        raise ValueError("a step does not fit into 16 bits")
    data = gzip.compress(raw.astype("<i2").tobytes(), 9, mtime=0)
    (DATA / "motion" / "boundaries.bin").write_bytes(data)
    print(f"{OLDEST + 1} ages, {len(raw)} values, {len(data)} bytes")


if __name__ == "__main__":
    main()
