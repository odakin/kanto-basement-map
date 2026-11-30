"""Clip Natural Earth's ne_10m_coastline GeoJSON to land rings for the Kanto renderer."""
import json
import math
import sys
from pathlib import Path

docs = Path(__file__).resolve().parents[1] / "docs"
model = json.loads((docs / "model.js").read_text().partition("=")[2].strip().rstrip(";"))
sw, ne = model["sw"], model["ne"]
ky = math.pi * 6371.0088 / 180
kx = ky * math.cos(math.radians(35.8))


def clip(points, axis, bound, sign):
    result = []
    for a, b in zip(points[-1:] + points[:-1], points):
        inside_a = (a[axis] - bound) * sign >= 0
        inside_b = (b[axis] - bound) * sign >= 0
        if inside_a != inside_b:
            t = (bound - a[axis]) / (b[axis] - a[axis])
            result.append([a[k] + t * (b[k] - a[k]) for k in (0, 1)])
        if inside_b:
            result.append(b)
    return result


rings = []
for feature in json.loads(Path(sys.argv[1]).read_text())["features"]:
    west, south, east, north = feature["bbox"]
    if (east-139.94)*kx < sw[0] or (west-139.94)*kx > ne[0] or (north-35.8)*ky < sw[1] or (south-35.8)*ky > ne[1]:
        continue
    coords = feature["geometry"]["coordinates"]
    if coords[0] != coords[-1]:
        # An open coastline from the Asian mainland has an overlapping bounding
        # box, but does not enter the Kanto frame.
        if any(sw[0] <= (x-139.94)*kx <= ne[0] and sw[1] <= (y-35.8)*ky <= ne[1] for x,y in coords):
            raise ValueError("Open coast crosses map. Supply a land polygon for that coast.")
        continue
    points = [[(lon-139.94)*kx, (lat-35.8)*ky] for lon,lat in coords[:-1]]
    for axis in (0, 1):
        points = clip(clip(points, axis, sw[axis], 1), axis, ne[axis], -1)
    if len(points) >= 3:
        rings.append([[round(x, 3), round(y, 3)] for x,y in points])

(docs / "kanto-land-rings.js").write_text("// Land polygons from the same Natural Earth coastline as the regional map.\n"
    + "const kantoLandRings=" + json.dumps(rings, separators=(",", ":")) + ";\n")
