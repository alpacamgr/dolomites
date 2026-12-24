"""Pack the plate boundaries of all 101 ages into one small file for the globe.

Input:  app/public/data/globe/plates/{0..100}.json (build.py; the model has no boundaries before 100 Ma)
Output: app/public/data/globe/motion/boundaries.bin, gzip, Int16 little-endian, for every full Myr from 0 on:
  number of lines, then per line: kind (index in KINDS), number of points, first point, and the step from each
  point to the next, all as lon, lat in units of 0.01 degree (1.1 km; one screen pixel of the globe is 5 km or more).

The JSON files hold the boundaries together with polygons that the app does not draw, which made 3 MB for the
reader instead of 0.2 MB.

  python data/scripts/plates/build_boundaries.py
"""
from __future__ import annotations

import gzip
import json
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[3] / "app" / "public" / "data" / "globe"
KINDS = ["subduction", "ridge", "transform", "other"]
OLDEST = 100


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
    raw = np.asarray(out, dtype=np.int64)
    if np.abs(raw).max() > 32767:
        raise ValueError("a step does not fit into 16 bits")
    data = gzip.compress(raw.astype("<i2").tobytes(), 9, mtime=0)
    (DATA / "motion" / "boundaries.bin").write_bytes(data)
    print(f"{OLDEST + 1} ages, {len(raw)} values, {len(data)} bytes")


if __name__ == "__main__":
    main()
