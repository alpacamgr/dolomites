"""finds.json, minerals.json and the specimen photos for the crystal page (docs/04 section 7.4).

Facts (names, sources, positions) come from research/geology/val-gardena-crystal-occurrences.json; the texts and the choice of
what may show a point come from finds.yaml and minerals.yaml beside this script. Run with the project venv:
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
LANGS = ("en", "de", "it")
AREAS = {"frommer-lahn": 500, "pufler-loch": 500, "dialer-agate": 700, "jenderbach": 1000}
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

    records = {o["id"]: o for o in json.loads((ROOT / "research/geology/val-gardena-crystal-occurrences.json").read_text("utf-8")) if o["role"] == "local"}
    texts, minerals = load("finds.yaml"), load("minerals.yaml")
    assert [t["id"] for t in texts] == list(records)[:len(texts)], "finds.yaml must list the first local records in order"
    spelled = {s: m["id"] for m in minerals for s in m.get("from", [m["id"]])}

    finds = []
    for t in texts:
        o = records[t["id"]]
        assert o["verified"] and all(t["statement"].get(k) for k in LANGS), t["id"]
        note = lambda name, lang: f"{name} ({t[f'note_{lang}']})" if t.get(f"note_{lang}") else name
        point = t["display"] != "text"
        assert (t["display"] == "area") == (t["id"] in AREAS)
        finds.append({
            "id": t["id"], "place": t["place"],
            "names": {"en": t["en"], "de": note(o["names"]["de"], "de"), "it": note(o["names"]["it"] or t["it"], "it"), "lad": o["names"]["lad"]},
            "minerals": list(dict.fromkeys(spelled[m] for m in o["minerals"] if m != "zeolite (unspecified)")),
            "display": t["display"],
            "lat": o["lat"] if point else None, "lon": o["lon"] if point else None,
            "radius_m": 100 if t["display"] == "ring" else AREAS.get(t["id"]),
            "host_basis": "inferred" if o["host_basis"].startswith("inferred") else "stated",
            "source_ref": bib_key(o["source_key"]), "source_url": o["source_url"], "statement": t["statement"],
        })
    named = Counter(m for f in finds for m in f["minerals"])
    assert named.most_common(1)[0][0] == "analcime"  # its note says so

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
                    "finds": [f["id"] for f in finds if m["id"] in f["minerals"]], "note": m["note"]})
        assert out[-1]["finds"], m["id"]
    write("finds.json", finds)
    write("minerals.json", out)
    print(len(finds), "finds,", len(out), "minerals;", dict(Counter(f["display"] for f in finds)), named.most_common(4))


if __name__ == "__main__":
    main()
