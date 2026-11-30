"""Build the browser bundle from J-SHIS V4 LYRE and Natural Earth 1:10m countries.
Usage: python build_national.py LYRE.zip countries.geojson output.js
Requires NumPy and Pillow. Elevations are rounded to metres after selecting S0/E29.
"""
import base64
import gzip
import json
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

source, countries, output = map(Path, sys.argv[1:])
features = json.loads(countries.read_text())["features"]
country = next(f for f in features if f["properties"]["ADM0_A3"] == "JPN")
# One pixel per third-mesh cell. Pixel (0,0) is centred on, not at the
# south-west corner of, the first grid cell east of 100E and north of 0N.
mask = Image.new("1", (4100, 5700))
draw = ImageDraw.Draw(mask)
coast = []
for exterior, *holes in country["geometry"]["coordinates"]:
    for ring, land in [(exterior, 1), *((r, 0) for r in holes)]:
        draw.polygon([(round((lon-100)*80-.5), round(lat*120-.5)) for lon,lat in ring], fill=land)
    coast.append([[round(x, 3), round(y, 3)] for x, y in exterior])
inside = np.asarray(mask)
tiles = {}
bounds = [180, 90, 0, 0]
count = 0
with zipfile.ZipFile(source) as archive:
    for name in archive.namelist():
        if not name.endswith(".csv"):
            continue
        with archive.open(name) as csv:
            fields = None
            for row in csv:
                if row.startswith(b"#"):
                    if row.lstrip(b"# ").startswith(b"CODE,"):
                        header = [v.strip() for v in row.lstrip(b"# ").split(b",")]
                        fields = header.index(b"S0"), header.index(b"E29")
                    continue
                if not row.strip():
                    continue
                code = row[:8]
                if fields is None or not code.isdigit():
                    raise ValueError("unexpected J-SHIS header or mesh code")
                ty, tx = int(code[:2]), int(code[2:4])
                iy = 10*(code[4]-48) + code[6]-48
                ix = 10*(code[5]-48) + code[7]-48
                gx, gy = tx*80+ix, ty*80+iy
                if not (0 <= gy < inside.shape[0] and 0 <= gx < inside.shape[1] and inside[gy,gx]):
                    continue
                vals = row.split(b",")
                surface, basement = (round(float(vals[k])) for k in fields)
                if not (-32768 < basement <= surface < 4000):
                    raise ValueError(f"invalid elevations at {code!r}: {surface}, {basement}")
                if (tx, ty) not in tiles:
                    tiles[tx,ty] = np.full((80,80,2), -32768, dtype="<i2")
                tiles[tx,ty][iy,ix] = surface, basement
                lon,lat = 100+(gx+.5)/80,(gy+.5)/120
                bounds = [min(lon,bounds[0]),min(lat,bounds[1]),max(lon,bounds[2]),max(lat,bounds[3])]
                count += 1
raw = b"".join(struct.pack("<BB",tx,ty) + tile.tobytes() for (tx,ty),tile in sorted(tiles.items()))
payload = {"bounds":bounds,"count":count,"coast":coast,
           "tiles":base64.b64encode(gzip.compress(raw,compresslevel=9,mtime=0)).decode()}
output.write_text("globalThis.japanMeshBundle="+json.dumps(payload,separators=(",",":"))+";\n")
print(f"{count:,} land cells, {len(tiles)} tiles, bounds {bounds}, {output.stat().st_size:,} bytes")
