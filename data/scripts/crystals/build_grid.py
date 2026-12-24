"""Crystal favourability for Val Gardena and the Seiser Alm: grid, classes, units and zones (docs/04 section 7).

    score = host x (0.4 + 0.6 x exposure)      class 2 from 0.45, class 1 from 0.20, else 0

Ported from the research prototype (research/geology/crystal-prospectivity-method-and-law.md, A4 and A5). The recipe is
decided in ADR 0007: do not tune the weights to catch more sites. The script stops when the unrounded result does not
reproduce the published numbers.

Raw data is looked up in data/raw and in every folder given with --raw. Run with the project venv:
  .venv/Scripts/python.exe -I data/scripts/crystals/build_grid.py --raw E:/Projects/Dolomites/data/raw
"""
from __future__ import annotations

import argparse
import csv
import datetime
import gzip
import heapq
import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as ndi
from shapely.geometry import Polygon, box, mapping, shape
from shapely.ops import transform as project, unary_union

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "app/public/data/crystals"
SCRIPT = "data/scripts/crystals/build_grid.py"

X0, Y0, X1, Y1, CELL = 697000, 5151500, 716000, 5166000, 20
W, H = (X1 - X0) // CELL, (Y1 - Y0) // CELL
T = from_origin(X0, Y1, CELL, CELL)
AREA = box(X0, Y0, X1, Y1)
KM2 = CELL * CELL / 1e6

RECIPE = {
    "host": {"VABa": 1.0, "VABc": 0.7, "VABd": 0.4, "fo": 0.4},
    "loose_factor": 0.6, "base": 0.4, "exposure_weight": 0.6,
    "slope_deg": [15, 35], "stream_ha": 10, "cuts": [0.2, 0.45],
}
STRENGTH = {"VABa": "strong", "VABc": "inferred", "VABd": "weak", "fo": "weak"}
SITES = {"033_P13": "monument-lafreider-hoehl", "033_P14": "monument-tschapit-p14",
         "033_P15": "monument-tschapit-p15", "033_P16": "monument-schwarze-haenge"}
BEDROCK = "unità geologica di base"
D8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

to_grid = Transformer.from_crs(4326, 25832, always_xy=True).transform
to_lonlat = Transformer.from_crs(25832, 4326, always_xy=True).transform


def burn(geoms, value=1, dtype="f4"):
    pairs = [(g, value) for g in geoms if g is not None and not g.is_empty]
    return rasterize(pairs, (H, W), transform=T, fill=0, dtype=dtype) if pairs else np.zeros((H, W), dtype)


def terrain(raw):
    tiles = [rasterio.open(raw(f"tinitaly-v1-1-10m/{n}_s10.tif")) for n in ("w51570", "w51565")]
    m, mt = merge(tiles, bounds=(X0 - 200, Y0 - 200, X1 + 200, Y1 + 200))
    z = np.empty((H, W), "f4")
    reproject(m[0], z, src_transform=mt, src_crs="EPSG:32632", dst_transform=T, dst_crs="EPSG:25832",
              resampling=Resampling.average)
    gy, gx = np.gradient(z, CELL)
    return z, np.degrees(np.arctan(np.hypot(gx, gy)))


def fill_pits(z):
    """Priority flood: every cell keeps a way down to the edge."""
    f, seen, queue = z.astype("f8").copy(), np.zeros((H, W), bool), []
    for r in range(H):
        for c in range(W):
            if r in (0, H - 1) or c in (0, W - 1):
                heapq.heappush(queue, (f[r, c], r, c))
                seen[r, c] = True
    while queue:
        h, r, c = heapq.heappop(queue)
        for dr, dc in D8:
            a, e = r + dr, c + dc
            if 0 <= a < H and 0 <= e < W and not seen[a, e]:
                seen[a, e] = True
                if f[a, e] <= h:
                    f[a, e] = h + 1e-4
                heapq.heappush(queue, (f[a, e], a, e))
    return f


def uphill(z, host):
    """D8 flow, highest cell first: mean host value and number of cells of the catchment of each cell."""
    zz, acc, total = z.ravel(), np.ones(H * W), host.astype("f8").ravel().copy()
    for i in np.argsort(-z, axis=None):
        r, c = divmod(i, W)
        best, j = 0, -1
        for dr, dc in D8:
            a, e = r + dr, c + dc
            if 0 <= a < H and 0 <= e < W:
                drop = (zz[i] - zz[a * W + e]) / (1.41421 if dr and dc else 1)
                if drop > best:
                    best, j = drop, a * W + e
        if j >= 0:
            acc[j] += acc[i]
            total[j] += total[i]
    return (total / acc).reshape(H, W), acc.reshape(H, W)


def classify(host, loose, share, slope, stream):
    lo, hi = RECIPE["slope_deg"]
    exposure = np.maximum(np.clip((slope - lo) / (hi - lo), 0, 1), stream)
    score = np.where(loose, RECIPE["loose_factor"] * share, host) * (RECIPE["base"] + RECIPE["exposure_weight"] * exposure)
    return score, np.digitize(score, RECIPE["cuts"]).astype("u1")


def write(path, data, **kw):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), **kw), encoding="utf-8")


def lonlat(geom, digits=6):
    def coords(c):
        return [coords(x) for x in c] if isinstance(c[0], (tuple, list)) else [round(v, digits) for v in c]
    g = mapping(project(to_lonlat, geom))
    return {"type": g["type"], "coordinates": coords(g["coordinates"])}


def soften(geom):
    """Cut every corner of the 20 m cells half a cell in, so a slope edge draws as a diagonal and not as stairs.
    Neighbouring classes share the cut. Areas and answers come from the grid, never from these outlines."""
    def ring(r):
        p, out = np.array(r.coords)[:-1], []
        for a, v, b in zip(np.roll(p, 1, 0), p, np.roll(p, -1, 0)):
            for q in (a, b):
                d = np.hypot(*(q - v))
                out.append(tuple(v + (q - v) * min(0.5, CELL / 2 / d)))
        return out
    return Polygon(ring(geom.exterior), [ring(i) for i in geom.interiors]).simplify(0.01)


def fit():
    """Second-order polynomial lon/lat -> column/row, so the browser needs no projection library."""
    e, n = np.meshgrid(np.linspace(X0, X1, 96), np.linspace(Y0, Y1, 73))
    lon, lat = to_lonlat(e.ravel(), n.ravel())
    lon0, lat0 = round(float(np.mean(lon)), 4), round(float(np.mean(lat)), 4)
    x, y = lon - lon0, lat - lat0
    A = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], 1)
    col, row = (e.ravel() - X0) / CELL, (Y1 - n.ravel()) / CELL
    kc, kr = (np.linalg.lstsq(A, v, rcond=None)[0] for v in (col, row))
    kc, kr = kc.round(4), kr.round(4)
    err = float(np.hypot(A @ kc - col, A @ kr - row).max() * CELL)
    assert err < 2, f"fit error {err} m"
    return {"lon0": lon0, "lat0": lat0, "col": kc.tolist(), "row": kr.tolist()}, round(err, 3)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", action="append", default=[], type=Path)
    roots = [ROOT / "data/raw", *ap.parse_args().raw]

    def raw(rel):
        for r in roots:
            if (r / rel).exists():
                return r / rel
        raise SystemExit(f"missing raw file {rel}; looked in {[str(r) for r in roots]}")

    OUT.mkdir(parents=True, exist_ok=True)
    z, slope = terrain(raw)
    geo = gpd.read_file(raw("bz-geology-carg/GeologicalUnits-Detailed.geojson"), bbox=(11.55, 46.46, 11.86, 46.66)).to_crs(25832)
    geo = geo[geo.intersects(AREA)].copy()
    geo["code"] = geo.SIGLA_1.fillna("")
    geo["loose"] = geo.TEG_DESC_I.ne(BEDROCK)
    mapped = burn(geo.geometry) > 0
    loose = burn(geo[geo.loose].geometry) > 0

    # ---- units: one index per bedrock code and per kind of loose deposit
    with open(Path(__file__).with_name("units.tsv"), encoding="utf-8", newline="") as f:
        table = {r["code"]: r for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE)}
    geo["key"] = np.where(geo.loose, geo.TEG_DESC_D, geo.code)
    squash = lambda s: " ".join((s or "").replace("-", "").split())  # the map text keeps the hyphens of its line breaks
    units, unit = [], np.zeros((H, W), "u1")
    present = geo.groupby("key")
    order = sorted(present.groups, key=lambda k: (not present.get_group(k).loose.iloc[0], RECIPE["host"].get(k, 0), k))
    for i, key in enumerate(order, 1):  # loose first, then bedrock by host value: the later one wins a shared cell
        rows, t = present.get_group(key), table[key]
        for lang in ("de", "it"):
            q = t[f"quote_{lang}"]
            assert not q or all(squash(q) in squash(x) for x in rows[f"TESTO_{lang.upper()}"]), f"{key}: quote_{lang} is not in the map text"
        is_loose = bool(rows.loose.iloc[0])
        units.append({
            "i": i, "code": key if not is_loose else "/".join(sorted(set(rows.code) - {""})) or None, "kind": t["kind"],
            "name_de": t["name_de"], "name_it": t["name_it"], "name_en": t["name_en"],
            "host": 0 if is_loose else RECIPE["host"].get(key, 0),
            "strength": "none" if is_loose else STRENGTH.get(key, "none"),
            "quote_de": t["quote_de"] or None, "quote_it": t["quote_it"] or None, "quote_en": t["quote_en"] or None,
            "loose": is_loose,
        })
        hit = burn(rows.geometry) > 0
        unit[hit & (loose if is_loose else ~loose)] = i
    host_of = np.array([0] + [u["host"] for u in units], "f4")
    loose_of = np.array([False] + [u["loose"] for u in units])
    host = np.zeros((H, W), "f4")
    for k, v in RECIPE["host"].items():
        host = np.maximum(host, burn(geo[geo.code == k].geometry, v))
    host = np.where(loose, 0, host)
    assert ((unit > 0) == mapped).all() and (loose_of[unit] == loose).all() and np.allclose(host_of[unit], host)

    # ---- flow, on lightly smoothed terrain
    share, acc = uphill(fill_pits(ndi.gaussian_filter(z, 1)), host)
    stream = ndi.binary_dilation(acc * CELL * CELL > RECIPE["stream_ha"] * 1e4, iterations=1)

    # ---- the port is right when this holds (brief section 8.2)
    monuments = {}
    for f in json.loads(raw("bz-natural-monuments/LandscapePlan-NaturalMonuments-Points.geojson").read_text("utf-8"))["features"]:
        if f["properties"]["NSO_CODE"] in SITES:
            c = f["geometry"]["coordinates"]
            monuments[f["properties"]["NSO_CODE"]] = c[0] if isinstance(c[0], list) else c
    cell = {k: (int((Y1 - y) // CELL), int((x - X0) // CELL)) for k, (x, y, *_) in monuments.items()}
    yy, xx = np.mgrid[-5:6, -5:6]
    disc = yy ** 2 + xx ** 2 <= 25

    def summary(score, cls):
        near = ndi.binary_dilation((cls == 2) & mapped, structure=disc)
        areas = {"mapped": mapped.sum() * KM2, "favourable": ((cls == 2) & mapped).sum() * KM2,
                 "possible": ((cls == 1) & mapped).sum() * KM2, "not_assessed": (~mapped).sum() * KM2}
        sites = [{"id": SITES[k], "register_code": k, "score": round(float(score[rc]), 2), "class": int(cls[rc]),
                  "favourable_within_100m": bool(near[rc])} for k, rc in sorted(cell.items())]
        return {k: round(float(v), 1) for k, v in areas.items()}, sites

    areas, sites = summary(*classify(host, loose, share, slope, stream))
    print("before rounding", areas, [(s["register_code"], s["score"], s["class"], s["favourable_within_100m"]) for s in sites])
    assert (W, H) == (950, 725)
    assert areas == {"mapped": 263.8, "favourable": 13.5, "possible": 9.3, "not_assessed": 11.7}, areas
    assert [(s["score"], s["class"]) for s in sites] == [(1.0, 2), (0.0, 0), (0.0, 0), (0.4, 1)], sites
    assert sum(s["favourable_within_100m"] for s in sites) == 3

    # ---- what ships: slope and share at their stored steps, class from those
    slope2 = (np.round(slope / 2) * 2).astype("u1")
    share200 = np.round(share * 200).astype("u1")
    _, before = classify(host, loose, share, slope, stream)
    score, cls = classify(host_of[unit].astype("f8"), loose, share200 / 200.0, slope2.astype("f8"), stream)
    cls[~mapped] = 0
    areas, sites = summary(score, cls)
    changed = float((cls != before)[mapped].mean() * 100)
    print("after rounding", areas, f"{changed:.2f} % of cells changed class", [(s["register_code"], s["score"], s["class"]) for s in sites])
    assert areas["favourable"] == 13.4 and areas["possible"] == 9.4
    assert [(s["score"], s["class"]) for s in sites] == [(1.0, 2), (0.0, 0), (0.0, 0), (0.4, 1)], sites

    # ---- zones
    features = lambda rel: json.loads(raw(rel).read_text("utf-8"))["features"]
    parks = [(f["properties"], shape(f["geometry"]).buffer(0)) for f in features("bz-landscape-zones/LandscapePlan-NationalAndNaturalParks.geojson")]
    alm = [(f["properties"], shape(f["geometry"]).buffer(0)) for f in features("bz-landscape-zones/LandscapePlan-Limits.geojson") if f["properties"]["TYP_NUM"] == 7]
    in_area = lambda p: (lambda g: g[g.intersects(AREA)])(gpd.read_file(p).to_crs(25832))
    tn = [in_area(p) for d in ("substrato", "depositi_quaternari", "depositi_frana")
          for p in sorted(raw("pat-geology-carta-geologica").joinpath(d).rglob("*.shp"))]
    ve = in_area(raw("veneto-litologia-250k/c0501031_litologiareg.geojson"))
    zone = np.zeros((H, W), "u1")
    zone[burn(ve.geometry) > 0] = 4
    for q in tn:
        zone[burn(q.geometry) > 0] = 3
    zone[burn([g for _, g in alm]) > 0] = 2
    zone[burn([g for _, g in parks]) > 0] = 1
    top = (cls == 2) & mapped
    print("favourable by zone, km2", {n: round(float((top & (zone == i)).sum() * KM2), 2) for i, n in enumerate(("south tyrol elsewhere", "park", "seiser alm", "trentino", "veneto"))})

    def outline(kind, geom, de, it):
        g = geom.intersection(AREA).simplify(10)
        return {"type": "Feature", "properties": {"zone": kind, "name_de": de, "name_it": it}, "geometry": lonlat(g, 5)}

    zone_features = [outline("park", g, p["NAME_D"] if "NAME_D" in p else "", p.get("NAME_I", "")) for p, g in parks if g.intersects(AREA)]
    zone_features += [outline("seiser-alm", g, "Landschaftsplan Seiser Alm", "Piano paesaggistico Alpe di Siusi") for _, g in alm]
    trentino = unary_union([g.buffer(5) for q in tn for g in q.geometry.make_valid()]).buffer(20).buffer(-25)
    zone_features.append(outline("trentino", trentino, "Trentino", "Trentino"))
    write(OUT / "zones.geojson", {"type": "FeatureCollection", "features": zone_features})

    # ---- files
    flags = cls | stream.astype("u1") << 2 | loose.astype("u1") << 3 | mapped.astype("u1") << 4 | zone << 5
    planes = np.concatenate([a.ravel() for a in (unit, slope2, share200, flags)]).astype("u1")
    (OUT / "grid.bin").write_bytes(gzip.compress(planes.tobytes(), 9, mtime=0))
    write(OUT / "units.json", units)
    parts = [{"type": "Feature", "properties": {"class": int(v)}, "geometry": lonlat(soften(shape(g)))}
             for g, v in shapes(cls, mask=cls > 0, transform=T)]
    write(OUT / "classes.geojson", {"type": "FeatureCollection", "features": parts})
    k, err = fit()
    south_tyrol = top & np.isin(zone, (0, 1, 2))
    write(OUT / "meta.json", {
        "dataset_id": "crystal-favourability-v1", "label": "interpreted",
        "source_ref": "crystal-favourability-v1",
        "attribution": "Interpreted, scored by this project from the geological map CARG, © Ufficio Geologia e prove materiali, "
                       "Provincia autonoma di Bolzano (CC BY-SA 3.0, modified), and TINITALY 1.1, Tarquini et al. 2023, INGV (CC BY 4.0). "
                       "Zones and monuments: Provincia autonoma di Bolzano (CC0). Trentino outline: geological map, Provincia autonoma di Trento (CC BY 4.0).",
        "license": "CC BY-SA 4.0", "generated": datetime.date.today().isoformat(), "script": SCRIPT,
        "recipe": RECIPE,
        "grid": {"cols": W, "rows": H, "cell_m": CELL, "epsg": 25832, "origin": [X0, Y1],
                 "planes": ["unit", "slope", "upslope", "flags"], "lonlat_to_colrow": k, "fit_error_m": err},
        "areas_km2": areas,
        "favourable_share_no_permit_in_south_tyrol": round(float((south_tyrol & (zone > 0)).sum() / south_tyrol.sum()), 3),
        "site_check": sites, "rules_checked": "2026-12-24",
    }, indent=None)
    print(len(units), "units;", len(parts), "class parts;", {p.name: p.stat().st_size for p in sorted(OUT.iterdir()) if p.is_file()}, "fit error m", err)


if __name__ == "__main__":
    main()
