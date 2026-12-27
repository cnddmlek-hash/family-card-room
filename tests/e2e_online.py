# -*- coding: utf-8 -*-
"""온라인 방 E2E (fcr-v6 · WebSocket) — 로컬 임시 card-room-server(임시 DB) + Playwright 컨텍스트 2개(폰 2대)
방 만들기 → 초대 링크(?room=) 참여 → 방장 보너스 → 게스트 송금 → 짝맞추기 온라인 대전 → 결과 지갑 반영
→ 한 판 더 요청 → 로비 복귀 → 게스트 나가기 → 방장 방 닫기"""
import os, sys, re, json, time, socket, tempfile, subprocess, shutil, urllib.request, urllib.parse, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
os.chdir(ROOT)
SERVER_DIR = os.path.abspath(os.path.join(ROOT, '..', 'card-room-server'))
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
os.makedirs(OUT, exist_ok=True)
NEXT_MOVE_JS = re.search(r'NEXT_MOVE_JS = r"""(.*?)"""', open('tests/e2e.py', encoding='utf-8').read(), re.S).group(1)
MEM_MOVE_JS = r"""() => {
  if (document.querySelector('.result-modal')) return { kind: 'result' };
  const s = window.__fcr.S.session; const v = s && s.view; if (!v) return null;
  if (v.phase !== 'play' || !v.actorId || v.actorId !== v.me) return null;
  const cards = v.cards || [];
  const unmatched = cards.map((c, i) => (!c.matched ? i : -1)).filter((i) => i >= 0);
  if (!unmatched.length) return null;
  const openIdx = cards.findIndex((c) => c.open && !c.matched);
  let pick;
  if (openIdx >= 0) {
    const others = unmatched.filter((i) => i !== openIdx);
    pick = others[(v.log || []).length % others.length];
  } else pick = unmatched[0];
  return { kind: 'nth', css: '#game-root .memcard', i: pick };
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


handler = functools.partial(Quiet, directory=os.getcwd())
appsrv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
app_port = appsrv.server_address[1]
threading.Thread(target=appsrv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{app_port}/index.html"


def find_node():
    for c in [os.environ.get('NODE_BIN'), shutil.which('node'), '/opt/homebrew/opt/node@24/bin/node',
              '/workspace/.scratch/node24/node-v24.24.0-linux-x64/bin/node']:
        if c and os.path.exists(c):
            return c
    return None


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def start_server(node):
    port = free_port()
    td = tempfile.mkdtemp(prefix='cardroom-online-')
    env = dict(os.environ, PORT=str(port), HOST='127.0.0.1', CARDROOM_DB=os.path.join(td, 'cardroom.db'), CARDROOM_GRACE_MS='300000')
    proc = subprocess.Popen([node, os.path.join(SERVER_DIR, 'server.js')], cwd=SERVER_DIR, env=env,
                            stdout=open(os.path.join(td, 'out.log'), 'w'), stderr=subprocess.STDOUT)
    url = f'http://127.0.0.1:{port}'
    for _ in range(80):
        try:
            with urllib.request.urlopen(url + '/api/health', timeout=1) as r:
                if json.loads(r.read()).get('ok'):
                    return proc, url, td
        except Exception:
            time.sleep(0.15)
    raise RuntimeError('card-room-server did not start')


results, errors = [], []
T0 = time.time()


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.0f}s]", name, '' if cond else ('— ' + str(detail)[:500]), flush=True)


def bal(pg, h):
    return pg.evaluate("(h) => window.__fcr.wallet.getAccount(h)?.balance", h)


def wait_fn(pg, expr, timeout=10000):
    try:
        pg.wait_for_function(expr, timeout=timeout)
        return True
    except Exception:
        return False


NODE = find_node()
if not NODE:
    print('❌ Node 24를 찾지 못했어요 (card-room-server 실행에 필요)')
    sys.exit(2)

proc = td = None
try:
    proc, SRV, td = start_server(NODE)
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctxA = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
        ctxB = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
        A = ctxA.new_page(); B = ctxB.new_page()
        for tag, pg in (('A', A), ('B', B)):
            def on_console(m, tag=tag):
                if m.type != "error":
                    return
                # fcr-v7: 신규 가입은 먼저 로그인을 시도(404)한 뒤 가입한다 — 예상된 4xx 네트워크 로그는 제외
                if re.search(r'Failed to load resource: the server responded with a status of (409|401|404)', m.text):
                    return
                errors.append(f"{tag} console: {m.text}")
            pg.on("console", on_console)
            pg.on("pageerror", lambda e, tag=tag: errors.append(f"{tag} pageerror: {e}"))

        qsrv = '?server=' + urllib.parse.quote(SRV, safe='')

        # --- 방장 A: 수아파파 가입 (첫 계정 = 은행장) ---
        A.goto(BASE + qsrv); A.wait_for_selector('#af-name', timeout=12000)
        A.fill('#af-name', '수아파파'); A.fill('#af-handle', '수아파파'); A.locator('.emoji-btn[data-emoji="👨"]').first.click(); A.fill('#af-pin', '1234')
        A.locator('[data-af="save"]').click()
        wait_fn(A, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아파파')", 8000)
        A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(250)
        A.locator('[data-lobby="online-create"]').click()
        ok = wait_fn(A, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && document.querySelectorAll('.rc-code span').length === 6", 12000)
        check('방 만들기 (WebSocket create)', ok, A.evaluate("({mode: window.__fcr.S.mode, code: window.__fcr.S.online?.code})"))
        code = ''.join(A.locator('.rc-code span').all_inner_texts())
        check('방 코드 6자리 표시', len(code) == 6, code)
        check('공유 링크·QR 표시', A.locator('.qrbox svg').count() == 1 and code in (A.evaluate("location.href") or ''))
        A.screenshot(path=os.path.join(OUT, 'online-room-host.png'))

        # --- 게스트 B: ?room=CODE 초대 링크로 참여 (수아맘 가입 → 바로 참여) ---
        B.goto(BASE + qsrv + f'&room={code}'); B.wait_for_selector('#af-name', timeout=12000)
        B.fill('#af-name', '수아맘'); B.fill('#af-handle', '수아맘'); B.locator('.emoji-btn[data-emoji="👩"]').first.click(); B.fill('#af-pin', '5678')
        B.locator('[data-af="save"]').click()
        wait_fn(B, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아맘')", 8000)
        # 온보딩 완료 후 초대 확인 모달이 뜬다
        ok = wait_fn(B, "() => !!document.querySelector('[data-jc=\"join\"]')", 5000)
        check('초대 링크(?room=) → 초대 확인 모달', ok)
        if not ok:
            B.locator('[data-lobby="tab-online"]').first.click(); B.wait_for_timeout(200)
            B.fill('#join-code-input', code); B.locator('[data-lobby="online-join"]').click()
        else:
            B.locator('[data-jc="join"]').click()
        joined = wait_fn(B, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.players.length >= 2", 12000)
        check('게스트가 방에 참여 (2명)', joined, B.evaluate("({mode: window.__fcr.S.mode, players: window.__fcr.S.online?.players?.map(p=>p.name)})"))
        if not joined:
            print('B DEBUG modal:', B.evaluate("Array.from(document.querySelectorAll('.modal')).map(m => m.innerText.replace(/\\n/g,' | ').slice(0,200))"), flush=True)
            print('B DEBUG online:', B.evaluate("JSON.stringify(window.__fcr.S.online ? {code: window.__fcr.S.online.code, meId: window.__fcr.S.online.meId, players: window.__fcr.S.online.players.length} : null)"), flush=True)
            print('ERRORS so far:', errors[:8], flush=True)
            raise SystemExit(1)
        wait_fn(A, "() => window.__fcr.S.online.players.length >= 2 && window.__fcr.S.online.players.some(p => p.name === '수아맘')", 6000)
        check('방장 화면에 게스트 표시', A.evaluate("window.__fcr.S.online.players.length === 2 && window.__fcr.S.online.players.some(p => p.name === '수아맘')"), A.evaluate("JSON.stringify(window.__fcr.S.online.players.map(p=>p.name))"))
        check('게스트 프로필·코인 미러', B.evaluate("window.__fcr.S.online.players.some(p => p.name === '수아파파' && p.coins === 100000)"))

        # --- 방장 보너스: 모두에게 +10,000 (서버 banker/bonus) ---
        A.locator('[data-lobby="bonus"]').click(); A.wait_for_timeout(300)
        A.locator('.modal-backdrop [data-bn="give"]').click()
        okA = wait_fn(A, "() => window.__fcr.wallet.getAccount('수아파파').balance === 110000 && window.__fcr.wallet.getAccount('수아맘').balance === 110000", 6000)
        check('방장 보너스: 방장 잔액 +10,000 (110,000)', okA, bal(A, '수아파파'))
        okB = wait_fn(B, "() => window.__fcr.wallet.getAccount('수아맘').balance === 110000", 6000)
        check('방장 보너스: 게스트 잔액 +10,000 (110,000) — WS 실시간', okB, bal(B, '수아맘'))
        check('게스트가 본인 코인 미러 갱신', wait_fn(B, "() => window.__fcr.S.online.players.find(p => p.name === '수아맘')?.coins === 110000", 4000))

        # --- 게스트 송금: 수아맘 → 수아파파 5,000 (서버 wallet/transfer) ---
        B.locator('.btn-wallet').first.click(); B.wait_for_timeout(300)
        B.locator('#wallet-body [data-w="transfer"]').click(); B.wait_for_timeout(300)
        B.locator('.transfer-modal .rcp', has_text='수아파파').click()
        B.locator('.transfer-modal [data-add="5000"]').click()
        B.locator('.transfer-modal [data-tf="send"]').click()
        okB = wait_fn(B, "() => window.__fcr.wallet.getAccount('수아맘').balance === 105000", 6000)
        check('온라인 송금: 게스트 잔액 105,000', okB, bal(B, '수아맘'))
        okA = wait_fn(A, "() => window.__fcr.wallet.getAccount('수아파파').balance === 115000", 6000)
        check('온라인 송금: 방장 잔액 115,000 — WS 실시간', okA, bal(A, '수아파파'))
        wait_fn(A, "() => window.__fcr.wallet.txList('수아파파').some(t => t.type === 'receive' && t.peer === '수아맘' && t.delta === 5000)", 5000)
        check('방장 송금 내역 기록', A.evaluate("window.__fcr.wallet.txList('수아파파').some(t => t.type === 'receive' && t.peer === '수아맘' && t.delta === 5000)"), A.evaluate("window.__fcr.wallet.txList('수아파파').slice(0,2)"))
        B.locator('.modal-backdrop [data-close]').first.click(); B.wait_for_timeout(200)

        # --- 방장이 짝맞추기 시작 (쉬움 4×3) ---
        A.locator('[data-game="memory"]').click(); A.wait_for_timeout(250)
        A.locator('[data-opt="size"][data-val=\'"easy"\']').click(); A.wait_for_timeout(150)
        A.locator('[data-gsm="start"]').click()
        switched = wait_fn(B, "() => window.__fcr.S.screen === 'game' && !!window.__fcr.S.session?.view", 8000)
        check('게스트 화면이 자동으로 게임으로 전환', switched)
        if switched:
            A.wait_for_timeout(300)
            A.screenshot(path=os.path.join(OUT, 'online-game-host.png'))
            B.screenshot(path=os.path.join(OUT, 'online-game-guest.png'))
            done = False
            mem_tries = 0; mem_len = None
            for step in range(1200):
                if A.locator('.result-modal').count() or B.locator('.result-modal').count():
                    done = True; break
                clicked = False
                for pg in (A, B):
                    st = pg.evaluate("""() => {
                      const s = window.__fcr.S.session; const v = s && s.view; if (!v) return null;
                      const cards = v.cards || [];
                      return { phase: v.phase, actor: v.actorId, me: v.me,
                        unmatched: cards.map((c, i) => (!c.matched ? i : -1)).filter((i) => i >= 0),
                        openIdx: cards.findIndex((c) => c.open && !c.matched) };
                    }""")
                    if not st: continue
                    if mem_len != len(st['unmatched']):
                        mem_len = len(st['unmatched']); mem_tries = 0
                    if st['phase'] != 'play' or not st['actor'] or st['actor'] != st['me'] or not st['unmatched']:
                        continue
                    if st['openIdx'] >= 0:
                        others = [i for i in st['unmatched'] if i != st['openIdx']]
                        pick = others[mem_tries % len(others)]
                        mem_tries += 1
                    else:
                        pick = st['unmatched'][0]
                    try:
                        pg.locator('#game-root .memcard').nth(pick).click(timeout=600, force=True)
                        clicked = True
                    except Exception:
                        pass
                if done: break
                A.wait_for_timeout(40 if clicked else 90)
                if step and step % 250 == 0:
                    print('   memory step', step, 'pairs', A.evaluate("window.__fcr.S.session?.view?.pairs"), 'phase', A.evaluate("window.__fcr.S.session?.view?.phase"), flush=True)
            wait_fn(A, "() => window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.result", 6000)
            wait_fn(B, "() => window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.result", 6000)
            A.wait_for_timeout(400)
            ra = A.evaluate("() => { const s = window.__fcr.S.session; const r = s && s.view && s.view.result; return r ? { winners: r.winners, deltas: r.deltas } : null; }")
            rb = B.evaluate("() => { const s = window.__fcr.S.session; const r = s && s.view && s.view.result; return r ? { winners: r.winners, deltas: r.deltas, myDelta: s.view.myDelta, me: s.view.me } : null; }")
            check('온라인 짝맞추기 완주 (양쪽 결과 수신)', done and ra is not None and rb is not None, f"done={done} ra={ra} rb={rb}")
            if ra and rb:
                gid = rb['me']
                expB = 105000 + (ra['deltas'].get(gid) or 0)
                expA = 115000 + (ra['deltas'].get('host') or 0)
                A.wait_for_timeout(500); B.wait_for_timeout(300)
                check('온라인 결과: 방장 지갑 반영', bal(A, '수아파파') == expA, f"got {bal(A,'수아파파')} exp {expA} deltas {ra['deltas']}")
                check('온라인 결과: 게스트 지갑 반영', bal(B, '수아맘') == expB, f"got {bal(B,'수아맘')} exp {expB} deltas {ra['deltas']}")
                check('게스트 화면 myDelta 제공', rb['myDelta'] == (ra['deltas'].get(gid) or 0), rb)
            # 결과 모달 닫기 → 게스트가 한 판 더 요청
            if A.locator('.result-modal [data-close]').count(): A.locator('.result-modal [data-close]').click()
            if B.locator('.result-modal [data-close]').count(): B.locator('.result-modal [data-close]').click()
            A.wait_for_timeout(250); B.wait_for_timeout(250)
            B.locator('#game-foot [data-g="rematch"]').click(); B.wait_for_timeout(200)
            again = wait_fn(A, "() => window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase !== 'done' && window.__fcr.S.session.view.pairs && Object.values(window.__fcr.S.session.view.pairs).every(v => v === 0)", 8000)
            check('게스트 “한 판 더” 요청 → 방장이 새 판 시작', again)
            wait_fn(B, "() => window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase !== 'done' && window.__fcr.S.session.view.pairs && Object.values(window.__fcr.S.session.view.pairs).every(v => v === 0)", 5000)
            # 방장 뒤로가기 → 게스트도 로비로
            A.locator('[data-g="back"]').click(); A.wait_for_timeout(200)
            if A.locator('[data-cf="ok"]').count(): A.locator('[data-cf="ok"]').click()
            A.wait_for_timeout(500)
            check('방장 로비 복귀 → 게스트도 로비로', wait_fn(B, "() => window.__fcr.S.screen === 'lobby'", 5000))

        # --- 게스트 나가기 ---
        B.locator('[data-lobby="leave-room"]').click(); B.wait_for_timeout(200)
        if B.locator('[data-cf="ok"]').count(): B.locator('[data-cf="ok"]').click()
        left = wait_fn(A, "() => window.__fcr.S.online && window.__fcr.S.online.players.length === 1", 6000)
        check('게스트 나가면 방장 화면 인원 1명', left)
        # 방장 방 닫기
        A.locator('[data-lobby="leave-room"]').click(); A.wait_for_timeout(200)
        if A.locator('[data-cf="ok"]').count(): A.locator('[data-cf="ok"]').click()
        check('방장 방 닫기 → 로컬 모드 로비', wait_fn(A, "() => window.__fcr.S.online === null && window.__fcr.S.mode === 'local'", 5000))
        ctxA.close(); ctxB.close(); b.close()
finally:
    if proc:
        try: proc.terminate(); proc.wait(timeout=4)
        except Exception:
            try: proc.kill()
            except Exception: pass
    if td: shutil.rmtree(td, ignore_errors=True)
    appsrv.shutdown()

print('\n콘솔/페이지 에러:', errors[:10] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f'온라인 E2E: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
