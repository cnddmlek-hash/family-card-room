# -*- coding: utf-8 -*-
"""고스톱 뒤집은(두 번째) 패로 먹은 턴 뒤 2.2초 멈춤 — 뒤집은 패 미리보기가 그동안 그대로 보이는지."""
import os, sys, threading, functools, http.server, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.chdir(ROOT)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

handler = functools.partial(Quiet, directory=os.getcwd())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{port}/index.html"

results = []
errors = []
T0 = time.time()
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.1f}s]", name, '' if cond else ('— ' + str(detail)), flush=True)

INJECT = """() => {
  const s = window.__fcr.S.session; const st = s.state;
  const pid = st.ids[0];
  const d = st.deck[st.deck.length - 1];
  st.lastAction = { pid, handCard: null, drawCard: d, drawTook: [d], handTook: [], events: ['🃏 뒤집은 패로 1장 먹음'], bonusDraw: [] };
  st.turnIdx = (st.turnIdx + 1) % st.ids.length;
  st.phase = 'play';
  window.__fcr.localSync();
  return {
    d, viewerId: s.viewerId, curtain: window.__fcr.S.curtain,
    hasDrawCard: !!(s.view && s.view.lastAction && s.view.lastAction.drawCard === d),
    logStrip: (document.querySelector('.gs-lastact') || {}).textContent || '',
  };
}"""

STATE = """() => {
  const s = window.__fcr.S.session;
  return { viewerId: s.viewerId, botThinking: s.botThinking || null, curtain: window.__fcr.S.curtain,
    hasDrawCard: !!(s.view && s.view.lastAction && s.view.lastAction.drawCard),
    logStrip: (document.querySelector('.gs-lastact') || {}).textContent || '',
    inPause: !!s.pauseTimer };
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.goto(BASE)
    pg.wait_for_timeout(500)
    pg.locator('[data-af="skip"]').click(); pg.wait_for_timeout(400)
    pg.locator('[data-lobby="bot-add"]').click(); pg.wait_for_timeout(150)
    pg.locator('[data-lobby="bot-add"]').click(); pg.wait_for_timeout(150)
    pg.locator('[data-game="gostop"]').click(); pg.wait_for_timeout(250)
    pg.locator('[data-gsm="start"]').click(); pg.wait_for_timeout(400)
    if pg.locator('.curtain').count(): pg.locator('.curtain').click(); pg.wait_for_timeout(200)

    inj = pg.evaluate(INJECT)
    check("뒤집은 패로 먹은 턴 직후: 전체 판(뒤집은 패 미리보기) 표시 + 가림막 없음", inj['viewerId'] is None and inj['hasDrawCard'] and not inj['curtain'] and '뒤집은 패' in inj['logStrip'], inj)

    pg.wait_for_timeout(1500)  # 예전 1.25초라면 이미 다음 차례로 넘어갔을 시점
    st = pg.evaluate(STATE)
    check("1.5초 시점에도 멈춤 유지 + 뒤집은 패 미리보기 그대로", st['inPause'] and st['hasDrawCard'] and '뒤집은 패' in st['logStrip'] and not st['curtain'] and st['viewerId'] is None, st)

    pg.wait_for_timeout(1000)  # 총 2.5초 — 2.2초 뒤 재개됐어야 함
    st = pg.evaluate(STATE)
    resumed = (st['viewerId'] is not None) or bool(st['botThinking']) or st['curtain']
    check("2.5초 시점: 2.2초 멈춤 뒤 다음 차례로 재개", resumed, st)

    ctx_err = errors[:8]
    check("콘솔 에러 0개", len(errors) == 0, ctx_err)
    b.close()
srv.shutdown()

print('\n콘솔/네트워크 에러:', errors[:12] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f"고스톱 멈춤 E2E 결과: {ok}/{len(results)} 통과")
sys.exit(0 if ok == len(results) else 1)
