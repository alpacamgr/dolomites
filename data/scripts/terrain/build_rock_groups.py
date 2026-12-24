"""Cut the two painted rock groups (reefs, volcanics) out of the merged geology tiles into small tiles of their own.

The story paints only these two groups (docs/04 section 2.5). Loading the whole geological map for them cost the
reader 9 MB on a desktop screen; this layer is a few per cent of that. The polygons are copied as they are, without
attributes. The full tiles stay in place for the age map and for reading a pressed rock.

Input:  app/public/data/terrain/geology/{8..12}/{x}/{y}.pbf and the unit lists in docs/04-data-contracts.md, section 2.5
Output: app/public/data/terrain/rock-groups/{z}/{x}/{y}.pbf, layers "reefs" and "volcanics"; `weak: 1` marks polygons
        of the mixed Veneto class, which the app draws fainter
        app/public/data/terrain/rock-groups/tiles.json, TileJSON with `tiles_present`: the tiles that exist, "z/x/y"

  python data/scripts/terrain/build_rock_groups.py
"""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

from mapbox_vector_tile.Mapbox import vector_tile_pb2

REPO = Path(__file__).resolve().parents[3]
TERRAIN = REPO / "app" / "public" / "data" / "terrain"
OUT = TERRAIN / "rock-groups"
ZOOMS = range(8, 13)
WEAK = "veneto-litologia-250k"
WEAK_IN = "reefs"


def unit_lists() -> dict[str, dict[str, set[str]]]:
    """The code block of section 2.5: group -> source -> unit codes."""
    text = (REPO / "docs" / "04-data-contracts.md").read_text(encoding="utf-8")
    block = text.split("### 2.5", 1)[1].split("```", 2)[1]
    groups: dict[str, dict[str, set[str]]] = {}
    for line in filter(None, block.splitlines()):
        name, rest = line.split(":", 1)
        if not line.startswith(" "):
            current = groups[name] = {}
            continue
        rest = re.sub(r"\(.*\)", "", rest)
        current[name.strip()] = {u.strip().strip('"') for u in rest.split(",")}
    return groups


def cut(src: bytes, groups: dict[str, dict[str, set[str]]]) -> bytes:
    tile, out = vector_tile_pb2.tile(), vector_tile_pb2.tile()
    tile.ParseFromString(src)
    for group, units in groups.items():
        layer = out.layers.add(name=group, version=2, extent=4096)
        layer.keys.append("weak")
        layer.values.add().int_value = 1
        for units_layer in tile.layers:
            layer.extent = units_layer.extent
            for f in units_layer.features:
                tags = {units_layer.keys[k]: units_layer.values[v].string_value for k, v in zip(f.tags[::2], f.tags[1::2])}
                if tags.get("unit_code") not in units.get(tags.get("source"), ()):
                    continue
                copy = layer.features.add(type=f.type, geometry=f.geometry)
                if group == WEAK_IN and tags["source"] == WEAK:
                    copy.tags.extend([0, 0])
        if not layer.features:
            del out.layers[-1]
    return out.SerializeToString()


def main() -> None:
    groups = unit_lists()
    source = json.loads((TERRAIN / "geology" / "tiles.json").read_text(encoding="utf-8"))
    shutil.rmtree(OUT, ignore_errors=True)
    present, size = [], 0
    for z in ZOOMS:
        for path in sorted((TERRAIN / "geology" / str(z)).glob("*/*.pbf")):
            data = cut(path.read_bytes(), groups)
            if not data:
                continue
            target = OUT / path.relative_to(TERRAIN / "geology")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            present.append(target.relative_to(OUT).with_suffix("").as_posix())
            size += len(data)
    meta = json.loads((TERRAIN / "geology-dolomites.meta.json").read_text(encoding="utf-8"))
    (OUT / "tiles.json").write_text(json.dumps({
        "tilejson": "3.0.0",
        "name": "Rock groups painted in the story: reefs and volcanics",
        "tiles": ["terrain/rock-groups/{z}/{x}/{y}.pbf"],
        "minzoom": ZOOMS[0], "maxzoom": ZOOMS[-1], "bounds": source["bounds"],
        "attribution": meta["attribution"], "label": meta["label"], "license": meta["license"],
        "source_ref": meta["source_ref"], "script": "data/scripts/terrain/build_rock_groups.py",
        "vector_layers": [{"id": g, "fields": {"weak": "1 = mixed class, drawn fainter"} if g == WEAK_IN else {}} for g in groups],
        "tiles_present": present,
    }, ensure_ascii=False), encoding="utf-8")
    print({g: {s: sorted(c) for s, c in u.items()} for g, u in groups.items()})
    print(f"{len(present)} tiles, {size} bytes")


if __name__ == "__main__":
    main()
