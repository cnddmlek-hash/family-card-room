import json, http.server, threading, functools, os, sys
import qrcode
from qrcode.constants import ERROR_CORRECT_M
from playwright.sync_api import sync_playwright

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
texts = [
  "https://cnddmlek-hash.github.io/family-card-room/?room=ABC234",
  "https://cnddmlek-hash.github.io/family-card-room/",
  "HELLO",
  "https://cnddmlek-hash.github.io/family-card-room/?room=ZZZZ99",
  "A"*60, "B"*100, "C"*140, "D"*200,
  "한국어 텍스트 테스트 https://example.com/?room=가나다",
]
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.getcwd())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://127.0.0.1:8765/tests/blank.html")
    out = pg.evaluate("""async (texts) => {
        const m = await import('/src/qr.js');
        return texts.map(t => { const r = m.qrMatrix(t); return {v:r.version, mask:r.mask, n:r.mat.length, rows: r.mat.map(row=>row.map(x=>x?1:0).join(''))}; });
    }""", texts)
    b.close()
srv.shutdown()

ok = True
for t, r in zip(texts, out):
    q = qrcode.QRCode(version=r['v'], error_correction=ERROR_CORRECT_M, mask_pattern=r['mask'], border=0)
    q.add_data(qrcode.util.QRData(t.encode('utf-8'), mode=qrcode.util.MODE_8BIT_BYTE, check_data=False), optimize=0)
    try:
        q.make(fit=False)
    except Exception as e:
        print("python err", e); ok = False; continue
    pyrows = [''.join('1' if x else '0' for x in row) for row in q.modules]
    same = pyrows == r['rows']
    print(f"len={len(t.encode('utf-8')):3d} v={r['v']} mask={r['mask']} n={r['n']} match={same}")
    if not same:
        ok = False
        for i, (a, b2) in enumerate(zip(pyrows, r['rows'])):
            if a != b2:
                print("first diff row", i); print("py:", a); print("js:", b2); break
print("ALL OK" if ok else "MISMATCH")
sys.exit(0 if ok else 1)
