# -*- coding: utf-8 -*-
"""놀이방 fcr-v7 E2E — 자유 닉네임/아이디 변경 + 4자리 숫자 코드(PIN) 로그인 + 빠른 이모티콘·한 줄 채팅

1) 오프라인: 닉네임·아이디·이모지 자유 변경(id·코인·은행장 그대로) · 바꾼 닉네임 + 4자리 코드로 로그인
   · 로컬(패스 앤 플레이) 게임에서 이모지 🔥 · 한 줄 채팅 말풍선/티커/3초 자동 사라짐
2) 임시 card-room-server(임시 SQLite DB · 운영 DB 안 건드림): 서버 계정 프로필(닉네임·이모지) 자유 변경
   → id·코인·은행장 불변(/api/me) → 다른 기기에서 새 닉네임 + 4자리 코드로 같은 계정 로그인
3) 온라인 방(WS): 방장·게스트 모두 이모지/한 줄 채팅을 즉시 말풍선으로 보고, 게임 중에도 동작
   · 로비·게임 화면 390×844 가로 넘침 없음 · 콘솔 에러 0
"""
import os, sys, re, json, time, socket, tempfile, subprocess, shutil, urllib.request, urllib.error, urllib.parse, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
os.chdir(ROOT)
SERVER_DIR = os.path.abspath(os.path.join(ROOT, '..', 'card-room-server'))
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
os.makedirs(OUT, exist_ok=True)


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
    td = tempfile.mkdtemp(prefix='cardroom-v7-')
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


results, errors = [], []
T0 = time.time()


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.0f}s]", name, '' if cond else ('— ' + str(detail)[:600]), flush=True)


def wait_fn(pg, expr, timeout=8000):
    try:
        pg.wait_for_function(expr, timeout=timeout)
        return True
    except Exception:
        return False


def new_page(b, tag):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()

    def on_console(m):
        if m.type != 'error':
            return
        # 신규 가입(먼저 로그인 시도 → 404) · 있는 아이디 재가입(409) · 코드 불일치(401) 같은 예상 4xx 네트워크 로그는 브라우저 안내라 제외
        if re.search(r'Failed to load resource: the server responded with a status of (409|401|404)', m.text):
            return
        errors.append(f'{tag} console: {m.text}')
    pg.on('console', on_console)
    pg.on('pageerror', lambda e: errors.append(f'{tag} pageerror: {e}'))
    return ctx, pg


def no_overflow(pg, tag):
    sw = pg.evaluate("document.documentElement.scrollWidth")
    iw = pg.evaluate("window.innerWidth")
    check(f'{tag}: 390px 화면 가로 넘침 없음', sw <= iw, f'scrollWidth {sw} > innerWidth {iw}')


NODE = find_node()
if not NODE:
    print('❌ Node 24를 찾지 못했어요 (card-room-server 실행에 필요)')
    sys.exit(2)

proc = td = None
try:
    proc, SRV, td = start_server(NODE)
    with sync_playwright() as p:
        b = p.chromium.launch()

        # ============================================================
        # 1) 오프라인: 자유 닉네임/아이디 변경 + 4자리 코드 로그인 + 로컬 채팅
        # ============================================================
        ctxL, L = new_page(b, 'L')
        L.goto(BASE + '?server=off')
        L.wait_for_selector('#af-name', timeout=12000)
        onboard_txt = L.locator('.modal.form-modal').last.inner_text()
        check('온보딩 폼: 닉네임/아이디(자유 변경) + 🔑 내 접속 코드(4자리 PIN) 안내',
              '닉네임/아이디 (자유 변경' in onboard_txt and '🔑 내 접속 코드(4자리' in onboard_txt, onboard_txt[:220])
        L.fill('#af-name', '아빠'); L.fill('#af-handle', '아빠')
        L.locator('.emoji-btn[data-emoji="👨"]').first.click(); L.fill('#af-pin', '1234')
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.getAccount('아빠') && window.__fcr.wallet.getAccount('아빠').balance === 100000", 6000)
        check('오프라인: 아빠 계정 생성 · 100,000코인 · 은행장', ok and L.evaluate("window.__fcr.wallet.isBanker('아빠')"))

        # 프로필 수정: 닉네임(자유 변경) + 이모지(자유 변경)
        L.locator('.btn-wallet').first.click(); L.wait_for_timeout(280)
        L.locator('#wallet-body [data-w="edit"][data-id="아빠"]').click(); L.wait_for_timeout(280)
        edit_txt = L.locator('.modal.form-modal').last.inner_text()
        check('수정 폼 라벨: 닉네임/아이디 (자유 변경) · 프로필 이모지 (자유 변경)',
              '닉네임/아이디 (자유 변경' in edit_txt and '프로필 이모지 (자유 변경)' in edit_txt, edit_txt[:220])
        L.fill('#af-name', '곰아빠')
        L.locator('#af-emojis .emoji-btn[data-emoji="🦊"]').click()
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.getAccount('아빠').name === '곰아빠' && window.__fcr.wallet.getAccount('아빠').emoji === '🦊'", 5000)
        acc = L.evaluate("window.__fcr.wallet.getAccount('아빠')")
        check('오프라인: 닉네임 곰아빠 · 이모지 🦊 자유 변경 — id·코인·은행장 그대로',
              ok and acc['id'] == '아빠' and acc['balance'] == 100000 and L.evaluate("window.__fcr.wallet.isBanker('아빠')"), acc)

        # 바꾼 닉네임 + 4자리 코드로 로그인 (새 계정이 생기지 않는다)
        L.locator('#wallet-body [data-w="newacc"]').click(); L.wait_for_timeout(280)
        L.fill('#af-name', '다른사람'); L.fill('#af-handle', '곰아빠'); L.fill('#af-pin', '1234')
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.accounts().length === 1 && window.__fcr.wallet.getActiveId() === '아빠'", 5000)
        check('오프라인: 바꾼 닉네임 곰아빠 + 4자리 코드(PIN)로 로그인 (계정 1개 · 새 계정 안 생김)',
              ok, L.evaluate("({n: window.__fcr.wallet.accounts().length, act: window.__fcr.wallet.getActiveId()})"))

        # 아이디(로그인 핸들)도 자유 변경
        L.locator('#wallet-body [data-w="edit"][data-id="아빠"]').click(); L.wait_for_timeout(280)
        L.fill('#af-handle', '곰아빠')
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.getAccount('아빠').handle === '곰아빠'", 5000)
        acc = L.evaluate("window.__fcr.wallet.getAccount('아빠')")
        check('오프라인: 로그인 아이디도 자유 변경 (핸들 곰아빠 · id 아빠 · 코인·은행장 그대로)',
              ok and acc['id'] == '아빠' and acc['balance'] == 100000 and L.evaluate("window.__fcr.wallet.isBanker('아빠')"), acc)
        close = L.locator('.modal-backdrop [data-close]')
        if close.count():
            close.first.click(); L.wait_for_timeout(220)

        # 로컬(패스 앤 플레이) 게임에서 채팅 바
        L.locator('[data-lobby="bot-add"]').click(); L.wait_for_timeout(220)
        L.locator('[data-game="memory"]').click(); L.wait_for_timeout(260)
        L.locator('[data-gsm="start"]').click(); L.wait_for_timeout(260)
        if L.locator('.pin-input').count():
            L.locator('.pin-input').first.fill('1234'); L.locator('[data-pin-act="ok"]').click()
        ok = wait_fn(L, "() => window.__fcr.S.screen === 'game' && !!(window.__fcr.S.session && window.__fcr.S.session.view)", 6000)
        check('오프라인: 로컬 게임 시작', ok)
        if L.locator('.curtain').count():
            L.locator('.curtain [data-g="curtain"]').first.click(); L.wait_for_timeout(280)
        check('가림막(커튼)이 떠 있으면 채팅 바가 가려짐 → 커튼 닫으면 보임', L.locator('#chat-dock').count() == 1 and L.locator('.curtain').count() == 0)
        check('로컬 게임: 채팅 바 표시 — 이모지 6개 · 입력칸 · 보내기 버튼',
              L.locator('#chat-dock').count() == 1 and L.locator('.chat-emoji').count() == 6
              and L.locator('#chat-input').count() == 1 and L.locator('[data-chat-send]').inner_text().strip() == '보내기',
              L.locator('#chat-dock').inner_text()[:120])
        check('빠른 이모지 6종 = 😂 🔥 👏 😱 😭 🎉',
              L.locator('.chat-emoji').all_inner_texts() == ['😂', '🔥', '👏', '😱', '😭', '🎉'], L.locator('.chat-emoji').all_inner_texts())
        check('한 줄 채팅 입력칸 최대 30자 (maxlength=30)', L.locator('#chat-input').get_attribute('maxlength') == '30')

        L.locator('[data-chat-emoji="🔥"]').click(); L.wait_for_timeout(220)
        bubble_ok = L.evaluate("""() => {
          const els = [...document.querySelectorAll('#chat-pop-root .chat-pop')];
          const el = els[els.length - 1];
          return !!el && el.querySelector('.cp-body').textContent === '🔥' && el.querySelector('.cp-name').textContent === '곰아빠';
        }""")
        check('로컬: 이모지 🔥 → 말풍선 팝 + 티커', bubble_ok and L.locator('#chat-ticker .chat-tick').count() >= 1)
        check('말풍선은 터치를 막지 않음 (pointer-events: none)',
              L.evaluate("getComputedStyle(document.querySelector('#chat-pop-root .chat-pop')).pointerEvents") == 'none')

        L.fill('#chat-input', '대박 ㅋㅋ'); L.locator('#chat-input').press('Enter'); L.wait_for_timeout(220)
        text_ok = L.evaluate("""() => {
          const els = [...document.querySelectorAll('#chat-pop-root .chat-pop')];
          const el = els[els.length - 1];
          return !!el && el.querySelector('.cp-body').textContent === '대박 ㅋㅋ';
        }""")
        check('로컬: Enter 로 한 줄 채팅 전송 · 말풍선 표시 · 입력칸 비워짐',
              text_ok and L.locator('#chat-input').input_value() == '', L.locator('#chat-input').input_value())
        check('로컬: 티커에 최근 2줄 표시', L.locator('#chat-ticker .chat-tick').count() == 2, L.locator('#chat-ticker').inner_text())
        L.fill('#chat-input', '가' * 45)
        check('입력칸은 30자까지만 들어감', len(L.locator('#chat-input').input_value()) == 30, len(L.locator('#chat-input').input_value()))
        L.locator('#chat-input').fill('')
        no_overflow(L, '로컬 게임+채팅바')
        L.screenshot(path=os.path.join(OUT, 'v7-local-chat.png'))

        L.wait_for_timeout(3500)
        check('말풍선 ~3초 뒤 자동으로 사라짐', L.locator('#chat-pop-root .chat-pop').count() == 0, L.locator('#chat-pop-root .chat-pop').count())

        # 게임 → 로비: 오프라인 로컬 로비에서는 채팅 바 숨김
        L.locator('[data-g="back"]').click(); L.wait_for_timeout(220)
        if L.locator('[data-cf="ok"]').count():
            L.locator('[data-cf="ok"]').click()
        wait_fn(L, "() => window.__fcr.S.screen === 'lobby'", 4000)
        check('오프라인 로컬 로비: 채팅 바 숨김', L.locator('#chat-dock').count() == 0)
        ctxL.close()

        # ============================================================
        # 2) 임시 서버: 프로필(닉네임·이모지) 자유 변경 → id·코인·은행장 불변
        #    → 다른 기기에서 새 닉네임 + 4자리 코드로 같은 계정 로그인
        # ============================================================
        qsrv = '?server=' + urllib.parse.quote(SRV, safe='')
        ctxA, A = new_page(b, 'A')
        A.goto(BASE + qsrv); A.wait_for_selector('#af-name', timeout=12000)
        A.fill('#af-name', '수아파파'); A.fill('#af-handle', '수아파파')
        A.locator('.emoji-btn[data-emoji="👨"]').first.click(); A.fill('#af-pin', '1234')
        A.locator('[data-af="save"]').click()
        ok = wait_fn(A, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아파파') && window.__fcr.wallet.getAccount('수아파파').balance === 100000", 8000)
        check('서버: 수아파파 가입 (임시 서버) · 은행장', ok and A.evaluate("window.__fcr.wallet.isBanker('수아파파') && window.__fcr.srv.isServerBanker()"))
        check('상단바 🟢 서버 연결됨', '🟢 서버 연결됨' in A.locator('.srv-pill').inner_text(), A.locator('.srv-pill').inner_text())

        A.locator('.btn-wallet').first.click(); A.wait_for_timeout(280)
        A.locator('#wallet-body [data-w="edit"][data-id="수아파파"]').click(); A.wait_for_timeout(280)
        mtext = A.locator('.modal.form-modal').last.inner_text()
        check('서버 프로필 폼: 닉네임/아이디(자유 변경) 입력 가능 · readonly 아이디 칸 없음',
              A.locator('#af-name').is_editable() and '닉네임/아이디 (자유 변경' in mtext and A.locator('#af-handle').count() == 0, mtext[:200])
        check('서버 프로필 폼: 🔑 내 접속 코드(4자리 PIN) 칩 + 로그인 아이디 @수아파파 칩',
              '🔑 내 접속 코드(4자리 PIN)' in mtext and A.locator('#af-login-id').inner_text().strip() == '@수아파파'
              and A.locator('#af-pin-code').count() == 1 and A.locator('#af-pin').count() == 0, mtext[:200])
        A.fill('#af-name', '수아빠')
        A.locator('#af-emojis .emoji-btn[data-emoji="🦊"]').click()
        A.screenshot(path=os.path.join(OUT, 'v7-profile-edit.png'))
        A.locator('[data-af="save"]').click()
        ok = wait_fn(A, "() => window.__fcr.wallet.getAccount('수아파파').name === '수아빠' && window.__fcr.wallet.getAccount('수아파파').emoji === '🦊'", 6000)
        accA = A.evaluate("window.__fcr.wallet.getAccount('수아파파')")
        check('서버: 닉네임 수아빠 · 이모지 🦊 자유 변경 — id·코인·은행장 그대로',
              ok and accA['id'] == '수아파파' and accA['balance'] == 100000 and A.evaluate("window.__fcr.wallet.isBanker('수아파파')"), accA)
        tokA = A.evaluate("localStorage.getItem('fcr_server_token_v1')")
        me = http_api(SRV, 'GET', '/api/me', token=tokA)
        ma = me.get('account', {}) if isinstance(me, dict) else {}
        check('서버 /api/me: id·잔액·은행장 불변 · name=수아빠 · avatar=🦊',
              ma.get('id') == '수아파파' and ma.get('name') == '수아빠' and ma.get('avatar') == '🦊'
              and ma.get('balance') == 100000 and me.get('isBanker') is True, me)
        close = A.locator('.modal-backdrop [data-close]')
        if close.count():
            close.first.click(); A.wait_for_timeout(220)
        check('로비 자리: 새 닉네임 수아빠 + 🏦 은행장 배지', '수아빠' in A.locator('#room-panel').inner_text() and A.locator('.seat-row .banker-badge').count() >= 1)

        # 다른 기기 B: 새 닉네임 '수아빠' + 4자리 코드 1234 로 로그인
        ctxB, B = new_page(b, 'B')
        B.goto(BASE + qsrv); B.wait_for_selector('#af-name', timeout=12000)
        B.fill('#af-name', '수아빠'); B.fill('#af-handle', '수아빠'); B.fill('#af-pin', '1234')
        B.locator('[data-af="save"]').click()
        ok = wait_fn(B, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getActive() && window.__fcr.wallet.getActive().id === '수아파파' && window.__fcr.wallet.getActive().balance === 100000", 8000)
        check('다른 기기: 바꾼 닉네임 수아빠 + 4자리 코드(PIN)로 같은 계정 로그인 (id 수아파파 · 100,000코인)',
              ok, B.evaluate("({status: window.__fcr.srv.status, acc: window.__fcr.wallet.getActive()})"))
        check('다른 기기: 은행장 배지 🏦 유지', B.evaluate("window.__fcr.wallet.isBanker('수아파파') && window.__fcr.srv.isServerBanker()"))

        # B 를 수아맘 새 계정으로 갈아태워 게스트로 합류 준비
        B.evaluate("() => window.__fcr.srv.logout()")
        wait_fn(B, "() => !window.__fcr.srv.isLoggedIn()", 5000)
        B.locator('.btn-wallet').first.click(); B.wait_for_timeout(280)
        B.locator('#wallet-body [data-w="newacc"]').click(); B.wait_for_timeout(280)
        B.fill('#af-name', '수아맘'); B.fill('#af-handle', '수아맘')
        B.locator('.emoji-btn[data-emoji="👩"]').first.click(); B.fill('#af-pin', '5678')
        B.locator('[data-af="save"]').click()
        ok = wait_fn(B, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getActive() && window.__fcr.wallet.getActive().id === '수아맘'", 8000)
        check('다른 기기: 수아맘 새 계정 가입 (4자리 코드 5678)', ok, B.evaluate("({status: window.__fcr.srv.status, act: window.__fcr.wallet.getActiveId()})"))
        close = B.locator('.modal-backdrop [data-close]')
        if close.count():
            close.first.click(); B.wait_for_timeout(220)

        # ============================================================
        # 3) 온라인 방(WS): 이모지·한 줄 채팅 → 방장·게스트 모두 즉시 표시
        # ============================================================
        A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(220)
        A.locator('[data-lobby="online-create"]').click()
        ok = wait_fn(A, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && document.querySelectorAll('.rc-code span').length === 6", 12000)
        code = ''.join(A.locator('.rc-code span').all_inner_texts())
        check('방 만들기 (WS create · 6자리 코드)', ok and len(code) == 6, code)
        check('온라인 로비(방장): 채팅 바 표시', A.locator('#chat-dock').count() == 1 and A.locator('.chat-emoji').count() == 6)

        B.locator('[data-lobby="tab-online"]').first.click(); B.wait_for_timeout(220)
        B.fill('#join-code-input', code); B.locator('[data-lobby="online-join"]').click()
        ok = wait_fn(B, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.players.length >= 2", 12000)
        check('게스트 B: 방 코드로 참여', ok, B.evaluate("window.__fcr.S.online ? {mode: window.__fcr.S.mode, n: window.__fcr.S.online.players.length} : null"))
        wait_fn(A, "() => window.__fcr.S.online.players.length >= 2 && window.__fcr.S.online.players.some(p => p.name === '수아맘')", 6000)
        check('방장 화면에 게스트 수아맘 표시 · 게스트 채팅 바 표시',
              A.evaluate("window.__fcr.S.online.players.some(p => p.name === '수아맘')") and B.locator('#chat-dock').count() == 1)

        # 방장 A: 🔥 이모지 한 번에
        A.locator('[data-chat-emoji="🔥"]').click()
        okA = wait_fn(A, """() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some(e => e.querySelector('.cp-body').textContent === '🔥' && e.querySelector('.cp-name').textContent === '수아빠')""", 4000)
        okB = wait_fn(B, """() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some(e => e.querySelector('.cp-body').textContent === '🔥' && e.querySelector('.cp-name').textContent === '수아빠')""", 4000)
        check('방장 이모지 🔥 → 방장·게스트 모두 말풍선 표시', okA and okB, f'A={okA} B={okB}')
        check('게스트: 말풍선 pointer-events none (터치 안 막음)',
              B.evaluate("getComputedStyle(document.querySelector('#chat-pop-root .chat-pop')).pointerEvents") == 'none')

        # 게스트 B: '대박 ㅋㅋ' Enter 전송
        B.fill('#chat-input', '대박 ㅋㅋ'); B.locator('#chat-input').press('Enter')
        okA = wait_fn(A, """() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some(e => e.querySelector('.cp-body').textContent === '대박 ㅋㅋ' && e.querySelector('.cp-name').textContent === '수아맘')""", 4000)
        okB = wait_fn(B, """() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some(e => e.querySelector('.cp-body').textContent === '대박 ㅋㅋ' && e.querySelector('.cp-name').textContent === '수아맘')""", 4000)
        check('게스트 한 줄 채팅 "대박 ㅋㅋ" Enter → 방장·게스트 모두 말풍선', okA and okB, f'A={okA} B={okB}')
        check('게스트: 보내면 입력칸이 비워짐', B.locator('#chat-input').input_value() == '', B.locator('#chat-input').input_value())
        check('방장: 티커에 최근 채팅 표시', '대박 ㅋㅋ' in A.locator('#chat-ticker').inner_text(), A.locator('#chat-ticker').inner_text())
        dup = A.evaluate("Array.from(document.querySelectorAll('#chat-ticker .chat-tick')).filter(e => e.querySelector('.ct-text').textContent === '대박 ㅋㅋ').length")
        check('방장: 같은 채팅이 두 번 찍히지 않음 (중복 제거)', dup == 1, dup)
        no_overflow(A, '온라인 로비(방장)')
        no_overflow(B, '온라인 로비(게스트)')
        A.screenshot(path=os.path.join(OUT, 'v7-online-lobby-chat.png'))

        # 방장이 짝맞추기 시작 → 게임 중에도 채팅
        A.locator('[data-game="memory"]').click(); A.wait_for_timeout(260)
        A.locator('[data-opt="size"][data-val=\'"easy"\']').click(); A.wait_for_timeout(160)
        A.locator('[data-gsm="start"]').click()
        ok = wait_fn(B, "() => window.__fcr.S.screen === 'game' && !!(window.__fcr.S.session && window.__fcr.S.session.view)", 8000)
        check('온라인 짝맞추기 시작 → 게스트도 게임 화면', ok)
        A.wait_for_timeout(350)
        check('게임 화면: 양쪽 다 채팅 바 유지', A.locator('#chat-dock').count() == 1 and B.locator('#chat-dock').count() == 1)

        B.locator('[data-chat-emoji="😂"]').click()
        okA = wait_fn(A, """() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some(e => e.querySelector('.cp-body').textContent === '😂')""", 4000)
        check('게임 중: 게스트 이모지 😂 → 방장 화면 말풍선', okA)
        A.fill('#chat-input', '화이팅!'); A.locator('#chat-input').press('Enter')
        okB = wait_fn(B, """() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some(e => e.querySelector('.cp-body').textContent === '화이팅!')""", 4000)
        check('게임 중: 방장 한 줄 채팅 → 게스트 화면 말풍선', okB)
        no_overflow(A, '게임 화면(방장)+채팅바')
        no_overflow(B, '게임 화면(게스트)+채팅바')
        A.screenshot(path=os.path.join(OUT, 'v7-online-game-host.png'))
        B.screenshot(path=os.path.join(OUT, 'v7-online-game-guest.png'))

        A.wait_for_timeout(3500)
        check('게임 중 말풍선도 ~3초 뒤 자동 사라짐 (방장)', A.locator('#chat-pop-root .chat-pop').count() == 0, A.locator('#chat-pop-root .chat-pop').count())
        check('게임 중 티커는 남아 있음', A.locator('#chat-ticker .chat-tick').count() >= 1)

        # 게임 → 로비 → 나가기: 채팅 바 표시/숨김
        A.locator('[data-g="back"]').click(); A.wait_for_timeout(220)
        if A.locator('[data-cf="ok"]').count():
            A.locator('[data-cf="ok"]').click()
        wait_fn(A, "() => window.__fcr.S.screen === 'lobby'", 5000); A.wait_for_timeout(250)
        check('게임 → 온라인 로비: 채팅 바 그대로 표시', A.locator('#chat-dock').count() == 1)

        B.locator('[data-lobby="leave-room"]').click(); B.wait_for_timeout(220)
        if B.locator('[data-cf="ok"]').count():
            B.locator('[data-cf="ok"]').click()
        okB = wait_fn(B, "() => window.__fcr.S.online === null", 5000); B.wait_for_timeout(200)
        check('게스트 나가기 → 오프라인 로비 · 채팅 바 숨김', okB and B.locator('#chat-dock').count() == 0)
        wait_fn(A, "() => window.__fcr.S.online && window.__fcr.S.online.players.length === 1", 6000)

        A.locator('[data-lobby="leave-room"]').click(); A.wait_for_timeout(220)
        if A.locator('[data-cf="ok"]').count():
            A.locator('[data-cf="ok"]').click()
        okA = wait_fn(A, "() => window.__fcr.S.online === null && window.__fcr.S.mode === 'local'", 5000); A.wait_for_timeout(200)
        check('방장 방 닫기 → 로컬 모드 · 채팅 바 숨김', okA and A.locator('#chat-dock').count() == 0)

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
print(f'fcr-v7 E2E: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
