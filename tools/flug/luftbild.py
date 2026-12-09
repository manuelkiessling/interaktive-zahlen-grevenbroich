"""
Ground textures for "Grevenbroich von oben": map tiles (Web Mercator, 256 px, z/x/y.jpg) cut from the official
aerial photographs of North Rhine-Westphalia (DOP, Geobasis NRW, licence dl-de/zero-2-0).

The photographs come from the state's WMS (layer nw_dop_rgb) in blocks of 8 x 8 tiles at the highest zoom level;
every lower zoom level is made by merging four tiles and scaling them down, so all levels show the same picture.
The area is the town outline (data/raw/stadtteile_grevenbroich.json) plus a margin. Runs in the GitHub workflow
"Luftbild-Kacheln" (.github/workflows/luftbild.yml); the tiles never go into the repository.

    python3 -I tools/flug/luftbild.py OUT_DIR [MAX_ZOOM]
"""
import io
import json
import math
import os
import sys
import time
import urllib.request
from datetime import date

from PIL import Image

WMS = "https://www.wms.nrw.de/geobasis/wms_nw_dop"
LAYER = "nw_dop_rgb"
MIN_ZOOM = 11
MARGIN_M = 1500  # around the town outline, so the edge of the map is not the edge of the picture
BLOCK = 8  # tiles per WMS request and side
TILE = 256
QUALITY = 78
R = 6378137.0
ORIGIN = math.pi * R


def merc(lon, lat):
    return R * math.radians(lon), R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def tile_bounds(z, x, y):
    size = 2 * ORIGIN / 2**z
    return -ORIGIN + x * size, ORIGIN - (y + 1) * size, -ORIGIN + (x + 1) * size, ORIGIN - y * size


def tile_range(z, bbox):
    size = 2 * ORIGIN / 2**z
    x0 = int((bbox[0] + ORIGIN) // size)
    x1 = int((bbox[2] + ORIGIN) // size)
    y0 = int((ORIGIN - bbox[3]) // size)
    y1 = int((ORIGIN - bbox[1]) // size)
    return x0, x1, y0, y1


def get(url, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "grevenbroich-interaktiv tile build (open data)"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
                if r.headers.get("Content-Type", "").startswith("image/"):
                    return data
                raise RuntimeError(f"no image: {data[:200]!r}")
        except Exception as e:  # noqa: BLE001 - retry any network or server hiccup
            if i == tries - 1:
                raise
            print(f"  retry {i + 1}: {e}", flush=True)
            time.sleep(5 * (i + 1))


def main():
    out = sys.argv[1]
    max_zoom = int(sys.argv[2]) if len(sys.argv) > 2 else 17
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "..", "..", "data", "raw", "stadtteile_grevenbroich.json"), encoding="utf-8") as f:
        areas = json.load(f)
    pts = [merc(lon, lat) for a in areas for ring in a["geo_shape"]["geometry"]["coordinates"] for lon, lat in ring]
    bbox = (min(p[0] for p in pts) - MARGIN_M, min(p[1] for p in pts) - MARGIN_M, max(p[0] for p in pts) + MARGIN_M, max(p[1] for p in pts) + MARGIN_M)

    # highest zoom level from the WMS, block by block
    z = max_zoom
    x0, x1, y0, y1 = tile_range(z, bbox)
    blocks = [(bx, by) for by in range(y0, y1 + 1, BLOCK) for bx in range(x0, x1 + 1, BLOCK)]
    print(f"z{z}: tiles x {x0}-{x1}, y {y0}-{y1}, {len(blocks)} requests", flush=True)
    count = 0
    for n, (bx, by) in enumerate(blocks, 1):
        nx = min(BLOCK, x1 - bx + 1)
        ny = min(BLOCK, y1 - by + 1)
        l, _, _, t = tile_bounds(z, bx, by)
        _, b, r, _ = tile_bounds(z, bx + nx - 1, by + ny - 1)
        url = (
            f"{WMS}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS={LAYER}&STYLES=&SRS=EPSG:3857"
            f"&BBOX={l},{b},{r},{t}&WIDTH={nx * TILE}&HEIGHT={ny * TILE}&FORMAT=image/jpeg"
        )
        img = Image.open(io.BytesIO(get(url))).convert("RGB")
        for i in range(nx):
            for j in range(ny):
                d = os.path.join(out, str(z), str(bx + i))
                os.makedirs(d, exist_ok=True)
                img.crop((i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)).save(os.path.join(d, f"{by + j}.jpg"), quality=QUALITY, optimize=True)
                count += 1
        if n % 10 == 0 or n == len(blocks):
            print(f"  {n}/{len(blocks)} requests, {count} tiles", flush=True)
        time.sleep(0.3)  # be gentle with the state's server

    # lower zoom levels from the level above
    for z in range(max_zoom - 1, MIN_ZOOM - 1, -1):
        x0, x1, y0, y1 = tile_range(z, bbox)
        made = 0
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                canvas = Image.new("RGB", (2 * TILE, 2 * TILE), (200, 200, 190))
                found = False
                for i in (0, 1):
                    for j in (0, 1):
                        p = os.path.join(out, str(z + 1), str(2 * x + i), f"{2 * y + j}.jpg")
                        if os.path.exists(p):
                            canvas.paste(Image.open(p), (i * TILE, j * TILE))
                            found = True
                if not found:
                    continue
                d = os.path.join(out, str(z), str(x))
                os.makedirs(d, exist_ok=True)
                canvas.resize((TILE, TILE), Image.LANCZOS).save(os.path.join(d, f"{y}.jpg"), quality=QUALITY, optimize=True)
                made += 1
        print(f"z{z}: {made} tiles", flush=True)

    lon = lambda x: math.degrees(x / R)  # noqa: E731
    lat = lambda y: math.degrees(2 * math.atan(math.exp(y / R)) - math.pi / 2)  # noqa: E731
    meta = {
        "tiles": "{z}/{x}/{y}.jpg",
        "tileSize": TILE,
        "minZoom": MIN_ZOOM,
        "maxZoom": max_zoom,
        "bounds": [lon(bbox[0]), lat(bbox[1]), lon(bbox[2]), lat(bbox[3])],
        "source": f"{WMS} (Layer {LAYER})",
        "attribution": "Luftbild: Geobasis NRW (DOP), Datenlizenz Deutschland – Zero – Version 2.0",
        "license": "https://www.govdata.de/dl-de/zero-2-0",
        "made": date.today().isoformat(),
    }
    with open(os.path.join(out, "tiles.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(json.dumps(meta, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
