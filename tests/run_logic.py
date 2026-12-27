"""로직 테스트 러너: 로컬 http 서버로 tests/logic.html 을 열어 결과를 출력한다."""
import os, sys, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.chdir(ROOT)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

handler = functools.partial(Quiet, directory=os.getcwd())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"http://127.0.0.1:{port}/tests/logic.html")
    try:
        pg.wait_for_function("window.__done === true || (window.__errs && window.__errs.length > 0)", timeout=90000)
    except Exception as e:
        print("TIMEOUT/ERROR:", e)
    res = pg.evaluate("window.__testResult || null")
    errs = pg.evaluate("window.__errs || []")
    out = pg.inner_text("#out")
    b.close()
srv.shutdown()

print(out)
if errs:
    print("\nPAGE ERRORS:")
    for e in errs: print(" -", e)
if errors:
    print("\nCONSOLE ERRORS:")
    for e in errors: print(" -", e)
if not res:
    sys.exit(2)
sys.exit(0 if res["failed"] == 0 and not errors else 1)
