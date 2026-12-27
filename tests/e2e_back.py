# -*- coding: utf-8 -*-
"""폰 뒤로가기 버튼(popstate) E2E — 모달 닫기 · 게임→로비 · 로비 두 번 누르기."""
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
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.0f}s]", name, '' if cond else ('— ' + str(detail)), flush=True)

STATE_JS = """() => ({
  screen: window.__fcr.S.screen,
  hasSession: !!window.__fcr.S.session,
  modals: document.querySelectorAll('.modal-backdrop').length,
  guard: !!(history.state && history.state.fcrGuard),
  lobby: !!document.querySelector('.lobby'),
  game: !!document.querySelector('#game-root'),
  url: location.href,
})"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, locale='ko-KR')
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

    pg.goto(BASE)
    pg.wait_for_timeout(500)
    # 첫 실행 온보딩(건너뛰기)
    pg.locator('[data-af="skip"]').click()
    pg.wait_for_timeout(400)
    st = pg.evaluate(STATE_JS)
    check("부팅: 로비 + 가드 히스토리 1개", st['screen'] == 'lobby' and st['guard'] and st['modals'] == 0, st)
    base_len = pg.evaluate("history.length")

    # ---------- 1. 모달 열림 → 뒤로가기: 그 모달만 닫힘 ----------
    pg.locator('.btn-wallet').click()
    pg.wait_for_timeout(300)
    check("지갑 모달 열림", pg.evaluate("document.querySelectorAll('.modal-backdrop').length") == 1)
    pg.go_back()
    pg.wait_for_timeout(350)
    st = pg.evaluate(STATE_JS)
    check("뒤로가기 1: 모달만 닫히고 로비 유지 + 가드 복구", st['modals'] == 0 and st['screen'] == 'lobby' and st['guard'], st)

    # ---------- 2. 게임 중 모달(규칙) → 뒤로가기: 모달만 닫히고 게임 유지 ----------
    pg.locator('[data-lobby="bot-add"]').click(); pg.wait_for_timeout(200)
    pg.locator('[data-lobby="bot-add"]').click(); pg.wait_for_timeout(200)
    seats_before = pg.evaluate("window.__fcr.S.local.seats.length")
    pg.locator('[data-game="memory"]').click(); pg.wait_for_timeout(250)
    pg.locator('[data-gsm="start"]').click(); pg.wait_for_timeout(400)
    st = pg.evaluate(STATE_JS)
    check("게임 시작: 게임 화면 + 모달 없음", st['screen'] == 'game' and st['modals'] == 0, st)
    # 가림막(준비됐어요) 걷기
    if pg.locator('.curtain').count():
        pg.locator('.curtain').click(); pg.wait_for_timeout(350)
    # 규칙 모달 열기
    pg.locator('#game-root [data-g="rules"], [data-g="rules"]').first.click()
    pg.wait_for_timeout(300)
    check("게임 중 규칙 모달 열림", pg.evaluate("document.querySelectorAll('.modal-backdrop').length") == 1)
    pg.go_back()
    pg.wait_for_timeout(350)
    st = pg.evaluate(STATE_JS)
    check("뒤로가기 2: 규칙 모달만 닫히고 게임 화면 유지", st['modals'] == 0 and st['screen'] == 'game' and st['hasSession'] and st['guard'], st)

    # ---------- 3. 게임 중 → 뒤로가기: 로비로 복귀 ----------
    pg.go_back()
    pg.wait_for_timeout(400)
    st = pg.evaluate(STATE_JS)
    check("뒤로가기 3: 게임 → 로비(로비 렌더 + 세션 종료 + 가드 복구)",
          st['screen'] == 'lobby' and not st['hasSession'] and st['lobby'] and not st['game'] and st['modals'] == 0 and st['guard'], st)
    check("로비 복귀 후 자리 유지", pg.evaluate("window.__fcr.S.local.seats.length") >= seats_before and pg.evaluate("window.__fcr.S.local.seats.length") > 0,
          (seats_before, pg.evaluate("window.__fcr.S.local.seats.length")))

    # ---------- 4. 로비에서 뒤로가기: 토스트 + 앱 유지 ----------
    pg.go_back()
    pg.wait_for_timeout(250)
    toast_txt = pg.evaluate("[...document.querySelectorAll('#toast-root .toast')].map(e => e.textContent).join('|')")
    st = pg.evaluate(STATE_JS)
    check("뒤로가기 4(로비 1차): 토스트 표시", '한 번 더 누르면 놀이방이 닫혀요' in toast_txt, toast_txt)
    check("뒤로가기 4(로비 1차): 앱에 그대로 머무름 + 가드 복구", st['url'].startswith(BASE) and st['screen'] == 'lobby' and st['guard'], st)

    # ---------- 5. 로비에서 2초 지난 뒤 다시 뒤로가기: 또 토스트(바로 안 나감) ----------
    pg.wait_for_timeout(2200)
    pg.go_back()
    pg.wait_for_timeout(250)
    toast_txt = pg.evaluate("[...document.querySelectorAll('#toast-root .toast')].map(e => e.textContent).join('|')")
    st = pg.evaluate(STATE_JS)
    check("뒤로가기 5(2초 경과 후): 다시 토스트 + 앱 유지", '한 번 더 누르면 놀이방이 닫혀요' in toast_txt and st['guard'] and st['url'].startswith(BASE), (toast_txt, st))

    # ---------- 6. 2초 안에 두 번째 뒤로가기: 실제로 앱 밖으로 ----------
    pg.go_back()
    pg.wait_for_timeout(450)
    left = not pg.url.startswith(BASE)
    check("뒤로가기 6(2초 안 연속 두 번): 앱 밖으로 나감", left, pg.url)

    ctx.close(); b.close()
srv.shutdown()

print('\n콘솔/네트워크 에러:', errors[:12] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f"뒤로가기 E2E 결과: {ok}/{len(results)} 통과")
if errors:
    sys.exit(1)
sys.exit(0 if ok == len(results) else 1)
