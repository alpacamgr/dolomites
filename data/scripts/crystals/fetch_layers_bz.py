"""Download the six provincial layers that the crystal finder needs beside the ones already on disk (all CC0 1.0).

WFS of the Province of Bolzano, clipped by the request box to the rectangle of the crystal map, GeoJSON in EPSG:25832.
Run: .venv/Scripts/python.exe data/scripts/crystals/fetch_layers_bz.py [folder]     (default data/raw/bz-crystal-layers)
"""
import hashlib
import json
import sys
import time
from pathlib import Path

import requests

WFS = "https://geoservices1.civis.bz.it/geoserver/ows"
BOX = "697000,5151500,716000,5166000,urn:ogc:def:crs:EPSG::25832"
LAYERS = {
    "names": "p_bz-GeographicalNames:Polygons",
    "streams": "p_bz-Hydrology:Watercourses",
    "trails": "p_bz-TransportNetwork:Routes-HikingTrails",
    "land-use": "p_bz-LandUse:RealLandUseMap-Polygons",
    "biotopes": "p_bz-TerritorialPlans:LandscapePlan-Biotopes",
    "monuments": "p_bz-TerritorialPlans:LandscapePlan-NaturalMonuments-Polygons",
}


def main() -> int:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[3] / "data/raw/bz-crystal-layers"
    out.mkdir(parents=True, exist_ok=True)
    record = {}
    for name, layer in LAYERS.items():
        r = requests.get(WFS, timeout=180, params={
            "service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": layer,
            "outputFormat": "application/json", "srsName": "EPSG:25832", "bbox": BOX})
        r.raise_for_status()
        doc = r.json()
        n = len(doc["features"])
        if n == 0 or n != doc.get("numberMatched"):
            sys.exit(f"{layer}: incomplete reply, {n} of {doc.get('numberMatched')}")
        (out / f"{name}.geojson").write_bytes(r.content)
        record[f"{name}.geojson"] = {"layer": layer, "features": n, "bytes": len(r.content),
                                     "sha256": hashlib.sha256(r.content).hexdigest(), "downloaded": time.strftime("%Y-%m-%d")}
        print(name, n)
    (out / "checksums.json").write_text(json.dumps(record, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
