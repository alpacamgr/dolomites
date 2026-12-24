"""Official place names for the search field and the town labels of the crystal page (docs/04 section 7.13).

Towns, hamlets, summits and passes inside the crystal map, from the two name layers of the province (CC0 1.0). Abbreviations of
the register are written out; nothing else is changed, and a missing language stays null.
  .venv/Scripts/python.exe -I data/scripts/crystals/build_names.py --raw E:/Projects/Dolomites/data/raw
"""
import json
import re
import sys
from pathlib import Path

from shapely.geometry import Point, shape

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_grid import AREA, OUT, to_grid, to_lonlat, write  # noqa: E402
from build_ground import raw_finder  # noqa: E402

LONG = [(r"^(St|S)\.(?=\w)", r"\1. "), (r"Gherdëi$", "Gherdëina"), (r"^P\.ta ", "Punta "), (r"^P\.so ", "Passo "), (r"^M\. ", "Monte "),
        (r"^C\. ", "Cima "), (r"^T\. ", "Torre "), (r"^Forc\. ", "Forcella "), (r"^Furc\.? ", "Furcela "), (r" T\.$", " Turm"), (r" Sp$", " Spitze"),
        (r" Sch\.$", " Scharte"), (r"^Kl\. ", "Kleiner "), (r" +", " ")]


def full(name):
    for pattern, by in LONG if name else []:
        name = re.sub(pattern, by, name)
    return name or None


def main():
    raw = raw_finder()
    feats = lambda p: json.loads(Path(raw(p)).read_text("utf-8"))["features"]
    out = []

    def add(q, kind, lon, lat):
        n = {k: full(q.get(f"NAME_{v}")) for k, v in (("lad", "LLD"), ("de", "DE"), ("it", "IT"))}
        assert any(n.values()), q
        out.append({"kind": kind, **n, "at": [round(lon, 5), round(lat, 5)]})

    for f in feats("bz-crystal-layers/names.geojson"):  # EPSG:25832
        q, c = f["properties"], shape(f["geometry"]).centroid
        kind = "town" if q["CAT_DE"].startswith("Ortschaft") else "hamlet" if q["CAT_DE"].startswith("Weiler") else None
        if kind and AREA.buffer(1500).contains(c):
            add(q, kind, *to_lonlat(c.x, c.y))
    for f in feats("bz-geographical-names/GeographicalNames-Points.geojson"):  # EPSG:4326
        q, (lon, lat) = f["properties"], f["geometry"]["coordinates"]
        if AREA.contains(Point(to_grid(lon, lat))):
            add(q, "pass" if q["CAT_DE"].startswith("Joch") else "summit", lon, lat)
    order = ["town", "hamlet", "pass", "summit"]
    out.sort(key=lambda n: (order.index(n["kind"]), n["lad"] or n["de"] or n["it"]))
    write(OUT / "names.json", out)
    print(len(out), "names", {k: sum(n["kind"] == k for n in out) for k in order}, (OUT / "names.json").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
