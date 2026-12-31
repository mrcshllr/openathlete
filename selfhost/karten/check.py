#!/usr/bin/env python3
"""Checks a finished package before it is published: check.py <output folder> <area>

A look at the tiles in the middle of every package: are the layers there that
the watch draws, with the properties it reads, and do heights and contour
lines agree?
"""

import collections
import gzip
import hashlib
import io
import json
import pathlib
import sys

import mapbox_vector_tile
import numpy as np
from PIL import Image
from pmtiles.reader import MmapSource, Reader
from pmtiles.tile import TileType

# apps/watch reads these
LAYERS = {
    "land": {"kind"}, "water": set(), "waterway": {"kind"}, "contour": {"ele"}, "building": set(),
    "way": {"kind"}, "trail": set(), "cycle": {"kind"}, "boundary": {"level"}, "poi": {"kind", "rank"}, "place": {"kind", "name", "rank"},
}
KINDS = {
    "land": {"forest", "scrub", "grass", "farmland", "rock", "scree", "glacier", "wetland", "residential"},
    "waterway": {"river", "stream"},
    "way": {"motorway", "major", "minor", "service", "track", "path", "footway", "via_ferrata", "rail", "lift", "piste"},
    "cycle": {"cycle", "mtb"},
    "poi": {"peak", "saddle", "hut", "shelter", "water", "spring", "parking", "viewpoint", "food", "shop", "station",
            "tram", "bus", "lift", "camp", "toilets", "hospital"},
    "place": {"city", "town", "village", "hamlet", "locality", "lake", "glacier"},
}
# So common in the Alps that a package without one of them is broken
EXPECTED = {
    "land": {"forest", "grass", "rock", "scree"}, "waterway": {"river", "stream"},
    "way": {"major", "minor", "track", "path", "footway", "lift"}, "cycle": {"cycle"}, "poi": {"peak", "saddle", "hut", "parking", "food", "shop", "bus"},
    "place": {"village", "locality"},
}


def tile_of(lon, lat, zoom):
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2
    return int((lon + 180) / 360 * 2**zoom), int(y * 2**zoom)


def tiles(bbox, zoom):
    left, top = tile_of(bbox[0], bbox[3], zoom)
    right, bottom = tile_of(bbox[2], bbox[1], zoom)
    return [(x, y) for y in range(top, bottom + 1) for x in range(left, right + 1)]


def check(out, package):
    problems = []
    for key in ("map", "height"):
        file = out / package[key]["file"]
        with open(file, "rb") as content:
            if hashlib.file_digest(content, "sha256").hexdigest() != package[key]["sha256"]:
                problems.append(f"{file.name} is not the file of the list")
    with open(out / package["map"]["file"], "rb") as map_file, open(out / package["height"]["file"], "rb") as height_file:
        vector, height = Reader(MmapSource(map_file)), Reader(MmapSource(height_file))
        bbox = package["bbox"]
        if height.header()["tile_type"] != TileType.PNG:
            problems.append("the heights are no PNG, which not every watch reads")
        # Every tile of a small package, about 400 spread over a large one
        wanted = tiles(bbox, 14)
        wanted = wanted[::max(1, len(wanted) // 400)]
        missing, kinds, sizes = 0, collections.defaultdict(collections.Counter), collections.Counter()
        largest = 0
        for x, y in wanted:
            data = vector.get(14, x, y)
            if data is None:
                missing += 1
                continue
            largest = max(largest, len(data))
            for name, layer in mapbox_vector_tile.decode(gzip.decompress(data)).items():
                if name not in LAYERS:
                    problems.append(f"unknown layer {name}")
                    continue
                if layer["extent"] != 4096:
                    problems.append(f"extent {layer['extent']} in {name}")
                for feature in layer["features"]:
                    properties = feature["properties"]
                    if not LAYERS[name] <= properties.keys():
                        problems.append(f"{name} without {LAYERS[name] - properties.keys()} in 14/{x}/{y}")
                    kinds[name][properties.get("kind", "")] += 1
                sizes[name] += len(layer["features"])
        if missing:
            problems.append(f"{missing} of {len(wanted)} tiles of zoom 14 are missing")
        for name, allowed in KINDS.items():
            if extra := kinds[name].keys() - allowed:
                problems.append(f"unknown kinds in {name}: {extra}")
            if lost := EXPECTED[name] - kinds[name].keys():
                problems.append(f"no {lost} in {name}")
        for name in LAYERS.keys() - {"boundary"}:
            if not sizes[name]:
                problems.append(f"nothing in {name}")
        problems += heights(vector, height, wanted)
        # 6 km without a single path mean that the extracts of OpenStreetMap end there
        empty = [(x, y) for x, y in tiles(bbox, 12) if "way" not in mapbox_vector_tile.decode(
            gzip.decompress(vector.get(12, x, y) or gzip.compress(b"")))]
        if empty:
            problems.append(f"no ways in {len(empty)} tiles of zoom 12, such as {empty[:5]}: "
                            "does gebiete.json name extracts for the whole area?")
        print(f"{package['id']}: {len(wanted)} tiles looked at, the largest {largest // 1024} kB")
        for name in LAYERS:
            print(f"  {name:9} {sizes[name]:7}  {dict(kinds[name].most_common())}")
    return problems


def heights(vector, height, wanted):
    """Points of contour lines, looked up in the height tiles they are made of"""
    off = []
    for x, y in wanted[:: max(1, len(wanted) // 20)]:
        data, tile = vector.get(14, x, y), height.get(12, x // 4, y // 4)
        if tile is None:
            return [f"no height tile 12/{x // 4}/{y // 4}"]
        if not tile.startswith(b"\x89PNG"):
            return [f"height tile 12/{x // 4}/{y // 4} is no PNG"]
        layer = data and mapbox_vector_tile.decode(gzip.decompress(data), default_options={"y_coord_down": True}).get("contour")
        rgb = np.asarray(Image.open(io.BytesIO(tile)).convert("RGB"), dtype="float32")
        grid = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
        for feature in layer["features"] if layer else []:
            lines = feature["geometry"]["coordinates"]
            for line in [lines] if feature["geometry"]["type"] == "LineString" else lines:
                px, py = line[len(line) // 2]
                if 0 <= px < 4096 and 0 <= py < 4096:
                    column, row = int((x % 4 + px / 4096) * 128), int((y % 4 + py / 4096) * 128)
                    off.append(abs(grid[row, column] - feature["properties"]["ele"]))
    if len(off) < 20:
        return ["too few contour lines"]
    middle = float(np.median(off))
    print(f"Contour lines and heights differ by {middle:.1f} m (median of {len(off)} points)")
    return [f"contour lines are {middle:.0f} m off the heights"] if middle > 8 else []


def main():
    out = pathlib.Path(sys.argv[1])
    problems = []
    for package in json.loads((out / f"{sys.argv[2]}.json").read_text())["packages"]:
        problems += [f"{package['id']}: {problem}" for problem in check(out, package)]
    for problem in list(dict.fromkeys(problems))[:30]:
        print(f"::error::{problem}")
    sys.exit(bool(problems))


if __name__ == "__main__":
    main()
