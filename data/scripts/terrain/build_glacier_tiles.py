"""Cut the glacier outlines (Little Ice Age and about 2000) into vector tiles.

As GeoJSON they are 4 MB of numbers, which MapLibre hands to the page in one piece: a pause of about 0.2 s on a phone
in the middle of the scroll. The tiles hold the outlines without attributes, simplified to half a screen pixel.

Input:  app/public/data/terrain/glaciers-lia.geojson, glaciers-rgi7.geojson
Output: app/public/data/terrain/glaciers/{z}/{x}/{y}.pbf (z7-11, the app overzooms z11), layers "lia" and "rgi"
        app/public/data/terrain/glaciers/tiles.json, TileJSON with `tiles_present`: the tiles that exist, "z/x/y"

  python data/scripts/terrain/build_glacier_tiles.py
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

import mapbox_vector_tile
import numpy as np
import shapely
from shapely.geometry import box, shape

TERRAIN = Path(__file__).resolve().parents[3] / "app" / "public" / "data" / "terrain"
OUT = TERRAIN / "glaciers"
LAYERS = {"lia": "glaciers-lia", "rgi": "glaciers-rgi7"}
ZOOMS = range(7, 12)
EXTENT = 4096
SCREEN_PX = 512  # a tile covers 512 screen pixels
BUFFER = 96  # units around the tile, so that lines cut at its edge do not show there


def to_world(lonlat: np.ndarray) -> np.ndarray:
    """Web Mercator, 0..1 across the world, y downwards."""
    sin = np.sin(np.radians(lonlat[:, 1]))
    return np.column_stack([(lonlat[:, 0] + 180) / 360, 0.5 - np.log((1 + sin) / (1 - sin)) / (4 * np.pi)])


def main() -> None:
    data, bounds = {}, []
    for layer, name in LAYERS.items():
        features = json.loads((TERRAIN / f"{name}.geojson").read_text(encoding="utf-8"))["features"]
        geoms = np.array([shapely.make_valid(shape(f["geometry"])) for f in features if f["geometry"]])
        bounds.append(shapely.total_bounds(geoms))
        data[layer] = shapely.transform(geoms, to_world)
    shutil.rmtree(OUT, ignore_errors=True)
    present, size = [], 0
    for z in ZOOMS:
        n = 2**z
        unit = 1 / n / EXTENT
        tiles: dict[tuple[int, int], dict[str, list]] = {}
        for layer, geoms in data.items():
            simple = shapely.simplify(geoms, 0.5 * EXTENT / SCREEN_PX * unit, preserve_topology=True)
            for g in simple:
                w, s, e, nn = g.bounds
                pad = BUFFER * unit
                for x in range(int((w - pad) * n), int((e + pad) * n) + 1):
                    for y in range(int((s - pad) * n), int((nn + pad) * n) + 1):
                        part = g.intersection(box(x / n - pad, y / n - pad, (x + 1) / n + pad, (y + 1) / n + pad))
                        for p in getattr(part, "geoms", [part]):
                            if p.geom_type == "Polygon" and not p.is_empty:
                                tiles.setdefault((x, y), {}).setdefault(layer, []).append(p)
        for (x, y), layers in sorted(tiles.items()):
            body = mapbox_vector_tile.encode(
                [{"name": k, "features": [{"geometry": p, "properties": {}} for p in v]} for k, v in layers.items()],
                default_options={"quantize_bounds": (x / n, y / n, (x + 1) / n, (y + 1) / n), "extents": EXTENT, "y_coord_down": True},
            )
            path = OUT / str(z) / str(x) / f"{y}.pbf"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
            present.append(f"{z}/{x}/{y}")
            size += len(body)
    metas = [json.loads((TERRAIN / f"{name}.meta.json").read_text(encoding="utf-8")) for name in LAYERS.values()]
    low, high = np.min(bounds, axis=0)[:2], np.max(bounds, axis=0)[2:]
    (OUT / "tiles.json").write_text(json.dumps({
        "tilejson": "3.0.0",
        "name": "Glacier outlines: Little Ice Age (lia) and about 2000 (rgi)",
        "tiles": ["terrain/glaciers/{z}/{x}/{y}.pbf"],
        "minzoom": ZOOMS[0], "maxzoom": ZOOMS[-1], "bounds": [round(float(v), 5) for v in (*low, *high)],
        "attribution": " | ".join(m["attribution"] for m in metas),
        "source_ref": [m.get("source_ref") for m in metas],
        "script": "data/scripts/terrain/build_glacier_tiles.py",
        "vector_layers": [{"id": k, "fields": {}} for k in LAYERS],
        "tiles_present": present,
    }, ensure_ascii=False), encoding="utf-8")
    print(f"{len(present)} tiles, {size} bytes")


if __name__ == "__main__":
    main()
