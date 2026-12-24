"""
Download the South Tyrol digital terrain model 2.5 m (Provincia autonoma di Bolzano, CC0 1.0) for the detail window.

Interpreter: E:/Projects/Dolomites/.venv/Scripts/python.exe -I (requests, rasterio).

Source: WCS 2.0.1, coverage p_bz-Elevation__DigitalTerrainModel-2.5m, EPSG:25832, Float32, nodata -9999.
Window: 11.50-11.95 E, 46.45-46.68 N, widened to whole 5 km blocks: E 690-730 km, N 5145-5175 km = 48 blocks.
The coverage's cell edges lie 1.25 m west and south of the round kilometres, so the request does the same:
every reply is then exactly 2000 x 2000 cells and the blocks join without resampling.

Some replies arrive cut off with HTTP 200 (seen 2026-12-24), so a block is accepted only if every strip the
TIFF header announces lies inside the file, the size in cells is right and all cells can be read.
Resumable: accepted blocks are skipped when their SHA-256 still matches checksums.json.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
import requests

RAW_DIR = Path(r"E:/Projects/Dolomites/data/raw/bz-dtm-25m")
WCS = "https://geoservices9.civis.bz.it/geoserver/ows"
COVERAGE = "p_bz-Elevation__DigitalTerrainModel-2.5m"
E0, N0, COLS, ROWS, BLOCK_M = 690_000, 5_145_000, 8, 6, 5_000
CELL_M = 2.5
CELLS = int(BLOCK_M / CELL_M)
EDGE = 1.25  # cell centres, not edges, sit on multiples of 2.5 m
WORKERS = 3
ATTEMPTS = 8


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check(path: Path, e: int, n: int) -> float:
    """Raise if the block is damaged; return its share of cells with data."""
    size = path.stat().st_size
    if size < CELLS * CELLS * 4:
        raise ValueError(f"only {size} bytes")
    with rasterio.open(path) as ds:
        if (ds.width, ds.height) != (CELLS, CELLS):
            raise ValueError(f"{ds.width} x {ds.height} cells")
        if abs(ds.bounds.left - (e - EDGE)) > 0.01 or abs(ds.bounds.bottom - (n - EDGE)) > 0.01:
            raise ValueError(f"wrong place: {ds.bounds}")
        bh, bw = ds.block_shapes[0]
        for by in range(-(-CELLS // bh)):
            for bx in range(-(-CELLS // bw)):
                off = ds.get_tag_item(f"BLOCK_OFFSET_{bx}_{by}", "TIFF", bidx=1)
                length = ds.get_tag_item(f"BLOCK_SIZE_{bx}_{by}", "TIFF", bidx=1)
                if off and int(off) + int(length) > size:
                    raise ValueError(f"cut off: {size} bytes, needs {int(off) + int(length)}")
        a = ds.read(1)  # raises on a damaged strip
    if not np.isfinite(a).all():
        raise ValueError("not a number in the data")
    ok = a != -9999
    if ok.any() and not (100 < a[ok].min() and a[ok].max() < 4000):
        raise ValueError(f"heights {a[ok].min()} to {a[ok].max()} m")
    return float(ok.mean())


def fetch(e: int, n: int, known: dict) -> tuple[str, dict]:
    name = f"dtm25_{e // 1000}_{n // 1000}.tif"
    out = RAW_DIR / name
    if out.exists() and known.get(name, {}).get("sha256") == sha256(out):
        return name, known[name]
    url = (f"{WCS}?service=WCS&version=2.0.1&request=GetCoverage&coverageId={COVERAGE}"
           f"&SUBSET=E({e - EDGE},{e + BLOCK_M - EDGE})&SUBSET=N({n - EDGE},{n + BLOCK_M - EDGE})&format=image/tiff")
    part = out.with_suffix(".part")
    for i in range(1, ATTEMPTS + 1):
        try:
            r = requests.get(url, timeout=300)
            r.raise_for_status()
            part.write_bytes(r.content)
            share = check(part, e, n)
            part.replace(out)
            rec = {"url": url, "bytes": out.stat().st_size, "sha256": sha256(out), "data_share": round(share, 4),
                   "attempts": i, "downloaded": time.strftime("%Y-%m-%d")}
            print(f"[ok  ] {name} {rec['bytes']} bytes, {100 * share:.1f} % with data, attempt {i}", flush=True)
            return name, rec
        except (requests.RequestException, rasterio.errors.RasterioError, ValueError) as err:
            print(f"[fail] {name} attempt {i}: {err}", flush=True)
            time.sleep(5 * i)
    raise SystemExit(f"{name}: no complete reply in {ATTEMPTS} attempts")


def main() -> int:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    sums = RAW_DIR / "checksums.json"
    known = json.loads(sums.read_text()) if sums.exists() else {}
    blocks = [(E0 + i * BLOCK_M, N0 + j * BLOCK_M) for j in range(ROWS) for i in range(COLS)]
    t0 = time.time()
    with ThreadPoolExecutor(WORKERS) as pool:
        for name, rec in pool.map(lambda b: fetch(*b, known), blocks):
            known[name] = rec
            sums.write_text(json.dumps(known, indent=2, sort_keys=True) + "\n")
    total = sum(r["bytes"] for r in known.values())
    digest = hashlib.sha256("".join(known[k]["sha256"] for k in sorted(known)).encode()).hexdigest()
    print(f"{len(known)} blocks, {total} bytes, in {time.time() - t0:.0f} s; sha256 over the sorted block checksums {digest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
