# -*- coding: utf-8 -*-
"""놀이방 fcr-v9 E2E
1) 로컬(?server=off, 390×844)
   - 로비 25게임 카드 + NEW 배지 5종 + 카테고리 칩(전체 25 · 화투 · 트럼프 · 보드·퍼즐 · 파티·퀴즈) 필터
   - ⇄ 카드 정리 버튼: 원카드(무늬순↔숫자순) · 고스톱(기본→월순→광·열·띠·피→기본) — 실제 버튼 클릭 · DOM 손패 순서 = 정렬 기대값 · 엔진 손패 불변
   - 신규 5종(💣 지뢰찾기 배틀 · 🔴 사목 · 🕵️ 라이어 게임 · 🔤 초성 퀴즈 · 🎨 그림 퀴즈) 실제 UI 클릭 진행/상호작용/가로 넘침 0/콘솔 에러 0 + 스크린샷
2) 온라인 방(임시 card-room-server + 폰 2대): 그림 퀴즈 획(stroke) WS relay 실시간 동기화 + 채팅 입력창 정답 액션 처리 + 다음 출제자 교대
"""
import os, sys, re, json, time, socket, tempfile, subprocess, shutil, urllib.request, urllib.parse, threading, functools, http.server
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
    for c in [os.environ.get('NODE_BIN'), shutil.which('node'), '/opt/homebrew/opt/node@24/bin/node',
              '/workspace/.scratch/node24/node-v24.24.0-linux-x64/bin/node']:
        if c and os.path.exists(c):
            return c
    return None


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def start_server(node):
    port = free_port()
    td = tempfile.mkdtemp(prefix='cardroom-v9-')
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
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.1f}s]", name, '' if cond else ('— ' + str(detail)[:700]), flush=True)


def wait_fn(pg, expr, timeout=8000, arg=None):
    try:
        pg.wait_for_function(expr, arg=arg, timeout=timeout)
        return True
    except Exception:
        return False


def new_page(b, tag):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()

    def on_console(m):
        if m.type != 'error':
            return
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


def dismiss_curtain(pg):
    if pg.locator('.curtain').count():
        pg.locator('.curtain [data-g="curtain"]').first.click()
        pg.wait_for_timeout(180)


def start_game_ui(pg, gid, pin='1234'):
    pg.locator(f'[data-game="{gid}"]').first.click(); pg.wait_for_timeout(240)
    txt = pg.locator('.modal-backdrop').last.inner_text()
    pg.locator('[data-gsm="start"]').first.click(); pg.wait_for_timeout(240)
    if pg.locator('.pin-input').count():
        pins = pg.locator('.pin-input')
        for i in range(pins.count()):
            pins.nth(i).fill(pin)
        pg.locator('[data-pin-act="ok"]').click(); pg.wait_for_timeout(240)
    wait_fn(pg, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.state", 6000)
    pg.wait_for_timeout(120)
    return txt


# 로컬: 봇 차례(연속)를 즉시 엔진 액션으로 진행해 사람 차례(가림막) 또는 게임 끝에서 멈춘다
ADVANCE_BOTS = """() => {
  const f = window.__fcr; if (!f || !f.S.session) return { n: 0, err: 'no session' };
  const s = f.S.session; const g = s.game; const st = s.state;
  clearTimeout(s.botTimer); s.botThinking = null; s.botPendingActor = null;
  let n = 0, err = null;
  while (st.phase !== 'done' && n < 80) {
    const a = g.actorId(st);
    if (!a) break;
    const m = f.S.local.seats.find((x) => x.id === a);
    if (!m || !m.bot) break;
    const act = g.bot(st);
    if (!act) { err = 'no bot action @' + st.phase; break; }
    const r = g.action(st, a, act);
    if (!r || r.ok === false) { err = JSON.stringify(r || 'rejected') + ' @' + st.phase + ' ' + JSON.stringify(act); break; }
    n++;
  }
  f.localSync();
  clearTimeout(s.botTimer); s.botThinking = null; s.botPendingActor = null;
  return { n, err, phase: st.phase };
}"""


def advance_bots(pg):
    return pg.evaluate(ADVANCE_BOTS)


def actor_is_bot(pg):
    return pg.evaluate("""() => { const f = window.__fcr; const s = f.S.session; if (!s || !s.state) return false;
      const a = s.game.actorId(s.state); if (!a) return false;
      const m = f.S.local.seats.find((x) => x.id === a); return !!(m && m.bot); }""")


def cur_balance(pg):
    return pg.evaluate("() => window.__fcr.wallet.getActive().balance")


ONECARD_SETUP = """(a) => {
  const f = window.__fcr; const s = f.S.session; const st = s.state;
  const me = f.S.local.seats.find((x) => !x.bot).id;
  const full = ['2S','3S','4S','5S','6S','7S','8S','9S','10S','JS','QS','KS','AS',
    '2H','3H','4H','5H','6H','7H','8H','9H','10H','JH','QH','KH','AH',
    '2D','3D','4D','5D','6D','7D','8D','9D','10D','JD','QD','KD','AD',
    '2C','3C','4C','5C','6C','7C','8C','9C','10C','JC','QC','KC','AC','BJ','CJ'];
  st.discard = [a.top]; st.suitOverride = null; st.pendingAttack = 0; st.phase = 'play'; st.dir = 1;
  st.hands[me] = a.hand.slice();
  const others = st.ids.filter((x) => x !== me);
  const pool = full.filter((c) => !a.hand.includes(c) && c !== a.top);
  for (const o of others) st.hands[o] = pool.splice(0, 5);
  st.deck = pool;
  st.curIdx = st.ids.indexOf(me); st.nextIdx = (st.curIdx + 1) % st.ids.length;
  st.oneCardSafe = st.oneCardSafe || {}; for (const id of st.ids) st.oneCardSafe[id] = false;
  st.log = st.log.slice(-3);
  const ss = f.S.session; ss.botThinking = null; ss.botPendingActor = null; clearTimeout(ss.botTimer);
  ss.unveiledId = me; ss.viewerId = me; ss.curtainDelayDone = true; window.__fcr.S.curtain = false;
  f.localSync();
  return { me, ids: st.ids, playable: s.view.playable, top: s.view.top };
}"""


def drag(pg, pts):
    pg.mouse.move(pts[0][0], pts[0][1])
    pg.mouse.down()
    for x, y in pts[1:]:
        pg.mouse.move(x, y, steps=4)
    pg.mouse.up()
    pg.wait_for_timeout(220)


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
        # 1) 로컬: 로비 25게임 + 카테고리 칩 + ⇄ 카드 정리 + 신규 5종
        # ============================================================
        ctxL, L = new_page(b, 'L')
        L.goto(BASE + '?server=off')
        L.wait_for_selector('#af-name', timeout=12000)
        L.fill('#af-name', '나비'); L.fill('#af-handle', '나비'); L.locator('.emoji-btn[data-emoji="👨"]').first.click(); L.fill('#af-pin', '1234')
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.accounts().length === 1 && !document.querySelector('#af-name')", 6000)
        check('로컬: 계정 생성', ok)
        for _ in range(3):
            L.locator('[data-lobby="bot-add"]').first.click(); L.wait_for_timeout(120)
        seats = L.evaluate("() => window.__fcr.S.local.seats.map((s) => ({ id: s.id, bot: !!s.bot }))")
        me_id = next(s['id'] for s in seats if not s['bot'])
        check('로컬: 가족 1명 + AI 봇 3명 = 4명 자리', len(seats) == 4 and sum(1 for s in seats if s['bot']) == 3, seats)

        # --- 1-1. 로비 25게임 · NEW 배지 · 카테고리 칩 ---
        lobby = L.locator('#screen').inner_text()
        cards = L.locator('.game-card').count()
        new_badges = L.locator('.game-card .gc-new').count()
        new5_ok = all(L.locator(f'.game-card[data-game="{gid}"] .gc-new').count() == 1 for gid in ['minesweeper', 'connect4', 'liar', 'chosung', 'drawquiz'])
        check('로비: 게임 카드 25개 · "25가지" 문구 · 신규 5종 모두 NEW 배지', cards == 25 and '25가지' in lobby and new5_ok and new_badges >= 5, {'cards': cards, 'new': new_badges})
        chips = [t.strip() for t in L.locator('.cat-chips .cat-chip').all_inner_texts()]
        check('로비: 카테고리 칩 5개 (전체 25 · 화투 · 트럼프 · 보드·퍼즐 · 파티·퀴즈)', chips == ['전체 25', '화투', '트럼프', '보드·퍼즐', '파티·퀴즈'], chips)
        cat_counts = {}
        for cat, expect in [('화투', 2), ('트럼프', 8), ('보드·퍼즐', 10), ('파티·퀴즈', 5), ('전체 25', 25)]:
            L.locator(f'.cat-chips .cat-chip:has-text("{cat}")').first.click(); L.wait_for_timeout(140)
            cat_counts[cat] = L.locator('.game-card').count()
        check('로비: 카테고리 칩 필터 — 화투 2 · 트럼프 8 · 보드·퍼즐 10 · 파티·퀴즈 5 · 전체 25',
              cat_counts == {'화투': 2, '트럼프': 8, '보드·퍼즐': 10, '파티·퀴즈': 5, '전체 25': 25}, cat_counts)
        no_overflow(L, '로비 25게임')
        L.screenshot(path=os.path.join(OUT, 'v9-lobby-24.png'), full_page=True)

        # --- 1-2. ⇄ 카드 정리: 원카드 (무늬순 ↔ 숫자순) ---
        L.evaluate("() => window.__fcr.startGame('onecard', {})"); L.wait_for_timeout(220)
        dismiss_curtain(L)
        L.evaluate(ONECARD_SETUP, {'top': '5C', 'hand': ['2H', 'AS', '9S', '10S', '7D']})
        L.wait_for_timeout(160)
        oc = L.evaluate("""async () => { const m = await import('./src/cardsort.js'); const c = await import('./src/cards.js');
          const f = window.__fcr; const s = f.S.session; const st = s.state; const me = s.viewerId;
          return { suit: m.sortHandForDisplay('onecard', st.hands[me], 'suit').map((x) => c.cardName(x)),
            num: m.sortHandForDisplay('onecard', st.hands[me], 'num').map((x) => c.cardName(x)),
            hand: st.hands[me].slice(), playable: s.view.playable.slice(), btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '',
            dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')) }; }""")
        check('카드 정리(원카드): ⇄ 정리 버튼 · 기본 무늬순(♠♥♦♣)대로 DOM 손패 정렬 · 엔진 손패 순서는 그대로',
              '⇄ 정리' in oc['btn'] and '무늬순' in oc['btn'] and oc['dom'] == oc['suit'] and oc['dom'] != oc['num'] and oc['hand'] == ['2H', 'AS', '9S', '10S', '7D'], oc)
        L.locator('#game-root .sort-btn').click(); L.wait_for_timeout(200)
        oc2 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const me = s.viewerId;
          return { btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '',
            dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')),
            hand: st.hands[me].slice(), playable: s.view.playable.slice() }; }""")
        check('카드 정리(원카드): 버튼 클릭 → 숫자순(A~K) 토글 · DOM 손패 = 숫자순 · 엔진 손패/playable 불변',
              '숫자순' in oc2['btn'] and oc2['dom'] == oc['num'] and oc2['hand'] == oc['hand'] and oc2['playable'] == oc['playable'], oc2)
        L.locator('#game-root .myhand-wrap').scroll_into_view_if_needed(); L.wait_for_timeout(150)
        L.screenshot(path=os.path.join(OUT, 'v9-card-sort.png'))
        L.locator('#game-root .sort-btn').click(); L.wait_for_timeout(200)
        oc3 = L.evaluate("() => ({ btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '', dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')) })")
        check('카드 정리(원카드): 한 번 더 누르면 무늬순으로 복귀', '무늬순' in oc3['btn'] and oc3['dom'] == oc['suit'], oc3)
        L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(150)

        # --- 1-3. ⇄ 카드 정리: 고스톱 (기본 → 월순 → 광·열·띠·피 → 기본) ---
        gs = L.evaluate("""() => { const f = window.__fcr; const me = f.S.local.seats.find((x) => !x.bot).id;
          for (let i = 0; i < 16; i++) {
            if (f.S.session) f.backToLobby();
            const o = { ...f.loadSavedOpts(f.GAME_BY_ID.gostop), gwangSellMode: 'auto', speed: 'fast' };
            f.startGame('gostop', o);
            const s = f.S.session; const st = s.state;
            if (st.phase === 'play' && st.ids.includes(me)) {
              clearTimeout(s.botTimer); s.botThinking = null; s.botPendingActor = null;
              s.unveiledId = me; s.viewerId = me; s.view = s.game.view(st, me); f.S.curtain = false; f.renderGameScreen();
              return { ok: true, me, hand: st.hands[me].slice() };
            }
          }
          return { ok: false, me }; }""")
        gs_exp = L.evaluate("""async () => { const m = await import('./src/cardsort.js'); const h = await import('./src/hwatu.js');
          const s = window.__fcr.S.session; const st = s.state; const me = s.viewerId;
          const arr = st.hands[me];
          return { deal: arr.map((c) => h.getHwatu(c).name), month: m.sortHwatuCards(arr, 'month').map((c) => h.getHwatu(c).name),
            kind: m.sortHwatuCards(arr, 'kind').map((c) => h.getHwatu(c).name),
            dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')),
            btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '', hand: st.hands[me].slice() }; }""")
        check('카드 정리(고스톱): ⇄ 정리 버튼 · 기본(딜링 순) 그대로 표시',
              gs['ok'] and '⇄ 정리' in gs_exp['btn'] and '기본' in gs_exp['btn'] and gs_exp['dom'] == gs_exp['deal'], gs_exp)
        L.locator('#game-root .sort-btn').click(); L.wait_for_timeout(220)
        gs_m = L.evaluate("() => ({ btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '', dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')) })")
        check('카드 정리(고스톱): 1번 클릭 → 월순(1~12) · DOM 손패가 월순 정렬', '월순' in gs_m['btn'] and gs_m['dom'] == gs_exp['month'], gs_m)
        L.locator('#game-root .sort-btn').click(); L.wait_for_timeout(220)
        gs_k = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '',
            dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')), hand: st.hands[me_id_placeholder] }; }""".replace('me_id_placeholder', "'" + me_id + "'"))
        check('카드 정리(고스톱): 2번 클릭 → 광·열·띠·피 순 · DOM 손패가 그 순서', '광·열·띠·피' in gs_k['btn'] and gs_k['dom'] == gs_exp['kind'], gs_k)
        L.locator('#game-root .sort-btn').click(); L.wait_for_timeout(220)
        gs_d = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { btn: (document.querySelector('#game-root .sort-btn') || {}).textContent || '',
            dom: [...document.querySelectorAll('#game-root .hand-row .cardbtn')].map((b) => b.getAttribute('aria-label')), hand: st.hands['""" + me_id + """'].slice() }; }""")
        check('카드 정리(고스톱): 3번 클릭 → 기본(딜링 순) 복귀 · 엔진 손패 순서 불변',
              '기본' in gs_d['btn'] and gs_d['dom'] == gs_exp['deal'] and gs_d['hand'] == gs['hand'], gs_d)
        L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(150)

        # --- 1-4. 💣 지뢰찾기 배틀 ---
        modal = start_game_ui(L, 'minesweeper')
        check('지뢰찾기: 시작 모달 — 판 크기 3단(쉬움 6×6 · 보통 7×7 · 어려움 9×9) 안내',
              '지뢰찾기' in modal and '쉬움 6×6' in modal and '보통 7×7' in modal and '어려움 9×9' in modal, modal[:300])
        advance_bots(L); dismiss_curtain(L)
        ms0 = L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; const st = s.state; const v = s.view;
          return { rows: st.rows, cols: st.cols, mineCount: st.mineCount, actor: s.game.actorId(st), me: s.viewerId,
            cells: document.querySelectorAll('#game-root .ms-cell').length, closed: document.querySelectorAll('#game-root .ms-cell.closed').length,
            leak: v.cells.some((c) => !c.r && (c.mine || c.boom)) }; }""")
        check('지뢰찾기: 7×7(지뢰 8) 판 · 49칸 버튼 · 사람 차례 · 안 열린 칸 지뢰 비노출',
              ms0['rows'] == 7 and ms0['cols'] == 7 and ms0['mineCount'] == 8 and ms0['cells'] == 49 and ms0['closed'] == 49 and ms0['actor'] == ms0['me'] and ms0['leak'] is False, ms0)
        no_overflow(L, '지뢰찾기 배틀')
        L.locator('#game-root .ms-flagmode').click(); L.wait_for_timeout(160)
        fm = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { mode: st.flagMode[s.viewerId], view: s.view.flagMode, btn: (document.querySelector('#game-root .ms-flagmode') || {}).textContent || '' }; }")
        check('지뢰찾기: 🚩 깃발 모드 토글 ON (내 화면 설정 · 버튼 ON 표시)', fm['mode'] is True and fm['view'] is True and 'ON' in fm['btn'], fm)
        L.locator('#game-root .ms-cell.closed').nth(1).click(); L.wait_for_timeout(180)
        fl = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { flags: st.flags.filter(Boolean).length, actorSame: s.game.actorId(st) === s.viewerId,
            flaggedCells: document.querySelectorAll('#game-root .ms-cell.flagged').length, left: (document.querySelector('#game-root .ms-info-pill') || {}).textContent || '' }; }""")
        check('지뢰찾기: 깃발 꽂기 → 깃발 1개 · 차례 유지 · 남은 지뢰 7 표시',
              fl['flags'] == 1 and fl['actorSame'] and fl['flaggedCells'] == 1 and '7' in fl['left'], fl)
        L.screenshot(path=os.path.join(OUT, 'v9-minesweeper.png'))
        L.locator('#game-root .ms-flagmode').click(); L.wait_for_timeout(140)
        L.locator('#game-root .ms-cell.closed:not(.flagged)').first.click(); L.wait_for_timeout(220)
        op = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const me = f_seat();
          function f_seat() { return window.__fcr.S.local.seats.find((x) => !x.bot).id; }
          return { placed: st.minesPlaced, firstSafe: st.mines[0] === false, revealed: st.revealed.filter(Boolean).length,
            score: st.scores[me], openCells: document.querySelectorAll('#game-root .ms-cell.open').length, log: st.log.slice(-2).map((l) => l.t) }; }""")
        check('지뢰찾기: 첫 클릭 칸은 절대 안전(지뢰 0) · 칸 열림 · 점수 +1/+3 기록', op['placed'] and op['firstSafe'] and op['revealed'] >= 1 and op['score'] >= 1 and op['openCells'] >= 1, op)
        bal0 = cur_balance(L)
        fin = L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; const g = s.game; const st = s.state;
          const me = f.S.local.seats.find((x) => !x.bot).id;
          let n = 0, err = null;
          while (st.phase !== 'done' && n < 400) {
            const a = g.actorId(st);
            if (!a) { err = 'no actor'; break; }
            const m = f.S.local.seats.find((x) => x.id === a);
            let act;
            if (m && m.bot) act = g.bot(st);
            else { const i = st.revealed.findIndex((rv) => !rv); act = i >= 0 ? { type: 'reveal', i } : null; }
            if (!act) { err = 'no act'; break; }
            const r = g.action(st, a, act);
            if (!r || r.ok === false) { err = r; break; }
            n++;
          }
          f.localSync();
          const lg = [...document.querySelectorAll('.gamelog')].map((el) => ({ atBottom: el.scrollTop >= el.scrollHeight - el.clientHeight - 2, over: el.scrollHeight > el.clientHeight }));
          return { n, err, phase: st.phase, result: st.result, me, modal: (document.querySelector('.result-modal') || document.body).innerText.slice(0, 220), logs: lg }; }""")
        bal1 = cur_balance(L)
        check('지뢰찾기: 게임 종료 → 결과 모달 · 우승 보너스 델타가 지갑에 반영 · 로그 자동 스크롤',
              fin['phase'] == 'done' and not fin['err'] and '지뢰찾기 배틀 결과' in fin['modal'] and bal1 - bal0 == fin['result']['deltas'][me_id] and all((x['atBottom'] or not x['over']) for x in fin['logs']),
              {'fin': fin, 'delta': [bal0, bal1]})
        L.locator('[data-res="lobby"]').first.click(); L.wait_for_timeout(200)

        # --- 1-5. 🔴 사목 (Connect 4) ---
        started = False
        for _attempt in range(12):
            modal = start_game_ui(L, 'connect4')
            info = L.evaluate("() => { const s = window.__fcr.S.session; return { ids: s.state.ids, phase: s.state.phase }; }")
            if me_id in info['ids']:
                started = True; break
            L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(140)
        check('사목: 시작 모달 — 7×6·4개 먼저 잇기 안내 · 4명 중 2명만 대결(초과 인원은 관전)',
              '사목' in modal and '4개' in modal and started, {'modal': modal[:200], 'started': started})
        advance_bots(L); dismiss_curtain(L)
        c4 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { cols: document.querySelectorAll('#game-root .c4-col').length, cells: document.querySelectorAll('#game-root .c4-cell').length,
            cur: s.game.actorId(st), me: s.viewerId, spec: (document.querySelector('.gs-spectators') || {}).textContent || '' }; }""")
        check('사목: 7열×6행(42칸) 보드 · 사람 차례 · 👀 관전 2명 표시',
              c4['cols'] == 7 and c4['cells'] == 42 and c4['cur'] == c4['me'] and '관전' in c4['spec'], c4)
        no_overflow(L, '사목')
        c4b = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; let h = 0; for (let r = 0; r < 6; r++) if (st.board[r * 7 + 3]) h++; return { moves: st.moves, col3: h, discs: document.querySelectorAll('#game-root .c4-disc').length }; }")
        L.locator('#game-root .c4-col').nth(3).click(); L.wait_for_timeout(220)
        exp_row = 5 - c4b['col3']
        m1 = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { moves: st.moves, bottom: st.board[5 * 7 + 3], last: st.lastMove, disc: document.querySelectorAll('#game-root .c4-disc').length }; }")
        check('사목: 열 클릭 → 내 돌이 그 열의 맨 아래 빈칸까지 떨어짐(낙하 · moves +1)',
              m1['moves'] == c4b['moves'] + 1 and m1['last'] and m1['last']['col'] == 3 and m1['last']['pid'] == me_id and m1['last']['row'] == exp_row
              and m1['disc'] == c4b['discs'] + 1, {'before': c4b, 'after': m1, 'exp_row': exp_row})
        advance_bots(L); dismiss_curtain(L)
        m2 = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { moves: st.moves, cur: s.game.actorId(st), me: s.viewerId, discs: document.querySelectorAll('#game-root .c4-disc').length }; }")
        check('사목: 봇이 응수(2수째) → 다시 사람 차례', m2['moves'] == c4b['moves'] + 2 and m2['cur'] == m2['me'] and m2['discs'] == c4b['discs'] + 2, m2)
        L.wait_for_timeout(520)  # 낙하 애니메이션이 끝난 뒤 스크린샷
        L.screenshot(path=os.path.join(OUT, 'v9-connect4.png'))
        bal0 = cur_balance(L)
        fin = L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; const g = s.game; const st = s.state;
          let n = 0, err = null;
          while (st.phase !== 'done' && n < 80) {
            const a = g.actorId(st); const act = g.bot(st);
            if (!act) { err = 'no act'; break; }
            const r = g.action(st, a, act);
            if (!r || r.ok === false) { err = r; break; }
            n++;
          }
          f.localSync();
          return { n, err, phase: st.phase, result: st.result, winCells: document.querySelectorAll('#game-root .c4-cell.win').length,
            modal: (document.querySelector('.result-modal') || document.body).innerText.slice(0, 220) }; }""")
        bal1 = cur_balance(L)
        win_ok = (fin['result'] and len(fin['result']['winners']) == 1 and fin['winCells'] == 4) or (fin['result'] and not fin['result']['winners'] and fin['winCells'] == 0 and '무승부' in fin['result']['title'])
        check('사목: 승리/무승부까지 종료 · 승리 4알 하이라이트(win 4칸) · 결과 모달 · 델타 지갑 반영',
              fin['phase'] == 'done' and not fin['err'] and '사목 결과' in fin['modal'] and win_ok and bal1 - bal0 == fin['result']['deltas'][me_id],
              {'fin': fin, 'delta': [bal0, bal1]})
        L.locator('[data-res="lobby"]').first.click(); L.wait_for_timeout(200)

        # --- 1-6. 🕵️ 라이어 게임 ---
        bal0 = cur_balance(L)
        modal = start_game_ui(L, 'liar')
        check('라이어: 시작 모달 — 3~20명 · 역할 확인/힌트/투표/역전 규칙 안내',
              '라이어' in modal and '역할' in modal and '투표' in modal and '역전' in modal, modal[:300])
        seen_role = False; seen_vote = False
        for _step in range(90):
            ph = L.evaluate("() => { const s = window.__fcr.S.session; return s && s.state ? s.state.phase : 'none'; }")
            if ph == 'done':
                break
            if actor_is_bot(L):
                advance_bots(L); L.wait_for_timeout(60); continue
            dismiss_curtain(L)
            ph = L.evaluate("() => window.__fcr.S.session.state.phase")
            if ph == 'role':
                info = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const v = s.view; const me = s.viewerId;
                  return { isLiar: st.liarId === me, myIsLiar: v.myIsLiar, myWord: v.myWord, word: st.word, liarId: v.liarId,
                    leakWord: JSON.stringify(v).includes(st.word), stage: (document.querySelector('.liar-stage') || {}).innerText || '' }; }""")
                if not seen_role:
                    role_ok = ((info['myIsLiar'] is True and info['myWord'] is None and info['liarId'] is None and info['leakWord'] is False and '당신은 라이어' in info['stage'])
                               or (info['myIsLiar'] is False and info['myWord'] == info['word'] and info['liarId'] is None and info['word'] in info['stage']))
                    check('라이어: 역할 확인 화면 — 내 화면에만 역할 표시(라이어는 제시어 없음 · 시민은 제시어 · 상대에게 liarId 비노출)', role_ok, info)
                    L.screenshot(path=os.path.join(OUT, 'v9-liar.png'))
                    no_overflow(L, '라이어 게임(역할 확인)')
                    seen_role = True
                L.locator('#game-root button:has-text("확인했어요")').first.click(); L.wait_for_timeout(170)
            elif ph == 'hint':
                L.locator('#liar-hint-input').fill('배고플 때 생각나요')
                L.locator('#liar-hint-send').click(); L.wait_for_timeout(170)
            elif ph == 'vote':
                cnt = L.locator('#game-root .liar-vote-btn').count()
                if not seen_vote:
                    check('라이어: 투표 화면 — 자기 제외 참가자 버튼 표시', cnt == 3, cnt)
                    seen_vote = True
                L.locator('#game-root .liar-vote-btn').first.click(); L.wait_for_timeout(170)
            elif ph == 'liarGuess':
                is_me_liar = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return st.liarId === s.viewerId; }")
                if is_me_liar:
                    vg = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; const v = s.view; return { myWord: v.myWord, leak: JSON.stringify(v).includes(st.word), input: !!document.querySelector('#liar-guess-input') }; }")
                    check('라이어: 지목된 라이어 화면에도 제시어 숨김 · 역전 추측 입력칸 표시', vg['myWord'] is None and vg['leak'] is False and vg['input'], vg)
                    L.locator('#liar-guess-input').fill('없는단어')
                    L.locator('#liar-guess-send').click(); L.wait_for_timeout(180)
                else:
                    advance_bots(L); L.wait_for_timeout(80)
            else:
                break
        bal1 = cur_balance(L)
        liar_fin = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const v = s.view;
          return { phase: st.phase, hints: st.hints.length, word: st.word, revealWord: v.revealWord, result: st.result,
            modal: (document.querySelector('.result-modal') || document.body).innerText.slice(0, 260) }; }""")
        check('라이어: 역할 확인→힌트 4개→투표→(역전)→결과 완료 · 결과에 제시어·라이어 공개 · 델타 지갑 반영',
              liar_fin['phase'] == 'done' and liar_fin['hints'] == 4 and liar_fin['revealWord'] == liar_fin['word'] and '라이어 게임 결과' in liar_fin['modal']
              and liar_fin['word'] in liar_fin['modal'] and '라이어' in liar_fin['modal'] and bal1 - bal0 == liar_fin['result']['deltas'][me_id],
              {'fin': liar_fin, 'delta': [bal0, bal1]})
        L.locator('[data-res="lobby"]').first.click(); L.wait_for_timeout(200)

        # --- 1-7. 🔤 초성 퀴즈 ---
        # 봇 2명을 잠시 빼고 사람+봇1명(2인)으로 진행 — 힌트·오답 테스트가 사람 차례에 결정적으로 오도록
        for _ in range(2):
            L.locator('.seat-row.bot [data-lobby="seat-remove"]').first.click(); L.wait_for_timeout(140)
        seats_cho = L.evaluate("() => window.__fcr.S.local.seats.map((x) => ({ id: x.id, bot: !!x.bot }))")
        check('초성 준비: 봇 2명을 빼고 사람+봇1명(2인) 자리', len(seats_cho) == 2, seats_cho)
        bal0 = cur_balance(L)
        modal = start_game_ui(L, 'chosung')
        check('초성: 시작 모달 — 라운드 5판/10판 · 주제 선택 · 초성/힌트 규칙 안내',
              '초성' in modal and '5판' in modal and '10판' in modal and '힌트' in modal, modal[:300])
        cho_first = False; cho_hint_tested = False; cho_wrong_tested = False; cho_correct_tested = False
        for _step in range(200):
            ph = L.evaluate("() => { const s = window.__fcr.S.session; return s && s.state ? s.state.phase : 'none'; }")
            if ph == 'done':
                break
            if actor_is_bot(L):
                advance_bots(L); L.wait_for_timeout(50); continue
            dismiss_curtain(L)
            snap = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const v = s.view;
              return { word: st.word, chosung: st.chosung, round: st.round, hintUsed: st.hintUsed, display: v.display,
                leak: JSON.stringify(v).includes(st.word), actor: s.game.actorId(st), me: s.viewerId }; }""")
            if not cho_first:
                check('초성: 문제 화면 — 초성 공개 · 현재 문제 정답은 view/DOM에 없음(leak 0) · 1/5 문제',
                      snap['leak'] is False and snap['round'] == 0 and '초성' in L.locator('#game-root').inner_text(), snap)
                no_overflow(L, '초성 퀴즈')
                L.screenshot(path=os.path.join(OUT, 'v9-chosung.png'))
                cho_first = True
            if not cho_hint_tested and not snap['hintUsed']:
                L.locator('#game-root .cho-btns button:has-text("힌트")').first.click(); L.wait_for_timeout(180)
                h = L.evaluate("""async () => { const m = await import('./src/games/chosung.js'); const s = window.__fcr.S.session; const st = s.state; const v = s.view;
                  return { hintUsed: st.hintUsed, display: v.display, expected: [...st.word][0] + m.chosungOf(st.word).slice(1),
                    hinted: document.querySelectorAll('#game-root .cho-letter.hinted').length,
                    disabled: document.querySelector('#game-root .cho-btns button').disabled,
                    actorSame: s.game.actorId(st) === s.viewerId }; }""")
                check('초성: 💡 힌트 버튼 → 첫 글자 공개(첫 글자 + 나머지 초성) · 문제당 1회(버튼 비활성) · 차례 유지',
                      h['hintUsed'] is True and h['display'] == h['expected'] and h['hinted'] == 1 and h['disabled'] is True and h['actorSame'], h)
                cho_hint_tested = True
            if not cho_wrong_tested:
                L.locator('#cho-answer-input').fill('없는단어')
                L.locator('#cho-answer-send').click(); L.wait_for_timeout(220)
                w = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; const me = window.__fcr.S.local.seats.find((x) => !x.bot).id; return { tried: !!st.tried[me], logs: st.log.slice(-6).map((l) => l.t), round: st.round }; }")
                check('초성: 오답 → 땡! 기록 · 그 문제 시도 완료 · 다음 사람/문제로', any('땡!' in t for t in w['logs']) and (w['tried'] or w['round'] >= 1), w)
                cho_wrong_tested = True
            elif cho_hint_tested:
                L.locator('#cho-answer-input').fill(snap['word'])
                L.locator('#cho-answer-send').click(); L.wait_for_timeout(220)
                a = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { round: st.round, phase: st.phase, scores: st.scores, coins: st.coins, me: s.viewerId, logs: st.log.slice(-5).map((l) => l.t) }; }")
                ok_c = any('정답!' in t for t in a['logs']) and (a['phase'] == 'done' or a['round'] >= snap['round'] + 1)
                if ok_c:
                    cho_correct_tested = True
                if not ok_c:
                    check('초성: 정답 입력 → +1점·+500코인·다음 문제', ok_c, a)
            else:
                # 힌트 테스트를 아직 못 했고 이번 문제는 이미 힌트가 열려 있음 → 패스하고 다음 문제 기회를 노린다
                L.locator('#game-root .cho-btns button:has-text("패스")').first.click(); L.wait_for_timeout(200)
        bal1 = cur_balance(L)
        cho_fin = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { phase: st.phase, round: st.round, result: st.result, scores: st.scores, coins: st.coins,
            modal: (document.querySelector('.result-modal') || document.body).innerText.slice(0, 260) }; }""")
        check('초성: 힌트·오답·정답 상호작용 후 5판 종료 → 결과 모달 · 점수/코인/우승 보너스 정산 · 델타 지갑 반영',
              cho_first and cho_hint_tested and cho_wrong_tested and cho_correct_tested and cho_fin['phase'] == 'done' and cho_fin['round'] == 5
              and '초성 퀴즈 결과' in cho_fin['modal'] and bal1 - bal0 == cho_fin['result']['deltas'][me_id],
              {'fin': cho_fin, 'flags': [cho_first, cho_hint_tested, cho_wrong_tested, cho_correct_tested], 'delta': [bal0, bal1]})
        L.locator('[data-res="lobby"]').first.click(); L.wait_for_timeout(200)

        # --- 1-8. 🎨 그림 퀴즈 (패스 앤 플레이) ---
        # 봇 2명 다시 추가 → 4명 (4판)
        for _ in range(2):
            L.locator('[data-lobby="bot-add"]').first.click(); L.wait_for_timeout(120)
        seats_dq = L.evaluate("() => window.__fcr.S.local.seats.length")
        check('그림 퀴즈 준비: 봇 2명 다시 추가 → 4명 자리', seats_dq == 4, seats_dq)
        bal0 = cur_balance(L)
        started_draw = False; dstate = {}
        for _attempt in range(16):
            modal = start_game_ui(L, 'drawquiz')
            dstate = L.evaluate("() => { const s = window.__fcr.S.session; return { drawer: s.state.drawerId, phase: s.state.phase }; }")
            if dstate['drawer'] == me_id:
                started_draw = True; break
            L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(120)
        check('그림 퀴즈: 시작 모달 — 캔버스 그리기·채팅 정답·코인 안내 · 사람이 첫 출제자로 시작',
              '그림 퀴즈' in modal and '그리기' in modal and started_draw, {'modal': modal[:200], 'd': dstate})
        dismiss_curtain(L)
        dq = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { word: st.word, wordCard: (document.querySelector('#game-root .dq-wordcard') || {}).textContent || '',
            colors: document.querySelectorAll('#game-root .dq-color').length, tools: [...document.querySelectorAll('#game-root .dq-tool')].map((b) => b.textContent),
            canvas: !!document.querySelector('#dq-canvas'), actor: s.game.actorId(st), me: s.viewerId }; }""")
        check('그림 퀴즈: 출제자 화면 — 제시어 카드(본인만) · 5색 팔레트 · 굵기 2종·지우개·되돌리기·전체 지우기 · 캔버스',
              dq['word'] in dq['wordCard'] and dq['colors'] == 5 and dq['canvas'] and any('얇게' in t for t in dq['tools']) and any('굵게' in t for t in dq['tools'])
              and any('지우개' in t for t in dq['tools']) and any('되돌리기' in t for t in dq['tools']) and any('지우기' in t for t in dq['tools']), dq)
        box = L.locator('#dq-canvas').bounding_box()
        cw, ch = box['width'], box['height']; cx, cy = box['x'] + cw / 2, box['y'] + ch / 2
        drag(L, [(cx - cw * 0.2, cy), (cx - cw * 0.05, cy - ch * 0.15), (cx + cw * 0.1, cy + ch * 0.05), (cx + cw * 0.2, cy - ch * 0.1)])
        s1 = L.evaluate("() => { const st = window.__fcr.S.session.state; return { n: st.strokes.length, p: st.strokes[0] ? st.strokes[0].p.length : 0 }; }")
        check('그림 퀴즈: 캔버스 드래그 → 획(stroke) 1개가 게임 상태에 기록(좌표 배열)', s1['n'] == 1 and s1['p'] >= 2, s1)
        L.locator('#game-root .dq-color[data-dq-color="1"]').click(); L.wait_for_timeout(80)
        L.locator('#game-root .dq-tool[data-dq-width="1"]').click(); L.wait_for_timeout(80)
        drag(L, [(cx - cw * 0.15, cy + ch * 0.12), (cx, cy + ch * 0.2), (cx + cw * 0.15, cy + ch * 0.1)])
        s2 = L.evaluate("() => { const st = window.__fcr.S.session.state; return { n: st.strokes.length, c: st.strokes[1] && st.strokes[1].c, w: st.strokes[1] && st.strokes[1].w }; }")
        check('그림 퀴즈: 빨강·굵게 선택 후 두 번째 획 (c=1 · w=1)', s2['n'] == 2 and s2['c'] == 1 and s2['w'] == 1, s2)
        L.locator('#game-root .dq-tool[data-dq-eraser]').click(); L.wait_for_timeout(80)
        drag(L, [(cx, cy - ch * 0.1), (cx + cw * 0.05, cy + ch * 0.1)])
        s3 = L.evaluate("() => { const st = window.__fcr.S.session.state; return { n: st.strokes.length, e: st.strokes[2] && st.strokes[2].e }; }")
        check('그림 퀴즈: 🧽 지우개 획(e=true) 기록', s3['n'] == 3 and s3['e'] is True, s3)
        L.locator('#game-root .dq-tool:has-text("되돌리기")').click(); L.wait_for_timeout(180)
        L.locator('#game-root .dq-color[data-dq-color="2"]').click(); L.wait_for_timeout(80)
        drag(L, [(cx + cw * 0.1, cy - ch * 0.2), (cx + cw * 0.2, cy + ch * 0.15)])
        s4 = L.evaluate("() => { const st = window.__fcr.S.session.state; return { n: st.strokes.length, c: st.strokes[2] && st.strokes[2].c, e: st.strokes[2] && st.strokes[2].e }; }")
        check('그림 퀴즈: ↩ 되돌리기로 지우개 획 제거 후 파랑 획 추가', s4['n'] == 3 and s4['c'] == 2 and s4['e'] is False, s4)
        leakv = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const other = st.ids.find((id) => id !== st.drawerId);
          const v = s.game.view(st, other); return { strokes: v.strokes.length, word: v.word, leak: JSON.stringify(v).includes(st.word) }; }""")
        check('그림 퀴즈: 다른 사람 뷰에 같은 획이 보이고 제시어는 없음', leakv['strokes'] == 3 and leakv['word'] is None and leakv['leak'] is False, leakv)
        L.locator('#game-root .dq-canvas-wrap').scroll_into_view_if_needed(); L.wait_for_timeout(120)
        L.screenshot(path=os.path.join(OUT, 'v9-drawquiz.png'))
        no_overflow(L, '그림 퀴즈(그리기)')
        L.locator('#game-root button:has-text("그리기 완료")').click(); L.wait_for_timeout(220)
        gph = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { phase: st.phase, actor: s.game.actorId(st), drawer: st.drawerId }; }")
        check('그림 퀴즈: [그리기 완료 → 맞히러 가기] → guess 단계 · 다음 사람(추측자) 차례', gph['phase'] == 'guess' and gph['actor'] != gph['drawer'], gph)

        guess_via_chat = False
        for _step in range(140):
            ph = L.evaluate("() => { const s = window.__fcr.S.session; return s && s.state ? s.state.phase : 'none'; }")
            if ph == 'done':
                break
            if actor_is_bot(L):
                advance_bots(L); L.wait_for_timeout(50); continue
            dismiss_curtain(L)
            snap = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { phase: st.phase, word: st.word, me: s.viewerId, actor: s.game.actorId(st), scores: { ...st.scores }, round: st.round }; }")
            if snap['phase'] == 'draw':
                # 사람 출제자: 짧게 긋고 완료
                box = L.locator('#dq-canvas').bounding_box()
                cw, ch = box['width'], box['height']; cx, cy = box['x'] + cw / 2, box['y'] + ch / 2
                drag(L, [(cx - cw * 0.1, cy), (cx + cw * 0.12, cy - ch * 0.08)])
                L.locator('#game-root button:has-text("그리기 완료")').click(); L.wait_for_timeout(220)
            elif snap['phase'] == 'guess':
                if snap['actor'] == snap['me']:
                    vinfo = L.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; const v = s.view; return { canGuess: v.canGuess, word: v.word, leak: JSON.stringify(v).includes(st.word), ph: (document.querySelector('#chat-input') || {}).placeholder || '' }; }")
                    if not guess_via_chat:
                        check('그림 퀴즈: 추측자 화면 — 제시어 비노출 · 채팅 입력창이 정답 입력칸으로 바뀜(canGuess)',
                              vinfo['canGuess'] is True and vinfo['word'] is None and vinfo['leak'] is False and '정답' in vinfo['ph'], vinfo)
                    L.locator('#chat-input').fill(snap['word'])
                    L.locator('#chat-send').click(); L.wait_for_timeout(260)
                    after = L.evaluate("(w) => { const s = window.__fcr.S.session; const st = s.state; const ticks = [...document.querySelectorAll('#chat-ticker .chat-tick, #chat-pop-root .chat-pop')].map((e) => e.textContent); return { phase: st.phase, round: st.round, scores: { ...st.scores }, wordInChat: ticks.some((t) => t.includes(w)), me: s.viewerId }; }", snap['word'])
                    if not guess_via_chat:
                        ok_chat = (after['scores'][snap['me']] == (snap['scores'].get(snap['me'], 0) + 1)) or after['phase'] == 'done'
                        check('그림 퀴즈: 채팅 입력창으로 정답 → 점수/다음 판 진행 · 채팅 메시지로 새지 않음',
                              ok_chat and after['wordInChat'] is False, after)
                        guess_via_chat = True
                else:
                    advance_bots(L); L.wait_for_timeout(60)
            else:
                break
        bal1 = cur_balance(L)
        dq_fin = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { phase: st.phase, round: st.round, result: st.result, scores: st.scores, coins: st.coins,
            modal: (document.querySelector('.result-modal') || document.body).innerText.slice(0, 260) }; }""")
        check('그림 퀴즈: 4판(4명 × 1바퀴) 종료 → 결과 모달 · 점수/코인/우승 보너스 정산 · 델타 지갑 반영',
              guess_via_chat and dq_fin['phase'] == 'done' and dq_fin['round'] == 4 and '그림 퀴즈 결과' in dq_fin['modal']
              and bal1 - bal0 == dq_fin['result']['deltas'][me_id],
              {'fin': dq_fin, 'delta': [bal0, bal1], 'guess_via_chat': guess_via_chat})
        L.locator('[data-res="lobby"]').first.click(); L.wait_for_timeout(180)
        ctxL.close()

        # ============================================================
        # 2) 온라인 방(임시 서버 + 폰 2대): 그림 퀴즈 획 WS relay · 채팅 정답 · 출제자 교대
        # ============================================================
        qsrv = '?server=' + urllib.parse.quote(SRV, safe='')
        ctxA, A = new_page(b, 'A')
        A.goto(BASE + qsrv); A.wait_for_selector('#af-name', timeout=12000)
        A.fill('#af-name', '수아파파'); A.fill('#af-handle', '수아파파'); A.locator('.emoji-btn[data-emoji="👨"]').first.click(); A.fill('#af-pin', '1234')
        A.locator('[data-af="save"]').click()
        wait_fn(A, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아파파')", 8000)
        A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(220)
        A.locator('[data-lobby="online-create"]').click()
        ok = wait_fn(A, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && document.querySelectorAll('.rc-code span').length === 6", 12000)
        code = ''.join(A.locator('.rc-code span').all_inner_texts())
        check('온라인: 방 만들기 (WS create · 6자리 코드)', ok and len(code) == 6, code)

        ctxB, B = new_page(b, 'B')
        B.goto(BASE + qsrv + f'&room={code}'); B.wait_for_selector('#af-name', timeout=12000)
        B.fill('#af-name', '수아맘'); B.fill('#af-handle', '수아맘'); B.locator('.emoji-btn[data-emoji="👩"]').first.click(); B.fill('#af-pin', '5678')
        B.locator('[data-af="save"]').click()
        wait_fn(B, "() => !!document.querySelector('[data-jc=\"join\"]')", 5000)
        B.locator('[data-jc="join"]').click()
        okB = wait_fn(B, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.players.length >= 2", 10000)
        wait_fn(A, "() => window.__fcr.S.online.players.length >= 2", 6000)
        check('온라인: 게스트 참여', okB)

        A.locator('[data-game="drawquiz"]').first.click(); A.wait_for_timeout(260)
        A.locator('[data-gsm="start"]').first.click(); A.wait_for_timeout(260)
        if A.locator('.pin-input').count():
            A.locator('.pin-input').first.fill('1234'); A.locator('[data-pin-act="ok"]').click(); A.wait_for_timeout(260)
        okA = wait_fn(A, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.state && window.__fcr.S.session.state.phase === 'draw'", 8000)
        okBg = wait_fn(B, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'draw'", 8000)
        check('온라인 그림 퀴즈: 방장이 시작 → 양쪽 폰 모두 draw 단계로 입장', okA and okBg, {'A': okA, 'B': okBg})

        who = A.evaluate("() => { const s = window.__fcr.S.session; return { drawer: s.state.drawerId, ids: s.state.ids, word: s.state.word }; }")
        drw, gss = (A, B) if who['drawer'] == 'host' else (B, A)
        no_overflow(gss, '온라인 그림 퀴즈(추측자)')
        # 출제자: 캔버스 드래그로 획 긋기 → WS relay로 상대 뷰에 실시간 반영
        box = drw.locator('#dq-canvas').bounding_box()
        x0, y0, w, h = box['x'], box['y'], box['width'], box['height']
        drag(drw, [(x0 + w * 0.25, y0 + h * 0.4), (x0 + w * 0.35, y0 + h * 0.5), (x0 + w * 0.45, y0 + h * 0.38), (x0 + w * 0.55, y0 + h * 0.52)])
        ok_sync = wait_fn(gss, "() => { const s = window.__fcr.S.session; return !!(s && s.view && s.view.strokes && s.view.strokes.length >= 1); }", 6000)
        sync_info = A.evaluate("() => { const s = window.__fcr.S.session; return { strokes: s.state.strokes.length, pts: s.state.strokes[0] ? s.state.strokes[0].p.length : 0 }; }")
        gv = gss.evaluate("(word) => { const s = window.__fcr.S.session; const v = s.view; return { strokes: v.strokes.length, pts: v.strokes[0] ? v.strokes[0].p.length : 0, word: v.word, leak: JSON.stringify(v).includes(word), canGuess: v.canGuess }; }", who['word'])
        check('온라인 그림 퀴즈: 출제자 획이 WS relay로 상대 폰에 실시간 동기화 (상대 뷰 strokes 1 · 좌표 배열 동일 · 제시어 비노출)',
              ok_sync and sync_info['strokes'] == 1 and sync_info['pts'] >= 2 and gv['strokes'] == 1 and gv['pts'] == sync_info['pts'] and gv['word'] is None and gv['leak'] is False,
              {'sync': sync_info, 'gv': gv})
        gss.screenshot(path=os.path.join(OUT, 'v9-drawquiz-online-guest.png'))

        drw.locator('#game-root button:has-text("그리기 완료")').click(); drw.wait_for_timeout(260)
        okA = wait_fn(A, "() => window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'guess'", 6000)
        okB = wait_fn(B, "() => window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'guess'", 6000)
        ph_ph = gss.evaluate("() => (document.querySelector('#chat-input') || {}).placeholder || ''")
        check('온라인 그림 퀴즈: 그리기 완료 → 양쪽 guess 단계 · 추측자 채팅창이 정답 입력칸으로 전환',
              okA and okB and '정답' in ph_ph, {'A': okA, 'B': okB, 'ph': ph_ph})
        gss.locator('#chat-input').fill('없는단어')
        gss.locator('#chat-send').click(); gss.wait_for_timeout(320)
        ok_next = wait_fn(A, "(d) => { const s = window.__fcr.S.session; return !!(s && s.state && s.state.round === 1 && s.state.drawerId !== d); }", 6000, arg=who['drawer'])
        wind = A.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const ticks = [...document.querySelectorAll('#chat-ticker .chat-tick, #chat-pop-root .chat-pop')].map((e) => e.textContent);
          return { round: st.round, drawerId: st.drawerId, log: st.log.slice(-6).map((l) => l.t), chatHasNone: ticks.some((t) => t.includes('없는단어')) }; }""")
        gchat = gss.evaluate("() => [...document.querySelectorAll('#chat-ticker .chat-tick, #chat-pop-root .chat-pop')].map((e) => e.textContent).some((t) => t.includes('없는단어'))")
        check('온라인 그림 퀴즈: 추측자가 채팅창에 정답 입력 → 채팅으로 새지 않고 guess 액션 처리(땡!) → 정답 공개 · 다음 출제자 교대(round 1)',
              ok_next and wind['round'] == 1 and wind['drawerId'] != who['drawer'] and wind['chatHasNone'] is False and gchat is False and any('땡!' in t for t in wind['log']),
              {'wind': wind, 'gchat': gchat})

        ctxA.close(); ctxB.close()
        b.close()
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
print(f'fcr-v9 E2E: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
