"""minerals.json and the specimen photos for the crystal page (docs/04 section 7.2). The finds are written by build_finder.py.

The texts come from minerals.yaml beside this script; every mineral must be named in a local record of research/geology/.
Run with the project venv:
  .venv/Scripts/python.exe -I data/scripts/crystals/build_finds.py [--raw E:/Projects/Dolomites/data/raw]
"""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import yaml
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / "app/public/data/crystals"
PHOTO_W = 480  # the files on hand are 500 px wide; no upscaled 960 px version


def bib_key(source_key: str) -> str:
    if source_key.startswith("bz-natural-monument-"):
        return "bz-natural-monuments"
    if source_key.startswith("museum-gherdeina"):
        return "museum-gherdeina"
    return {"brandner-2016-geoalp13": "brandner-2016"}.get(source_key, source_key)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", action="append", default=[], type=Path)
    roots = [ROOT / "data/raw", *ap.parse_args().raw]
    load = lambda name: yaml.safe_load((HERE / name).read_text("utf-8"))
    write = lambda name, data: (OUT / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")

    research = lambda name: json.loads((ROOT / "research/geology" / name).read_text("utf-8"))
    records = research("val-gardena-crystal-occurrences.json") + research("val-gardena-pyrite.json")["records"]
    minerals = load("minerals.yaml")
    spelled = {s: m["id"] for m in minerals for s in m.get("from", [m["id"]])}
    first = {t["id"] for t in load("finds.yaml")}
    named = Counter(i for o in records if o["id"] in first for i in {spelled[m] for m in o["minerals"] if m != "zeolite (unspecified)"})
    assert named.most_common(1)[0][0] == "analcime"  # its note says so
    known = {spelled.get(m) for o in records if o["role"] == "local" and o["verified"] for m in o["minerals"]}

    (OUT / "photos").mkdir(parents=True, exist_ok=True)
    out = []
    for m in minerals:
        photo, credit = None, None
        if p := m.get("photo"):
            src = next((r / "commons-mineral-photos" / p["file"] for r in roots if (r / "commons-mineral-photos" / p["file"]).exists()), None)
            if not src:
                raise SystemExit(f"missing photo {p['file']}")
            photo = Path(p["file"]).stem.lower()
            im = Image.open(src).convert("RGB")
            im = im.resize((PHOTO_W, round(im.height * PHOTO_W / im.width)), Image.LANCZOS)
            im.save(OUT / "photos" / f"{photo}-{PHOTO_W}.webp", quality=86, method=6)
            credit = {k: p[k] for k in ("author", "license", "url")} | {"size": [im.width, im.height]}
        out.append({"id": m["id"], "name": m["name"], "formula": m["formula"], "photo": photo, "photo_credit": credit,
                    "note": m["note"]})
        assert m["id"] in known, m["id"]
    write("minerals.json", out)
    print(len(out), "minerals", named.most_common(4))


if __name__ == "__main__":
    main()
