"""Extract selected peaks from GSI's 2026-03-31 1003zan GeoJSON ZIP."""
import json
import sys
from pathlib import Path
from zipfile import ZipFile

# GSI index, short map label, overview (0) or regional detail (1).
selection = [
    ("368", "富士山", 0), ("34-1", "大雪山・旭岳", 0), ("177", "鳥海山", 0),
    ("793", "大山", 0), ("927-1", "阿蘇山", 0), ("644", "白山", 0),
    ("17", "利尻山", 1), ("100", "羊蹄山", 1), ("166", "岩木山", 1),
    ("163", "岩手山", 1), ("204-1", "蔵王山", 1), ("212", "磐梯山", 1),
    ("275", "燧ヶ岳", 1), ("249", "那須岳", 1), ("256", "日光白根山", 1),
    ("255", "男体山", 1), ("247", "筑波山", 1), ("261-1", "赤城山", 1),
    ("293-3", "谷川岳", 1), ("311", "浅間山", 1), ("555", "北岳", 1),
    ("507", "奥穂高岳", 1), ("501", "槍ヶ岳", 1), ("517", "御嶽山", 1),
    ("888", "石鎚山", 1), ("977", "開聞岳", 1), ("985", "宮之浦岳", 1),
    ("1001", "於茂登岳", 1),
]
with ZipFile(sys.argv[1]) as archive:
    source = json.loads(archive.read("1003zan20260331.geojson").decode("utf-8-sig"))
features = {row["properties"]["索引番号"]: row for row in source["features"]}
peaks = []
for index, name, tier in selection:
    row = features[index]
    lon, lat = row["geometry"]["coordinates"]
    peaks.append([name, round(lon, 6), round(lat, 6), row["properties"]["標高値(m)"], tier])
output = Path(__file__).resolve().parents[1] / "docs" / "summits.js"
rows = ",\n".join("  " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in peaks)
output.write_text("// Selected summit locations and elevations from GSI, 2026-03-31.\nconst atlasSummits = [\n" + rows + "\n];\n", encoding="utf-8")
