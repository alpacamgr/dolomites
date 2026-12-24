"""Checks of the crystal finder's files against each other, and every place printed as a reader would get it.
  .venv/Scripts/python.exe data/scripts/crystals/check_finder.py [en|de|it]     prints the texts of all places in that language
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
D = ROOT / "app/public/data/crystals"
load = lambda n: json.loads((D / n).read_text("utf-8"))
F, P, FINDS = load("finder.json"), [f["properties"] for f in load("places.geojson")["features"]], {f["id"]: f for f in load("documented.json")}
LANGS = ("en", "de", "it")
g = F["grid"]
planes = np.frombuffer(gzip.decompress((D / "finder.bin").read_bytes()), "u1").reshape(len(g["planes"]), g["rows"], g["cols"])
kinds = [k["id"] for k in F["kinds"]]
units = {u["i"]: u for u in load("units.json")}

assert [p["rank"] for p in P] == list(range(1, len(P) + 1)) and [p["id"] for p in P] == F["ranking"]["all"]
for i, k in enumerate(kinds):
    good = (planes[0] >> 2 * i & 3) == 2
    assert abs(good.sum() * 0.0004 - F["totals"]["good_km2"][k]) < 0.01, k
assert planes[2].max() <= 100 and planes[4].max() < len(g["laws"]) and set(np.unique(planes[3])) - {0} <= {i for i, u in units.items() if not u["loose"]}
for p in P:
    m = p["kinds"]
    assert p["best"] in m and all(v["sum"] == v["rock"] + v["finds"] for v in m.values()), p["id"]
    assert all(p["id"] in FINDS[f]["places"] for f in p["finds"]) and set(p["finds"]) == {f["id"] for f in FINDS.values() if p["id"] in f["places"]}
    assert abs(sum(p["law"]["shares"].values()) - 1) < 0.01 and set(p["law"]["shares"]) <= set(g["laws"])
    assert (p["id"] in F["ranking"]["outside"]) == bool(p["outside"])
    for r in p["reasons"]:
        for lang in LANGS:
            assert "{" not in F["reasons"][r["code"]][lang].format(**r)
for a, b in zip(P, P[1:]):
    key = lambda p: (p["kinds"][p["best"]]["sum"], p["kinds"][p["best"]]["good_ha"])
    assert key(a) >= key(b), (a["id"], b["id"])
for f in FINDS.values():
    assert (f["display"] == "text") == (f["lat"] is None), f"{f['id']}: a text record must not ship a point"
size = {n: (D / n).stat().st_size for n in ("finder.json", "places.geojson", "documented.json", "finder.bin")}
assert sum(size.values()) < 1_500_000, size
print(len(P), "places,", len(FINDS), "finds, files agree,", sum(size.values()) // 1000, "kB")

if len(sys.argv) > 1:
    t = sys.argv[1]
    for p in P:
        m = p["kinds"][p["best"]]
        print(f"\n{p['rank']}. {p['names']['lad'] or '-'} | {p['names'][t]}  [{m['sum']} = {m['rock']} + {m['finds']}]  {F['levels']['rock'][str(m['rock'])][t]} / {F['levels']['finds'][str(m['finds'])][t]}")
        for r in p["reasons"]:
            print("   -", F["reasons"][r["code"]][t].format(**r))
        for f in p["finds"]:
            print("   *", FINDS[f]["year"] or "", FINDS[f]["source"] + ":", FINDS[f]["statement"][t])
        for law, s in p["law"]["shares"].items():
            print(f"   § {s:.0%}", F["law"][law][t])
