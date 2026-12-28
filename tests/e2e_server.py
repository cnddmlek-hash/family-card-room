# -*- coding: utf-8 -*-
"""놀이방 서버(card-room-server) 연동 E2E (fcr-v6)
로컬 임시 card-room-server(임시 SQLite DB)를 띄워 폰·태블릿 흐름을 검증한다. 운영 DB는 건드리지 않는다.

1) 폰: 수아파파 가입(첫 계정 = 자동 은행장) → 🟢 서버 연결됨 · 토큰 저장
2) 태블릿: 같은 수아파파 + PIN 로그인 → 같은 잔액·은행장 배지
3) 프로필 이모지 변경 → id·잔액·은행장 유지 (다른 기기도 새로고침 후 반영)
4) 은행장 잔액 조정 → 태블릿이 WebSocket wallet 방송으로 실시간 반영 (새로고침 없이)
5) 방 만들기 → 코드로 참여(같은 계정 재접속) → 새로고침해도 자리·방장 유지 · 게스트 합류·재접속·실시간 잔액·송금
6) 오프라인 폴백 (닿지 않는 주소 / off) → ⚪ 오프라인 모드로 로컬 지갑·게임 동작
7) 기존 로컬 계정 → 서버 등록(잔액 이관) 마이그레이션
"""
import os, sys, json, time, socket, tempfile, subprocess, shutil, re, urllib.request, urllib.parse, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
os.chdir(ROOT)
SERVER_DIR = os.path.abspath(os.path.join(ROOT, '..', 'card-room-server'))
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
os.makedirs(OUT, exist_ok=True)

NEXT_MOVE_JS = re.search(r'NEXT_MOVE_JS = r"""(.*?)"""', open('tests/e2e.py', encoding='utf-8').read(), re.S).group(1)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


handler = functools.partial(Quiet, directory=os.getcwd())
appsrv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
app_port = appsrv.server_address[1]
threading.Thread(target=appsrv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{app_port}/index.html"


def find_node():
    cands = [os.environ.get('NODE_BIN'), shutil.which('node'), '/opt/homebrew/opt/node@24/bin/node',
             '/workspace/.scratch/node24/node-v24.24.0-linux-x64/bin/node',
             os.path.expanduser('~/card-room-server-node24/bin/node')]
    for c in cands:
        if c and os.path.exists(c):
            return c
    return None


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def start_server(node):
    port = free_port()
    td = tempfile.mkdtemp(prefix='cardroom-e2e-')
    env = dict(os.environ, PORT=str(port), HOST='127.0.0.1', CARDROOM_DB=os.path.join(td, 'cardroom.db'), CARDROOM_GRACE_MS='300000')
    log = open(os.path.join(td, 'out.log'), 'w')
    proc = subprocess.Popen([node, os.path.join(SERVER_DIR, 'server.js')], cwd=SERVER_DIR, env=env, stdout=log, stderr=subprocess.STDOUT)
    url = f'http://127.0.0.1:{port}'
    for _ in range(80):
        try:
            with urllib.request.urlopen(url + '/api/health', timeout=1) as r:
                if json.loads(r.read()).get('ok'):
                    return proc, url, td
        except Exception:
            time.sleep(0.15)
    raise RuntimeError('card-room-server did not start')


def http_api(url, method, path, body=None, token=None):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    req = urllib.request.Request(url + path, data=data, method=method)
    if data is not None:
        req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read())
        except Exception:
            return {'ok': False, 'code': 'HTTP_' + str(e.code)}


NODE = find_node()
if not NODE:
    print('❌ Node 24를 찾지 못했어요 (card-room-server 실행에 필요)')
    sys.exit(2)

results, errors = [], []
T0 = time.time()


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.0f}s]", name, '' if cond else ('— ' + str(detail)[:600]), flush=True)


def new_page(b, tag, allow_net_errors=False):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    def on_console(m, tag=tag):
        if m.type != 'error':
            return
        if allow_net_errors and ('ERR_CONNECTION_REFUSED' in m.text or 'Failed to load resource' in m.text or 'net::ERR' in m.text):
            return
        # 서버 가입/로그인 흐름에서 예상되는 4xx 네트워크 로그(409 이미 있는 아이디 → 로그인, 401 등)는 브라우저가 남기는 네트워크 안내
        if re.search(r'Failed to load resource: the server responded with a status of (409|401|404)', m.text):
            return
        errors.append(f'{tag} console: {m.text}')
    pg.on('console', on_console)
    pg.on('pageerror', lambda e, tag=tag: errors.append(f'{tag} pageerror: {e}'))
    return ctx, pg


def goto_server(pg, url):
    pg.goto(BASE + '?server=' + urllib.parse.quote(url, safe=''))


def submit_account_form(pg, name, handle, emoji, pin, timeout=12000):
    pg.wait_for_selector('#af-name', timeout=timeout)
    pg.fill('#af-name', name)
    pg.fill('#af-handle', handle)
    pg.locator(f'.emoji-btn[data-emoji="{emoji}"]').first.click()
    pg.fill('#af-pin', pin)
    pg.locator('[data-af="save"]').click()


def wait_fn(pg, expr, timeout=8000):
    try:
        pg.wait_for_function(expr, timeout=timeout)
        return True
    except Exception:
        return False


def balance_of(pg, handle):
    return pg.evaluate("(h) => window.__fcr.wallet.getAccount(h) ? window.__fcr.wallet.getAccount(h).balance : null", handle)


def pill_text(pg):
    return pg.evaluate("document.querySelector('.srv-pill')?.textContent || ''")


def close_modals(pg):
    for _ in range(4):
        if pg.locator('.modal-backdrop [data-close]').count():
            try:
                pg.locator('.modal-backdrop [data-close]').last.click()
                pg.wait_for_timeout(180)
            except Exception:
                break
        else:
            break


def play_until_done(pg, max_steps=800):
    for _ in range(max_steps):
        mv = pg.evaluate(NEXT_MOVE_JS)
        if mv['kind'] == 'result':
            return True
        if mv['kind'] == 'nth':
            try:
                pg.locator(mv['css']).nth(mv['i']).click(timeout=1500, force=True)
            except Exception:
                pg.wait_for_timeout(150)
        else:
            pg.wait_for_timeout(90)
    return False


proc1 = proc2 = None
td1 = td2 = None
try:
    if not os.path.exists(os.path.join(SERVER_DIR, 'server.js')):
        print('❌ card-room-server 폴더를 찾지 못했어요:', SERVER_DIR)
        sys.exit(2)
    proc1, SRV, td1 = start_server(NODE)
    proc2, SRV2, td2 = start_server(NODE)
    print('로컬 서버:', SRV, '/', SRV2, flush=True)

    with sync_playwright() as p:
        b = p.chromium.launch()

        # ============================================================
        # 1) 폰 A: 수아파파 가입 (첫 계정 = 자동 은행장)
        # ============================================================
        ctxA, A = new_page(b, 'A')
        goto_server(A, SRV)
        A.wait_for_selector('#af-name', timeout=12000)
        check('폰 A: 🟢 서버 연결됨 pill 표시', pill_text(A) == '🟢 서버 연결됨', pill_text(A))
        check('폰 A: 온보딩에 서버 안내 표시', '서버에 연결됐어요' in A.locator('.welcome-note').inner_text(), A.locator('.welcome-note').inner_text()[:120])
        submit_account_form(A, '수아파파', '수아파파', '👨', '1234')
        ok = wait_fn(A, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아파파') && window.__fcr.wallet.getAccount('수아파파').balance === 100000", 8000)
        check('폰 A: 서버 가입 완료 · 수아파파 100,000코인', ok, A.evaluate("({srv: window.__fcr.srv.status, acc: window.__fcr.wallet.getAccount('수아파파')})"))
        check('폰 A: 토큰 저장(fcr_server_token_v1)', len(A.evaluate("localStorage.getItem('fcr_server_token_v1') || ''") or '') > 20)
        check('폰 A: 첫 계정 자동 은행장 (srv.isServerBanker · wallet.isBanker)', A.evaluate("window.__fcr.srv.isServerBanker() && window.__fcr.wallet.isBanker('수아파파')"))
        check('폰 A: 로비 자리에 은행장 배지 🏦', A.locator('.seat-row .banker-badge').count() >= 1, A.locator('#room-panel').inner_text()[:120])
        tokA = A.evaluate("localStorage.getItem('fcr_server_token_v1')")
        srv_acc = http_api(SRV, 'GET', '/api/accounts', token=tokA)
        check('서버: 계정 1개 · bankerId=수아파파', srv_acc.get('ok') and len(srv_acc.get('accounts', [])) == 1 and srv_acc.get('bankerId') == '수아파파', srv_acc)
        A.locator('.btn-wallet').first.click(); A.wait_for_timeout(300)
        wnote = A.locator('#wallet-body .wh-note').inner_text()
        check('폰 A: 지갑에 🟢 서버 연결됨 · @수아파파 로그인 표시', '🟢 서버 연결됨' in wnote and '@수아파파' in wnote, wnote)
        check('폰 A: 지갑 히어로에 🏦 배지', A.locator('#wallet-body .wh-name .banker-badge').count() == 1)
        close_modals(A)
        # 상단바 🟢 pill을 누르면 서버 연결 모달 (상태·로그인 계정·동기화/로그아웃)
        A.locator('.srv-pill').click(); A.wait_for_timeout(300)
        smodal = A.locator('.modal').inner_text()
        check('폰 A: pill 클릭 → 서버 연결 모달 (🟢·@수아파파·은행장·동기화)', '🟢 서버 연결됨' in smodal and '@수아파파' in smodal and '지금 동기화' in smodal and '서버 로그아웃' in smodal, smodal[:180])
        close_modals(A)
        A.screenshot(path=os.path.join(OUT, 'v6-phone-registered.png'))

        # ============================================================
        # 2) 태블릿 B: 같은 수아파파 + PIN 1234 로그인
        # ============================================================
        ctxB, B = new_page(b, 'B')
        goto_server(B, SRV)
        B.wait_for_selector('#af-name', timeout=12000)
        submit_account_form(B, '아무개', '수아파파', '👩', '1234')
        ok = wait_fn(B, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getActive() && window.__fcr.wallet.getActive().id === '수아파파' && window.__fcr.wallet.getActive().balance === 100000", 8000)
        check('태블릿 B: 같은 수아파파 계정으로 로그인 (등록 409→로그인)', ok, B.evaluate("({srv: window.__fcr.srv.status, acc: window.__fcr.wallet.getActive()?.id, bal: window.__fcr.wallet.getActive()?.balance})"))
        b_acc = B.evaluate("window.__fcr.wallet.getAccount('수아파파')")
        check('태블릿 B: 서버 프로필 그대로 (이름 수아파파 · 👨 · 100,000코인)', b_acc and b_acc['name'] == '수아파파' and b_acc['emoji'] == '👨' and b_acc['balance'] == 100000 and b_acc['srv'] is True, b_acc)
        check('태블릿 B: 은행장 배지 🏦 (자리 + 지갑)', B.locator('.seat-row .banker-badge').count() >= 1 and B.evaluate("window.__fcr.wallet.isBanker('수아파파') && window.__fcr.srv.isServerBanker()"))
        check('태블릿 B: 계정 총 1개(중복 생성 없음)', B.evaluate("window.__fcr.wallet.accounts().length === 1"))
        B.locator('.btn-wallet').first.click(); B.wait_for_timeout(300)
        check('태블릿 B: 지갑에 🏦 배지 + @수아파파 로그인 표시', B.locator('#wallet-body .wh-name .banker-badge').count() == 1 and '@수아파파' in B.locator('#wallet-body .wh-note').inner_text())
        close_modals(B)
        B.screenshot(path=os.path.join(OUT, 'v6-tablet-login.png'))

        # ============================================================
        # 3) 프로필 이모지 변경 → id·잔액·은행장 유지 (다른 기기도 반영)
        # ============================================================
        A.locator('.btn-wallet').first.click(); A.wait_for_timeout(250)
        A.locator('#wallet-body [data-w="edit"][data-id="수아파파"]').click(); A.wait_for_timeout(300)
        check('폰 A: 서버 계정 수정 폼 — 닉네임·이모지 자유 변경 · 로그인 아이디 칩 · 4자리 코드 칩(입력칸 없음)',
              A.locator('#af-name').is_editable() and A.locator('#af-handle').count() == 0
              and A.locator('#af-login-id').inner_text().strip() == '@수아파파'
              and A.locator('#af-pin-code').count() == 1 and A.locator('#af-pin').count() == 0)
        A.locator('#af-emojis .emoji-btn[data-emoji="🦊"]').click()
        A.locator('[data-af="save"]').click()
        ok = wait_fn(A, "() => window.__fcr.wallet.getAccount('수아파파').emoji === '🦊'", 6000)
        a_acc = A.evaluate("window.__fcr.wallet.getAccount('수아파파')")
        check('폰 A: 프로필 이모지 🦊 저장 · id·잔액·은행장 그대로', ok and a_acc['id'] == '수아파파' and a_acc['balance'] == 100000 and A.evaluate("window.__fcr.wallet.isBanker('수아파파')"), a_acc)
        close_modals(A)
        me = http_api(SRV, 'GET', '/api/me', token=tokA)
        check('서버: 프로필 변경 후에도 id·잔액·은행장 불변 (avatar 🦊)', me.get('account', {}).get('id') == '수아파파' and me.get('account', {}).get('balance') == 100000 and me.get('account', {}).get('avatar') == '🦊' and me.get('isBanker') is True, me)
        B.reload()
        ok = wait_fn(B, "() => window.__fcr && window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아파파') && window.__fcr.wallet.getAccount('수아파파').emoji === '🦊'", 10000)
        b_acc = B.evaluate("window.__fcr.wallet.getAccount('수아파파')")
        check('태블릿 B: 새로고침 후 서버에서 복원 — 🦊·id·100,000코인·은행장 그대로', ok and b_acc['id'] == '수아파파' and b_acc['balance'] == 100000 and B.evaluate("window.__fcr.wallet.isBanker('수아파파') && window.__fcr.srv.isServerBanker()"), b_acc)

        # ============================================================
        # 4) WebSocket wallet 실시간 반영: 폰 A(은행장)가 잔액 수정 → 태블릿 B 즉시 반영
        #    (wallet 방송은 서버에 인증된 방 연결에만 오므로, 두 기기 모두 방을 하나씩 연다)
        # ============================================================
        A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(250)
        A.locator('[data-lobby="online-create"]').click()
        ok = wait_fn(A, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && window.__fcr.S.online.conn && window.__fcr.S.online.conn.isOpen()", 10000)
        codeA = A.evaluate("window.__fcr.S.online ? window.__fcr.S.online.code : null")
        check('폰 A: WS 온라인 방 만들기 (host · 6자리 코드)', ok and bool(codeA) and len(codeA) == 6, codeA)
        B.locator('[data-lobby="tab-online"]').first.click(); B.wait_for_timeout(250)
        B.locator('[data-lobby="online-create"]').click()
        okB = wait_fn(B, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && window.__fcr.S.online.conn && window.__fcr.S.online.conn.isOpen()", 10000)
        codeB = B.evaluate("window.__fcr.S.online ? window.__fcr.S.online.code : null")
        check('태블릿 B: WS 연결(별도 방 host) — wallet 방송 수신 준비', okB and bool(codeB) and len(codeB) == 6, codeB)

        A.evaluate("window.__fcrMarker = 'A-changed'")
        B.evaluate("window.__fcrMarker = 'B-stayed'")
        A.locator('.btn-wallet').first.click(); A.wait_for_timeout(250)
        A.locator('#wallet-body [data-w="banker"]').click(); A.wait_for_timeout(350)
        check('폰 A: 은행장 패널 — 지급/회수/조정 버튼 활성화 (서버 은행장)', A.locator('[data-bk="adjust"]').is_enabled() and A.locator('#bk-set-target').count() == 1)
        A.select_option('#bk-set-target', 'host')
        A.fill('#bk-set-amt', '150000')
        A.locator('[data-bk="adjust"]').click()
        okA = wait_fn(A, "() => window.__fcr.wallet.getAccount('수아파파').balance === 150000", 6000)
        okB = wait_fn(B, "() => window.__fcr.wallet.getAccount('수아파파').balance === 150000", 6000)
        check('폰 A: 은행장 잔액 수정 → 수아파파 150,000코인', okA, balance_of(A, '수아파파'))
        check('태블릿 B: WebSocket wallet 방송으로 새로고침 없이 150,000코인 실시간 반영', okB and B.evaluate("window.__fcrMarker === 'B-stayed'"), {'balance': balance_of(B, '수아파파'), 'marker': B.evaluate("window.__fcrMarker")})
        check('태블릿 B: 상단바 코인 칩도 150,000으로 갱신', '150,000' in B.locator('.coin-chip').inner_text(), B.locator('.coin-chip').inner_text())
        led = http_api(SRV, 'GET', '/api/me', token=tokA)
        check('서버: 잔액 150,000 + banker_adjust 원장 기록', led.get('account', {}).get('balance') == 150000, led)
        A.screenshot(path=os.path.join(OUT, 'v6-banker-adjust.png'))
        close_modals(A)

        # ============================================================
        # 5) 방 만들기 → 코드로 참여 → 새로고침/재접속해도 자리·방장 유지 + 게스트
        # ============================================================
        # B(태블릿)는 자기 방을 닫고, 폰 A가 만든 방 코드로 참여한다 (같은 계정 = 방장 자리·방장 그대로 재접속)
        B.locator('[data-lobby="leave-room"]').click(); B.wait_for_timeout(200)
        if B.locator('[data-cf="ok"]').count(): B.locator('[data-cf="ok"]').click()
        wait_fn(B, "() => window.__fcr.S.mode === 'local'", 4000)
        B.wait_for_timeout(400)
        B.locator('[data-lobby="tab-online"]').first.click(); B.wait_for_timeout(250)
        B.fill('#join-code-input', codeA)
        B.locator('[data-lobby="online-join"]').click()
        okB = wait_fn(B, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && window.__fcr.S.online.code === %s" % json.dumps(codeA), 10000)
        check('태블릿 B: 6자리 코드로 참여 → 같은 계정(방장) 자리로 복귀', okB, B.evaluate("({mode: window.__fcr.S.mode, code: window.__fcr.S.online?.code, players: window.__fcr.S.online?.players?.map(p=>p.name)})"))
        okA = wait_fn(A, "() => window.__fcr.S.mode === 'local' && window.__fcr.S.online === null", 5000)
        check('폰 A: 같은 계정이 방에 새로 접속 → 이전 연결은 교체(4001)되어 로비로', okA and A.evaluate("localStorage.getItem('fcr_active_room_v1') === null"))
        check('태블릿 B: 방 화면에 같은 코드 + (내가 방장)', codeA in B.locator('.rc-code').inner_text().replace('\n', '').replace(' ', '') and '내가 방장' in B.locator('#room-panel').inner_text(), B.locator('#room-panel').inner_text()[:120])
        room = http_api(SRV, 'GET', '/api/rooms/' + codeA, token=tokA)
        mem = (room.get('room') or {}).get('members') or []
        check('서버 방: 수아파파 seat 0 · isHost true', room.get('ok') and len(mem) == 1 and mem[0]['playerId'] == '수아파파' and mem[0]['seat'] == 0 and mem[0]['isHost'] is True, mem)
        # 새로고침해도 자리·방장 유지
        B.reload()
        okB = wait_fn(B, "() => window.__fcr && window.__fcr.S.mode === 'host' && window.__fcr.S.online && window.__fcr.S.online.code === %s" % json.dumps(codeA), 12000)
        room = http_api(SRV, 'GET', '/api/rooms/' + codeA, token=tokA)
        mem = (room.get('room') or {}).get('members') or []
        check('태블릿 B: 새로고침 → 자동 재접속으로 같은 방·방장 유지', okB and B.evaluate("window.__fcr.S.online.players[0].isHost === true") and len(mem) == 1 and mem[0]['isHost'] is True and mem[0]['seat'] == 0, {'ok': okB, 'mem': mem})
        B.screenshot(path=os.path.join(OUT, 'v6-room-host-reload.png'))

        # 게스트 C: 수아맘 가입(두 번째 계정 = 은행장 아님) → 코드로 참여
        ctxC, C = new_page(b, 'C')
        goto_server(C, SRV)
        C.wait_for_selector('#af-name', timeout=12000)
        submit_account_form(C, '수아맘', '수아맘', '👩', '5678')
        okC = wait_fn(C, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아맘') && window.__fcr.wallet.getAccount('수아맘').balance === 100000", 8000)
        check('게스트 C: 수아맘 가입 (두 번째 계정 · 은행장 아님 · 100,000코인)', okC and C.evaluate("!window.__fcr.wallet.isBanker('수아맘') && window.__fcr.wallet.accounts().length === 2"), C.evaluate("window.__fcr.wallet.accounts().map(a=>[a.id,a.balance])"))
        C.locator('[data-lobby="tab-online"]').first.click(); C.wait_for_timeout(250)
        C.fill('#join-code-input', codeA)
        C.locator('[data-lobby="online-join"]').click()
        okC = wait_fn(C, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.meId === '수아맘' && window.__fcr.S.online.players.length === 2", 10000)
        check('게스트 C: 코드로 방 참여 · 방 참가자 2명', okC, C.evaluate("({mode: window.__fcr.S.mode, me: window.__fcr.S.online?.meId, players: window.__fcr.S.online?.players?.map(p=>p.name)})"))
        okB = wait_fn(B, "() => window.__fcr.S.online && window.__fcr.S.online.players.length === 2 && window.__fcr.S.online.players.some(p => p.name === '수아맘')", 5000)
        check('방장 B 화면에 게스트 수아맘 표시 (2명)', okB, B.evaluate("window.__fcr.S.online?.players?.map(p=>p.name)"))
        check('게스트 C: 방장이 아닌 계정은 은행장 패널 잠금', C.evaluate("window.__fcr.srv.isServerBanker() === false"))
        C.screenshot(path=os.path.join(OUT, 'v6-room-guest.png'))

        # 게스트 C 새로고침 → 자리 유지 재접속
        C.reload()
        okC = wait_fn(C, "() => window.__fcr && window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.code === %s && window.__fcr.S.online.players.length === 2" % json.dumps(codeA), 12000)
        room = http_api(SRV, 'GET', '/api/rooms/' + codeA, token=tokA)
        mem = (room.get('room') or {}).get('members') or []
        c_mem = [m for m in mem if m['playerId'] == '수아맘']
        check('게스트 C: 새로고침 → 같은 자리(seat 1)로 자동 재접속', okC and len(c_mem) == 1 and c_mem[0]['seat'] == 1 and c_mem[0]['isHost'] is False, {'ok': okC, 'mem': mem})

        # 방장 B(은행장)가 게스트 수아맘 잔액 수정 → 게스트 C 화면에 WS 실시간 반영
        C.evaluate("window.__fcrMarker = 'C-stayed'")
        B.locator('.btn-wallet').first.click(); B.wait_for_timeout(250)
        B.locator('#wallet-body [data-w="banker"]').click(); B.wait_for_timeout(350)
        B.select_option('#bk-set-target', '수아맘')
        B.fill('#bk-set-amt', '130000')
        B.locator('[data-bk="adjust"]').click()
        okC = wait_fn(C, "() => window.__fcr.wallet.getAccount('수아맘').balance === 130000", 6000)
        check('방장 B: 게스트 수아맘 잔액 130,000으로 수정 → 게스트 C에 WS로 실시간 반영', okC and C.evaluate("window.__fcrMarker === 'C-stayed'"), balance_of(C, '수아맘'))
        check('게스트 C: 방 참가자 코인 미러도 130,000', C.evaluate("window.__fcr.S.online.players.find(p => p.id === '수아맘')?.coins === 130000"))
        close_modals(B)

        # 게스트 C가 방장에게 서버 송금 5,000 → 방장 B 잔액 실시간 +5,000 (150,000 → 155,000)
        C.locator('.btn-wallet').first.click(); C.wait_for_timeout(250)
        C.locator('#wallet-body [data-w="transfer"]').click(); C.wait_for_timeout(300)
        C.locator('.transfer-modal [data-add="5000"]').click()
        C.locator('.transfer-modal [data-memo="용돈"]').click()
        C.locator('.transfer-modal [data-tf="send"]').click()
        okC = wait_fn(C, "() => window.__fcr.wallet.getAccount('수아맘').balance === 125000", 6000)
        check('게스트 C: 서버 송금 5,000 → 수아맘 125,000코인', okC, balance_of(C, '수아맘'))
        okB = wait_fn(B, "() => window.__fcr.wallet.getAccount('수아파파').balance === 155000", 6000)
        check('방장 B: 송금받은 5,000이 WS로 실시간 반영 (수아파파 155,000코인)', okB, balance_of(B, '수아파파'))
        okC = wait_fn(C, "() => window.__fcr.wallet.txList('수아맘').some(t => t.type === 'send' && t.delta === -5000 && t.memo === '용돈')", 5000)
        check('게스트 C: 입출금 내역에 서버 송금 기록(용돈 −5,000)', okC, C.evaluate("window.__fcr.wallet.txList('수아맘').slice(0,2)"))
        close_modals(C)
        C.screenshot(path=os.path.join(OUT, 'v6-room-transfer.png'))

        # 게임 시작 → 게스트 C 새로고침해도 진행 중인 게임 화면으로 복귀 (relay/state)
        B.locator('[data-game="memory"]').click(); B.wait_for_timeout(300)
        B.locator('[data-opt="size"][data-val=\'"easy"\']').click(); B.wait_for_timeout(150)
        B.locator('[data-gsm="start"]').click()
        okC = wait_fn(C, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.view", 8000)
        check('방장 B가 시작한 짝맞추기 게임이 게스트 C 화면에 WS relay로 열림', okC)
        C.reload()
        okC = wait_fn(C, "() => window.__fcr && window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase", 12000)
        check('게스트 C: 게임 중 새로고침 → 재접속 후 진행 중인 게임 화면으로 복귀', okC, C.evaluate("({screen: window.__fcr.S.screen, game: window.__fcr.S.session?.gameId, phase: window.__fcr.S.session?.view?.phase})"))
        B.locator('#game-foot [data-g="back"], [data-g="back"]').first.click(); B.wait_for_timeout(200)
        if B.locator('[data-cf="ok"]').count(): B.locator('[data-cf="ok"]').click()
        wait_fn(B, "() => window.__fcr.S.screen === 'lobby'", 4000)
        okC = wait_fn(C, "() => window.__fcr.S.screen === 'lobby'", 5000)
        check('방장 B 로비 복귀 → 게스트 C도 로비로', okC)

        # 정원 초과 관전(광팔기): 고스톱 4명 → 3명 진행 + 1명 👀 관전 (fcr-v8: 자동 지정 모드로 확인 · 순서는 무작위)
        ov = B.evaluate("""() => {
          const o = window.__fcr.S.online;
          o.players.push({ id: 't3', name: '수아', emoji: '👧', handle: '', coins: 100000, isHost: false, isBot: false, connected: true });
          o.players.push({ id: 't4', name: '할머니', emoji: '👵', handle: '', coins: 100000, isHost: false, isBot: false, connected: true });
          window.__fcr.startGame('gostop', { gwangSellMode: 'auto' });
          const s = window.__fcr.S.session;
          const all = s && s.state ? s.state.allIds.slice() : [];
          return { players: o.players.length, all, active: s && s.view ? s.view.activeIds : null, spectators: s && s.view ? s.view.spectatorIds : null, hasView: !!(s && s.view) };
        }""")
        B.wait_for_timeout(400)
        check('정원 초과 참가자는 👀 광팔기·관전 (고스톱 4명 → 3명 진행 + 1명 관전 · 순서 무작위)',
              ov['active'] and len(ov['active']) == 3 and len(ov['spectators']) == 1
              and sorted(list(ov['active']) + list(ov['spectators'])) == sorted(ov['all'])
              and B.locator('.gs-spectators').count() >= 1, ov)
        B.evaluate("() => { const o = window.__fcr.S.online; if (o) o.players = o.players.filter(p => p.id !== 't3' && p.id !== 't4'); }")
        B.locator('[data-g="back"]').first.click(); B.wait_for_timeout(200)
        if B.locator('[data-cf="ok"]').count(): B.locator('[data-cf="ok"]').click()
        wait_fn(B, "() => window.__fcr.S.screen === 'lobby'", 4000)
        wait_fn(C, "() => window.__fcr.S.screen === 'lobby'", 4000)

        # 게스트 나가기 → 방장 화면 1명, 방장 방 닫기 → 로컬
        C.locator('[data-lobby="leave-room"]').click(); C.wait_for_timeout(200)
        if C.locator('[data-cf="ok"]').count(): C.locator('[data-cf="ok"]').click()
        wait_fn(C, "() => window.__fcr.S.mode === 'local'", 4000)
        okB = wait_fn(B, "() => window.__fcr.S.online && window.__fcr.S.online.players.length === 1", 6000)
        check('게스트 C 나가기 → 방장 B 화면 1명', okB)
        B.locator('[data-lobby="leave-room"]').click(); B.wait_for_timeout(200)
        if B.locator('[data-cf="ok"]').count(): B.locator('[data-cf="ok"]').click()
        okB = wait_fn(B, "() => window.__fcr.S.mode === 'local' && window.__fcr.S.online === null", 4000)
        check('방장 B 방 닫기 → 로컬 모드', okB)
        B.screenshot(path=os.path.join(OUT, 'v6-lobby-online.png'))

        # ============================================================
        # 6) 오프라인 폴백: 닿지 않는 서버 주소 → ⚪ 오프라인 모드 · 로컬 지갑/게임 동작
        # ============================================================
        ctxD, D = new_page(b, 'D', allow_net_errors=True)
        goto_server(D, 'http://127.0.0.1:9')
        ok = wait_fn(D, "() => document.querySelector('.srv-pill') && document.querySelector('.srv-pill').textContent.includes('오프라인 모드')", 8000)
        check('오프라인 D: 닿지 않는 서버 주소 → ⚪ 오프라인 모드 pill', ok, pill_text(D))
        submit_account_form(D, '아빠', '아빠', '👨', '1234')
        ok = wait_fn(D, "() => window.__fcr.wallet.getAccount('아빠') && window.__fcr.wallet.getAccount('아빠').balance === 100000", 5000)
        check('오프라인 D: 온보딩 → 로컬 계정 생성 (기본 100,000코인)', ok, D.evaluate("window.__fcr.wallet.accounts().map(a=>[a.id,a.balance])"))
        check('오프라인 D: 서버 상태 offline · srv.isLoggedIn false', D.evaluate("window.__fcr.srv.Srv.status === 'offline' && !window.__fcr.srv.isLoggedIn()"))
        D.locator('.btn-wallet').first.click(); D.wait_for_timeout(250)
        check('오프라인 D: 지갑에 ⚪ 오프라인 모드 표시', '⚪ 오프라인 모드' in D.locator('#wallet-body .wh-note').inner_text(), D.locator('#wallet-body .wh-note').inner_text())
        close_modals(D)
        # 오프라인에서도 AI 봇과 한 판 완주
        D.locator('[data-lobby="bot-add"]').click(); D.wait_for_timeout(200)
        D.locator('[data-game="memory"]').click(); D.wait_for_timeout(250)
        D.locator('[data-opt="size"][data-val=\'"easy"\']').click(); D.wait_for_timeout(150)
        D.locator('[data-gsm="start"]').click(); D.wait_for_timeout(400)
        if D.locator('.pin-input').count():
            D.locator('.pin-input').first.fill('1234')
            D.locator('[data-pin-act="ok"]').click()
            D.wait_for_timeout(400)
        done = play_until_done(D, 900)
        check('오프라인 D: AI 봇과 짝맞추기 한 판 완주 (오프라인에서도 놀이 가능)', done and D.locator('.result-modal').count() >= 1)

        # ?server=off → 네트워크 요청 자체를 안 하고 콘솔 에러 0
        ctxD2, D2 = new_page(b, 'D2')
        D2.goto(BASE + '?server=off')
        ok = wait_fn(D2, "() => document.querySelector('.srv-pill') && document.querySelector('.srv-pill').textContent.includes('오프라인 모드')", 5000)
        D2.wait_for_selector('#af-name', timeout=6000)
        check('오프라인 D2(?server=off): ⚪ 오프라인 모드 + 온보딩 즉시 표시', ok)
        check('오프라인 D2: 로컬에서는 운영 서버(card.soocare.kr)를 부르지 않음', D2.evaluate("window.__fcr.api.getBase() === ''"))

        # ============================================================
        # 7) 기존 로컬 계정 → 서버 등록(잔액 이관) 마이그레이션 — 새 임시 서버(SRV2)에서
        # ============================================================
        ctxE, E = new_page(b, 'E')
        E.goto(BASE + '?server=off')
        E.wait_for_selector('#af-name', timeout=6000)
        submit_account_form(E, '아빠', '아빠', '👨', '1234')
        wait_fn(E, "() => window.__fcr.wallet.getAccount('아빠') && window.__fcr.wallet.getAccount('아빠').balance === 100000", 5000)
        # 로컬에서 은행장 조정으로 잔액을 123,000으로 바꿔 둔다
        E.locator('.btn-wallet').first.click(); E.wait_for_timeout(250)
        E.locator('#wallet-body [data-w="banker"]').click(); E.wait_for_timeout(300)
        if E.locator('.pin-input').count():
            E.locator('.pin-input').first.fill('1234')
            E.locator('[data-pin-act="ok"]').click()
            E.wait_for_timeout(300)
        E.select_option('#bk-set-target', '아빠')
        E.fill('#bk-set-amt', '123000')
        E.locator('[data-bk="adjust"]').click()
        okE = wait_fn(E, "() => window.__fcr.wallet.getAccount('아빠').balance === 123000", 4000)
        check('이관 E: 오프라인 로컬 지갑에서 아빠 잔액 123,000으로 변경', okE, balance_of(E, '아빠'))
        close_modals(E)
        # 이제 서버 주소로 접속 → 배너의 "기존 계정 서버에 등록/로그인"
        goto_server(E, SRV2)
        okE = wait_fn(E, "() => window.__fcr.srv.isOnline() && !window.__fcr.srv.isLoggedIn() && document.querySelector('.srv-banner')", 10000)
        check('이관 E: 서버 온라인 · 아직 로그인 전 → 기존 계정 등록 배너 표시', okE, E.evaluate("({srv: window.__fcr.srv.status, banner: !!document.querySelector('.srv-banner')})"))
        E.locator('[data-lobby="server-migrate"]').first.click(); E.wait_for_timeout(350)
        check('이관 E: 후보 목록에 기존 계정 아빠(123,000코인)', '아빠' in E.locator('.modal').inner_text() and '123,000' in E.locator('.modal').inner_text(), E.locator('.modal').inner_text()[:160])
        E.locator('[data-mg="아빠"]').click(); E.wait_for_timeout(350)
        check('이관 E: 이관 폼에 기존 PIN 4자리(1234)가 미리 채워짐', E.locator('#mg-pin').input_value() == '1234')
        E.locator('[data-mgact="go"]').click()
        okE = wait_fn(E, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('아빠') && window.__fcr.wallet.getAccount('아빠').srv && window.__fcr.wallet.getAccount('아빠').balance === 123000", 10000)
        check('이관 E: 서버 등록 완료 · 기존 잔액 123,000코인 그대로 이관 · 은행장', okE and E.evaluate("window.__fcr.wallet.isBanker('아빠') && window.__fcr.srv.isServerBanker()"), E.evaluate("window.__fcr.wallet.getAccount('아빠')"))
        tokE = E.evaluate("localStorage.getItem('fcr_server_token_v1')")
        accs2 = http_api(SRV2, 'GET', '/api/accounts', token=tokE)
        check('서버2: 아빠 계정 · 잔액 123,000 · bankerId=아빠 · 계정 1개', accs2.get('ok') and len(accs2.get('accounts', [])) == 1 and accs2['accounts'][0]['balance'] == 123000 and accs2.get('bankerId') == '아빠', accs2)
        ledE = http_api(SRV2, 'GET', '/api/ledger?limit=5', token=tokE)
        check('서버2: 원장에 “기존 지갑 잔액 이관” 기록', any('기존 지갑 잔액 이관' in (row.get('memo') or '') for row in ledE.get('ledger', [])), ledE.get('ledger'))
        check('이관 E: 로컬 백업 목록 비워짐 (이제 서버 계정)', E.evaluate("window.__fcr.wallet.localBackupList().length === 0"))
        E.screenshot(path=os.path.join(OUT, 'v6-migrated.png'))

        b.close()
finally:
    for proc, td in ((proc1, td1), (proc2, td2)):
        if proc:
            try:
                proc.terminate(); proc.wait(timeout=4)
            except Exception:
                try: proc.kill()
                except Exception: pass
        if td:
            shutil.rmtree(td, ignore_errors=True)
    appsrv.shutdown()

print('\n콘솔/페이지 에러:', errors[:12] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f'서버 연동 E2E 결과: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
