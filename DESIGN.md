# 地下地図のデータと表示設計

[関東平野の基盤3D地図](https://odakin.github.io/kanto-basement-map/)は、関東平野の堆積盆地ができる前の基盤の上面を復元し、現在の地表・海底と重ねて表示する。[地図の読み方とデータの出典](docs/index.html#sources)に、地図の読み方と原資料を記載している。

## 関東の地質基盤と全国の地震基盤

- 関東の地質基盤は、防災科研『関東平野の地下地質構造』図11の[数値化した等深線](tools/kanto-contours.txt)から[補間](tools/build_kanto_geology.py)する。復元できた三角形の外縁を破線で示す。[上尾・久喜付近](https://odakin.github.io/kanto-basement-map/?lon=139.58701&lat=35.98782&span=31.074&view=free&yaw=106.25&pitch=90)は、原図の海面下3,000〜3,500 mの帯を確認できる視点。
- 全国にはJ-SHIS V4の地震基盤（E29）を使う。関東図でも地質基盤の復元範囲外をこの面で補い、共通の深さの色順で淡色と斜線を足す。境界では二つのモデルの同じ格子辺における標高差を灰色の側面で示す。[宇都宮の南の境界](https://odakin.github.io/kanto-basement-map/?lon=139.86756&lat=36.495&span=30&view=top&face=bottom&curtain=0)と「同じ視点で J-SHIS の基盤を比較」で二つのモデルを見比べられる。[全国メッシュの生成](tools/build_national.py) · [関東の補完メッシュの生成](tools/build_kanto_seismic_base.cjs) · [復元範囲の描画](docs/coverage.js)
- 陸の地表は国土地理院の標高を使い、欠測と海底にはJ-SHISのS0を使う。陸と海の色の境界は[海岸線ポリゴン](tools/build_kanto_shore.py)に合わせる。[東京湾の近景](https://odakin.github.io/kanto-basement-map/?lon=139.91&lat=35.49&span=80&view=free&yaw=18&pitch=36)では、湾内の海底を水深で色分けし、海岸線から真下の基盤までの位置を青緑のカーテンで示す。
- 都市・山頂・坑井の赤い点線は地点と真下の基盤を結ぶ。地形の手前側に隠れる区間を描画時に判定する。斜め視点で鉛直倍率を変えると高さの異なる点の見かけの間隔が変わる。平面位置は「真上」で比較できる。[地点の深さガイド](docs/depth-guides.js) · [都市データの生成](tools/build_cities.py) · [山頂データの生成](tools/build_summits.py)

## 構造線

中央構造線は赤、糸魚川―静岡構造線は青。地質図に明示された区間を実線、推定・伏在区間を破線、概略経路を一点鎖線で示す。カーテンはそれぞれ単色で、地図上の線から基盤への鉛直投影を示す。対応する地表・海底と基盤の値がある場所をつなぐ。[中央構造線の原図区間](tools/mtl-source-spans.tsv) · [糸魚川―静岡構造線の原図区間](tools/istl-source-spans.json) · [カーテンの描画](docs/trace-curtains.js)

## 初期視点と鉛直倍率

関東は東京湾越しに熊谷側の谷を望む構図で、鉛直5倍、ドラッグで回転、中央構造線をオフ。全国と二つの構造線の全体図は鉛直10倍、ドラッグで移動、両構造線とカーテンをオンにする。初期視点ボタンは表示面や重ね合わせも含めて設定を復元する。[関東](https://odakin.github.io/kanto-basement-map/) · [全国](https://odakin.github.io/kanto-basement-map/?area=japan) · [中央構造線](https://odakin.github.io/kanto-basement-map/?area=japan&place=mtl) · [糸魚川―静岡構造線](https://odakin.github.io/kanto-basement-map/?area=japan&place=istl)

鉛直倍率を変えるときは、変更前の画面で見えている面の標高を拾い、その点と投影上の視点との距離を保つ。横方向の縮尺と向きは維持する。地形を変形する倍率を視点の高さにも掛けると、低い角度で地図が画面外へずれる。[東京湾の俯角19°](https://odakin.github.io/kanto-basement-map/?lon=139.89348&lat=35.62848&span=84&alt=10.04&view=free&yaw=9&pitch=19&z=1)から鉛直1→5→10→20→1倍を試せる。[カメラと表示設定](docs/map.js)

## 検証と配信

GitHub Pages は `main` の `docs/` を配信する。通常のブラウザーで `docs/index.html` を直接開いて確認できる。PlaywrightとChromiumを用意した環境では、`node tools/test_default_views.cjs [URL]` でPC幅とスマホ幅の表示を検証する。URLを省略すると手元のHTMLを開く。テストは初期設定の復元、全国図への切り替えと戻る操作、カーテンの表示、倍率の往復を確認する。[ブラウザーテスト](tools/test_default_views.cjs)

描画の個別検査は `node --test tools/test_coverage.cjs tools/test_depth_guides.cjs tools/test_trace_curtains.cjs` で実行できる。
