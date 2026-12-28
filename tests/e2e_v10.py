# -*- coding: utf-8 -*-
"""놀이방 fcr-v10 E2E
1) 로컬(?server=off, 390×844)
   - 로비 25게임 카드 + NEW 배지 6종(윷놀이 포함) + 카테고리 칩(전체 25 · 화투 · 트럼프 · 보드·퍼즐 · 파티·퀴즈) 필터
   - 🪵 전통 윷놀이 UI: 29칸 윷판 SVG · 윷가락 던지기 · 윷→한 번 더→도 결과 누적 · 결과 칩 선택 ·
     말·도착 칸 하이라이트·탭 이동 · 봇 응수 · 완주/결과 모달/코인 정산 · 390px 넘침 0 · 콘솔 에러 0 + 스크린샷
   - 🎛️ 관리자(은행장) 게임 ON/OFF: 로비 '게임 관리' 버튼 · PIN 확인 · 25개 스위치 · 끄기 → 로비 '꺼짐' 배지 ·
     다시 켜기 → 복구 · 카테고리별 보기/카테고리 모두 끄기 · 모두 켜기 · 비관리자 제어 불가(버튼 없음·모달 차단·시작 차단·토글 거부)
2) 온라인 방(임시 card-room-server + 폰 2대):
   - 방장(은행장)이 끈 게임을 손님 폰 로비에 실시간 반영(숨김) · 손님 비관리자는 토글 거부 · 시작 차단
   - 방장이 은행장을 손님에게 넘기면 손님(은행장)이 토글 → 방장 폰·로비에 방송 반영
   - 온라인 윷놀이: 방장이 시작 → 양쪽 폰 같은 판 · 던지기/이동이 WS relay로 양쪽 뷰에 동기화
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
    td = tempfile.mkdtemp(prefix='cardroom-v10-')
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


# 로컬: 봇 차례(연속)를 즉시 엔진 액션으로 진행해 사람 차례 또는 게임 끝에서 멈춘다
ADVANCE_BOTS = """() => {
  const f = window.__fcr; if (!f || !f.S.session) return { n: 0, err: 'no session' };
  const s = f.S.session; const g = s.game; const st = s.state;
  clearTimeout(s.botTimer); s.botThinking = null; s.botPendingActor = null;
  let n = 0, err = null;
  while (st.phase !== 'done' && n < 300) {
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


def cur_balance(pg):
    return pg.evaluate("() => window.__fcr.wallet.getActive().balance")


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
        # 1) 로컬: 로비 25게임 · 🪵 윷놀이 · 🎛️ 관리자 게임 ON/OFF
        # ============================================================
        ctxL, L = new_page(b, 'L')
        L.goto(BASE + '?server=off')
        L.wait_for_selector('#af-name', timeout=12000)
        L.fill('#af-name', '나비'); L.fill('#af-handle', '나비'); L.locator('.emoji-btn[data-emoji="👨"]').first.click(); L.fill('#af-pin', '1234')
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.accounts().length === 1 && !document.querySelector('#af-name')", 6000)
        check('로컬: 계정 생성 (첫 계정 = 은행장)', ok and L.evaluate("() => window.__fcr.wallet.isBanker(window.__fcr.wallet.getActive().id)"))
        for _ in range(3):
            L.locator('[data-lobby="bot-add"]').first.click(); L.wait_for_timeout(110)
        seats = L.evaluate("() => window.__fcr.S.local.seats.map((s) => ({ id: s.id, bot: !!s.bot }))")
        me_id = next(s['id'] for s in seats if not s['bot'])
        check('로컬: 가족 1명 + AI 봇 3명 = 4명 자리', len(seats) == 4 and sum(1 for s in seats if s['bot']) == 3, seats)

        # --- 1-1. 로비 25게임 · NEW 배지 · 카테고리 칩 ---
        lobby = L.locator('#screen').inner_text()
        cards = L.locator('.game-card').count()
        new6_ok = all(L.locator(f'.game-card[data-game="{gid}"] .gc-new').count() == 1 for gid in ['minesweeper', 'connect4', 'liar', 'chosung', 'drawquiz', 'yutnori'])
        check('로비: 게임 카드 25개 · "25가지" 문구 · 윷놀이 포함 NEW 배지 6종', cards == 25 and '25가지' in lobby and new6_ok, {'cards': cards, 'new6': new6_ok})
        ycard = L.locator('.game-card[data-game="yutnori"]')
        check('로비: 🪵 윷놀이 카드 (2~4명 · 이름 · 한 줄 설명)', ycard.count() == 1 and '윷놀이' in ycard.inner_text() and '2~4명' in ycard.inner_text() and '윷판' in ycard.inner_text(), ycard.inner_text() if ycard.count() else 'none')
        chips = [t.strip() for t in L.locator('.cat-chips .cat-chip').all_inner_texts()]
        check('로비: 카테고리 칩 5개 (전체 25 · 화투 · 트럼프 · 보드·퍼즐 · 파티·퀴즈)', chips == ['전체 25', '화투', '트럼프', '보드·퍼즐', '파티·퀴즈'], chips)
        cat_counts = {}
        for cat, expect in [('화투', 2), ('트럼프', 8), ('보드·퍼즐', 10), ('파티·퀴즈', 5), ('전체 25', 25)]:
            L.locator(f'.cat-chips .cat-chip:has-text("{cat}")').first.click(); L.wait_for_timeout(140)
            cat_counts[cat] = L.locator('.game-card').count()
        check('로비: 카테고리 칩 필터 — 화투 2 · 트럼프 8 · 보드·퍼즐 10 · 파티·퀴즈 5 · 전체 25',
              cat_counts == {'화투': 2, '트럼프': 8, '보드·퍼즐': 10, '파티·퀴즈': 5, '전체 25': 25}, cat_counts)
        no_overflow(L, '로비 25게임')

        # --- 1-2. 🪵 전통 윷놀이 (패스 앤 플레이) ---
        modal = start_game_ui(L, 'yutnori')
        check('윷놀이: 시작 모달 — 29칸 윷판·도개걸윷모·지름길/업기/잡기 안내 · 옵션(말 개수·편 나누기·빽도) · +3,000코인 안내',
              '윷놀이' in modal and '29칸' in modal and '말 개수' in modal and '2:2 팀전' in modal and '빽도' in modal and '3,000' in modal, modal[:400])
        advance_bots(L); dismiss_curtain(L)
        y0 = L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; const st = s.state;
          const labels = [...document.querySelectorAll('#game-root .yut-svg .yn-lbl')].map((e) => e.textContent);
          return { nodes: document.querySelectorAll('#game-root .yn').length, hasSvg: !!document.querySelector('#game-root .yut-svg'),
            labels, actors: st.ids.map((id) => st.names[id]), cur: st.ids[st.cur], me: s.viewerId, curtain: f.S.curtain,
            rollbtn: document.querySelectorAll('#game-root .yut-roll-btn').length, owners: document.querySelectorAll('#game-root .yut-pchip').length,
            pieces: st.pieces.length, pieceCount: st.pieceCount, teamMode: st.teamMode }; }""")
        check('윷놀이: 29칸 윷판 SVG (모(5)·뒷모(10)·찌모(15)·출발·도착·방 이름 표시) · 4명 참가 · 말 4개씩 = 16개',
              y0['nodes'] == 29 and y0['hasSvg'] and all(x in y0['labels'] for x in ['모(5)', '뒷모(10)', '찌모(15)', '출발·도착']) and
              '방' in (L.locator('#game-root .yut-svg').text_content() or '') and len(y0['actors']) == 4 and y0['pieces'] == 16 and y0['pieceCount'] == 4 and y0['owners'] == 4, y0)
        check('윷놀이: 사람 차례 · [윷 던지기] 버튼 표시 · 가림막 없음', y0['cur'] == y0['me'] and y0['rollbtn'] == 1 and not y0['curtain'], y0)
        no_overflow(L, '윷놀이')

        # 결정적 테스트를 위해 판을 비우고 내 차례로 맞춘다 (봇이 먼저 움직인 말이 O1에 앉아 잡기가 섞이지 않게)
        L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; const st = s.state;
          const me = f.S.local.seats.find((x) => !x.bot).id;
          st.pieces.forEach((p) => { p.state = 'wait'; p.track = null; p.idx = -1; });
          st.pending = []; st.again = false; st.cur = st.ids.indexOf(me); st.lastRoll = null; st.rollSeq = 0;
          s.unveiledId = null; f.S.curtain = false; f.localSync(); }""")
        dismiss_curtain(L); L.wait_for_timeout(140)
        check('윷놀이: 판 정리 후 내 차례 · [윷 던지기] 버튼', L.evaluate("() => { const s = window.__fcr.S.session; return s.game.actorId(s.state) === s.viewerId && document.querySelectorAll('#game-root .yut-roll-btn').length === 1; }"))

        # 결정적 던지기 — Math.random 고정: 1차 윷(4개 모두 등) → 한 번 더 → 2차 도(표시 없는 가락 하나만 배)
        L.evaluate("""() => { window.__yutMr = Math.random; window.__yutSeq = [0.9, 0.9, 0.9, 0.9]; Math.random = () => (window.__yutSeq.length ? window.__yutSeq.shift() : 0.9); }""")
        L.locator('#game-root .yut-roll-btn').click(); L.wait_for_timeout(260)
        r1 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; const lr = st.lastRoll || {};
          return { pending: st.pending.slice(), again: st.again, last: lr.result, sticks: lr.sticks,
            roundSticks: document.querySelectorAll('#game-root .yut-stick.round').length,
            rollbtn: (document.querySelector('#game-root .yut-roll-btn') || {}).textContent || '',
            label: (document.querySelector('#game-root .yut-roll-label') || {}).textContent || '',
            chips: document.querySelectorAll('#game-root .yut-res').length,
            log: st.log.slice(-1)[0].t }; }""")
        check('윷놀이: [윷 던지기] → 윷(4개 모두 등) · 결과 배열에 추가 · 윷가락 4개 그래픽 · "한 번 더 던지기" 버튼',
              r1['pending'] == ['yut'] and r1['again'] is True and r1['last'] == 'yut' and r1['roundSticks'] == 4 and '한 번 더' in r1['rollbtn'] and '윷' in r1['label'] and r1['chips'] == 1 and '한 번 더' in r1['log'], r1)
        L.evaluate("() => { window.__yutSeq = [0.9, 0.1, 0.9, 0.9]; }")
        L.locator('#game-root .yut-roll-btn').click(); L.wait_for_timeout(260)
        r2 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { pending: st.pending.slice(), again: st.again, last: st.lastRoll.result,
            rollbtn: document.querySelectorAll('#game-root .yut-roll-btn').length,
            chips: [...document.querySelectorAll('#game-root .yut-res')].map((e) => e.textContent.trim()),
            selIdx: [...document.querySelectorAll('#game-root .yut-res')].findIndex((e) => e.classList.contains('sel')),
            opts: [...document.querySelectorAll('#game-root .yut-opt')].map((e) => e.textContent.trim()),
            src: [...document.querySelectorAll('#game-root .yn.src')].map((e) => e.dataset.node),
            dest: [...document.querySelectorAll('#game-root .yn.dest')].map((e) => e.dataset.node),
            turn: document.querySelector('#game-root .turn-line').innerText }; }""")
        check('윷놀이: 한 번 더 던져 도 → 결과 [윷, 도] 누적 · 결과 칩 2개(첫 칩 [윷] 선택 → O4 하이라이트) · 이동 선택 버튼',
              r2['pending'] == ['yut', 'do'] and r2['again'] is False and r2['last'] == 'do' and r2['rollbtn'] == 0 and len(r2['chips']) == 2 and
              r2['selIdx'] == 0 and r2['dest'] == ['O4'] and any('대기 중인 말' in o and '4번 칸' in o for o in r2['opts']) and '도' in r2['chips'][1], r2)
        # 결과 칩 [도] 선택 → O1 하이라이트 유지 확인
        L.locator('#game-root .yut-res').nth(1).click(); L.wait_for_timeout(200)
        r2b = L.evaluate("""() => ({ selIdx: [...document.querySelectorAll('#game-root .yut-res')].findIndex((e) => e.classList.contains('sel')),
          dest: [...document.querySelectorAll('#game-root .yn.dest')].map((e) => e.dataset.node),
          opts: [...document.querySelectorAll('#game-root .yut-opt')].map((e) => e.textContent.trim()) })""")
        check('윷놀이: 결과 칩 [도]를 탭해 선택 → 선택 칩 이동 · 도착 칸 O1 → 옵션 "도 · 대기 중인 말 → 1번 칸"',
              r2b['selIdx'] == 1 and r2b['dest'] == ['O1'] and any('도' in o and '1번 칸' in o for o in r2b['opts']), r2b)
        # 도착 칸(O1)을 탭해서 이동
        L.locator('#game-root .yn.dest').first.click(); L.wait_for_timeout(260)
        m1 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { pending: st.pending.slice(), again: st.again, cur: st.ids[st.cur], me: s.viewerId,
            atO1: document.querySelectorAll('#game-root .yn[data-node="O1"] .yp').length,
            log: st.log.slice(-1)[0].t }; }""")
        check('윷놀이: 도착 칸 O1을 탭 → 말이 O1로 이동(토큰 표시) · 결과 [윷] 남음 · 같은 사람 차례 유지',
              m1['pending'] == ['yut'] and m1['atO1'] == 1 and m1['cur'] == m1['me'] and '도' in m1['log'] and '1번 칸' in m1['log'], m1)
        # 남은 [윷] 결과 선택 → O1의 말(→모) · 대기열 말(→O4) 모두 선택지
        L.locator('#game-root .yut-res').nth(0).click(); L.wait_for_timeout(200)
        r3 = L.evaluate("""() => ({ dest: [...document.querySelectorAll('#game-root .yn.dest')].map((e) => e.dataset.node),
          src: [...document.querySelectorAll('#game-root .yn.src')].map((e) => e.dataset.node),
          opts: [...document.querySelectorAll('#game-root .yut-opt')].map((e) => e.textContent.trim()) })""")
        check('윷놀이: 남은 [윷] 결과 — O1의 말은 모(O5)로, 대기열 말은 O4로 갈 수 있다 (도착 칸·출발 말 하이라이트)',
              'O5' in r3['dest'] and 'O4' in r3['dest'] and 'O1' in r3['src'] and len(r3['opts']) == 2, r3)
        L.wait_for_timeout(450)
        L.screenshot(path=os.path.join(OUT, 'v10-yutnori.png'))
        # 대기열 말 내기 (O1의 말은 그대로)
        L.locator('#game-root .yut-opt:has-text("대기 중인 말")').first.click(); L.wait_for_timeout(260)
        m2 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { pending: st.pending.slice(), again: st.again, cur: st.ids[st.cur], me: meOf(), atO4: document.querySelectorAll('#game-root .yn[data-node="O4"] .yp').length,
            atO1: document.querySelectorAll('#game-root .yn[data-node="O1"] .yp').length, mine: st.pieces.filter((pp) => pp.owner === meOf() && pp.state === 'board').length };
          function meOf() { return window.__fcr.S.local.seats.find((x) => !x.bot).id; } }""")
        check('윷놀이: 윷(4칸)으로 대기열 말 내기 → O4 · 결과 소진 · 다음 사람(봇) 차례로',
              m2['pending'] == [] and m2['atO4'] == 1 and m2['atO1'] == 1 and m2['mine'] == 2 and m2['cur'] != m2['me'] and m2['again'] is False, m2)
        # 결정적 Math.random 고정 해제 (봇도 진짜 확률로 굴리게)
        L.evaluate("() => { if (window.__yutMr) { Math.random = window.__yutMr; window.__yutMr = null; } }")
        # 봇 응수 → 다시 사람 차례
        adv = advance_bots(L); dismiss_curtain(L)
        m3 = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state;
          return { cur: st.ids[st.cur], me: window.__fcr.S.local.seats.find((x) => !x.bot).id, actorIsMe: st.ids[st.cur] === window.__fcr.S.local.seats.find((x) => !x.bot).id,
            board: st.pieces.filter((pp) => pp.state === 'board').length, rolled: st.rollSeq, phase: st.phase }; }""")
        check('윷놀이: 봇 3명이 윷을 던지고 말을 옮김 → 사람 차례 복귀 · [윷 던지기] 버튼 다시 표시',
              m3['phase'] == 'play' and m3['actorIsMe'] and m3['rolled'] >= 4 and L.locator('#game-root .yut-roll-btn').count() == 1, {'adv': adv, 'm3': m3})

        # 완주까지 진행 → 결과 모달 · 코인 정산
        bal0 = cur_balance(L)
        fin = L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; const g = s.game; const st = s.state;
          if (window.__yutMr) Math.random = window.__yutMr;
          let n = 0, err = null;
          while (st.phase !== 'done' && n < 3000) {
            const a = g.actorId(st); const act = g.bot(st);
            if (!act) { err = 'no act'; break; }
            const r = g.action(st, a, act);
            if (!r || r.ok === false) { err = JSON.stringify(r); break; }
            n++;
          }
          f.localSync();
          const lg = [...document.querySelectorAll('.gamelog')].map((el) => ({ atBottom: el.scrollTop >= el.scrollHeight - el.clientHeight - 2, over: el.scrollHeight > el.clientHeight }));
          return { n, err, phase: st.phase, result: st.result, me: f.S.local.seats.find((x) => !x.bot).id,
            modal: (document.querySelector('.result-modal') || document.body).innerText.slice(0, 280), logs: lg }; }""")
        bal1 = cur_balance(L)
        res = fin['result'] or {}
        check('윷놀이: 말을 모두 완주할 때까지 진행 → 게임 종료 · 결과 모달 · 우승 +3,000코인 델타가 지갑에 반영 · 로그 자동 스크롤',
              fin['phase'] == 'done' and not fin['err'] and '윷놀이 결과' in fin['modal'] and len(res.get('winners', [])) == 1 and res['deltas'][fin['me']] == (3000 if fin['me'] in res['winners'] else 0) and
              bal1 - bal0 == res['deltas'][fin['me']] and all((x['atBottom'] or not x['over']) for x in fin['logs']),
              {'fin': {k: fin[k] for k in ('n', 'err', 'phase', 'me', 'modal')}, 'delta': [bal0, bal1], 'res': res})
        L.locator('[data-res="lobby"]').first.click(); L.wait_for_timeout(220)

        # --- 1-3. 🎛️ 관리자(은행장) 게임 ON/OFF ---
        check('게임 관리: 은행장(나비) 로비에 🎛️ 게임 관리 버튼 표시', L.locator('[data-lobby="gamemanage"]').count() == 1)
        L.locator('[data-lobby="gamemanage"]').click(); L.wait_for_timeout(280)
        pin_shown = L.locator('.pin-input').count() >= 1
        check('게임 관리: 은행장 PIN 확인 창 (나비 PIN 1234)', pin_shown, 'no pin prompt')
        if pin_shown:
            pins = L.locator('.pin-input')
            for i in range(pins.count()):
                pins.nth(i).fill('1234')
            L.locator('[data-pin-act="ok"]').click(); L.wait_for_timeout(320)
        okgm = wait_fn(L, "() => !!document.querySelector('.gm-modal #gm-body .gm-row')", 5000)
        gm0 = L.evaluate("""() => ({ rows: document.querySelectorAll('.gm-modal .gm-row').length,
          on: document.querySelectorAll('.gm-modal .gm-switch.on').length,
          checked: document.querySelectorAll('.gm-modal .gm-switch[aria-checked="true"]').length,
          count: (document.querySelector('.gm-modal .gm-count') || {}).textContent || '',
          allon: document.querySelectorAll('.gm-modal [data-gm="allon"]').length,
          view: (document.querySelector('.gm-modal [data-gm="view"]') || {}).textContent || '',
          names: [...document.querySelectorAll('.gm-modal .gm-info b')].map((e) => e.textContent) })""")
        check('게임 관리 모달: 25개 게임 스위치 전부 ON · "켜진 게임 25 / 25 · 꺼진 게임 0" · 모두 켜기 / 카테고리별 보기 버튼 · 윷놀이 포함',
              okgm and gm0['rows'] == 25 and gm0['on'] == 25 and gm0['checked'] == 25 and '25' in gm0['count'] and '0' in gm0['count'] and gm0['allon'] == 1 and '카테고리별 보기' in gm0['view'] and '윷놀이' in gm0['names'], gm0)
        L.wait_for_timeout(200)
        L.screenshot(path=os.path.join(OUT, 'v10-game-manager.png'))

        # 윷놀이 끄기
        L.locator('.gm-row[data-gm-row="yutnori"] .gm-switch').click(); L.wait_for_timeout(260)
        gm1 = L.evaluate("""() => ({ stored: localStorage.getItem('fcr_disabled_games_v1'),
          rowOff: document.querySelector('.gm-row[data-gm-row="yutnori"]').classList.contains('off'),
          aria: document.querySelector('.gm-row[data-gm-row="yutnori"] .gm-switch').getAttribute('aria-checked'),
          stateTxt: document.querySelector('.gm-row[data-gm-row="yutnori"] .gm-state').textContent,
          count: document.querySelector('.gm-modal .gm-count').textContent,
          lobbyCard: (() => { const c = document.querySelector('.game-card[data-game="yutnori"]'); return c ? { off: c.classList.contains('off'), txt: c.innerText } : null; })(),
          cards: document.querySelectorAll('.game-card').length })""")
        check('게임 관리: 윷놀이 스위치 OFF → localStorage(fcr_disabled_games_v1)에 저장 · 행 꺼짐 · 로비 카드 "꺼짐" 배지(은행장 화면)',
              gm1['stored'] == '["yutnori"]' and gm1['rowOff'] and gm1['aria'] == 'false' and gm1['stateTxt'] == '꺼짐' and '꺼진 게임' in gm1['count'] and
              gm1['lobbyCard'] and gm1['lobbyCard']['off'] and '꺼짐' in gm1['lobbyCard']['txt'] and gm1['cards'] == 25, gm1)
        # 다시 켜기 → 복구
        L.locator('.gm-row[data-gm-row="yutnori"] .gm-switch').click(); L.wait_for_timeout(240)
        gm2 = L.evaluate("""() => ({ stored: localStorage.getItem('fcr_disabled_games_v1'),
          on: document.querySelector('.gm-row[data-gm-row="yutnori"] .gm-switch').classList.contains('on'),
          off: !!document.querySelector('.game-card[data-game="yutnori"].off'), count: document.querySelector('.gm-modal .gm-count').textContent })""")
        check('게임 관리: 다시 누르면 켜짐 → 저장 목록 [] · 로비 카드 "꺼짐" 배지 사라짐 · 25/25 복구',
              gm2['stored'] == '[]' and gm2['on'] and not gm2['off'] and '25' in gm2['count'], gm2)

        # 끄고 닫아서 로비에서 확인 → 꺼진 카드 탭(은행장) → 게임 관리 모달
        L.locator('.gm-row[data-gm-row="gostop"] .gm-switch').click(); L.wait_for_timeout(220)
        L.locator('.gm-modal [data-close]').click(); L.wait_for_timeout(260)
        lo1 = L.evaluate("""() => ({ cards: document.querySelectorAll('.game-card').length,
          off: document.querySelectorAll('.game-card.off').length,
          gostop: (() => { const c = document.querySelector('.game-card[data-game="gostop"]'); return c ? { off: c.classList.contains('off'), txt: c.innerText } : null; })(),
          hint: (document.querySelector('.gm-info-hint') || {}).textContent || '' })""")
        check('게임 관리: 모달 닫은 은행장 로비 — 25개 모두 보이고 고스톱만 "꺼짐" 반투명 배지', lo1['cards'] == 25 and lo1['off'] == 1 and lo1['gostop']['off'] and '꺼짐' in lo1['gostop']['txt'] and not lo1['hint'], lo1)
        L.locator('.game-card[data-game="gostop"]').click(); L.wait_for_timeout(280)
        if L.locator('.pin-input').count():
            pins = L.locator('.pin-input')
            for i in range(pins.count()):
                pins.nth(i).fill('1234')
            L.locator('[data-pin-act="ok"]').click(); L.wait_for_timeout(320)
        wait_fn(L, "() => !!document.querySelector('.gm-modal .gm-row')", 5000)
        lo2 = L.evaluate("""() => ({ gmOpen: document.querySelectorAll('.gm-modal').length,
          focus: (document.querySelector('.gm-modal .gm-row.focus') || {}).dataset ? document.querySelector('.gm-modal .gm-row.focus').dataset.gmRow : null,
          startModal: document.querySelectorAll('.start-modal').length,
          toast: (document.querySelector('#toast-root') || document).innerText })""")
        check('게임 관리: 은행장이 꺼진 카드를 탭 → (PIN 다시 확인 후) 시작 대신 게임 관리 모달(고스톱 행 강조) + 안내 토스트',
              lo2['gmOpen'] == 1 and lo2['focus'] == 'gostop' and lo2['startModal'] == 0 and '꺼 둔 게임' in lo2['toast'], lo2)

        # 카테고리별 보기 → 화투 모두 끄기 → 모두 켜기
        L.locator('.gm-modal [data-gm="view"]').click(); L.wait_for_timeout(220)
        gm3 = L.evaluate("""() => ({ cats: document.querySelectorAll('.gm-modal .gm-cat').length,
          catNames: [...document.querySelectorAll('.gm-modal .gm-cat-head b')].map((e) => e.textContent),
          hwBtn: (document.querySelector('.gm-modal .gm-cat[data-gm-cat="화투"] [data-gm]') || {}).textContent || '',
          viewBtn: (document.querySelector('.gm-modal [data-gm="view"]') || {}).textContent || '', rows: document.querySelectorAll('.gm-modal .gm-row').length })""")
        check('게임 관리: 카테고리별 보기 — 4개 묶음(화투·트럼프·보드·퍼즐·파티·퀴즈) · 카테고리 모두 끄기 버튼 · 전체 목록으로 버튼 · 25행 유지',
              gm3['cats'] == 4 and gm3['catNames'] == ['화투', '트럼프', '보드·퍼즐', '파티·퀴즈'] and '모두 끄기' in gm3['hwBtn'] and '전체 목록' in gm3['viewBtn'] and gm3['rows'] == 25, gm3)
        L.locator('.gm-modal .gm-cat[data-gm-cat="화투"] [data-gm="cat-off"]').click(); L.wait_for_timeout(260)
        gm4 = L.evaluate("""() => ({ stored: localStorage.getItem('fcr_disabled_games_v1'),
          hwOff: [...document.querySelectorAll('.gm-modal .gm-cat[data-gm-cat="화투"] .gm-row')].map((r) => r.classList.contains('off')),
          count: document.querySelector('.gm-modal .gm-count').textContent,
          lobbyOff: [...document.querySelectorAll('.game-card.off')].map((c) => c.dataset.game) })""")
        check('게임 관리: "화투 카테고리 모두 끄기" → 고스톱·섯다 꺼짐 (켜진 게임 23 / 25 · 꺼진 게임 2) · 로비·저장 반영',
              json.loads(gm4['stored']) == ['gostop', 'seotda'] and gm4['hwOff'] == [True, True] and '23' in gm4['count'] and '꺼진 게임 2' in gm4['count'] and set(gm4['lobbyOff']) == {'gostop', 'seotda'}, gm4)
        L.locator('.gm-modal [data-gm="allon"]').click(); L.wait_for_timeout(260)
        gm5 = L.evaluate("""() => ({ stored: localStorage.getItem('fcr_disabled_games_v1'),
          on: document.querySelectorAll('.gm-modal .gm-switch.on').length, count: document.querySelector('.gm-modal .gm-count').textContent,
          lobbyOff: document.querySelectorAll('.game-card.off').length })""")
        check('게임 관리: "✅ 모두 켜기" → 25개 모두 켜짐 · 저장 목록 [] · 로비 꺼짐 배지 0',
              gm5['stored'] == '[]' and gm5['on'] == 25 and '25' in gm5['count'] and gm5['lobbyOff'] == 0, gm5)
        # 다시 전체 목록으로 돌아가서 닫기
        L.locator('.gm-modal [data-gm="view"]').click(); L.wait_for_timeout(200)
        L.locator('.gm-modal [data-close]').click(); L.wait_for_timeout(220)

        # --- 1-4. 비관리자(일반 가족 계정)는 제어 불가 ---
        L.evaluate("() => window.__fcr.toggleGameDisabled('gostop')"); L.wait_for_timeout(200)   # 은행장이 고스톱 끄기
        L.evaluate("() => { const w = window.__fcr.wallet; const r = w.createAccount({ handle: '수아', name: '수아', emoji: '👧', pin: '5678' }); w.setActive('수아'); return r.ok; }")
        L.wait_for_timeout(280)
        nm0 = L.evaluate("""() => ({ active: window.__fcr.wallet.getActive().name, banker: window.__fcr.wallet.getBanker().name,
          gmBtn: document.querySelectorAll('[data-lobby="gamemanage"]').length,
          cards: document.querySelectorAll('.game-card').length,
          gostop: document.querySelectorAll('.game-card[data-game="gostop"]').length,
          hint: (document.querySelector('.gm-info-hint') || {}).textContent || '',
          canManage: window.__fcr.canManageGames() })""")
        check('비관리자 로비: 게임 관리 버튼 없음 · 꺼진 게임(고스톱) 숨김 → 카드 24개 · "관리자가 잠시 꺼 두었어요" 안내',
              nm0['active'] == '수아' and nm0['banker'] == '나비' and nm0['gmBtn'] == 0 and nm0['cards'] == 24 and nm0['gostop'] == 0 and '1개 게임은 관리자가 잠시 꺼 두었어요' in nm0['hint'] and nm0['canManage'] is False, nm0)
        L.evaluate("() => window.__fcr.openGameStartModal('gostop')"); L.wait_for_timeout(240)
        nm1 = L.evaluate("""() => ({ startModal: document.querySelectorAll('.start-modal').length, gmModal: document.querySelectorAll('.gm-modal').length,
          toast: (document.querySelector('#toast-root') || document).innerText })""")
        check('비관리자 차단: 꺼진 게임 시작 모달 요청 → "현재 관리자가 잠시 꺼 둔 게임이에요" 안내 · 시작 모달 안 열림',
              nm1['startModal'] == 0 and nm1['gmModal'] == 0 and '현재 관리자가 잠시 꺼 둔 게임이에요' in nm1['toast'], nm1)
        L.evaluate("() => window.__fcr.startGame('gostop', {})"); L.wait_for_timeout(240)
        nm2 = L.evaluate("""() => ({ session: !!window.__fcr.S.session, screen: window.__fcr.S.screen,
          toast: (document.querySelector('#toast-root') || document).innerText })""")
        check('비관리자 차단: 직접 startGame 호출도 거부 → 게임 시작 안 됨 · 같은 안내 문구',
              nm2['session'] is False and nm2['screen'] == 'lobby' and '현재 관리자가 잠시 꺼 둔 게임이에요' in nm2['toast'], nm2)
        nm3 = L.evaluate("""() => { const r = window.__fcr.toggleGameDisabled('gostop'); window.__fcr.openGameManagerModal();
          return { r, stored: localStorage.getItem('fcr_disabled_games_v1'), gmModal: document.querySelectorAll('.gm-modal').length,
            toast: (document.querySelector('#toast-root') || document).innerText }; }""")
        L.wait_for_timeout(200)
        check('비관리자 제어 불가: toggleGameDisabled → 거부(은행장만) · 목록 그대로 · 게임 관리 모달도 열리지 않음',
              nm3['r'].get('ok') is False and '은행장만' in (nm3['r'].get('error') or '') and nm3['stored'] == '["gostop"]' and nm3['gmModal'] == 0 and '은행장만' in nm3['toast'], nm3)
        # 은행장 계정으로 돌아오면 복구 확인
        L.evaluate("() => window.__fcr.wallet.setActive('나비')"); L.wait_for_timeout(260)
        nm4 = L.evaluate("""() => ({ active: window.__fcr.wallet.getActive().name, gmBtn: document.querySelectorAll('[data-lobby="gamemanage"]').length,
          off: document.querySelectorAll('.game-card.off').length, cards: document.querySelectorAll('.game-card').length })""")
        check('은행장 계정으로 복귀 → 게임 관리 버튼·꺼짐 배지 다시 표시(25장)', nm4['active'] == '나비' and nm4['gmBtn'] == 1 and nm4['off'] == 1 and nm4['cards'] == 25, nm4)
        L.evaluate("() => window.__fcr.toggleGameDisabled('gostop')"); L.wait_for_timeout(200)
        check('정리: 고스톱 다시 켜기 → 저장 목록 []', L.evaluate("() => localStorage.getItem('fcr_disabled_games_v1')") == '[]')

        # ============================================================
        # 2) 온라인 방(임시 서버 + 폰 3대): 게임 ON/OFF 실시간 동기화 · 온라인 윷놀이
        #    B(수아맘)가 먼저 가입 → 서버 은행장 · A(수아파파)가 방장(호스트) · C(수아누나)는 일반 손님(비관리자)
        # ============================================================
        qsrv = '?server=' + urllib.parse.quote(SRV, safe='')

        def online_id(pg):
            return pg.evaluate("() => window.__fcr.S.mode === 'host' ? 'host' : (window.__fcr.S.online ? window.__fcr.S.online.meId : null)")

        def signup(pg, name, emoji, pin):
            pg.wait_for_selector('#af-name', timeout=12000)
            pg.fill('#af-name', name); pg.fill('#af-handle', name); pg.locator(f'.emoji-btn[data-emoji="{emoji}"]').first.click(); pg.fill('#af-pin', pin)
            pg.locator('[data-af="save"]').click()
            return wait_fn(pg, f"() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('{name}')", 8000)

        ctxB, B = new_page(b, 'B')
        B.goto(BASE + qsrv)
        okB0 = signup(B, '수아맘', '👩', '5678')
        check('온라인: 첫 가입 B(수아맘) = 서버 은행장', okB0 and B.evaluate("() => window.__fcr.srv.isServerBanker() === true"))

        ctxA, A = new_page(b, 'A')
        A.goto(BASE + qsrv)
        okA0 = signup(A, '수아파파', '👨', '1234')
        A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(220)
        A.locator('[data-lobby="online-create"]').click()
        ok = wait_fn(A, "() => window.__fcr.S.mode === 'host' && window.__fcr.S.online && document.querySelectorAll('.rc-code span').length === 6", 12000)
        code = ''.join(A.locator('.rc-code span').all_inner_texts())
        check('온라인: 방 만들기 (방장 A · 6자리 코드) · A는 서버 은행장이 아님', ok and okA0 and len(code) == 6 and A.evaluate("() => window.__fcr.srv.isServerBanker() === false"), code)

        # B(서버 은행장)가 방 링크로 참여
        B.goto(BASE + qsrv + f'&room={code}')
        wait_fn(B, "() => !!document.querySelector('[data-jc=\"join\"]')", 6000)
        B.locator('[data-jc="join"]').click()
        okB1 = wait_fn(B, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.players.length >= 2", 10000)
        wait_fn(A, "() => window.__fcr.S.online.players.length >= 2", 6000)
        check('온라인: 손님 B(서버 은행장) 참여', okB1)

        # C(일반 손님 · 비관리자) 참여
        ctxC, C = new_page(b, 'C')
        C.goto(BASE + qsrv)
        signup(C, '수아누나', '👧', '4321')
        C.locator('[data-lobby="tab-online"]').first.click(); C.wait_for_timeout(220)
        C.locator('#join-code-input').fill(code)
        C.locator('[data-lobby="online-join"]').click()
        okC1 = wait_fn(C, "() => window.__fcr.S.mode === 'guest' && window.__fcr.S.online && window.__fcr.S.online.players.length >= 3", 10000)
        wait_fn(A, "() => window.__fcr.S.online.players.length >= 3", 6000)
        check('온라인: 손님 C(일반 가족 · 비관리자) 참여 — 폰 3대', okC1)

        # --- 2-1. 권한: 방장 A · 손님 은행장 B = 게임 관리 가능 / 일반 손님 C = 불가 ---
        ab = {'A': A.locator('[data-lobby="gamemanage"]').count(), 'B': B.locator('[data-lobby="gamemanage"]').count(), 'C': C.locator('[data-lobby="gamemanage"]').count()}
        check('온라인: 방장 A·은행장 B에게 게임 관리 버튼 · 비관리자 C에게는 없음 (1/1/0)', ab == {'A': 1, 'B': 1, 'C': 0} and C.evaluate("() => window.__fcr.canManageGames() === false"), ab)

        # --- 2-2. 방장 A가 윷놀이 끄기 → B(관리자 뷰)·C(일반 로비) 실시간 반영 ---
        A.locator('[data-lobby="gamemanage"]').click(); A.wait_for_timeout(300)
        okA = wait_fn(A, "() => !!document.querySelector('.gm-modal #gm-body .gm-row')", 5000)
        check('온라인: 서버 로그인 상태 — PIN 창 없이 게임 관리 모달 · 25개 스위치 ON',
              okA and A.locator('.pin-input').count() == 0 and A.locator('.gm-modal .gm-row').count() == 25 and A.locator('.gm-modal .gm-switch.on').count() == 25)
        A.locator('.gm-row[data-gm-row="yutnori"] .gm-switch').click(); A.wait_for_timeout(300)
        okC2 = wait_fn(C, "() => (window.__fcr.S.online.disabledGames || []).includes('yutnori') && document.querySelectorAll('.game-card').length === 24 && !document.querySelector('.game-card[data-game=\"yutnori\"]')", 7000)
        okB2 = wait_fn(B, "() => (window.__fcr.S.online.disabledGames || []).includes('yutnori') && !!document.querySelector('.game-card[data-game=\"yutnori\"].off')", 7000)
        c1 = C.evaluate("""() => ({ disabled: window.__fcr.S.online.disabledGames, cards: document.querySelectorAll('.game-card').length,
          yut: document.querySelectorAll('.game-card[data-game="yutnori"]').length, hint: (document.querySelector('.gm-info-hint') || {}).textContent || '',
          gmBtn: document.querySelectorAll('[data-lobby="gamemanage"]').length })""")
        check('온라인 동기화: 방장이 윷놀이 OFF → 일반 손님 C 로비에서 실시간 숨김(24개)·안내 · 은행장 B는 25개 + 윷놀이 "꺼짐" 배지',
              okC2 and okB2 and c1['cards'] == 24 and c1['yut'] == 0 and '1개 게임은 관리자가 잠시 꺼 두었어요' in c1['hint'] and c1['gmBtn'] == 0, {'c1': c1, 'okC2': okC2, 'okB2': okB2})
        C.evaluate("() => window.__fcr.openGameStartModal('yutnori')"); C.wait_for_timeout(240)
        c2 = C.evaluate("""() => ({ startModal: document.querySelectorAll('.start-modal').length, toast: (document.querySelector('#toast-root') || document).innerText })""")
        check('온라인: C가 꺼진 윷놀이 시작 시도 → "현재 관리자가 잠시 꺼 둔 게임이에요" · 시작 모달 안 열림',
              c2['startModal'] == 0 and '현재 관리자가 잠시 꺼 둔 게임이에요' in c2['toast'], c2)
        C.evaluate("() => window.__fcr.startGame('yutnori', {})"); C.wait_for_timeout(240)
        c3 = C.evaluate("""() => ({ session: !!window.__fcr.S.session, screen: window.__fcr.S.screen, toast: (document.querySelector('#toast-root') || document).innerText })""")
        check('온라인: C 직접 startGame 호출도 차단(세션 없음 · 로비 유지)', c3['session'] is False and c3['screen'] == 'lobby' and '현재 관리자가 잠시 꺼 둔 게임이에요' in c3['toast'], c3)
        c4 = C.evaluate("() => window.__fcr.toggleGameDisabled('gostop')"); C.wait_for_timeout(300)
        a1 = A.evaluate("() => ({ disabled: window.__fcr.S.online.disabledGames })")
        check('온라인: 손님 C(비관리자) 토글 시도 → 거부 · 방 상태는 그대로 [yutnori]', c4.get('ok') is False and '은행장만' in (c4.get('error') or '') and a1['disabled'] == ['yutnori'], {'c4': c4, 'A': a1})
        # A: 모두 켜기 → 되돌림
        A.locator('.gm-modal [data-gm="allon"]').click(); A.wait_for_timeout(300)
        okC3 = wait_fn(C, "() => (window.__fcr.S.online.disabledGames || []).length === 0 && document.querySelectorAll('.game-card').length === 25 && !!document.querySelector('.game-card[data-game=\"yutnori\"]')", 7000)
        check('온라인 동기화: 방장 "모두 켜기" → 손님 C 로비 25개·윷놀이 카드 복구', okC3)
        A.locator('.gm-modal [data-close]').click(); A.wait_for_timeout(240)

        # --- 2-3. 손님 은행장 B가 토글 → 방장이 대신 적용·방송 → 전 참가자 로비 반영 ---
        B.locator('[data-lobby="gamemanage"]').click(); B.wait_for_timeout(320)
        okB3 = wait_fn(B, "() => !!document.querySelector('.gm-modal #gm-body .gm-row')", 5000)
        check('온라인: 손님 은행장 B — 게임 관리 모달 열림(25행 전부 ON)', okB3 and B.locator('.gm-modal .gm-row').count() == 25 and B.locator('.gm-modal .gm-switch.on').count() == 25)
        B.locator('.gm-row[data-gm-row="chosung"] .gm-switch').click(); B.wait_for_timeout(450)
        okA2 = wait_fn(A, "() => (window.__fcr.S.online.disabledGames || []).includes('chosung') && !!document.querySelector('.game-card[data-game=\"chosung\"].off')", 7000)
        okC4 = wait_fn(C, "() => (window.__fcr.S.online.disabledGames || []).includes('chosung') && document.querySelectorAll('.game-card').length === 24 && !document.querySelector('.game-card[data-game=\"chosung\"]')", 7000)
        okB4 = wait_fn(B, "() => (window.__fcr.S.online.disabledGames || []).includes('chosung') && document.querySelector('.gm-row[data-gm-row=\"chosung\"] .gm-switch').getAttribute('aria-checked') === 'false'", 7000)
        a2 = A.evaluate("""() => ({ disabled: window.__fcr.S.online.disabledGames, off: [...document.querySelectorAll('.game-card.off')].map((c) => c.dataset.game),
          cardTxt: document.querySelector('.game-card[data-game="chosung"]').innerText })""")
        check('온라인 동기화: 손님 은행장 B가 초성 퀴즈 OFF → 방장 A가 적용·방송 → A 로비 카드 "꺼짐" · C 로비 숨김(24) · B 스위치 꺼짐',
              okA2 and okC4 and okB4 and a2['disabled'] == ['chosung'] and a2['off'] == ['chosung'] and '꺼짐' in a2['cardTxt'], a2)
        B.locator('.gm-row[data-gm-row="chosung"] .gm-switch').click(); B.wait_for_timeout(450)
        okA3 = wait_fn(A, "() => (window.__fcr.S.online.disabledGames || []).length === 0 && document.querySelectorAll('.game-card.off').length === 0", 7000)
        okC5 = wait_fn(C, "() => document.querySelectorAll('.game-card').length === 25 && !!document.querySelector('.game-card[data-game=\"chosung\"]')", 7000)
        check('온라인 동기화: 손님 은행장 B가 다시 켜기 → 방 상태 [] · A 꺼짐 배지 0 · C 25개 복구', okA3 and okC5)
        B.locator('.gm-modal [data-close]').click(); B.wait_for_timeout(240)

        # --- 2-4. 온라인 윷놀이: 방장이 시작 → 여러 폰 같은 판 · 던지기/이동 WS 동기화 ---
        A.locator('[data-game="yutnori"]').first.click(); A.wait_for_timeout(280)
        A.locator('[data-gsm="start"]').first.click(); A.wait_for_timeout(280)
        if A.locator('.pin-input').count():
            A.locator('.pin-input').first.fill('1234'); A.locator('[data-pin-act="ok"]').click(); A.wait_for_timeout(280)
        okA5 = wait_fn(A, "() => window.__fcr.S.session && window.__fcr.S.session.state && window.__fcr.S.session.state.phase === 'play'", 8000)
        okB5 = wait_fn(B, "() => window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'play'", 8000)
        okC6 = wait_fn(C, "() => window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'play'", 8000)
        c6 = C.evaluate("""() => { const s = window.__fcr.S.session; const v = s.view;
          return { nodes: document.querySelectorAll('#game-root .yn').length, players: v.players.length, pieces: v.pieces.length, phase: v.phase, actor: v.actorId, me: v.me }; }""")
        check('온라인 윷놀이: 방장이 시작 → 3대 폰 모두 phase play · C 화면 29칸 윷판 · 3명·말 12개',
              okA5 and okB5 and okC6 and c6['nodes'] == 29 and c6['players'] == 3 and c6['pieces'] == 12, c6)
        who = A.evaluate("() => { const s = window.__fcr.S.session; return { actor: s.game.actorId(s.state) }; }")
        pages = [A, B, C]
        act_pg = next(pg for pg in pages if online_id(pg) == who['actor'])
        others = [pg for pg in pages if pg is not act_pg]
        # 엔진은 방장 기기에서 돌므로 방장 Math.random 고정 (도: 표시 없는 가락 하나만 배)
        A.evaluate("() => { window.__yutMr2 = Math.random; window.__yutSeq2 = [0.9, 0.1, 0.9, 0.9]; Math.random = () => (window.__yutSeq2.length ? window.__yutSeq2.shift() : window.__yutMr2()); }")
        act_pg.locator('#game-root .yut-roll-btn').click()
        ok1 = all([wait_fn(oth, "() => { const s = window.__fcr.S.session; return !!(s && s.view && s.view.pending && s.view.pending.length === 1 && s.view.pending[0] === 'do'); }", 7000) for oth in others])
        ok2 = wait_fn(A, "() => { const s = window.__fcr.S.session; return !!(s && s.state && s.state.pending.length === 1 && s.state.pending[0] === 'do'); }", 5000)
        check('온라인 윷놀이: 차례인 폰에서 [윷 던지기] → 결과 도 · 다른 두 폰 뷰에도 pending [do] 실시간 동기화', ok1 and ok2 and all(oth.locator('#game-root .yut-res').count() >= 1 for oth in others), who)
        act_pg.locator('#game-root .yut-opt').first.click()
        ok3 = all([wait_fn(oth, "() => { const s = window.__fcr.S.session; const v = s && s.view; return !!(v && v.pieces.some((p) => p.state === 'board' && p.node === 'O1') && v.pending.length === 0); }", 7000) for oth in others])
        t2 = others[0].evaluate("() => { const s = window.__fcr.S.session; return { actor: s.view.actorId, me: s.view.me, pieces: s.view.pieces.filter((p) => p.state === 'board').length, boardO1: s.view.pieces.filter((p) => p.state === 'board' && p.node === 'O1').length }; }")
        check('온라인 윷놀이: 이동(도 → 대기열 말 O1) → 다른 폰 뷰에도 말이 O1에 · 결과 소진 · 다음 차례에게 넘어감',
              ok3 and t2['pieces'] == 1 and t2['boardO1'] == 1 and t2['actor'] != who['actor'], t2)
        A.evaluate("() => { if (window.__yutMr2) Math.random = window.__yutMr2; }")

        ctxA.close(); ctxB.close(); ctxC.close(); ctxL.close()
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
print(f'fcr-v10 E2E: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
