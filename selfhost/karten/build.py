#!/usr/bin/env python3
"""Builds the map package of an area: vector map, height data, credits.

    build.py <area of gebiete.json> <work folder> <output folder> [--osm FILE...] [--bbox W,S,E,N]

Needs pmtiles, osmium and gdal_contour on the PATH, java 25, and PLANETILER,
the class path of Planetiler. A step whose result is in the work folder
already is skipped.
"""

import argparse
import concurrent.futures
import datetime
import hashlib
import io
import json
import os
import pathlib
import subprocess
import urllib.request

import numpy as np
from PIL import Image
from pmtiles.reader import MmapSource, Reader, all_tiles
from pmtiles.tile import TileType, zxy_to_tileid
from pmtiles.writer import Writer

HERE = pathlib.Path(__file__).resolve().parent
MAPTERHORN = "https://download.mapterhorn.com"
ZOOM = 12  # of the height data: about 13 m per pixel in the Alps
SIZE = 512
HALF = 20037508.342789244  # of the Web Mercator square, in its metres


def run(*command, **kwargs):
    print("+", *command, flush=True)
    subprocess.run([str(part) for part in command], check=True, **kwargs)


def download(url, path):
    """Under another name first: a file cut short is not taken for a whole one"""
    part = path.with_name(path.name + ".part")
    # --retry alone does not try a refused connection again
    run("curl", "-fsSL", "--retry", "3", "--retry-all-errors", "--retry-delay", "15", "-o", part, url)
    part.rename(path)


def download_all(urls, work):
    files = []
    for url in urls:
        files.append(work / url.rsplit("/", 1)[1])
        if not files[-1].exists():
            download(url, files[-1])
    return files


def cut_osm(area, given, bbox, work):
    result = work / "osm.pbf"
    if result.exists():
        return result
    cuts = []
    if given:
        files = [pathlib.Path(file) for file in given]
    else:
        try:
            files = download_all(area["osm"], work)
        except subprocess.CalledProcessError:
            # Geofabrik refuses the connections of some of GitHub's machines, for as long as they run
            print("Taking the extracts of the second server", flush=True)
            files = download_all(area["osm_fallback"], work)
    for index, file in enumerate(files):
        cuts.append(work / f"cut{index}.osm.pbf")
        run("osmium", "extract", "--overwrite", "--set-bounds", "--strategy=smart",
            "-b", ",".join(map(str, bbox)), "-o", cuts[-1], file)
    part = work / "part.osm.pbf"
    if len(cuts) == 1:
        cuts[0].rename(part)
    else:
        # The extracts overlap and may be a day apart: of two versions, only the newer one counts
        both = work / "both.osm.pbf"
        run("osmium", "merge", "--overwrite", "-o", both, *cuts)
        run("osmium", "time-filter", "--overwrite", "-o", part, both)
        both.unlink()
    part.rename(result)
    return result


def tile_of(lon, lat):
    n = 2**ZOOM
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2
    return int((lon + 180) / 360 * n), int(y * n)


def as_png(tile):
    result = io.BytesIO()
    Image.open(io.BytesIO(tile)).convert("RGB").save(result, "PNG", optimize=True)
    return result.getvalue()


def png_heights(webp, result):
    """The same heights as PNG: watchOS does not read WebP everywhere"""
    with open(webp, "rb") as file, open(result, "wb") as out, concurrent.futures.ProcessPoolExecutor() as pool:
        source = MmapSource(file)
        reader, writer = Reader(source), Writer(out)
        places, tiles = zip(*all_tiles(source))
        for place, tile in zip(places, pool.map(as_png, tiles, chunksize=8)):
            writer.write_tile(zxy_to_tileid(*place), tile)
        writer.finalize({**reader.header(), "tile_type": TileType.PNG}, reader.metadata())


def contours(height, bbox, work):
    """Lines every 20 m from the height tiles, as a GeoPackage in Web Mercator"""
    result = work / "contours.gpkg"
    if result.exists():
        return result
    left, top = tile_of(bbox[0], bbox[3])
    right, bottom = tile_of(bbox[2], bbox[1])
    grid = np.zeros(((bottom - top + 1) * SIZE, (right - left + 1) * SIZE), dtype="float32")
    with open(height, "rb") as file:
        reader = Reader(MmapSource(file))
        for y in range(top, bottom + 1):
            for x in range(left, right + 1):
                tile = reader.get(ZOOM, x, y)
                if tile is None:
                    raise SystemExit(f"No height data for tile {ZOOM}/{x}/{y}")
                rgb = np.asarray(Image.open(io.BytesIO(tile)).convert("RGB"), dtype="float32")
                part = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
                grid[(y - top) * SIZE:(y - top + 1) * SIZE, (x - left) * SIZE:(x - left + 1) * SIZE] = part
    print(f"Heights from {grid.min():.0f} to {grid.max():.0f} m", flush=True)
    # A light blur: without it, the lines tremble in woods and flat valleys
    for axis in (0, 1):
        padded = np.pad(grid, [(1, 1) if a == axis else (0, 0) for a in (0, 1)], mode="edge")
        if axis == 0:
            grid = padded[:-2] / 4 + padded[1:-1] / 2 + padded[2:] / 4
        else:
            grid = padded[:, :-2] / 4 + padded[:, 1:-1] / 2 + padded[:, 2:] / 4
    pixel = 2 * HALF / 2**ZOOM / SIZE
    raw = work / "height.bil"
    grid.astype("<f4").tofile(raw)
    raw.with_suffix(".hdr").write_text(
        f"ENVI\nsamples = {grid.shape[1]}\nlines = {grid.shape[0]}\nbands = 1\nheader offset = 0\n"
        "file type = ENVI Standard\ndata type = 4\ninterleave = bil\nbyte order = 0\n"
        f"map info = {{Arbitrary, 1, 1, {left * SIZE * pixel - HALF}, {HALF - top * SIZE * pixel}, {pixel}, {pixel}}}\n"
    )
    part = work / "part.gpkg"
    part.unlink(missing_ok=True)
    located = work / "height.vrt"
    run("gdalbuildvrt", "-q", "-overwrite", "-a_srs", "EPSG:3857", located, raw)
    run("gdal_contour", "-q", "-i", "20", "-a", "ele", "-nln", "contour", "-f", "GPKG", located, part)
    raw.unlink()
    part.rename(result)
    return result


def credits(sources):
    """Who has to be named, from the list that Mapterhorn keeps"""
    request = urllib.request.Request(f"{MAPTERHORN}/attribution.json", headers={"User-Agent": "map-build"})
    with urllib.request.urlopen(request) as answer:
        known = {source["source"]: source for source in json.load(answer)}
    result = [{
        "name": "OpenStreetMap",
        "producer": "OpenStreetMap contributors",
        "license": "Open Database License (ODbL) 1.0",
        "website": "https://www.openstreetmap.org/copyright",
    }]
    for source in sources:
        if source not in known:
            raise SystemExit(f"Mapterhorn no longer names the source {source}: check gebiete.json")
        result.append({key: known[source][key].strip() for key in ("name", "producer", "license", "website")})
    return result


def describe(file):
    digest = hashlib.sha256()
    with open(file, "rb") as content:
        while block := content.read(1 << 20):
            digest.update(block)
    return {"file": file.name, "bytes": file.stat().st_size, "sha256": digest.hexdigest()}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("area")
    parser.add_argument("work", type=pathlib.Path)
    parser.add_argument("out", type=pathlib.Path)
    parser.add_argument("--osm", nargs="+", help="use these OpenStreetMap files instead of downloading")
    parser.add_argument("--bbox", help="build only this part, west,south,east,north")
    options = parser.parse_args()
    area = json.loads((HERE / "gebiete.json").read_text())[options.area]
    bbox = [float(edge) for edge in options.bbox.split(",")] if options.bbox else area["bbox"]
    box = ",".join(map(str, bbox))
    work, out = options.work.resolve(), options.out.resolve()
    work.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    sources = credits(area["height"])

    height = out / f"{options.area}-height.pmtiles"
    if not height.exists():
        webp, part = work / "webp.pmtiles", work / "part.pmtiles"
        run("pmtiles", "extract", f"{MAPTERHORN}/planet.pmtiles", webp, f"--bbox={box}", f"--maxzoom={ZOOM}")
        png_heights(webp, part)
        part.rename(height)
    osm = cut_osm(area, options.osm, bbox, work)
    lines = contours(height, bbox, work)

    map_file = out / f"{options.area}-map.pmtiles"
    short = "© OpenStreetMap contributors (ODbL), heights: Mapterhorn, " + ", ".join(
        source["producer"] for source in sources[1:])
    run("java", os.environ.get("KARTE_XMX", "-Xmx6g"), "-cp", os.environ["PLANETILER"], HERE / "Karte.java",
        f"--osm_path={osm}", f"--contours_path={lines}", f"--output={map_file}", f"--tmpdir={work / 'tmp'}",
        f"--bounds={box}", "--minzoom=8", "--maxzoom=14", "--force", "--download=false",
        env={**os.environ, "KARTE_ATTRIBUTION": short})

    files = {"map": map_file, "height": height}
    packages = [{"id": options.area, "name": area["name"], "bbox": bbox,
                 **{key: describe(file) for key, file in files.items()}}]
    for cut, details in area["cuts"].items():
        inside = all(a <= b for a, b in zip(bbox[:2], details["bbox"][:2])) and all(
            a >= b for a, b in zip(bbox[2:], details["bbox"][2:]))
        if not inside:
            continue
        parts = {}
        for key, file in files.items():
            parts[key] = out / f"{cut}-{key}.pmtiles"
            run("pmtiles", "extract", file, parts[key], "--bbox=" + ",".join(map(str, details["bbox"])))
        packages.append({"id": cut, "name": details["name"], "bbox": details["bbox"],
                         **{key: describe(file) for key, file in parts.items()}})

    stand = subprocess.run(["osmium", "fileinfo", "-e", "-g", "data.timestamp.last", osm],
                           check=True, capture_output=True, text=True).stdout.strip()
    (out / f"{options.area}.json").write_text(json.dumps({
        "format": 1,
        "built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "osm": stand,
        "packages": packages,
        "attribution": sources,
        "changes": "Heights resampled by Mapterhorn; contour lines computed from them, lightly smoothed.",
    }, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
