"""Build the coastal and land atlas from J-SHIS V4 LYRE and Natural Earth.
Usage: python build_national.py LYRE.zip countries.geojson docs/japan-data.js
Writes the national overview, regional detail bundles and Kanto offshore grid.
Requires NumPy and Pillow. S0 and E29 are rounded to whole metres.
"""
import base64
from collections import defaultdict
import gzip
import json
from pathlib import Path
import math
import struct
import sys
import zipfile

import numpy as np
from PIL import Image, ImageDraw

source, countries, output = map(Path, sys.argv[1:])
features = json.loads(countries.read_text())["features"]
land = Image.new("1", (4500, 6000))
japan = Image.new("1", land.size)
coast = []
for feature in features:
    west, south, east, north = feature["bbox"]
    if east < 120 or west > 151 or north < 22 or south > 48:
        continue
    domestic = feature["properties"]["ADM0_A3"] == "JPN"
    geom = feature["geometry"]
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    for exterior, *holes in polys:
        for ring, fill in [(exterior, 1), *((r, 0) for r in holes)]:
            pixels = [(round((lon-100)*80-.5),round(lat*120-.5)) for lon,lat in ring]
            ImageDraw.Draw(land).polygon(pixels, fill=fill)
            if domestic:
                ImageDraw.Draw(japan).polygon(pixels, fill=fill)
        if domestic:
            coast.append([[round(x,3),round(y,3)] for x,y in exterior])

land, japan = np.asarray(land), np.asarray(japan)
tiles, marine = {}, {}
land_bounds = [180,90,0,0]
coverage = [180,90,0,0]
sea_count = count = 0

def include(bounds, lon, lat):
    bounds[0]=min(lon,bounds[0]); bounds[1]=min(lat,bounds[1])
    bounds[2]=max(lon,bounds[2]); bounds[3]=max(lat,bounds[3])

with zipfile.ZipFile(source) as archive:
    for name in archive.namelist():
        if not name.endswith(".csv"):
            continue
        with archive.open(name) as csv:
            fields = None
            for row in csv:
                if row.startswith(b"#"):
                    if row.lstrip(b"# ").startswith(b"CODE,"):
                        header=[v.strip() for v in row.lstrip(b"# ").split(b",")]
                        fields=header.index(b"S0"),header.index(b"E29")
                    continue
                if not row.strip():
                    continue
                code=row[:8]
                if fields is None or not code.isdigit():
                    raise ValueError("unexpected mesh code or J-SHIS header")
                ty,tx=int(code[:2]),int(code[2:4])
                iy=10*(code[4]-48)+code[6]-48
                ix=10*(code[5]-48)+code[7]-48
                gx,gy=tx*80+ix,ty*80+iy
                if land[gy,gx] and not japan[gy,gx]:
                    continue
                vals=row.split(b",")
                top,base=(round(float(vals[k])) for k in fields)
                if not (-32768<base<=top<4000):
                    raise ValueError(f"unexpected elevations for {code!r}: {top}, {base}")
                key=tx,ty
                if key not in tiles:
                    tiles[key]=np.full((80,80,2),-32768,dtype="<i2")
                    marine[key]=np.zeros((80,80),dtype="uint8")
                is_sea=not japan[gy,gx] and top<=0
                tiles[key][iy,ix]=top,base
                marine[key][iy,ix]=int(is_sea)
                lon,lat=100+(gx+.5)/80,(gy+.5)/120
                include(coverage,lon,lat)
                if japan[gy,gx]:
                    include(land_bounds,lon,lat)
                count+=1
                sea_count+=int(is_sea)

def pack(keys, stride):
    parts=[]
    for tx,ty in sorted(keys):
        data=tiles[tx,ty][::stride,::stride]
        mask=marine[tx,ty][::stride,::stride]
        parts.extend((struct.pack("<BB",tx,ty), data.tobytes(),
                      np.packbits(mask.flatten(),bitorder="little").tobytes()))
    return base64.b64encode(gzip.compress(b"".join(parts),mtime=0)).decode()

def write_js(path, prefix, payload):
    path.write_text(prefix+json.dumps(payload,separators=(",",":"))+";\n")

groups=defaultdict(list)
for x,y in tiles:
    groups[f"{x//4}-{y//4}"].append((x,y))
detail=output.parent/"mesh"
detail.mkdir(exist_ok=True)
for group,keys in groups.items():
    write_js(detail/(group+".js"), f'globalThis.japanDetail["{group}"]=', pack(keys,1))
write_js(output,"globalThis.japanMeshBundle=",dict(bounds=land_bounds,coverage=coverage,
         count=count,sea=sea_count,groups=sorted(groups),coast=coast,tiles=pack(tiles,4)))

# Use the exact Kanto metric grid. Each triple is cell index, S0, E29; the
# viewer keeps the geological basement wherever the original contours exist.
regional=json.loads((output.parent/"model.js").read_text().partition("=")[2].strip().rstrip(";"))
samples=[]
w,h=regional["w"],regional["h"]
sw,ne=regional["sw"],regional["ne"]
ky=math.pi*6371.0088/180;kx=ky*math.cos(math.radians(35.8))
for j in range(h):
    gy=math.floor((35.8+(sw[1]+j*(ne[1]-sw[1])/(h-1))/ky)*120)
    for i in range(w):
        gx=math.floor((39.94+(sw[0]+i*(ne[0]-sw[0])/(w-1))/kx)*80)
        key=gx//80,gy//80
        if key in marine and marine[key][gy%80,gx%80]:
            top,base=tiles[key][gy%80,gx%80]
            samples.extend((j*w+i,int(top),int(base)))
write_js(output.parent/"kanto-sea.js","const kantoOffshore=",samples)
print(f"{count:,} cells, {sea_count:,} offshore; {len(groups)} detail groups, {len(samples)//3:,} Kanto offshore samples; bounds {coverage}")
