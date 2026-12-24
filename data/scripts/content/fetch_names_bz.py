"""Download the official summit and place names of the Province of Bolzano around Val Gardena (CC0 1.0).

WFS layer p_bz-GeographicalNames:Points, 11.4-12.2 E / 46.35-46.75 N, GeoJSON in EPSG:4326 (4 decimals, about 10 m).
Source for content/peaks.yaml, which holds the hand-normalised names. Interpreter: project venv (requests).
"""
import hashlib
import json
import sys
import time
from pathlib import Path

import requests

RAW = Path(__file__).resolve().parents[3] / "data/raw/bz-geographical-names"
OUT = RAW / "GeographicalNames-Points.geojson"
URL = ("https://geoservices1.civis.bz.it/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature"
       "&typeNames=p_bz-GeographicalNames:Points&outputFormat=application/json&srsName=EPSG:4326"
       "&bbox=46.35,11.4,46.75,12.2,urn:ogc:def:crs:EPSG::4326")


def main() -> int:
    RAW.mkdir(parents=True, exist_ok=True)
    r = requests.get(URL, timeout=180)
    r.raise_for_status()
    doc = r.json()
    n = len(doc["features"])
    if n == 0 or n != doc.get("numberMatched"):
        sys.exit(f"incomplete reply: {n} of {doc.get('numberMatched')} features")
    OUT.write_bytes(r.content)
    rec = {"url": URL, "bytes": len(r.content), "features": n, "sha256": hashlib.sha256(r.content).hexdigest(),
           "downloaded": time.strftime("%Y-%m-%d")}
    (RAW / "checksums.json").write_text(json.dumps({OUT.name: rec}, indent=2) + "\n")
    print(rec)
    return 0


if __name__ == "__main__":
    sys.exit(main())
