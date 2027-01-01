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
    {"distance": 2200, "duration": 90, "name": "", "maneuver": {"type": "depart", "location": CO[0]}},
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
    assert len(man) == 2 and man[0]["to"] == "大阪・京都方面" and man[0]["lanes"] == [1, 0] and man[1]["exit"], man
    g.click("#pv"); g.click("#nx"); g.wait_for_timeout(1000)
    g.click("#go")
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
