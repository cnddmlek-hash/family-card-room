"""빠른 부팅 스모크: 로컬 서버로 index.html 열어 콘솔 에러·스크린샷 확인"""
import os, sys, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.chdir(ROOT)
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

handler = functools.partial(Quiet, directory=os.getcwd())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

errors, failed = [], []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
    pg.on("response", lambda r: failed.append(f"{r.status} {r.url}") if r.status >= 400 else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html")
    pg.wait_for_timeout(700)
    print("title:", pg.title())
    print("modal:", pg.evaluate("document.querySelector('.modal-title')?.textContent"))
    pg.screenshot(path=os.path.join(OUT, 'smoke-onboarding.png'))
    print("overflow:", pg.evaluate("document.documentElement.scrollWidth - window.innerWidth"))
    print("errors:", errors[:10])
    print("failed:", failed[:10])
    b.close()
srv.shutdown()
