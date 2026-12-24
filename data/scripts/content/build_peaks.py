"""Build app/public/data/terrain/peaks.geojson from content/peaks.yaml (docs/04-data-contracts.md section 2.6).

A height is shown only if the official figure and the highest cell of the South Tyrol DTM 2.5 m within 60 m differ by
at most 15 m; otherwise, and where the model has no data, ele_m is null and the map prints the name alone.
The model is read as one small WCS reply per summit, kept in data/raw/bz-dtm-25m/peaks/.

Run with the project venv: .venv/Scripts/python.exe data/scripts/content/build_peaks.py
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
import requests
import yaml
from pyproj import Transformer

REPO = Path(__file__).resolve().parents[3]
SRC = REPO / "content" / "peaks.yaml"
OUT = REPO / "app/public/data/terrain/peaks.geojson"
META = REPO / "app/public/data/terrain/peaks.meta.json"
PATCHES = REPO / "data/raw/bz-dtm-25m/peaks"
WCS = ("https://geoservices9.civis.bz.it/geoserver/ows?service=WCS&version=2.0.1&request=GetCoverage"
       "&coverageId=p_bz-Elevation__DigitalTerrainModel-2.5m&format=image/tiff")
RADIUS_M, MAX_DIFF_M = 60, 15
REQUIRED = ("id", "name_de", "name_it", "lat", "lon", "rank", "source_url", "verified")

to_utm = Transformer.from_crs("EPSG:4326", "EPSG:25832", always_xy=True)


def highest_cell(pid: str, lon: float, lat: float) -> float | None:
    """Highest DTM cell whose centre lies within RADIUS_M, or None if the model has no data there."""
    e, n = to_utm.transform(lon, lat)
    path = PATCHES / f"{pid}_{e:.0f}_{n:.0f}.tif"
    if not path.exists():
        r = requests.get(f"{WCS}&SUBSET=E({e - 80:.1f},{e + 80:.1f})&SUBSET=N({n - 80:.1f},{n + 80:.1f})", timeout=120)
        r.raise_for_status()
        with rasterio.MemoryFile(r.content) as mem, mem.open() as ds:
            ds.read(1)  # raises on a reply that was cut off
        PATCHES.mkdir(parents=True, exist_ok=True)
        path.write_bytes(r.content)
    with rasterio.open(path) as ds:
        a = ds.read(1)
        rows, cols = np.indices(a.shape)
        x, y = ds.transform @ (cols + 0.5, rows + 0.5) if hasattr(ds.transform, "__matmul__") else ds.transform * (cols + 0.5, rows + 0.5)
    ok = (np.hypot(x - e, y - n) <= RADIUS_M) & (a != -9999)
    return float(a[ok].max()) if ok.any() else None


def main() -> int:
    peaks = yaml.safe_load(SRC.read_text(encoding="utf-8"))["peaks"]
    features, checks = [], {}
    for p in sorted(peaks, key=lambda p: p["rank"]):
        missing = [k for k in REQUIRED if not p.get(k)]
        if missing:
            sys.exit(f"{p.get('id')}: missing {missing}")
        town = p.get("town", False)
        official = p.get("ele_official_m")
        cell = None if town else highest_cell(p["id"], p["lon"], p["lat"])
        shown = official if official and cell and abs(official - cell) <= MAX_DIFF_M else None
        if not town:
            checks[p["id"]] = {"official_m": official, "highest_cell_m": None if cell is None else round(cell, 1), "shown": shown is not None}
        print(f"{p['id']:20} {p['name_de']} | {p['name_it']} | {p.get('name_lld')}  official {official}  DTM {None if cell is None else round(cell, 1)}  -> {shown}")
        features.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
                         "properties": {"id": p["id"], "name_de": p["name_de"], "name_it": p["name_it"],
                                        "name_lld": p.get("name_lld"), "ele_m": shown, "rank": p["rank"],
                                        **({"name_en": p["name_en"], "town": True} if town else {})}})
    body = json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":")).encode()
    meta = {
        "dataset_id": "bz-geographical-names",
        "label": "observed",
        "source_ref": "bz-geographical-names",
        "attribution": "Summit names and heights: Provincia autonoma di Bolzano - Alto Adige, CC0 1.0; Wikidata, CC0 1.0",
        "license": "CC0 1.0",
        "generated": date.today().isoformat(),
        "script": "data/scripts/content/build_peaks.py",
        "height_rule": f"ele_m is the official figure if the highest DTM 2.5 m cell within {RADIUS_M} m differs by at most {MAX_DIFF_M} m, else null",
        "height_check": checks,
        "count": len(features),
        "bytes": len(body),
        "sha256": hashlib.sha256(body).hexdigest(),
    }
    for path, data in ((OUT, body), (META, json.dumps(meta, ensure_ascii=False, indent=2).encode())):
        tmp = path.with_name(path.name + ".part")
        tmp.write_bytes(data)
        os.replace(tmp, path)
    print(f"wrote {len(features)} names, {len(body)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
