# -*- coding: utf-8 -*-
"""fcr-v16 이전 방 자동 복귀 무한 로딩 재현·회귀 테스트
로컬 임시 card-room-server(임시 SQLite DB)만 사용한다 — 운영 DB·운영 서버는 건드리지 않는다.

Case 1: 저장된 방이 서버에 없음(96QZY9, role host) → 로딩이 멈추지 않고 즉시 닫히며
        fcr_active_room_v1 정리 · 로비 정상 · 재로드 시 다시 뜨지 않음
Case 2: 서버 응답 무응답(가짜 지연 WebSocket) →
        2a. 취소 버튼('취소하고 로비로')이 보이고 누르면 즉시 닫히며 정리
        2b. 안 누르면 5초 안팎에 자동 종료 + autoRestore:false (다음 앱 로드 시 자동 복귀 안 함)
        2c. 로비 배너의 '이전 방으로 복귀' 수동 버튼은 살아 있고, 실제 서버의 room_not_found 로 정리됨
        (guest 역할도 동일하게 취소 버튼 동작)
Case 3: 살아있는 방(host·guest)으로의 자동 복귀는 기존처럼 정상 동작
"""
import os, sys, json, time, socket, tempfile, subprocess, shutil, re, urllib.request, urllib.parse, threading, functools, http.server
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
os.chdir(ROOT)
SERVER_DIR = os.path.abspath(os.path.join(ROOT, '..', 'card-room-server'))
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
os.makedirs(OUT, exist_ok=True)
ROOM_KEY = 'fcr_active_room_v1'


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
    td = tempfile.mkdtemp(prefix='cardroom-v16-')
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
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.1f}s]", name, '' if cond else ('— ' + str(detail)[:500]), flush=True)


def wait_fn(pg, expr, timeout=10000):
    try:
        pg.wait_for_function(expr, timeout=timeout)
        return True
    except Exception:
        return False


# 관찰용 init 스크립트 — 로딩창이 뜬/닫힌 시각과 토스트 문구를 기록하고,
# localStorage fcr_test_ws==='stall' 이면 WebSocket 이 열리기만 하고 아무 응답도 하지 않는 가짜 소켓으로 바꾼다.
OBS_SCRIPT = r"""
(() => {
  window.__fcrLog = { loads: [], shows: [], closes: [], toasts: [], _has: false, _toasts: new Set() };
  setInterval(() => {
    const box = document.querySelector('.modal .loading-box');
    if (box && !window.__fcrLog._has) window.__fcrLog.shows.push({ t: Date.now(), text: box.textContent || '' });
    if (!box && window.__fcrLog._has) window.__fcrLog.closes.push(Date.now());
    window.__fcrLog._has = !!box;
    document.querySelectorAll('#toast-root .toast').forEach((el) => {
      const s = el.textContent || '';
      if (!window.__fcrLog._toasts.has(s)) { window.__fcrLog._toasts.add(s); window.__fcrLog.toasts.push(s); }
    });
  }, 25);

  const Orig = window.WebSocket;
  function StallWS(url) {
    this.url = url; this.readyState = 0;
    this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
    const self = this;
    setTimeout(() => {
      if (self.readyState !== 0) return;
      self.readyState = 1;
      if (self.onopen) self.onopen({});
    }, 15);
  }
  StallWS.prototype.send = function () { /* 응답 없음 */ };
  StallWS.prototype.close = function (code) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    const self = this;
    setTimeout(() => { if (self.onclose) self.onclose({ code: code || 1000, reason: '' }); }, 10);
  };
  StallWS.prototype.addEventListener = function () {};
  function Wrapped(url, p) {
    let stall = false;
    try { stall = localStorage.getItem('fcr_test_ws') === 'stall'; } catch (e) {}
    if (stall) return new StallWS(url);
    return new Orig(url, p);
  }
  Wrapped.OPEN = 1; Wrapped.CLOSED = 3; Wrapped.CONNECTING = 0; Wrapped.CLOSING = 2;
  Wrapped.prototype = Orig.prototype;
  window.WebSocket = Wrapped;
})();
"""

STATE_JS = """() => ({
  mode: window.__fcr.S.mode,
  online: window.__fcr.S.online ? { code: window.__fcr.S.online.code, welcomed: !!window.__fcr.S.online.welcomed } : null,
  screen: window.__fcr.S.screen,
  modals: document.querySelectorAll('.modal-backdrop').length,
  loading: !!document.querySelector('.modal .loading-box'),
  cancelBtn: !!document.querySelector('[data-loading-cancel]'),
  cancelText: (document.querySelector('[data-loading-cancel]') || {}).textContent || '',
  saved: localStorage.getItem('fcr_active_room_v1'),
  log: (window.__fcrLog ? { shows: window.__fcrLog.shows.slice(-4), closes: window.__fcrLog.closes.slice(-4), toasts: window.__fcrLog.toasts.slice(-6) } : null),
  lobbyCards: document.querySelectorAll('.game-card').length,
})"""


def set_saved(pg, obj):
    pg.evaluate("([k, v]) => localStorage.setItem(k, v)", [ROOM_KEY, json.dumps(obj)])


def register(pg, name, handle, pin, emoji='👨'):
    pg.wait_for_selector('#af-name', timeout=12000)
    pg.fill('#af-name', name); pg.fill('#af-handle', handle)
    pg.locator(f'.emoji-btn[data-emoji="{emoji}"]').first.click(); pg.fill('#af-pin', pin)
    pg.locator('[data-af="save"]').click()
    return wait_fn(pg, f"() => window.__fcr.srv.isLoggedIn() && !!window.__fcr.wallet.getAccount('{handle}')", 9000)


NODE = find_node()
if not NODE:
    print('❌ Node 24를 찾지 못했어요 (card-room-server 실행에 필요)'); sys.exit(2)

proc = td = None
try:
    proc, SRV, td = start_server(NODE)
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
        ctx.add_init_script(OBS_SCRIPT)
        pg = ctx.new_page()

        def on_console(m):
            if m.type != 'error':
                return
            if re.search(r'Failed to load resource: the server responded with a status of (409|401|404)', m.text):
                return
            errors.append('console: ' + m.text)
        pg.on('console', on_console)
        pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))

        qsrv = '?server=' + urllib.parse.quote(SRV, safe='')
        pg.goto(BASE + qsrv)
        ok = register(pg, '수아파파', '수아파파', '1234', '👨')
        check('준비: 가입·서버 로그인', ok)
        token = pg.evaluate("localStorage.getItem('fcr_server_token_v1') || ''")
        check('준비: 서버 토큰 저장됨', len(token) > 10)

        # ============================================================
        # Case 1: 사라진 방 96QZY9 (role host) → 즉시 정리 · 로비 · 재발 없음
        # ============================================================
        set_saved(pg, {'code': '96QZY9', 'role': 'host', 'name': '수아파파', 'avatar': '👨', 'handle': '수아파파', 'updatedAt': int(time.time() * 1000), 'autoRestore': True})
        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = []; window.__fcrLog.toasts = []; window.__fcrLog._toasts = new Set();")
        pg.reload()
        ok = wait_fn(pg, "() => window.__fcrLog.closes.length > 0", 6000)
        st = pg.evaluate(STATE_JS)
        check('Case1: "이전 방 96QZY9 다시 여는 중…" 로딩이 떴다가 닫힘', ok and len(st['log']['shows']) >= 1 and '96QZY9' in st['log']['shows'][0]['text'], st['log'])
        if st['log']['shows'] and st['log']['closes']:
            dur = st['log']['closes'][0] - st['log']['shows'][0]['t']
            check('Case1: 로딩이 오래 붙잡지 않고 2.5초 안에 닫힘', dur <= 2500, f'{dur}ms')
        check('Case1: 로딩창·모달 닫힘', not st['loading'] and st['modals'] == 0, st)
        check('Case1: fcr_active_room_v1 정리됨', st['saved'] is None, st['saved'])
        check('Case1: 로비 정상 표시 (게임 카드 24개)', st['lobbyCards'] == 24 and st['mode'] == 'local' and st['online'] is None and st['screen'] == 'lobby', st)
        check('Case1: 친절한 안내 토스트(사라졌어요)', any('96QZY9' in t and '사라졌어요' in t for t in st['log']['toasts']), st['log']['toasts'])
        pg.screenshot(path=os.path.join(OUT, 'v16-case1-lobby-after-missing-room.png'))

        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = [];")
        pg.reload(); pg.wait_for_timeout(1800)
        st = pg.evaluate(STATE_JS)
        check('Case1: 재로드 시 다시 뜨지 않음 (로딩 0회 · 로비 유지)', len(st['log']['shows']) == 0 and st['lobbyCards'] == 24 and st['saved'] is None and st['modals'] == 0, st['log'])

        # ============================================================
        # Case 2b: 서버 무응답 + 취소 안 누름 → 5초 안팎 자동 종료 + autoRestore:false
        # ============================================================
        pg.evaluate("localStorage.setItem('fcr_test_ws', 'stall')")
        set_saved(pg, {'code': 'ZZZ999', 'role': 'host', 'name': '수아파파', 'avatar': '👨', 'handle': '수아파파', 'updatedAt': int(time.time() * 1000), 'autoRestore': True})
        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = []; window.__fcrLog.toasts = []; window.__fcrLog._toasts = new Set();")
        pg.reload()
        ok = wait_fn(pg, "() => window.__fcrLog.closes.length > 0", 9000)
        st = pg.evaluate(STATE_JS)
        check('Case2b: 무응답 → 로딩이 저절로 닫힘', ok and len(st['log']['shows']) == 1 and not st['loading'], st['log'])
        if st['log']['shows'] and st['log']['closes']:
            dur = st['log']['closes'][0] - st['log']['shows'][0]['t']
            check('Case2b: 5초 안팎(4.3~6.8초)에 종료', 4300 <= dur <= 6800, f'{dur}ms')
        else:
            check('Case2b: 5초 안팎(4.3~6.8초)에 종료', False, 'no show/close log')
        saved = json.loads(st['saved']) if st['saved'] else None
        check('Case2b: 저장된 방은 남기되 autoRestore:false', bool(saved) and saved.get('autoRestore') is False and saved.get('code') == 'ZZZ999', saved)
        check('Case2b: 안내 토스트(응답이 없어)', any('응답이 없어' in t or '자동 복귀' in t for t in st['log']['toasts']), st['log']['toasts'])
        check('Case2b: 로비 정상 (모달 0 · 카드 24)', st['modals'] == 0 and st['lobbyCards'] == 24 and st['mode'] == 'local', st)

        # 다음 로드에서는 자동 복귀를 건너뛴다
        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = [];")
        pg.reload(); pg.wait_for_timeout(1800)
        st = pg.evaluate(STATE_JS)
        check('Case2b: 다음 앱 로드 때 자동 복귀를 다시 시도하지 않음', len(st['log']['shows']) == 0 and st['modals'] == 0 and st['lobbyCards'] == 24, st['log'])

        # 2c: 온라인 탭 배너의 수동 '이전 방으로 복귀' 버튼 → 실제 서버 room_not_found → 정리
        pg.evaluate("localStorage.removeItem('fcr_test_ws')")
        pg.locator('[data-lobby="tab-online"]').first.click(); pg.wait_for_timeout(250)
        banner = pg.locator('[data-lobby="restore-room"]').count()
        check('Case2c: 로비에 수동 "이전 방으로 복귀" 배너 유지', banner >= 1, banner)
        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = []; window.__fcrLog.toasts = []; window.__fcrLog._toasts = new Set();")
        pg.locator('[data-lobby="restore-room"]').first.click()
        ok = wait_fn(pg, "() => localStorage.getItem('fcr_active_room_v1') === null && !document.querySelector('.modal .loading-box')", 6000)
        pg.wait_for_timeout(200)
        st = pg.evaluate(STATE_JS)
        check('Case2c: 수동 복귀 → 실제 room_not_found 로 정리·로딩 닫힘', ok and st['saved'] is None and not st['loading'] and st['modals'] == 0, st)

        # ============================================================
        # Case 2a: guest 역할 + 무응답 → 취소 버튼('취소하고 로비로') 즉시 닫힘
        # ============================================================
        pg.evaluate("localStorage.setItem('fcr_test_ws', 'stall')")
        set_saved(pg, {'code': 'ZZZ999', 'role': 'guest', 'name': '수아파파', 'avatar': '👨', 'handle': '수아파파', 'updatedAt': int(time.time() * 1000), 'autoRestore': True})
        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = []; window.__fcrLog.toasts = []; window.__fcrLog._toasts = new Set();")
        pg.reload()
        shown = wait_fn(pg, "() => !!document.querySelector('[data-loading-cancel]')", 4000)
        st = pg.evaluate(STATE_JS)
        check('Case2a: guest 자동 복귀 로딩에 취소 버튼 표시', shown and '취소하고 로비로' in st['cancelText'], st.get('cancelText'))
        ov = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check('Case2a: 취소 버튼 로딩창 390×844 가로 넘침 없음', ov <= 1, f'overflow={ov}')
        pg.screenshot(path=os.path.join(OUT, 'v16-case2-cancel-button.png'))
        t_click = time.time()
        pg.locator('[data-loading-cancel]').click()
        pg.wait_for_timeout(250)
        st = pg.evaluate(STATE_JS)
        check('Case2a: 취소 누르면 즉시 로딩 닫힘', not st['loading'] and st['modals'] == 0, st)
        check('Case2a: 취소 시 저장된 방·상태 정리', st['saved'] is None and st['mode'] == 'local' and st['online'] is None, st)
        check('Case2a: 취소 안내 토스트', any('취소' in t for t in st['log']['toasts']), st['log']['toasts'])
        pg.wait_for_timeout(1500)
        st = pg.evaluate(STATE_JS)
        check('Case2a: 뒤늦은 응답·소켓 종료가 로딩을 다시 열지 않음', not st['loading'] and st['modals'] == 0 and len(st['log']['shows']) == 1, st['log'])
        check('Case2a: 취소 후 로비 정상', st['lobbyCards'] == 24 and st['mode'] == 'local', st)
        pg.evaluate("localStorage.removeItem('fcr_test_ws')")

        # ============================================================
        # Case 3: 살아있는 방으로의 자동 복귀 (host · guest)
        # ============================================================
        pg.reload(); pg.wait_for_selector('.game-card', timeout=8000)
        pg.locator('[data-lobby="tab-online"]').first.click(); pg.wait_for_timeout(200)
        pg.locator('[data-lobby="online-create"]').click()
        ok = wait_fn(pg, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && window.__fcr.S.online.code && window.__fcr.S.online.code.length === 6", 10000)
        code = pg.evaluate("window.__fcr.S.online ? window.__fcr.S.online.code : ''")
        check('Case3: 방 만들기', ok and len(code) == 6, code)

        pg.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = []; window.__fcrLog.toasts = []; window.__fcrLog._toasts = new Set();")
        pg.reload()
        ok = wait_fn(pg, f"() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && window.__fcr.S.online.code === '{code}' && !document.querySelector('.modal .loading-box')", 8000)
        st = pg.evaluate(STATE_JS)
        check('Case3: 방장 자동 복귀 정상 (같은 코드·로딩 닫힘)', ok and st['modals'] == 0 and st['loading'] is False, st)
        check('Case3: 방장 복귀 후 autoRestore 되살아남', bool(st['saved']) and json.loads(st['saved']).get('autoRestore') is True, st['saved'])

        # 손님 기기: 새 컨텍스트로 가입 후 초대 링크로 참여 → 새로고침 자동 복귀
        ctxB = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
        ctxB.add_init_script(OBS_SCRIPT)
        B = ctxB.new_page()
        B.on('console', lambda m: errors.append('B console: ' + m.text) if (m.type == 'error' and not re.search(r'status of (409|401|404)', m.text)) else None)
        B.on('pageerror', lambda e: errors.append(f'B pageerror: {e}'))
        B.goto(BASE + qsrv + f'&room={code}')
        okb = register(B, '수아맘', '수아맘', '5678', '👩')
        check('Case3: 손님 가입', okb)
        jc = wait_fn(B, "() => !!document.querySelector('[data-jc=\"join\"]')", 5000)
        if jc:
            B.locator('[data-jc="join"]').click()
        else:
            B.locator('[data-lobby="tab-online"]').first.click(); B.wait_for_timeout(200)
            B.fill('#join-code-input', code); B.locator('[data-lobby="online-join"]').click()
        okb = wait_fn(B, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.welcomed", 10000)
        check('Case3: 손님 방 참여', okb)
        savedB = B.evaluate("localStorage.getItem('fcr_active_room_v1')")
        check('Case3: 손님 방 기록 저장(role guest)', bool(savedB) and json.loads(savedB).get('role') == 'guest', savedB)

        B.evaluate("window.__fcrLog.shows = []; window.__fcrLog.closes = []; window.__fcrLog.toasts = []; window.__fcrLog._toasts = new Set();")
        B.reload()
        okb = wait_fn(B, f"() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.welcomed && window.__fcr.S.online.code === '{code}' && !document.querySelector('.modal .loading-box')", 9000)
        stb = B.evaluate(STATE_JS)
        check('Case3: 손님 자동 복귀 정상 (환영 후 로딩 닫힘)', okb and stb['modals'] == 0 and stb['loading'] is False, stb)
        okA = wait_fn(pg, "() => window.__fcr.S.online && window.__fcr.S.online.players.length >= 2", 5000)
        check('Case3: 방장 화면에 돌아온 손님 반영', okA, pg.evaluate("window.__fcr.S.online ? window.__fcr.S.online.players.length : -1"))
        B.screenshot(path=os.path.join(OUT, 'v16-case3-guest-restored.png'))

        # 정리: 방 닫기
        pg.locator('[data-lobby="leave-room"]').click(); pg.wait_for_timeout(200)
        if pg.locator('[data-cf="ok"]').count(): pg.locator('[data-cf="ok"]').click()
        wait_fn(pg, "() => window.__fcr.S.online === null && window.__fcr.S.mode === 'local'", 5000)
        ctxB.close(); ctx.close(); b.close()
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
print(f'fcr-v16 복귀 E2E: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
