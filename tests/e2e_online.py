# -*- coding: utf-8 -*-
"""온라인 방 E2E (Playwright 컨텍스트 2개 = 폰 2대, PeerJS 공개 브로커 사용):
방 만들기 → 초대 링크(?room=) 참여 → 방장 보너스 → 게스트 송금 → 짝맞추기 온라인 대전 → 결과 지갑 반영 → 한 판 더 요청 → 나가기"""
import os, sys, re, threading, functools, http.server, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); os.chdir(ROOT)
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
NEXT_MOVE_JS = re.search(r'NEXT_MOVE_JS = r"""\n?(.*?)"""', open('tests/e2e.py', encoding='utf-8').read(), re.S).group(1)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

handler = functools.partial(Quiet, directory=os.getcwd())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{port}/index.html"
results, errors = [], []
def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('✅' if cond else '❌'), name, '' if cond else ('— ' + str(detail)), flush=True)

def bal(pg, h):
    return pg.evaluate("(h) => window.__fcr.wallet.getAccount(h)?.balance", h)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctxA = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    ctxB = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    A = ctxA.new_page(); B = ctxB.new_page()
    for tag, pg in (('A', A), ('B', B)):
        pg.on("console", lambda m, tag=tag: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, tag=tag: errors.append(f"{tag} pageerror: {e}"))

    # --- 방장 A: 아빠 계정 ---
    A.goto(BASE); A.wait_for_timeout(450)
    A.fill('#af-name', '아빠'); A.fill('#af-handle', '아빠'); A.locator('.emoji-btn[data-emoji="👨"]').click()
    A.locator('[data-af="save"]').click(); A.wait_for_timeout(350)
    A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(250)
    A.locator('[data-lobby="online-create"]').click()
    try:
        A.wait_for_selector('.rc-code span', timeout=25000)
    except Exception as e:
        check('방 만들기 (PeerJS 연결)', False, str(e)[:120])
        print('errors:', errors[:5]); b.close(); srv.shutdown(); sys.exit(1)
    code = ''.join(A.locator('.rc-code span').all_inner_texts())
    check('방 코드 6자리 표시', len(code) == 6, code)
    check('공유 링크·QR 표시', A.locator('.qrbox svg').count() == 1 and code in (A.evaluate("location.href") or ''))
    A.screenshot(path=os.path.join(OUT, 'online-room-host.png'))

    # --- 게스트 B: ?room=CODE 초대 링크로 참여 (엄마 계정) ---
    B.goto(BASE + f'?room={code}'); B.wait_for_timeout(500)
    B.fill('#af-name', '엄마'); B.fill('#af-handle', '엄마'); B.locator('.emoji-btn[data-emoji="👩"]').click()
    B.locator('[data-af="save"]').click(); B.wait_for_timeout(500)
    # 온보딩 완료 후 초대 확인 모달이 뜨거나, 안 뜨면 직접 참여
    if B.locator('[data-jc="join"]').count() == 0:
        B.wait_for_timeout(600)
    if B.locator('[data-jc="join"]').count():
        B.locator('[data-jc="join"]').click()
    else:
        B.locator('[data-lobby="tab-online"]').first.click(); B.wait_for_timeout(200)
        B.fill('#join-code-input', code); B.locator('[data-lobby="online-join"]').click()
    joined = False
    for _ in range(40):
        B.wait_for_timeout(500)
        if B.locator('.rc-code span').count() and B.evaluate("!!window.__fcr.S.online && window.__fcr.S.online.players.length >= 2"):
            joined = True; break
    check('게스트가 방에 참여 (2명)', joined, B.locator('#room-panel').inner_text()[:120] if not joined else '')
    if not joined:
        print('B DEBUG modal:', B.evaluate("Array.from(document.querySelectorAll('.modal')).map(m => m.innerText.replace(/\\n/g,' | ').slice(0,200))"), flush=True)
        print('B DEBUG online:', B.evaluate("JSON.stringify(window.__fcr.S.online ? {code: window.__fcr.S.online.code, meId: window.__fcr.S.online.meId, players: window.__fcr.S.online.players.length} : null)"), flush=True)
        print('B DEBUG mode/screen:', B.evaluate("window.__fcr.S.mode + '/' + window.__fcr.S.screen"), flush=True)
        print('ERRORS so far:', errors[:8], flush=True)
        b.close(); srv.shutdown(); sys.exit(1)

    # 방장 화면에도 2명 반영
    for _ in range(20):
        A.wait_for_timeout(400)
        if A.evaluate("window.__fcr.S.online.players.length >= 2"): break
    check('방장 화면에 게스트 표시', A.evaluate("window.__fcr.S.online.players.length === 2 && window.__fcr.S.online.players.some(p => p.name === '엄마')"), A.evaluate("JSON.stringify(window.__fcr.S.online.players.map(p=>p.name))"))
    check('게스트 프로필·코인 미러', B.evaluate("window.__fcr.S.online.players.some(p => p.name === '아빠' && p.coins === 100000)"))

    # --- 방장 보너스: 모두에게 +10,000 ---
    A.locator('[data-lobby="bonus"]').click(); A.wait_for_timeout(300)
    A.locator('.modal-backdrop [data-bn="give"]').click()
    A.wait_for_timeout(1200)
    check('방장 보너스: 방장 잔액 +10,000', bal(A, '아빠') == 110000, bal(A, '아빠'))
    check('방장 보너스: 게스트 잔액 +10,000', bal(B, '엄마') == 110000, bal(B, '엄마'))
    check('게스트가 본인 코인 미러 갱신', B.evaluate("window.__fcr.S.online.players.find(p => p.name === '엄마')?.coins === 110000"))

    # --- 게스트 송금: 엄마 → 아빠 5,000 ---
    B.locator('[data-lobby="wallet"]').click(); B.wait_for_timeout(300)
    B.locator('#wallet-body [data-w="transfer"]').click(); B.wait_for_timeout(300)
    B.locator('.transfer-modal .rcp', has_text='아빠').click()
    B.locator('.transfer-modal [data-add="5000"]').click()
    B.locator('.transfer-modal [data-tf="send"]').click()
    B.wait_for_timeout(1500)
    check('온라인 송금: 게스트 잔액 105,000', bal(B, '엄마') == 105000, bal(B, '엄마'))
    check('온라인 송금: 방장 잔액 115,000', bal(A, '아빠') == 115000, bal(A, '아빠'))
    check('방장 송금 내역 기록', A.evaluate("window.__fcr.wallet.txList('아빠')[0].type === 'receive' && window.__fcr.wallet.txList('아빠')[0].peer === '엄마' && window.__fcr.wallet.txList('아빠')[0].delta === 5000"))
    B.locator('.modal-backdrop [data-close]').first.click(); B.wait_for_timeout(200)

    # --- 방장이 짝맞추기 시작 (쉬움 4×3) ---
    A.locator('[data-game="memory"]').click(); A.wait_for_timeout(250)
    A.locator('[data-opt="size"][data-val="\\"easy\\""]').click(); A.wait_for_timeout(150)
    A.locator('[data-gsm="start"]').click()
    # 게스트 화면이 게임으로 전환되는지
    switched = False
    for _ in range(20):
        A.wait_for_timeout(300)
        if B.evaluate("window.__fcr.S.screen === 'game' && !!window.__fcr.S.session?.view"): switched = True; break
    check('게스트 화면이 자동으로 게임으로 전환', switched)
    if switched:
        A.wait_for_timeout(300)
        A.screenshot(path=os.path.join(OUT, 'online-game-host.png'))
        B.screenshot(path=os.path.join(OUT, 'online-game-guest.png'))
        # 두 화면 번갈아 클릭하며 완주
        done = False
        for step in range(500):
            for pg in (A, B):
                mv = pg.evaluate(NEXT_MOVE_JS)
                if mv['kind'] == 'result':
                    done = True
                elif mv['kind'] == 'nth':
                    try: pg.locator(mv['css']).nth(mv['i']).click(timeout=900)
                    except Exception: pass
            if done: break
            A.wait_for_timeout(120)
        A.wait_for_timeout(600)
        ra = A.evaluate("() => { const s = window.__fcr.S.session; const r = s.view.result; return r ? { winners: r.winners, deltas: r.deltas } : null; }")
        rb = B.evaluate("() => { const s = window.__fcr.S.session; const r = s.view.result; return r ? { winners: r.winners, deltas: r.deltas, myDelta: s.view.myDelta, me: s.view.me } : null; }")
        check('온라인 짝맞추기 완주 (양쪽 결과 수신)', done and ra is not None and rb is not None, f"done={done} ra={ra} rb={rb}")
        if ra and rb:
            # 게스트 지갑 반영 확인: 105,000 + rb.deltas[게스트 id]
            gid = rb['me']
            expB = 105000 + (ra['deltas'].get(gid) or 0)
            expA = 115000 + (ra['deltas'].get('host') or 0)
            A.wait_for_timeout(500); B.wait_for_timeout(300)
            check('온라인 결과: 방장 지갑 반영', bal(A, '아빠') == expA, f"got {bal(A,'아빠')} exp {expA} deltas {ra['deltas']}")
            check('온라인 결과: 게스트 지갑 반영', bal(B, '엄마') == expB, f"got {bal(B,'엄마')} exp {expB} deltas {ra['deltas']}")
            check('게스트 화면 myDelta 제공', rb['myDelta'] == (ra['deltas'].get(gid) or 0), rb)
        # 결과 모달 닫기 → 게스트가 한 판 더 요청
        if A.locator('.result-modal [data-close]').count(): A.locator('.result-modal [data-close]').click()
        if B.locator('.result-modal [data-close]').count(): B.locator('.result-modal [data-close]').click()
        A.wait_for_timeout(250); B.wait_for_timeout(250)
        B.locator('#game-foot [data-g="rematch"]').click(); B.wait_for_timeout(200)
        again = False
        for _ in range(20):
            A.wait_for_timeout(300)
            if A.evaluate("window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase !== 'done' && window.__fcr.S.session.view.pairs && Object.values(window.__fcr.S.session.view.pairs).every(v => v === 0)"):
                again = True; break
        check('게스트 “한 판 더” 요청 → 방장이 새 판 시작', again)
        # 방장 뒤로가기 → 게스트도 로비로
        A.locator('[data-g="back"]').click(); A.wait_for_timeout(200)
        if A.locator('[data-cf="ok"]').count(): A.locator('[data-cf="ok"]').click()
        A.wait_for_timeout(700)
        check('방장 로비 복귀 → 게스트도 로비로', B.evaluate("window.__fcr.S.screen === 'lobby'"))

    # --- 게스트 나가기 ---
    B.locator('[data-lobby="leave-room"]').click(); B.wait_for_timeout(200)
    if B.locator('[data-cf="ok"]').count(): B.locator('[data-cf="ok"]').click()
    B.wait_for_timeout(600)
    left = False
    for _ in range(15):
        A.wait_for_timeout(300)
        if A.evaluate("window.__fcr.S.online && window.__fcr.S.online.players.length === 1"): left = True; break
    check('게스트 나가면 방장 화면 인원 1명', left)
    # 방장 방 닫기
    A.locator('[data-lobby="leave-room"]').click(); A.wait_for_timeout(200)
    if A.locator('[data-cf="ok"]').count(): A.locator('[data-cf="ok"]').click()
    A.wait_for_timeout(500)
    check('방장 방 닫기 → 로컬 모드 로비', A.evaluate("window.__fcr.S.online === null && window.__fcr.S.mode === 'local'"))
    ctxA.close(); ctxB.close(); b.close()
srv.shutdown()

print('\n콘솔/페이지 에러:', errors[:10] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f"온라인 E2E: {ok}/{len(results)} 통과")
sys.exit(0 if ok == len(results) and not errors else 1)
