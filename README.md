# 先導ゴースト

少し先を走る3Dの車について行く、スマホ用の簡易HUDナビの試作です。

**試作品です。実際の道では検証していません。** 走行中は同乗者が確認し、標識と実際の道路状況を優先してください。

## 使い方
1. 目的地を入れて「探す」を押し、候補を選ぶ
2. 「この経路をデモで見る」で確かめる
3. 夜にガラスへ映すか、昼に直接見るかを「使い方」で選ぶ
4. 「GPSで先導開始」を押す。横向きの全画面になる

iPhoneのSafariはページからの全画面表示に対応していません。URLの欄を消すには、共有メニューの「ホーム画面に追加」で追加したアイコンから開いてください。

位置情報を使うため、HTTPSのページとして開いてください。

## 送信される情報
検索した言葉は国土地理院とNominatimに、現在地と目的地はOSRMの公開サーバーに、曲がり角の位置は交差点名を調べるためOverpass APIに送られます。経路と設定は端末内に保存します。

地図データ © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)

## テスト
```
pip install playwright && playwright install chromium
npm install --no-save three@0.147.0
python3 tests/smoke.py
node tests/ramps.mjs
```
