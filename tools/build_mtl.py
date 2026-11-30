"""Rebuild the displayed MTL traces from the 2026-05-10 GSJ V2 shapes and
Oshika museum's public MTL map KML. Requires pyshp and Shapely.

Usage: python tools/build_mtl.py seamlessV2.zip museum-map.kml docs/mtl-traces.js
The map notes link to each source. The TSV pins reviewed spans to this release.
GSJ lines lack individual fault names. For a solid span we required local
directional agreement with the museum route (within 0.65 km), GSJ code 2,
and a diagnostic rock contact: Cretaceous high-P/T rocks opposite low-P/T
rocks, mylonitic/plutonic rocks, or appropriate Cretaceous sedimentary units.
Crossings or ambiguous alternatives did not establish a solid span. The regional route is kept distinct
from sources which positively identify an inferred or concealed section.
"""
import csv
import io
import json
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import shapefile
from shapely.geometry import LineString
from shapely.ops import substring


def metric_line(coords):
    # Regional measuring plane used to reference the selected spans by distance.
    return LineString([((lon - 135) * 92, (lat - 35) * 111.2) for lon, lat in coords])


def museum_routes(path):
    paths = {}
    for place in ET.parse(path).findall('.//{*}Placemark'):
        name = place.findtext('{*}name', '')
        if name[:3] not in {'t01', 't02', 't03', 't04', 't05', 't06'}:
            continue  # The separate active-fault series is not the material boundary.
        points = place.findtext('.//{*}LineString/{*}coordinates')
        paths[name[:3]] = [tuple(map(float, part.split(',')[:2])) for part in points.split()]
    if {k: len(v) for k, v in paths.items()} != dict(t01=387, t02=17, t03=26, t04=6, t05=63, t06=15):
        raise ValueError('Museum geometry changed: recheck span and branch endpoints')
    main = paths['t01']
    fraction = (131.90-main[1][0])/(main[2][0]-main[1][0])
    start = (131.90, main[1][1]+fraction*(main[2][1]-main[1][1]))
    # Stop before the Suwa offset. Use the local published paper east of Hiki.
    routes = {'t01-west': [start]+main[2:385], 't01-okaya': main[385:], 't05': paths['t05'][:46],
              't04': paths['t04'], 't02': paths['t02'], 't03': paths['t03'][:11]+paths['t03'][23:]}
    # The KML visits several junctions twice. Keep each hypothesis branch once.
    east = paths['t06']
    routes.update({'t06-oarai': east[:6], 't06-kujukuri': east[9:12], 't06-kashima': east[12:]})
    return {key: metric_line(points) for key, points in routes.items()}


def main(archive, museum, output):
    routes = museum_routes(museum)
    with zipfile.ZipFile(archive) as source:
        files = ['seamlessV2_line.' + ext for ext in ('shp', 'shx', 'dbf')]
        if [source.getinfo(name).CRC for name in (files[0], files[2])] != [0xaf72def0, 0x9c0ef0b1]:
            raise ValueError('GSJ release differs: do not reuse record numbers')
        shapes = shapefile.Reader(**{name[-3:]: io.BytesIO(source.read(name)) for name in files}, encoding='utf-8')
    results = []
    spans = Path(__file__).with_name('mtl-source-spans.tsv')
    for row in csv.DictReader(spans.open(encoding='utf-8'), delimiter='\t'):
        kind, key = row['kind'], row['source']
        if key.startswith('gsj:'):
            _, record, code = key.split(':')
            feature = shapes.shapeRecord(int(record))
            if feature.record.Major_Code != code or feature.record.MERGE_SRC != 'V2_Original_shp_line':
                raise ValueError(f'GSJ source mismatch at {key}')
            if (kind == 'mapped') != (code == '2'):
                raise ValueError(f'Fault confidence mismatch at {key}')
            part = int(row['part'])
            starts = list(feature.shape.parts) + [len(feature.shape.points)]
            line = metric_line(feature.shape.points[starts[part]:starts[part+1]])
            tolerance = .07
        else:
            if kind == 'mapped':
                raise ValueError('A generalized museum route alone cannot establish a solid trace')
            line = routes[key]
            tolerance = 1 if kind == 'hypothesis' else .5 if key == 't04' else .45
        segment = substring(line, float(row['start_km']), float(row['end_km'])).simplify(tolerance)
        coords = [[round(x/92+135, 5), round(y/111.2+35, 5)] for x,y in segment.coords]
        results.append(dict(kind=kind, source=key, offset=round(float(row['phase_km']), 3), coords=coords))
    header = ('// Geographic traces in longitude/latitude. See the geological sources below the map.\n'
              '// gsj:<zero-based original SHP record>:<Major_Code>. Offsets in km maintain the dash phase.\n')
    rows = ',\n'.join('  '+json.dumps(r, separators=(',', ':')) for r in results)
    Path(output).write_text(header+'const mtlTraces = [\n'+rows+'\n];\n', encoding='utf-8')


if __name__ == '__main__':
    main(*sys.argv[1:])
