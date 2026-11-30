"""Rebuild the Itoigawa–Shizuoka geological boundary from figure readings
and the pinned GSJ V2 line archive. Requires pyshp and Shapely.

Usage: python tools/build_istl.py seamlessV2.zip docs/istl-traces.js
The JSON records figure calibrations, independent source paths and selected
spans. Distances refer to the local measuring plane defined below.
"""
import io
import json
import sys
import zipfile
from pathlib import Path

import shapefile
from shapely.geometry import LineString
from shapely.ops import substring


def metric(points):
    return LineString([((lon - 138) * 91.2, (lat - 35) * 111.2) for lon, lat in points])


def register(path, sources):
    origin, dx, dy = sources[path["source"]]["pixelToLonLat"]
    return metric([(origin[0] + x*dx[0] + y*dy[0], origin[1] + x*dx[1] + y*dy[1])
                   for x, y in path["pixels"]])


def main(archive, output):
    references = json.loads(Path(__file__).with_name("istl-source-spans.json").read_text())
    paths = references["paths"]
    guides = [register(p, references["sources"]) for p in paths]
    with zipfile.ZipFile(archive) as bundle:
        stem = "seamlessV2_line."
        if [bundle.getinfo(stem+x).CRC for x in ("shp", "dbf")] != [0xaf72def0, 0x9c0ef0b1]:
            raise ValueError("GSJ edition changed; verify selected record numbers")
        layers = shapefile.Reader(**{ext: io.BytesIO(bundle.read(stem+ext))
                                     for ext in ("shp", "shx", "dbf")}, encoding="utf-8")
    results = []
    for span in references["spans"]:
        path = paths[span["ref"]]
        source = path["source"]
        kind = path["kind"]
        line = guides[span["ref"]]
        offset = span.get("start", 0)
        if "record" in span:
            feature = layers.shapeRecord(span["record"])
            if feature.record.Major_Code != "2" or feature.record.MERGE_SRC != "V2_Original_shp_line":
                raise ValueError("ISTL solid span must use the confirmed fault from the original layer")
            parts = list(feature.shape.parts) + [len(feature.shape.points)]
            part = span["part"]
            line = metric(feature.shape.points[parts[part]:parts[part+1]])
            line = substring(line, span["gsjStart"], span["gsjEnd"]).simplify(.04)
            source += " / GSJ-V2:" + str(span["record"])
            kind = "mapped"
        elif "start" in span:
            line = substring(line, span["start"], span["end"])
            kind = "generalized" if path["kind"] == "detailed" else path["kind"]
        assert kind in ("mapped", "inferred", "generalized")
        coords = [[round(x/91.2+138, 5), round(y/111.2+35, 5)] for x, y in line.coords]
        results.append(dict(kind=kind, source=source, offset=round(offset, 3), coords=coords))
    rows = ",\n".join("  " + json.dumps(record, separators=(",", ":")) for record in results)
    Path(output).write_text("// ISTL geographic traces. See the map sources and tools/build_istl.py.\n"
                            + "const istlTraces = [\n" + rows + "\n];\n", encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:])
