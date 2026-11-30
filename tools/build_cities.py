"""Build city labels from localgovjp-utf8.csv and prefjp-utf8.csv (Code for FUKUI, CC0)."""
import csv
import json
import sys
from collections import Counter
from pathlib import Path


def read_csv(filename):
    with open(filename, encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


municipalities = [r for r in read_csv(sys.argv[1]) if r["city"].endswith("市")]
prefectures = read_csv(sys.argv[2])
seats = {(r["pref"], r["capital"]) for r in prefectures}
duplicates = Counter(r["city"] for r in municipalities)
anchors = set("札幌 釧路 仙台 東京 新潟 金沢 名古屋 大阪 広島 高松 福岡 鹿児島 那覇 石垣".split())
regional = set("稚内 北見 旭川 函館 帯広 八戸 郡山 いわき 会津若松 上越 松本 諏訪 糸魚川 浜松 豊橋 姫路 倉敷 米子 下関 北九州 佐世保 延岡 奄美 宮古島".split())
cities = []
for r in municipalities:
    name = r["city"][:-1]
    tier = 0 if name in anchors else 1 if (r["pref"], r["city"]) in seats or name in regional else 2
    if duplicates[r["city"]] > 1:
        name += "（" + r["pref"] + "）"
    cities.append([name, round(float(r["lng"]), 5), round(float(r["lat"]), 5), tier, r["pref"]])
tokyo = next(r for r in prefectures if r["pref"] == "東京都")
cities.append(["東京", float(tokyo["lng"]), float(tokyo["lat"]), 0, "東京都"])
if len({r[0] for r in cities}) != len(cities):
    raise ValueError("City names must uniquely identify destinations")
output = Path(__file__).resolve().parents[1] / "docs" / "japan-cities.js"
rows = ",\n".join("  " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in cities)
output.write_text("// Code for FUKUI localgovjp, CC0. City hall coordinates plus the Tokyo Metropolitan Government.\n"
                  + "const japanCities = [\n" + rows + "\n];\n")
print(f"{len(municipalities)} cities plus Tokyo")
