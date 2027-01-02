"""外部サービスを模擬データに置き換えた動作テスト。リポジトリ直下で実行する。"""
import functools, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
THREE = (ROOT / "node_modules/three/build/three.min.js").read_text()
CORS = {"access-control-allow-origin": "*"}
CO = [[135.87, 35.0], [135.87, 35.02], [135.8693, 35.0225], [135.866, 35.03], [135.86, 35.06]]
STEPS = [
    {"distance": 1100, "duration": 90, "name": "", "maneuver": {"type": "depart", "location": CO[0]}},
    {"distance": 1100, "duration": 45, "name": "", "intersections": [{"location": [135.87, 35.01], "bearings": [0, 90, 180, 270], "entry": [True, True, False, False], "in": 2, "out": 0}],
     "maneuver": {"type": "turn", "modifier": "right", "location": [135.87, 35.01]}},
    {"distance": 500, "duration": 22, "name": "", "destinations": "E1: 大阪, 京都",
     "intersections": [{"lanes": [{"valid": True, "indications": ["left"]}, {"valid": False, "indications": ["straight"]}]}],
     "maneuver": {"type": "fork", "modifier": "slight left", "location": CO[1]}},
    {"distance": 900, "duration": 40, "name": "", "maneuver": {"type": "merge", "modifier": "slight right", "location": CO[2]}},
    {"distance": 3000, "duration": 120, "name": "", "maneuver": {"type": "off ramp", "modifier": "slight left", "location": CO[3]}},
    {"distance": 0, "duration": 0, "name": "", "maneuver": {"type": "arrive", "modifier": "left", "location": CO[4]}},
]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def fake(route):
    u = route.request.url
    if "three.min" in u: return route.fulfill(body=THREE, content_type="text/javascript")
    if "nominatim" in u: return route.fulfill(json=[{"display_name": "目的地, 試験市", "lat": "35.06", "lon": "135.86"}], headers=CORS)
    if "gsi.go.jp" in u: return route.fulfill(json=[], headers=CORS)
    if "overpass" in u: return route.fulfill(json={"elements": [{"type": "node", "lat": 35.0101, "lon": 135.87, "tags": {"name": "試験町", "highway": "traffic_signals"}}] + ([{"type": "way", "center": {"lat": 35.0098, "lon": 135.8698}, "tags": {"name": "見本店", "shop": "convenience"}}] if "convenience" in (route.request.post_data or "") else [])}, headers=CORS)
    if "osrm" in u: return route.fulfill(json={"code": "Ok", "routes": [{"distance": 6900, "duration": 270, "geometry": {"coordinates": CO}, "legs": [{"steps": STEPS}]}]}, headers=CORS)
    if "127.0.0.1" in u: return route.continue_()
    route.abort()


srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    c = b.new_context(viewport={"width": 390, "height": 844}, permissions=["geolocation"],
                      geolocation={"latitude": 35.0, "longitude": 135.87, "accuracy": 5})
    g = c.new_page(); errs = []
    g.route("**/*", fake); g.on("pageerror", lambda e: errs.append(str(e)))
    g.add_init_script("window.sp=[];speechSynthesis.speak=u=>sp.push(u.text)")
    g.goto(f"http://127.0.0.1:{srv.server_port}/index.html", wait_until="domcontentloaded")
    msg = lambda: g.inner_text("#msg")
    g.fill("#q", "目的地"); g.click("#sf button"); g.click("#hits button")
    g.wait_for_function("document.querySelector('#msg').textContent.includes('6.9km')")
    man = g.evaluate("JSON.parse(localStorage.getItem('ghost-man'))")
    g.wait_for_function("JSON.parse(localStorage.getItem('ghost-man'))[0].at === '試験町'")
    assert len(man) == 3 and man[0]["right"], man
    assert len(man[0]["cr"]["r"]) == 2 and man[0]["cr"]["r"][1][1] == 0, man[0]
    man = man[1:]
    assert man[0]["to"] == "大阪・京都方面" and man[0]["lanes"] == [1, 0] and man[1]["exit"], man
    tf = lambda: g.evaluate("document.querySelector('#scr').style.transform")
    g.click("#md"); g.click("#proj"); assert tf() == "", tf()
    g.click("#stage"); g.click("#exit"); assert g.is_disabled("#fy")
    g.click("#mn"); g.click("#proj"); assert tf() == "scale(1, -1)", tf()
    g.click("#stage"); g.click("#exit")
    for k in ["kei", "suv", "van", "mini", "sedan"]:
        g.click(f"#types [data-k={k}]"); g.wait_for_timeout(300)
        assert g.get_attribute(f"#types [data-k={k}]", "aria-pressed") == "true"
    lm = "JSON.parse(localStorage.getItem('ghost-man'))[0].lm"
    assert g.evaluate(lm)["n"] == "見本店", g.evaluate(lm)
    g.click("#lm"); assert g.inner_text("#lm") == "目印：オフ"   # オフのまま検索すると調べず、オンにした時に取る
    g.fill("#q", "目的地"); g.click("#sf button"); g.click("#hits button"); g.wait_for_function("JSON.parse(localStorage.getItem('ghost-man'))[0].at === '試験町'")
    assert g.evaluate(lm) is None
    g.click("#lm"); g.wait_for_function(lm + "?.n === '見本店'")
    g.click("#cnt"); assert g.get_attribute("#cnt", "aria-pressed") == "true"
    g.click("#dc"); g.wait_for_timeout(600); g.click("#pv"); g.click("#nx"); g.wait_for_timeout(1000)
    g.click("#go"); g.wait_for_timeout(300)
    w, h = g.evaluate("[document.querySelector('#cv').clientWidth, document.querySelector('#cv').clientHeight]")
    assert w > h, (w, h)
    g.click("#stage"); g.click("#exit")
    for i in range(6):
        c.set_geolocation({"latitude": 35.0160 + i * .00018, "longitude": 135.87002, "accuracy": 8}); g.wait_for_timeout(700)
    assert "先導中" in msg(), msg()
    assert any("分岐" in t and "左側" in t for t in g.evaluate("sp")), g.evaluate("sp")
    for i in range(4):
        c.set_geolocation({"latitude": 35.016 + i * .0001, "longitude": 135.90, "accuracy": 8}); g.wait_for_timeout(500)
    print("経路外:", msg())
    assert "経路" in msg(), msg()
    g.click("#proj"); g.screenshot(path=str(ROOT / "tests/projection.png"))
    assert not errs, errs
    b.close()
srv.shutdown(); print("OK")
