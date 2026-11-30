"""Reconstruct the Suzuki (2002) Fig. 11 contour surface without an outline.

Input coordinates in kanto-contours.txt refer to the digitized figure. Its
139° / 141° and 35° / 36° / 36.5° graticule fixes the transformation below.
The output uses the existing regional display grid, in units of 10 metres.
"""
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import binary_fill_holes
from scipy.spatial import cKDTree

tools = Path(__file__).resolve().parent
model_file = tools.parent / "docs" / "model.js"
model = json.loads(model_file.read_text().split("=", 1)[1].strip().rstrip(";"))
contours = []
for line in (tools / "kanto-contours.txt").read_text().splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    depth, *points = line.split()
    contours.append((int(depth), np.array([p.split(",") for p in points], dtype=float)))


def figure_xy(lon, lat):
    t = (lon - 139) / 2
    north, middle, south = 37, 361 - 4*t, 988 - 6*t
    y = np.where(lat >= 36, middle + (lat-36)*2*(north-middle), middle + (36-lat)*(south-middle))
    v = (y-north)/(south-north)
    left, right = 34-2*v, 1057+18*v
    return np.column_stack((left+t*(right-left), y))


def transect_estimates(points, direction):
    # Look along a transect in both directions. Only consecutive depth levels
    # on opposite sides bracket the sample. Equal contours on separate lobes
    # are insufficient evidence for the depth of the gap between them.
    transverse = [-direction[1], direction[0]]
    u, v = points[:,0]*direction[0]+points[:,1]*direction[1], points[:,0]*transverse[0]+points[:,1]*transverse[1]
    left, right = np.full(len(u), -np.inf), np.full(len(u), np.inf)
    lower, upper = np.full(len(u), -1), np.full(len(u), -1)
    for depth, path in contours:
        us, vs = path[:,0]*direction[0]+path[:,1]*direction[1], path[:,0]*transverse[0]+path[:,1]*transverse[1]
        for ua, ub, va, vb in zip(us[:-1], us[1:], vs[:-1], vs[1:]):
            ids = np.flatnonzero((v >= min(va, vb)) & (v < max(va, vb)))
            if not len(ids):
                continue
            hit = ua + (v[ids]-va)*(ub-ua)/(vb-va)
            l = (hit <= u[ids]) & (hit > left[ids])
            r = (hit >= u[ids]) & (hit < right[ids])
            left[ids[l]], lower[ids[l]] = hit[l], depth
            right[ids[r]], upper[ids[r]] = hit[r], depth
    ids = np.flatnonzero((lower > 0) & (upper > 0) & (np.abs(lower-upper) == 500))
    a, b = u[ids]-left[ids], right[ids]-u[ids]
    estimate = (b*lower[ids]+a*upper[ids])/(a+b)
    weight = 1/np.maximum(a*b, 1e-8)
    return ids, estimate, weight


def inside_ring(points, ring):
    x, y = points.T
    inside = np.zeros(len(x), dtype=bool)
    for (ax, ay), (bx, by) in zip(ring[:-1], ring[1:]):
        if ay != by:
            inside ^= ((ay > y) != (by > y)) & (x < ax+(y-ay)*(bx-ax)/(by-ay))
    return inside


w, h = model["w"], model["h"]
sw, ne = model["sw"], model["ne"]
ky = np.pi*6371.0088/180
kx = ky*np.cos(np.deg2rad(35.8))
x, y = np.meshgrid(np.linspace(sw[0], ne[0], w), np.linspace(sw[1], ne[1], h))
pixels = figure_xy(139.94+x.ravel()/kx, 35.8+y.ravel()/ky)
values = np.full(len(pixels), np.nan)
samples, heights = [], []
closed = []
for depth, path in contours:
    for a, b in zip(path[:-1], path[1:]):
        # Find display cells touched by each recorded polyline.
        count = max(1, int(np.ceil(np.linalg.norm(b-a)/2)))
        samples.extend(np.linspace(a, b, count, endpoint=False))
        heights.extend([depth]*count)
    samples.append(path[-1])
    heights.append(depth)
    if np.array_equal(path[0], path[-1]):
        area = abs(np.sum(path[:-1,0]*path[1:,1]-path[1:,0]*path[:-1,1]))/2
        closed.append((area, depth, path))

# In an enclosed extremum without an interior depth measurement, retain
# the innermost bounding contour's level. Do not invent a deeper minimum.
for _, depth, path in sorted(closed, key=lambda ring: -ring[0]):
    values[inside_ring(pixels, path)] = depth

weighted = np.zeros(len(pixels))
weights = np.zeros(len(pixels))
for angle in np.arange(8)*np.pi/8:
    ids, estimate, weight = transect_estimates(pixels, [np.cos(angle), np.sin(angle)])
    weighted[ids] += weight*estimate
    weights[ids] += weight
bracketed = weights > 0
values[bracketed] = weighted[bracketed]/weights[bracketed]

samples = np.array(samples)
heights = np.array(heights)
grid_tree = cKDTree(pixels)
_, touched = grid_tree.query(samples)
touched = np.unique(touched)
edge = touched[~np.isfinite(values[touched])]
_, closest = cKDTree(samples).query(pixels[edge])
values[edge] = heights[closest]
# Locate interior omissions, then test the digitized contours themselves at
# finer angles. Enclosure alone cannot supply an elevation.
valid = np.isfinite(values).reshape(h, w)
interior = np.flatnonzero(binary_fill_holes(valid) & ~valid)
weighted = np.zeros(len(interior))
weights = np.zeros(len(interior))
if len(interior):
    for angle in np.arange(256)*np.pi/256:
        ids, estimate, weight = transect_estimates(pixels[interior], [np.cos(angle), np.sin(angle)])
        weighted[ids] += weight*estimate
        weights[ids] += weight
    found = weights > 0
    values[interior[found]] = weighted[found]/weights[found]
supported = np.isfinite(values)
output = np.full(len(pixels), -1, dtype=int)
output[supported] = np.rint(values[supported]/10).astype(int)
model["depth"] = output.tolist()
model_file.write_text("const kantoModel = " + json.dumps(model, ensure_ascii=False, separators=(",", ":")) + ";\n")
print(f"{supported.sum()} contour-supported nodes of {len(pixels)}; {len(contours)} digitized depth contours")
