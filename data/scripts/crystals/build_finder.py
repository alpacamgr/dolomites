"""The crystal finder: a score per kind of crystal and cell, 28 named and ranked places, the documented finds, and the
check that leaves one area out (docs/04 section 7, ADR 0010).

    rock  = host level x (0.3 + 0.7 x see)          on bedrock
            0.8 x share x (0.3 + 0.7 x see)         on loose ground that blocks or a stream can reach
    see   = the larger of  bare share / 0.5         (aerial photo 2023, capped at 1)
                           0.5 x steep share / 0.5  (2.5 m relief steeper than 45 degrees, capped at 0.5)
    share = level of the visible rock uphill, averaged over all visible rock uphill
    class = 2 "good" from 0.45, 1 "possible" from 0.20
    place = rock mark 0-3 + finds mark 0-3; the two are always kept and shown apart

Finds never enter the rock score. Do not tune the numbers to catch more sites. Run after build_ground.py (about 1 minute):
  .venv/Scripts/python.exe -I data/scripts/crystals/build_finder.py --raw E:/Projects/Dolomites/data/raw
"""
from __future__ import annotations

import csv
import datetime
import gzip
import json
import math
import sys
from pathlib import Path

import numpy as np
import yaml
from rasterio.features import shapes
from scipy import ndimage as ndi
from scipy.signal import fftconvolve
from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build_finds import bib_key  # noqa: E402
from build_grid import CELL, D8, H, KM2, OUT, ROOT, T, W, X0, Y1, burn, fill_pits, lonlat, soften, to_grid, to_lonlat, write  # noqa: E402
from build_ground import OUT as GROUND  # noqa: E402
from build_ground import raw_finder  # noqa: E402

HA = CELL * CELL / 1e4
RECIPE = {"base": 0.3, "see_weight": 0.7, "bare_full": 0.5, "steep_full": 0.5, "steep_weight": 0.5, "loose_factor": 0.8,
          "reach_tan": 0.75, "stream_ha": 10, "cuts": [0.2, 0.45], "place_density": 0.25, "place_min_ha": 1,
          "rock_marks_ha": [5, 1]}
GRADES = {"site": 3, "named": 2, "area": 1}
VOLCANIC = ("zeolite", "geode")
LAWS = ["permit", "park", "seiser-alm", "trentino", "veneto", "monument", "biotope"]
AREAS = {"frommer-lahn": 500, "pufler-loch": 500, "dialer-agate": 700, "jenderbach": 1000}
COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
LANGS = ("en", "de", "it")
SOURCES = {  # short names of sources that the first page does not know yet
    "heissel-ladurner-1936": "Heissel & Ladurner 1936", "mutschlechner-1935": "Mutschlechner 1935", "reithofer-1928-puez": "Reithofer 1928",
    "reithofer-1928-sella": "Reithofer 1928", "oegg-1982": "Österreichische Geologische Gesellschaft 1982", "museum-mineralogia-munich": "Museum Mineralogia München",
    "richthofen-1857": "Richthofen 1857", "zepharovich-1859": "Zepharovich 1859", "bz-natural-monuments": "Provincia autonoma di Bolzano",
    "museum-gherdeina": "Museum Gherdëina", "vezzalini-alberti-1975": "Vezzalini & Alberti 1975", "webmineral-dachiardite-na": "Webmineral",
    "brandner-2016": "Brandner et al. 2016", "coro-2010-thesis": "Corò 2010", "gredler-1895": "Gredler 1895", "mutschlechner-1933": "Mutschlechner 1933",
}


def flow(z):
    """D8 on filled terrain: receiver of each cell (-1 = none) and the order from the highest cell down."""
    drop, to = np.zeros((H, W)), np.full((H, W), -1)
    idx = np.arange(H * W).reshape(H, W)
    for dr, dc in D8:
        a = (slice(max(0, -dr), H - max(0, dr)), slice(max(0, -dc), W - max(0, dc)))
        b = (slice(max(0, dr), H + min(0, dr)), slice(max(0, dc), W + min(0, dc)))
        d = (z[a] - z[b]) / (1.41421 if dr and dc else 1)
        better = d > drop[a]
        drop[a] = np.where(better, d, drop[a])
        to[a] = np.where(better, idx[b], to[a])
    return to.ravel(), np.argsort(-z, axis=None)


def accumulate(to, order, fields):
    """Sum of every field over the catchment of each cell (fields: n x cells)."""
    out = fields.reshape(len(fields), -1).T.astype("f8").copy()
    for i in order:
        if to[i] >= 0:
            out[to[i]] += out[i]
    return out.T.reshape(-1, H, W)


def reached(z, source):
    """Cells that a block from `source` can reach: below the line that falls 0.75 m per metre from the top of the cliff."""
    line = np.where(source, z, -1e9).astype("f4")
    while True:
        new = line
        for dr, dc in D8:
            new = np.maximum(new, np.roll(line, (dr, dc), (0, 1)) - RECIPE["reach_tan"] * CELL * (1.41421 if dr and dc else 1))
        new = np.where((new > z) | source, new, -1e9)
        if (new <= line).all():
            return line > -1e8
        line = new


def rock_mark(ha):
    many, some = RECIPE["rock_marks_ha"]
    return 3 if ha >= many else 2 if ha >= some else 1


def disc(radius_m):
    n = int(radius_m / CELL)
    yy, xx = np.mgrid[-n:n + 1, -n:n + 1]
    return (yy ** 2 + xx ** 2 <= n * n).astype("f4")


def around(mask, radius_m):
    """Share of `mask` within a radius of every cell."""
    k = disc(radius_m)
    return np.clip(fftconvolve(mask.astype("f4"), k, "same") / k.sum(), 0, 1)


def main():
    raw = raw_finder()
    load = lambda name: yaml.safe_load((HERE / name).read_text("utf-8"))
    text, places, more = load("finder.yaml"), load("places.yaml"), load("finds-more.yaml")
    kinds = text["kinds"]
    g = dict(np.load(GROUND))
    unit, _, _, flags = np.frombuffer(gzip.decompress((OUT / "grid.bin").read_bytes()), "u1").reshape(4, H, W)
    units = json.loads((OUT / "units.json").read_text("utf-8"))
    codes = [""] + [u["code"] if not u["loose"] else "" for u in units]
    index = {c: i for i, c in enumerate(codes) if c}
    loose, mapped, zone = (flags >> 3 & 1) > 0, (flags >> 4 & 1) > 0, flags >> 5
    z = g["z"]

    # ---- how much rock shows
    see = np.maximum(np.clip(g["bare"] / RECIPE["bare_full"], 0, 1), RECIPE["steep_weight"] * np.clip(g["cliff"] / RECIPE["steep_full"], 0, 1))
    coarse = g["fine"] < 0.5  # Trentino: only the 10 m relief, 25 to 45 degrees stand in for "steep"
    see = np.where(coarse, RECIPE["steep_weight"] * np.clip((g["slope"] - 25) / 20, 0, 1), see)
    see = np.where(g["built"] > 0.5, 0, see)

    # ---- blocks and streams: what stands uphill of each cell
    hosts = sorted({c for k in kinds for c in k["host"]}, key=lambda c: index[c])
    visible = np.where(loose | ~mapped, 0, np.maximum(see, 0.02))
    to, order = flow(fill_pits(ndi.gaussian_filter(z, 1)))
    up = accumulate(to, order, np.stack([np.ones((H, W)), visible, *[visible * (unit == index[c]) for c in hosts]]))
    stream = ndi.binary_dilation(up[0] * HA > RECIPE["stream_ha"], iterations=1)
    share = {c: up[2 + i] / np.maximum(up[1], 1e-9) for i, c in enumerate(hosts)}
    steep_rock = (g["cliff"] >= 0.25) | (coarse & (g["slope"] > 40))
    fall = {k["id"]: reached(z, np.isin(unit, [index[c] for c in k["host"]]) & steep_rock) for k in kinds}

    def score(kind, without=None):
        level = {c: max(r["level"] for r in rows if without is None or r.get("from") != without) for c, rows in kind["host"].items()}
        host = np.zeros((H, W))
        for c, v in level.items():
            host[unit == index[c]] = v
        uphill = RECIPE["loose_factor"] * sum(v * share[c] for c, v in level.items())
        s = np.where(loose, np.where(fall[kind["id"]] | stream, uphill, 0), host) * (RECIPE["base"] + RECIPE["see_weight"] * see)
        return np.where(mapped, np.digitize(s, RECIPE["cuts"]), 0).astype("u1")

    cls = {k["id"]: score(k) for k in kinds}
    volcanic = np.maximum(cls["zeolite"], cls["geode"])
    strong, weak = kinds[:4], kinds[4:]  # four kinds fill the first byte; pyrite stands apart, so it changes nothing of theirs
    ids = lambda ks: [k["id"] for k in ks]

    # ---- what is allowed: the strictest rule wins
    feats = lambda rel: json.loads(raw(rel).read_text("utf-8"))["features"]
    research = lambda name: json.loads((ROOT / "research/geology" / name).read_text("utf-8"))
    records = {o["id"]: o for o in research("val-gardena-crystal-occurrences.json") + research("val-gardena-pyrite.json")["records"]}
    lab, n = ndi.label(zone == 0)  # slivers between two border lines are no free ground: they take the rule next to them
    sliver = (np.bincount(lab.ravel()) * HA < 25)[lab] & (zone == 0)
    law = zone[tuple(ndi.distance_transform_edt(zone == 0, return_distances=False, return_indices=True))]
    law = np.where(sliver, law, zone)  # 0 permit, 1 park, 2 seiser-alm, 3 trentino, 4 veneto, as in grid.bin
    south = np.isin(law, (0, 1, 2))
    law[burn([shape(f["geometry"]) for f in feats("bz-crystal-layers/biotopes.geojson")]) > 0] = LAWS.index("biotope")
    ring_of = lambda i, r: burn([Point(to_grid(records[i]["lon"], records[i]["lat"])).buffer(r)]) > 0
    law[burn([shape(f["geometry"]) for f in feats("bz-crystal-layers/monuments.geojson")]) > 0] = LAWS.index("monument")
    law[np.any([ring_of(i, 100) for i in records if i.startswith("monument-")], 0)] = LAWS.index("monument")

    # ---- planes for the map and the tap card
    lit = (g["shadow"] < 0.5) & (g["photo"] > 0.5)
    gully = (g["gully"] >= 0.5) & ~coarse
    known = np.any([cls[k] for k in ids(strong)], 0)
    only_weak = np.any([cls[k] for k in ids(weak)], 0) & ~known
    fallen, origin = np.zeros((H, W), bool), np.zeros((H, W), "u1")
    for ks, here in ((strong, known), (weak, only_weak)):
        fallen |= here & loose & np.any([fall[k] for k in ids(ks)], 0)
        source = np.argmax(np.stack([share[c] * max(r["level"] for k in ks for r in k["host"].get(c, [{"level": 0}])) for c in hosts]), 0)
        origin = np.where(loose & here, np.array([index[c] for c in hosts])[source], origin)
    bits = [g["bare"] >= 0.25, (g["cliff"] >= 0.25) & ~coarse, gully, fallen, loose & stream & (known | only_weak), ~lit, coarse, g["slope"] >= 30]

    # ---- places: ground near a seed, smoothed, cut where the next place begins
    names = {n for f in feats("bz-geographical-names/GeographicalNames-Points.geojson") + feats("bz-crystal-layers/names.geojson") + feats("bz-crystal-layers/streams.geojson")
             for key, n in f["properties"].items() if key.startswith("NAME") and n}
    for p in places:
        assert not (missing := [n for n in p["official"] if n not in names]), f"{p['id']}: not an official name: {missing}"
    seeds = [(i, to_grid(*s), p.get("r", 900)) for i, p in enumerate(places) for s in p["seeds"]]
    yy, xx = np.mgrid[:H, :W]
    east, north = X0 + (xx + 0.5) * CELL, Y1 - (yy + 0.5) * CELL

    def nearest_place(ids):
        own, best = np.full((H, W), -1), np.full((H, W), 1e9)
        for i, (x, y), r in seeds:
            if i in ids:
                d = np.hypot(east - x, north - y)
                take = (d < best) & (d <= r)
                own, best = np.where(take, i, own), np.where(take, d, best)
        return own

    owner = nearest_place({i for i, p in enumerate(places) if "kinds" not in p})
    outline = {}
    for i, p in enumerate(places):
        best = np.max([cls[k] for k in p.get("kinds") or VOLCANIC], 0)
        own = nearest_place({i}) == i if "kinds" in p else owner == i
        area = np.zeros((H, W), bool)
        for need in (2, 1) if p.get("cells") == "possible" else (2,):
            area |= own & (ndi.gaussian_filter((best >= need).astype("f4"), 3 if need == 2 else 2) > p.get("density", RECIPE["place_density"] if need == 2 else 0.5))
        if p.get("cells") == "rock":
            area = own & np.isin(unit, [index[c] for k in kinds if k["id"] in p["kinds"] for c in k["host"]])
        lab, n = ndi.label(area, np.ones((3, 3)))
        size = np.bincount(lab.ravel()) * HA
        size[0] = 0
        outline[p["id"]] = (size >= RECIPE["place_min_ha"])[lab]
        for m in more:  # the protected crystal sites belong to their place even where the map shows no good ground
            if m["id"].startswith("monument-") and p["id"] in m["places"]:
                outline[p["id"]] |= ring_of(m["id"], 100)
    good_volcanic = volcanic == 2
    lab, n = ndi.label((ndi.gaussian_filter(good_volcanic.astype("f4"), 3) > RECIPE["place_density"]) & ~np.any(list(outline.values()), 0), np.ones((3, 3)))
    left = [(round(float(h), 1), [round(v, 4) for v in to_lonlat(X0 + c[1] * CELL, Y1 - c[0] * CELL)]) for c, h in
            zip(ndi.center_of_mass(lab > 0, lab, range(1, n + 1)), ndi.sum(good_volcanic, lab, range(1, n + 1)) * HA) if h >= 1.5]
    print("good ground without a place, 1.5 ha or more:", left)

    listed = np.any(list(outline.values()), 0)
    planes = [sum(cls[k] << 2 * i for i, k in enumerate(ids(strong))), sum(b.astype("u1") << i for i, b in enumerate(bits)),
              np.round(g["bare"] * 100), origin, law, cls[weak[0]["id"]] | listed.astype("u1") << 2]
    (OUT / "finder.bin").write_bytes(gzip.compress(np.concatenate([p.astype("u1").ravel() for p in planes]).tobytes(), 9, mtime=0))

    # ---- finds
    statements = {t["id"]: (t["statement"], t["display"]) for t in load("finds.yaml")}
    spelled = {s: m["id"] for m in load("minerals.yaml") for s in m.get("from", [m["id"]])}
    finds = []
    for m in more:
        o = records[m["id"]]
        assert o["role"] == "local" and o["verified"], m["id"]
        statement, display = statements.get(m["id"], (m.get("statement"), "text"))
        ref = bib_key(o["source_key"])
        minerals = list(dict.fromkeys(spelled[x] for x in o["minerals"] if x != "zeolite (unspecified)"))
        point = display != "text"
        radius = 100 if display == "ring" else AREAS.get(m["id"])
        assert all(outline[i].any() for i in m["places"]), m["id"]
        assert all(statement.get(k) for k in LANGS)
        finds.append({
            "id": m["id"], "names": o["names"], "minerals": minerals,
            "kinds": m.get("kinds") or [k["id"] for k in kinds if k["id"] != "reef" and set(k["minerals"]) & set(minerals)],
            "grade": m["grade"], "year": m["year"], "places": m["places"], "display": display,
            "lat": o["lat"] if point else None, "lon": o["lon"] if point else None, "radius_m": radius,
            "source": SOURCES[ref], "source_ref": ref, "source_url": o["source_url"], "statement": {k: statement[k] for k in LANGS},
        })
    for f in finds:  # a report that only says "zeolites"
        if "zeolite" not in f["kinds"] and "zeolite (unspecified)" in records[f["id"]]["minerals"]:
            f["kinds"].insert(0, "zeolite")
        assert f["kinds"], f["id"]

    # ---- landmarks, trails, streams
    point_names = []
    for f in feats("bz-geographical-names/GeographicalNames-Points.geojson"):
        q, c = f["properties"], f["geometry"]["coordinates"]
        x, y = to_grid(*(c[0] if isinstance(c[0], list) else c))
        point_names.append((x, y, {"lad": q["NAME_LLD"], "de": q["NAME_DE"], "it": q["NAME_IT"]}))
    for f in feats("bz-crystal-layers/names.geojson"):
        q, c = f["properties"], shape(f["geometry"]).centroid
        if q["NAME_DE"] not in ("Salten-Schlern", "Eisacktal", "Pustertal"):
            point_names.append((c.x, c.y, {"lad": q.get("NAME_LLD"), "de": q["NAME_DE"], "it": q["NAME_IT"]}))
    trails = [(f["properties"]["CODE"], shape(f["geometry"])) for f in feats("bz-crystal-layers/trails.geojson") if f["properties"]["CODE"]]
    streams = [(f["properties"], shape(f["geometry"])) for f in feats("bz-crystal-layers/streams.geojson") if f["properties"]["NAME_DE"]]

    def describe(p):
        area = outline[p["id"]]
        relevant = [k for k in kinds if k["id"] in p.get("kinds", [k["id"] for k in kinds if k["id"] in (*VOLCANIC, "cipit", "reef")])]
        here = [f for f in finds if p["id"] in f["places"]]
        marks = {}
        for k in relevant:
            c = cls[k["id"]][area]
            ha, maybe = float((c == 2).sum() * HA), float((c == 1).sum() * HA)
            rock = rock_mark(ha) if ha else int(maybe >= 1)
            found = max((GRADES[f["grade"]] for f in here if k["id"] in f["kinds"]), default=0)
            if (rock and k["id"] in VOLCANIC) or found or (rock and p.get("kinds")) or rock >= 2:
                marks[k["id"]] = {"rock": rock, "finds": found, "sum": rock + found, "good_ha": round(ha, 1), "possible_ha": round(maybe, 1)}
        best = max(marks, key=lambda k: (marks[k]["sum"], marks[k]["good_ha"]))
        top = np.max([cls[k] for k in marks], 0)
        rock_only = p.get("cells") == "rock"  # the text below then describes all of that rock
        good = area if rock_only else area & (top == 2) if (area & (top == 2)).sum() >= 10 else area & (top > 0)
        rocks = {c: float((good & (unit == index[c])).sum() / good.sum()) for c in hosts}
        blocks = float((area & (top > 0) & fallen).sum() * HA)
        a = np.radians(g["aspect"][good])
        w = np.sin(np.radians(g["slope"][good]))
        sectors = np.bincount(((g["aspect"][good] + 22.5) // 45 % 8).astype(int), w, 8)
        sectors = sectors / sectors.sum()
        seen = good & lit
        geom = unary_union([shape(s) for s, v in shapes(area.astype("u1"), mask=area, transform=T) if v])
        soft = unary_union([soften(q) for q in (geom.geoms if geom.geom_type == "MultiPolygon" else [geom])]).buffer(0)
        centre = np.argwhere(good)
        middle = centre[np.argmin(((centre - centre.mean(0)) ** 2).sum(1))]
        mx, my = X0 + (middle[1] + 0.5) * CELL, Y1 - (middle[0] + 0.5) * CELL
        ground = unary_union([shape(s) for s, v in shapes(good.astype("u1"), mask=good, transform=T) if v])
        own = set(p["official"])
        x, y, mark = min((q for q in point_names if not own & {v for v in q[2].values() if v}), key=lambda q: math.hypot(q[0] - mx, q[1] - my))
        bearing = math.degrees(math.atan2(mx - x, my - y)) % 360
        near = sorted({(round(l.distance(ground) / 10) * 10, c) for c, l in trails if l.distance(ground) <= 1000})
        nearest = near[0][0] if near else None
        codes_here = list(dict.fromkeys(c for d, c in near if d <= max(50, nearest)))[:4]
        water = [q for q, l in streams if l.intersects(geom.buffer(30))]
        laws = {n: round(float((good & (law == i)).sum() / good.sum()), 3) for i, n in enumerate(LAWS) if (good & (law == i)).any()}
        reasons = [{"code": c, "share": round(v, 2)} for c, v in sorted(rocks.items(), key=lambda q: -q[1]) if v >= 0.1]
        pct = lambda v: int(round(v * 100))
        if seen.any() and pct(g["bare"][seen].mean()) >= 3:
            reasons.append({"code": "bare", "pct": pct(g["bare"][seen].mean())})
        if (h := float((area & (top > 0) & (g["cliff"] >= 0.25) & ~coarse).sum() * HA)) >= 1:
            reasons.append({"code": "step", "ha": round(h)})
        if (good & gully).sum() >= 0.2 * good.sum():
            reasons.append({"code": "gully"})
        if blocks >= 1:
            reasons.append({"code": "blocks", "ha": round(blocks)})
        if (area & loose & stream & (top > 0)).sum() * HA >= 0.5:
            reasons.append({"code": "stream"})
        if (dark := pct((good & ~lit).sum() / good.sum())) >= 20:
            reasons.append({"code": "shadow", "pct": dark})
        if (good & coarse).sum() >= 0.2 * good.sum():
            reasons.append({"code": "coarse"})
        if not any(m["finds"] for m in marks.values()):
            reasons.append({"code": "nofind"})
        elif marks[best]["rock"] <= 1:
            reasons.append({"code": "findonly"})
        zs, sl = z[good], g["slope"][good]
        outside = {k: {"rock": rock_mark(ha), "finds": m["finds"], "sum": rock_mark(ha) + m["finds"], "good_ha": round(ha, 1)}
                   for k, m in marks.items() if (ha := float((area & (law == 0) & (cls[k] == 2)).sum() * HA)) >= 1}
        if rock_only and (area & (law == 0)).sum() * HA >= 1:
            outside = {k: {n: v for n, v in m.items() if n != "possible_ha"} for k, m in marks.items()}
        return {
            "id": p["id"], "names": p["names"], "point": [round(v, 5) for v in to_lonlat(mx, my)],
            "size_ha": round(float(area.sum() * HA), 1), "good_ha": marks[best]["good_ha"],
            "kinds": dict(sorted(marks.items(), key=lambda q: (-q[1]["sum"], -q[1]["good_ha"]))), "best": best,
            "reasons": reasons, "finds": [f["id"] for f in sorted(here, key=lambda f: -GRADES[f["grade"]])],
            "height_m": [int(round(v / 10) * 10) for v in np.percentile(zs, (5, 95))],
            "facing": [COMPASS[i] for i in np.argsort(-sectors)[:2] if sectors[i] >= 0.2],
            "slope_deg": int(round(float(np.median(sl)))), "over_30_deg": round(float((sl >= 30).mean()), 2),
            "bare_pct": pct(g["bare"][seen].mean()) if seen.any() else None, "photo_pct": pct(seen.sum() / good.sum()),
            "landmark": {**mark, "metres": int(round(math.hypot(mx - x, my - y) / 50) * 50), "side": COMPASS[int((bearing + 22.5) // 45 % 8)]},
            "trails": {"codes": codes_here, "metres": nearest},
            "streams": list({q["NAME_DE"]: {"de": q["NAME_DE"], "it": q["NAME_IT"]} for q in water}.values())[:2],
            "law": {"shares": laws, "main": max(laws, key=laws.get)},
            "outside": outside or None,
        }, soft

    done = [describe(p) for p in places if outline[p["id"]].any()]
    print("places without ground:", [p["id"] for p in places if not outline[p["id"]].any()])
    order_of = lambda m: (-m["sum"], -m["good_ha"])
    ranked = sorted((d for d, _ in done), key=lambda d: order_of(d["kinds"][d["best"]]))
    ranking = {"all": [d["id"] for d in ranked]}
    for k in kinds:
        ranking[k["id"]] = [d["id"] for d in sorted((d for d, _ in done if k["id"] in d["kinds"]), key=lambda d: order_of(d["kinds"][k["id"]]))]
    outside = lambda d: min(order_of(m) for m in d["outside"].values())
    ranking["outside"] = [d["id"] for d in sorted((d for d in ranked if d["outside"]), key=outside)]
    shape_of = {d["id"]: s for d, s in done}
    feature = lambda d: {"type": "Feature", "id": ranking["all"].index(d["id"]) + 1, "properties": {"rank": ranking["all"].index(d["id"]) + 1, **d}, "geometry": lonlat(shape_of[d["id"]], 5)}
    write(OUT / "places.geojson", {"type": "FeatureCollection", "features": [feature(d) for d in ranked]})
    write(OUT / "documented.json", finds)

    # ---- the check: leave one area out, look only at the rock, compare with random accessible ground
    path = np.zeros((H, W), bool)
    path[burn([l.buffer(15) for _, l in trails]) > 0] = True
    easy = (ndi.distance_transform_edt(~path) * CELL <= 300) & (g["slope"] <= 40) & mapped & (g["built"] < 0.5)
    alm, valley = easy & (zone == 2), easy & south
    rng = np.random.default_rng(1857)
    grounds = {n: rng.choice(np.flatnonzero(m), 2000, replace=False) for n, m in (("alm", alm), ("valley", valley))}
    check = []
    for f in more:
        o = records[f["id"]]
        if not f.get("group") or not o.get("lat") or f["grade"] == "area":
            continue
        good = np.max([score(k, f["group"]) for k in kinds if k["id"] in VOLCANIC], 0) == 2
        r = max(100, o["coord_precision_m"])
        near = around(good, r)
        x, y = to_grid(o["lon"], o["lat"])
        here = float(near[int((Y1 - y) // CELL), int((x - X0) // CELL)])
        base = "alm" if f["group"] not in ("piz-sella", "tubla", "cuca", "fassajoch") else "valley"
        values = near.ravel()[grounds[base]]
        beats = float((values < here - 1e-6).mean() + (np.abs(values - here) <= 1e-6).mean() / 2)
        check.append({"find": f["id"], "group": f["group"], "radius_m": r, "good_share": round(here, 3), "against": base,
                      "random_median": round(float(np.median(values)), 3), "beats": round(beats, 2), "hit": beats >= 0.75})
    groups = {}
    for c in check:
        groups.setdefault(c["group"], []).append(c["hit"])
    print(*[(c["find"], c["radius_m"], c["good_share"], c["beats"]) for c in check], sep="\n")
    hits, total = sum(c["hit"] for c in check), len(check)
    print("hits", hits, "of", total, groups)
    missed = {c["find"] for c in check if not c["hit"]}  # the sentence in finder.yaml names the misses
    assert missed == {"monument-tschapit-p14", "monument-tschapit-p15", "monument-schwarze-haenge", "molignon-mahlknecht", "dialer-agate", "dialer-bohlen", "cuca-calcite"}, missed

    top = volcanic == 2
    st = top & south
    result = {
        "good_km2": {k["id"]: round(float((cls[k["id"]] == 2).sum() * KM2), 2) for k in kinds},
        "possible_km2": {k["id"]: round(float((cls[k["id"]] == 1).sum() * KM2), 2) for k in kinds},
        "volcanic_good_protected_share": round(float((st & (law != 0)).sum() / st.sum()), 3),
        "volcanic_good_outside_ha": round(float((st & (law == 0)).sum() * HA), 1),
    }
    print(result)

    def elsewhere(e):
        """A recorded find outside the map: distance and source come from the research record, the words from finder.yaml."""
        o = records[e["id"]]
        assert o["verified"] and o["cubes"] == "yes", e["id"]
        return {**e, "km": round(o["distance_to_ortisei_km"]), "source": SOURCES[bib_key(o["source_key"])], "source_ref": bib_key(o["source_key"]), "source_url": o["source_url"]}

    corners = [[round(v, 6) for v in to_lonlat(X0 + c * W * CELL, Y1 - r * H * CELL)] for c, r in ((0, 0), (1, 0), (1, 1), (0, 1))]
    print("largest error of a picture stretched to the four corners, m:", round(corner_error(corners), 1))
    write(OUT / "finder.json", {
        "dataset_id": "crystal-finder-v2", "label": "interpreted", "source_ref": "crystal-finder-v2",
        "attribution": "Interpreted by this project from the geological map CARG, © Ufficio Geologia e prove materiali, Provincia autonoma di Bolzano (CC BY-SA 3.0, modified); "
                       "Orthophoto 2023: Provincia autonoma di Bolzano - Alto Adige, CC BY 4.0 (modified); relief 2.5 m, names, streams, trails, land use and protected areas: "
                       "Provincia autonoma di Bolzano (CC0); TINITALY 1.1, Tarquini et al. 2023, INGV (CC BY 4.0).",
        "license": "CC BY-SA 4.0", "generated": datetime.date.today().isoformat(), "script": "data/scripts/crystals/build_finder.py",
        "recipe": {**RECIPE, "host": {k["id"]: {c: max(r["level"] for r in rows) for c, rows in k["host"].items()} for k in kinds}},
        "grid": {"cols": W, "rows": H, "cell_m": CELL, "planes": ["kinds", "reasons", "bare", "origin", "law", "more"], "laws": LAWS, "corners": corners,
                 "reason_bits": ["bare", "step", "gully", "blocks", "stream", "photo_blind", "coarse", "over_30_deg"]},
        "kinds": [{"id": k["id"], "name": k["name"], "look": k["look"], "look_source": k["look_source"], "minerals": k["minerals"],
                   **{key: k[key] for key in ("answer", "answer_source", "words", "reasons") if key in k}, "elsewhere": [elsewhere(e) for e in k.get("elsewhere", [])],
                   "host": {c: [{"level": r["level"], "source": r["source"]} for r in rows] for c, rows in k["host"].items()}} for k in kinds],
        "levels": text["levels"], "rule": text["rule"], "reasons": text["reasons"], "law": text["law"],
        "ranking": ranking, "totals": result, "photo_check": text["photo_check"],
        "check": {"sentence": {k: v.format(hits=hits, total=total, luck=round(total / 4)) for k, v in text["check"].items()}, "hits": hits, "total": total, "finds": check},
        "rules_checked": "2026-12-24",
    })
    for d in ranked:
        m = d["kinds"][d["best"]]
        print(f"{ranking['all'].index(d['id']) + 1:2} {d['id']:16} {d['best']:8} rock {m['rock']} finds {m['finds']} good {m['good_ha']:5} ha of {d['size_ha']:5} | {d['height_m']} {d['facing']} slope {d['slope_deg']} bare {d['bare_pct']} photo {d['photo_pct']} "
              f"| {d['landmark']['lad'] or d['landmark']['de']} {d['landmark']['metres']} {d['landmark']['side']} | {d['trails']} | {d['law']['shares']} | {[r['code'] for r in d['reasons']]} | {len(d['finds'])}")
    print({k: v for k, v in ranking.items() if k != "all"})
    print({n: (OUT / n).stat().st_size for n in ("finder.json", "places.geojson", "documented.json", "finder.bin")})


def corner_error(corners):
    """A map stretches a picture between four corners with a projective transform in Web Mercator. How far off is the grid?"""
    merc = lambda lon, lat: (lon * 111319.49, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137)
    src = [(0, 0), (W, 0), (W, H), (0, H)]
    A, b = [], []
    for (u, v), (x, y) in zip(src, (merc(*c) for c in corners)):
        A += [[u, v, 1, 0, 0, 0, -u * x, -v * x], [0, 0, 0, u, v, 1, -u * y, -v * y]]
        b += [x, y]
    h = np.append(np.linalg.solve(np.array(A), np.array(b)), 1).reshape(3, 3)
    worst = 0
    for u in np.linspace(0, W, 20):
        for v in np.linspace(0, H, 20):
            q = h @ (u, v, 1)
            lon, lat = to_lonlat(X0 + u * CELL, Y1 - v * CELL)
            x, y = merc(lon, lat)
            worst = max(worst, math.hypot(q[0] / q[2] - x, q[1] / q[2] - y) * math.cos(math.radians(lat)))
    return worst


if __name__ == "__main__":
    main()
