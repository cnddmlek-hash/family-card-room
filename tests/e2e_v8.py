# -*- coding: utf-8 -*-
"""놀이방 fcr-v8 E2E
1) 로컬(?server=off)
   - AI 봇 이름·이모지: 추가할 때마다 서로 다른 이름 · 🎲 봇 다시 뽑기로 이름이 바뀜
   - 고스톱 4인 기본(직접 선택): 광팔기 선택 화면(내 미리보기 3장 + ✋ 치기 / 🃏 광팔기) · 상대 미리보기 미노출
     → 🃏 광팔기 선택 → 나머지 3명 자동 치기 → 3인 고스톱 시작(관전) · 스크린샷 v8-gostop-gwangsell.png
   - 광팔기 방식 '자동 지정' 이면 바로 3인 진행 + 1명 관전
   - 새 게임마다 참가자 순서 랜덤(여러 번 반복 시 순서가 매번 다름) · 연속 판(한 판 더)은 전 판 승자가 선
   - 원카드: ♠K 낸 뒤 같은 무늬(♠) 연속 제출 (4무늬) · 2인 Q/J/K 한 번 더 연속 제출 — 실제 버튼 클릭
   - AI 봇 상황별 랜덤 대사 말풍선 (뻑 로그 → 봇 말풍선)
2) 임시 card-room-server(임시 SQLite DB) + 2폰(방장·게스트)
   - 온라인 고스톱 4인(방장·게스트·봇 2): 양쪽 다 광팔기 선택 화면 · 게스트 미리보기 미노출
   - 게스트 치기 → 방장 화면에 반영 → 봇 자동 선택 → 양쪽 같은 3명으로 시작
   - 방장이 만든 봇 대사가 게스트에게 말풍선으로 방송됨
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
    td = tempfile.mkdtemp(prefix='cardroom-v8-')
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
        pg.wait_for_timeout(200)


def start_gostop_ui(pg, pin=None):
    pg.locator('[data-game="gostop"]').first.click(); pg.wait_for_timeout(260)
    txt = pg.locator('.modal-backdrop').last.inner_text()
    pg.locator('[data-gsm="start"]').first.click(); pg.wait_for_timeout(260)
    if pg.locator('.pin-input').count():
        pins = pg.locator('.pin-input')
        for i in range(pins.count()):
            pins.nth(i).fill(pin or '1234')
        pg.locator('[data-pin-act="ok"]').click(); pg.wait_for_timeout(260)
    return txt


ONECARD_SETUP = """(a) => {
  const f = window.__fcr; const s = f.S.session; const st = s.state;
  const me = s.viewerId || (s.unveiledId) || (f.S.local.seats.find((x) => !x.bot) || {}).id;
  const full = ['2S','3S','4S','5S','6S','7S','8S','9S','10S','JS','QS','KS','AS',
    '2H','3H','4H','5H','6H','7H','8H','9H','10H','JH','QH','KH','AH',
    '2D','3D','4D','5D','6D','7D','8D','9D','10D','JD','QD','KD','AD',
    '2C','3C','4C','5C','6C','7C','8C','9C','10C','JC','QC','KC','AC','BJ','CJ'];
  st.discard = [a.top]; st.suitOverride = null; st.pendingAttack = 0; st.phase = 'play'; st.dir = 1;
  st.hands[me] = a.hand.slice();
  const others = st.ids.filter((x) => x !== me);
  const pool = full.filter((c) => !a.hand.includes(c) && c !== a.top);
  for (const o of others) st.hands[o] = pool.splice(0, 6);
  st.deck = pool;
  st.curIdx = st.ids.indexOf(me); st.nextIdx = (st.curIdx + 1) % st.ids.length;
  st.oneCardSafe = st.oneCardSafe || {}; for (const id of st.ids) st.oneCardSafe[id] = false;
  st.log = st.log.slice(-3);
  const ss = f.S.session; ss.botThinking = null; ss.botPendingActor = null; clearTimeout(ss.botTimer); ss.pauseTimer && clearTimeout(ss.pauseTimer);
  ss.unveiledId = me; ss.viewerId = me; ss.curtainDelayDone = true; window.__fcr.S.curtain = false;
  f.localSync();
  return { me, ids: st.ids, playable: s.view.playable, top: s.view.top };
}"""


def onecard_click(pg, label):
    btn = pg.locator(f'#game-root .cardbtn[aria-label="{label}"]')
    if not btn.count():
        return False
    if btn.first.is_disabled():
        return False
    btn.first.click(); pg.wait_for_timeout(320)
    return True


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
        # 1) 로컬: 봇 이름 랜덤 · 고스톱 광팔기 선택 · 속도 · 순서 랜덤 · 원카드 K · 봇 대사
        # ============================================================
        ctxL, L = new_page(b, 'L')
        L.goto(BASE + '?server=off')
        L.wait_for_selector('#af-name', timeout=12000)
        L.fill('#af-name', '나비'); L.fill('#af-handle', '나비'); L.locator('.emoji-btn[data-emoji="👨"]').first.click(); L.fill('#af-pin', '1234')
        L.locator('[data-af="save"]').click()
        ok = wait_fn(L, "() => window.__fcr.wallet.accounts().length === 1 && !document.querySelector('#af-name')", 6000)
        check('로컬: 계정 생성', ok)

        # --- 1-1. AI 봇 이름 랜덤 ---
        names1 = []
        for _ in range(3):
            L.locator('[data-lobby="bot-add"]').first.click(); L.wait_for_timeout(140)
        names1 = L.evaluate("() => window.__fcr.S.local.seats.filter((s) => s.bot).map((s) => s.bot.name)")
        emojis1 = L.evaluate("() => window.__fcr.S.local.seats.filter((s) => s.bot).map((s) => s.bot.emoji)")
        check('AI 봇 3명: 서로 다른 이름으로 앉음 (겹침 없음)', len(names1) == 3 and len(set(names1)) == 3, names1)
        check('AI 봇: 봇 다시 뽑기 버튼 표시', L.locator('[data-lobby="bot-reroll"]').count() == 1)
        L.locator('[data-lobby="bot-reroll"]').first.click(); L.wait_for_timeout(200)
        names2 = L.evaluate("() => window.__fcr.S.local.seats.filter((s) => s.bot).map((s) => s.bot.name)")
        rerolls = 0
        for _ in range(6):
            if names2 != names1:
                break
            L.locator('[data-lobby="bot-reroll"]').first.click(); L.wait_for_timeout(180)
            names2 = L.evaluate("() => window.__fcr.S.local.seats.filter((s) => s.bot).map((s) => s.bot.name)")
            rerolls += 1
        check('🎲 봇 다시 뽑기: 봇 이름이 새 랜덤 이름으로 바뀜 (3명 유지 · 중복 0)', len(names2) == 3 and len(set(names2)) == 3 and names2 != names1, {'before': names1, 'after': names2})

        # --- 1-2. 고스톱 4인: 광팔기 직접 선택 ---
        modal = start_gostop_ui(L, '1234')
        check("시작 모달: '광팔기 방식'(🙋 직접 선택 / 🔁 자동 지정) + '진행 속도' 설정 표시",
              '광팔기 방식' in modal and '직접 선택' in modal and '자동 지정' in modal and '진행 속도' in modal, modal[:300])
        ok = wait_fn(L, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'gwangSell'", 8000)
        check('고스톱 4인 기본(직접 선택): 게임 시작 시 바로 진행하지 않고 phase gwangSell (광팔기 선택 단계)', ok,
              L.evaluate("() => ({ph: window.__fcr.S.session && window.__fcr.S.session.view && window.__fcr.S.session.view.phase, phase: window.__fcr.S.session && window.__fcr.S.session.state.phase})"))

        # 가림막 → 본인 차례에 선택 화면이 나올 때까지 진행 (순서가 랜덤이라 내가 먼저 선택할 때까지 다시 시작)
        for _attempt in range(16):
            info = L.evaluate("""() => { const f = window.__fcr; const s = f.S.session; if (!s || !s.state.gwangSell) return null;
              const me = (f.S.local.seats.find((x) => !x.bot) || {}).id;
              return { first: s.state.gwangSell.pending[0], me, pending: s.state.gwangSell.pending }; }""")
            if info and info['first'] == info['me']:
                break
            L.evaluate("""() => { const f = window.__fcr; if (f.S.session) f.backToLobby(); const g = f.GAME_BY_ID.gostop; f.startGame('gostop', f.loadSavedOpts(g)); }""")
            L.wait_for_timeout(140)
        got_choose = False
        for _ in range(80):
            if L.locator('.curtain').count():
                L.locator('.curtain [data-g="curtain"]').first.click(); L.wait_for_timeout(240); continue
            if L.locator('.gs-gs-board').count() and L.locator('.gs-gs-choose').count() and not L.locator('.curtain').count():
                got_choose = True; break
            L.wait_for_timeout(220)
        check('패스앤플레이: 내 차례 가림막 → 광팔기 선택 화면(내 미리보기 3장 + ✋ 치기 / 🃏 광팔기 버튼)', got_choose,
              L.evaluate("() => ({ph: window.__fcr.S.session.view && window.__fcr.S.session.view.phase, gv: !!(window.__fcr.S.session.view && window.__fcr.S.session.view.gwangSell), can: window.__fcr.S.session.view && window.__fcr.S.session.view.gwangSell && window.__fcr.S.session.view.gwangSell.canChoose})"))
        gs_txt = L.locator('.gs-gs-board').inner_text() if L.locator('.gs-gs-board').count() else ''
        prev_n = L.locator('.gs-gs-bigcard').count()
        check('광팔기 선택 화면: 내 미리보기 3장 카드 · [✋ 치기 (이번 판 참여)] · [🃏 광팔기 (이번 판 관전)] · 인원 카운트',
              prev_n == 3 and '치기 (이번 판 참여)' in gs_txt and '광팔기 (이번 판 관전)' in gs_txt and '광팔기 선택' in gs_txt and '치기' in gs_txt and '미리보기 3장' in gs_txt,
              {'prev_n': prev_n, 'txt': gs_txt[:200]})
        no_overflow(L, '고스톱 광팔기 선택 화면')
        L.screenshot(path=os.path.join(OUT, 'v8-gostop-gwangsell.png'))

        leak = L.evaluate("""() => {
          const f = window.__fcr; const s = f.S.session; const st = s.state; const v = s.view;
          const me = v.me; const out = [];
          for (const o of st.allIds) if (o !== me) for (const c of st.gwangSell.preview[o]) if (JSON.stringify(v).includes('"' + c + '"')) out.push([o, c]);
          return { me, mine: v.gwangSell.myPreview, leak: out, pending: v.gwangSell.pending, order: v.gwangSell.order, total: v.gwangSell.total };
        }""")
        check('광팔기 선택: 내 미리보기 3장만 보이고 상대 미리보기 카드는 뷰에 0건 (정보 노출 없음)',
              len(leak['mine']) == 3 and len(leak['leak']) == 0 and leak['total'] == 4, leak)

        my_seat = leak['me']
        L.locator('.gs-gs-sell').click(); L.wait_for_timeout(300)
        ok = wait_fn(L, "() => window.__fcr.S.session.state.phase === 'play'", 8000)
        fin = L.evaluate("""() => {
          const s = window.__fcr.S.session; const st = s.state;
          return { phase: st.phase, ids: st.ids, spec: st.spectatorIds, hands: st.ids.map((i) => st.hands[i].length),
            log: st.log.slice(-6).map((l) => l.t), banner: st.banner && st.banner.kind };
        }""")
        check('🃏 광팔기 선택 → 남은 3명 자동 치기 확정 → 즉시 3인 고스톱 딜링 시작 (나 = 관전)',
              ok and fin['phase'] == 'play' and len(fin['ids']) == 3 and fin['spec'] == [my_seat]
              and all(h == 7 for h in fin['hands']) and any('광팔기' in t for t in fin['log']), fin)

        # 관전자 화면 확인 + 스크린샷 (봇 차례 잠시 멈추고 관전 뷰로 렌더)
        spec_view = L.evaluate("""(me) => {
          const f = window.__fcr; const s = f.S.session; const st = s.state;
          clearTimeout(s.botTimer); s.botThinking = null; s.botPendingActor = null;
          s.viewerId = me; s.unveiledId = me; s.view = s.game.view(st, me); window.__fcr.S.curtain = false;
          f.renderGameScreen();
          return { isSpec: s.view.isSpectator, myHand: s.view.myHand.length, specBox: (document.querySelector('.gs-spectator-box') || {}).textContent || '', strip: (document.querySelector('.gs-spectators') || {}).textContent || '' };
        }""", my_seat)
        check('광팔기(관전) 화면: "👀 광팔기 · 관전 중" 안내 + 관전자 줄 표시 (손패 숨김)',
              spec_view['isSpec'] and spec_view['myHand'] == 0 and '광팔기' in spec_view['specBox'] and '광팔기' in spec_view['strip'], spec_view)
        L.screenshot(path=os.path.join(OUT, 'v8-gostop-gwangsell-spectator.png'))
        no_overflow(L, '고스톱 관전 화면')

        # 로비로 → 광팔기 방식 '🔁 자동 지정' 으로 바꾸고 다시 시작
        L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(250)
        L.locator('[data-game="gostop"]').first.click(); L.wait_for_timeout(260)
        L.locator('[data-opt="gwangSellMode"][data-val=\'"auto"\']').click(); L.wait_for_timeout(180)
        L.locator('[data-gsm="start"]').first.click(); L.wait_for_timeout(260)
        if L.locator('.pin-input').count():
            L.locator('.pin-input').first.fill('1234'); L.locator('[data-pin-act="ok"]').click(); L.wait_for_timeout(260)
        ok = wait_fn(L, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session.state.phase === 'play'", 6000)
        auto = L.evaluate("() => { const st = window.__fcr.S.session.state; return { ph: st.phase, ids: st.ids.length, spec: st.spectatorIds.length, mode: st.opts.gwangSellMode }; }")
        check("광팔기 방식 '🔁 자동 지정': 4인 고스톱이 gwangSell 없이 바로 3명 진행 + 1명 관전으로 시작",
              ok and auto['ph'] == 'play' and auto['ids'] == 3 and auto['spec'] == 1 and auto['mode'] == 'auto', auto)
        L.evaluate("""() => { const f = window.__fcr; const g = f.GAME_BY_ID.gostop; const o = f.loadSavedOpts(g); o.gwangSellMode = 'select'; f.saveOpts(g, o); f.backToLobby(); }""")
        L.wait_for_timeout(200)

        # --- 1-3. 새 게임 순서 랜덤 · 연속 판 승자 선 ---
        rnd = L.evaluate("""() => {
          const f = window.__fcr;
          const seo = new Set(); const gsOrders = new Set();
          for (let i = 0; i < 12; i++) {
            if (f.S.session) f.backToLobby();
            f.startGame('seotda', { unit: 100 });
            seo.add(f.S.session.state.ids.join(','));
          }
          for (let i = 0; i < 6; i++) {
            if (f.S.session) f.backToLobby();
            f.startGame('gostop', { gwangSellMode: 'select' });
            const s = f.S.session;
            if (s.state.gwangSell) gsOrders.add(s.state.gwangSell.order.join(','));
          }
          if (f.S.session) f.backToLobby();
          return { seo: [...seo], gs: [...gsOrders] };
        }""")
        check('새 게임마다 순서 랜덤: 섯다 12번 → 여러 순서(≥2) · 고스톱 광팔기 선택 순서 6번 → 여러 순서(≥2)',
              len(rnd['seo']) >= 2 and len(rnd['gs']) >= 2, {'seo': len(rnd['seo']), 'gs': len(rnd['gs']), 'sample': rnd['seo'][:4]})

        rem = L.evaluate("""() => {
          const f = window.__fcr;
          f.startGame('onecard', {});
          let s = f.S.session; const winner = s.state.ids[2];
          s.state.result = { winners: [winner] };
          const orderBefore = s.order.join(',');
          f.startGame('onecard', s.opts, { rematch: true });
          const st2 = f.S.session.state;
          const one = { winner, first: st2.ids[st2.curIdx], orderSame: f.S.session.order.join(',') === orderBefore, round: f.S.session.round };
          f.backToLobby();
          f.startGame('gostop', { gwangSellMode: 'auto' });
          s = f.S.session; const w2 = s.state.ids[2];
          s.state.result = { winners: [w2] };
          f.startGame('gostop', s.opts, { rematch: true });
          const gAuto = { w2, first: f.S.session.state.ids[0] };
          f.backToLobby();
          f.startGame('gostop', { gwangSellMode: 'select' });
          s = f.S.session; const w3 = s.state.gwangSell.order[2];
          s.state.result = { winners: [w3] };
          f.startGame('gostop', s.opts, { rematch: true });
          const st4 = f.S.session.state;
          const gSel = { w3, ph: st4.phase, order0: st4.gwangSell ? st4.gwangSell.order[0] : null };
          f.backToLobby();
          return { one, gAuto, gSel };
        }""")
        check('연속 판(한 판 더): 전 판 승자가 선 — 원카드(첫 차례=승자 · 좌석 순서 유지) · 고스톱 자동(ids[0]=승자) · 고스톱 선택(order[0]=승자)',
              rem['one']['first'] == rem['one']['winner'] and rem['one']['orderSame'] and rem['one']['round'] == 1
              and rem['gAuto']['first'] == rem['gAuto']['w2'] and rem['gSel']['ph'] == 'gwangSell' and rem['gSel']['order0'] == rem['gSel']['w3'], rem)

        # --- 1-4. 원카드 K 뒤 같은 무늬 연속 제출 (4무늬, 실제 버튼 클릭) ---
        L.evaluate("() => window.__fcr.startGame('onecard', {})"); L.wait_for_timeout(300)
        dismiss_curtain(L); L.wait_for_timeout(150)
        suits = [('S', '♠'), ('H', '♥'), ('D', '♦'), ('C', '♣')]
        k_results = []
        for sc, sym in suits:
            other = next(x for x in ['H', 'D', 'C', 'S'] if x != sc)
            other_sym = dict(suits)[other]
            setup = L.evaluate(ONECARD_SETUP, {'top': '3' + sc, 'hand': ['K' + sc, '5' + sc, '9' + other]})
            dismiss_curtain(L); L.wait_for_timeout(120)
            c1 = onecard_click(L, sym + 'K')
            mid = L.evaluate("""() => { const s = window.__fcr.S.session; const st = s.state; return { actor: s.view.actorId, me: s.view.me, playable: s.view.playable, top: st.discard[st.discard.length - 1], actors: [...document.querySelectorAll('#game-root .gs-gs-board')].length }; }""")
            enabled = L.evaluate("""(label) => { const b = document.querySelector('#game-root .cardbtn[aria-label="' + label + '"]'); return !!b && !b.disabled; }""", sym + '5')
            c2 = onecard_click(L, sym + '5')
            after = L.evaluate("() => { const st = window.__fcr.S.session.state; return { discard: st.discard.slice(-3), toasts: [...document.querySelectorAll('#toast-root .toast')].map((e) => e.textContent).filter((t) => t.includes('⚠️')) }; }")
            k_results.append({'suit': sym, 'code': sc, 'c1': c1, 'c2': c2, 'enabled': enabled, 'actorOk': mid['actor'] == mid['me'], 'playable': mid['playable'], 'discard': after['discard'], 'toasts': after['toasts']})
        check('원카드 E2E: ♠K·♥K·♦K·♣K 낸 직후 — 같은 무늬(♠5·♥5·♦5·♣5) 버튼이 활성화되고 실제 클릭으로 연속 제출 성공 (오류 토스트 0)',
              all(r['c1'] and r['enabled'] and r['c2'] and r['actorOk'] and r['discard'][-2] == 'K' + r['code']
                  and r['discard'][-1] == '5' + r['code'] and not r['toasts'] for r in k_results), k_results)
        L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(150)

        # --- 1-5. AI 봇 상황별 랜덤 대사 (뻑 로그 → 봇 말풍선) ---
        L.evaluate("() => window.__fcr.startGame('gostop', { gwangSellMode: 'auto' })"); L.wait_for_timeout(300)
        dismiss_curtain(L)
        bot_chat = L.evaluate("""() => {
          const f = window.__fcr; const s = f.S.session; const st = s.state;
          clearTimeout(s.botTimer); s.botThinking = null; s.botPendingActor = null;
          const botSeats = f.S.local.seats.filter((x) => x.bot).map((x) => x.id);
          const botNames = st.players.filter((p) => botSeats.includes(p.id)).map((p) => p.name);
          const LINES = ['으악! 쌔다 😭', '아 내 패... 😱', '헉 뻑이야 💦'];
          const findHit = () => [...document.querySelectorAll('#chat-pop-root .chat-pop')].map((el) => ({ name: el.querySelector('.cp-name').textContent, body: el.querySelector('.cp-body').textContent })).find((x) => LINES.includes(x.body));
          let seen = findHit() || null;
          for (let i = 0; i < 30 && !seen; i++) {
            s.botChatQuietAt = 0;
            st.log.push({ t: '💥 뻑! ' + (i + 1) + '월 3장이 바닥에 쌓였어요', k: 'bonus' });
            s.botThinking = null; s.botPendingActor = null; clearTimeout(s.botTimer);
            f.localSync();
            seen = findHit() || null;
          }
          return { botNames, seen };
        }""")
        lines_ok = bot_chat['seen'] and bot_chat['seen']['body'] in ['으악! 쌌다 😭', '아 내 패... 😱', '헉 뻑이야 💦']
        check('AI 봇 랜덤 대사: 뻑 로그가 새로 생기면 봇 이름으로 말풍선("으악! 쌌다 😭" 등)이 뜬다 (기존 말풍선 UI 재사용)',
              bool(bot_chat['seen']) and lines_ok and bot_chat['seen']['name'] in bot_chat['botNames'], bot_chat)
        L.screenshot(path=os.path.join(OUT, 'v8-bot-chat.png'))
        L.evaluate("() => window.__fcr.backToLobby()"); L.wait_for_timeout(150)

        # ============================================================
        # 1-6. 원카드 2인: Q(2인)·J(2인) 한 번 더 + 같은 무늬 연속 제출
        # ============================================================
        ctx2, P2 = new_page(b, 'P2')
        P2.goto(BASE + '?server=off')
        P2.wait_for_selector('#af-name', timeout=12000)
        P2.fill('#af-name', '둘'); P2.fill('#af-handle', '둘이'); P2.locator('.emoji-btn[data-emoji="👩"]').first.click()
        P2.locator('[data-af="save"]').click()
        wait_fn(P2, "() => window.__fcr.wallet.accounts().length === 1 && !document.querySelector('#af-name')", 6000)
        P2.locator('[data-lobby="bot-add"]').first.click(); P2.wait_for_timeout(160)
        P2.locator('[data-game="onecard"]').first.click(); P2.wait_for_timeout(240)
        P2.locator('[data-gsm="start"]').first.click(); P2.wait_for_timeout(300)
        if P2.locator('.pin-input').count():
            P2.locator('.pin-input').first.fill('1234'); P2.locator('[data-pin-act="ok"]').click(); P2.wait_for_timeout(300)
        wait_fn(P2, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.state && window.__fcr.S.session.state.ids.length === 2", 6000)
        dismiss_curtain(P2)
        p2_res = []
        for card, sym in [('QH', '♥'), ('JS', '♠'), ('KS', '♠'), ('QD', '♦'), ('JC', '♣')]:
            sc = card[1]
            setup = P2.evaluate(ONECARD_SETUP, {'top': '3' + sc, 'hand': [card, '5' + sc, '9' + ('H' if sc != 'H' else 'S')]})
            dismiss_curtain(P2); P2.wait_for_timeout(120)
            c1 = onecard_click(P2, sym + card[0])
            mid = P2.evaluate("() => { const s = window.__fcr.S.session; return { actor: s.view.actorId, me: s.view.me, playable: s.view.playable }; }")
            en = P2.evaluate("(label) => { const b = document.querySelector('#game-root .cardbtn[aria-label=\"' + label + '\"]'); return !!b && !b.disabled; }", sym + '5')
            c2 = onecard_click(P2, sym + '5')
            af = P2.evaluate("() => { const st = window.__fcr.S.session.state; return { discard: st.discard.slice(-2), toasts: [...document.querySelectorAll('#toast-root .toast')].map((e) => e.textContent).filter((t) => t.includes('⚠️')) }; }")
            p2_res.append({'card': card, 'c1': c1, 'c2': c2, 'en': en, 'actorOk': mid['actor'] == mid['me'], 'discard': af['discard'], 'toasts': af['toasts']})
        check('원카드 2인 E2E: Q·J·K 낸 직후 같은 사람이 같은 무늬(♥5·♠5·♦5·♣5)를 실제 버튼 클릭으로 연속 제출 성공',
              all(r['c1'] and r['en'] and r['c2'] and r['actorOk'] and r['discard'][-1] == '5' + r['card'][1] and not r['toasts'] for r in p2_res), p2_res)
        ctx2.close()

        # ============================================================
        # 2) 온라인 방(WS · 임시 서버): 고스톱 4인 광팔기 선택 동기화 + 봇 대사 방송
        # ============================================================
        qsrv = '?server=' + urllib.parse.quote(SRV, safe='')
        ctxA, A = new_page(b, 'A')
        A.goto(BASE + qsrv); A.wait_for_selector('#af-name', timeout=12000)
        A.fill('#af-name', '수아파파'); A.fill('#af-handle', '수아파파'); A.locator('.emoji-btn[data-emoji="👨"]').first.click(); A.fill('#af-pin', '1234')
        A.locator('[data-af="save"]').click()
        wait_fn(A, "() => window.__fcr.srv.isLoggedIn() && window.__fcr.wallet.getAccount('수아파파')", 8000)
        A.locator('[data-lobby="tab-online"]').first.click(); A.wait_for_timeout(250)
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

        # 방장이 AI 봇 2명 추가 → 4명
        A.locator('[data-lobby="bot-add"]').first.click(); A.wait_for_timeout(160)
        A.locator('[data-lobby="bot-add"]').first.click(); A.wait_for_timeout(200)
        wait_fn(B, "() => window.__fcr.S.online.players.length === 4", 5000)
        bots4 = A.evaluate("() => window.__fcr.S.online.players.filter((p) => p.isBot).map((p) => ({ id: p.id, name: p.name, emoji: p.emoji }))")
        check('온라인: 방장 봇 2명 추가 → 4명 (봇 이름 서로 다름)', len(bots4) == 2 and bots4[0]['name'] != bots4[1]['name'], bots4)

        # 방장이 고스톱 시작 (기본 직접 선택)
        modalA = A.locator('[data-game="gostop"]').first
        modalA.click(); A.wait_for_timeout(280)
        stxt = A.locator('.modal-backdrop').last.inner_text()
        A.locator('[data-gsm="start"]').first.click(); A.wait_for_timeout(260)
        if A.locator('.pin-input').count():
            A.locator('.pin-input').first.fill('1234'); A.locator('[data-pin-act="ok"]').click(); A.wait_for_timeout(260)
        okA = wait_fn(A, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'gwangSell'", 8000)
        okBg = wait_fn(B, "() => window.__fcr.S.screen === 'game' && window.__fcr.S.session.view && window.__fcr.S.session.view.phase === 'gwangSell'", 8000)
        check('온라인 고스톱 4인: 시작 모달에 광팔기 방식·진행 속도 설정 · 양쪽 다 광팔기 선택 화면(gwangSell)',
              okA and okBg and '광팔기 방식' in stxt and '진행 속도' in stxt, {'A': okA, 'B': okBg})

        # 양쪽 모두 자기 미리보기 3장이 보이고, 게스트 뷰엔 다른 사람 미리보기 카드가 없다
        pvA = A.evaluate("() => { const v = window.__fcr.S.session.view; return { me: v.me, mine: v.gwangSell.myPreview, can: v.gwangSell.canChoose, pending: v.gwangSell.pending }; }")
        pvB = B.evaluate("() => { const v = window.__fcr.S.session.view; return { me: v.me, mine: v.gwangSell.myPreview, can: v.gwangSell.canChoose, pending: v.gwangSell.pending }; }")
        allPrev = A.evaluate("() => window.__fcr.S.session.state.gwangSell.preview")
        guestViewJson = B.evaluate("() => JSON.stringify(window.__fcr.S.session.view)")
        gme = pvB['me']
        leakB = [c for o, cards in allPrev.items() if o != gme for c in cards if ('"' + c + '"') in guestViewJson]
        check('온라인 광팔기 선택: 방장·게스트 각자 미리보기 3장 · 게스트 뷰에 남의 미리보기 카드 0건',
              len(pvA['mine']) == 3 and len(pvB['mine']) == 3 and pvA['me'] != pvB['me'] and len(leakB) == 0 and pvB['can'] is True,
              {'A': pvA['mine'], 'B': pvB['mine'], 'leakB': leakB})
        no_overflow(B, '온라인 광팔기 선택(게스트)')
        B.screenshot(path=os.path.join(OUT, 'v8-gostop-gwangsell-online-guest.png'))

        # 게스트: ✋ 치기 클릭 → 방장 뷰 decided 에 반영
        B.locator('.gs-gs-play').click()
        try:
            A.wait_for_function("(me) => window.__fcr.S.session.view.gwangSell && window.__fcr.S.session.view.gwangSell.decided[me] === 'play'", arg=gme, timeout=5000)
            ok = True
        except Exception:
            ok = False
        check('온라인: 게스트 ✋ 치기 → 방장 화면에 즉시 반영 (실시간 동기화)', ok,
              A.evaluate("() => window.__fcr.S.session.view.gwangSell && window.__fcr.S.session.view.gwangSell.decided"))

        # 방장도 아직 미결정이면 치기 클릭 (호스트 뷰 canChoose)
        for _ in range(10):
            if A.locator('.gs-gs-choose').count():
                A.locator('.gs-gs-play').click(); A.wait_for_timeout(300); break
            A.wait_for_timeout(300)
        # 봇 2명이 자동 선택 → 3명 확정 → phase play (기본 여유 속도라 최대 ~8초)
        okA = wait_fn(A, "() => window.__fcr.S.session.view.phase === 'play'", 16000)
        okBg = wait_fn(B, "() => window.__fcr.S.session.view.phase === 'play'", 16000)
        finA = A.evaluate("() => { const v = window.__fcr.S.session.view; return { ids: v.activeIds, spec: v.spectatorIds, phase: v.phase }; }")
        finB = B.evaluate("() => { const v = window.__fcr.S.session.view; return { ids: v.activeIds, spec: v.spectatorIds, phase: v.phase, me: v.me, isSpec: v.isSpectator }; }")
        check('온라인: 게스트 치기 + 봇 자동 선택 → 양쪽 모두 같은 3명으로 고스톱 시작 (관전 1명 · 게스트는 진행자)',
              okA and okBg and finA['phase'] == 'play' and len(finA['ids']) == 3 and len(finA['spec']) == 1
              and sorted(finA['ids']) == sorted(finB['ids']) and sorted(finA['spec']) == sorted(finB['spec'])
              and gme in finB['ids'] and finB['isSpec'] is False, {'A': finA, 'B': finB})
        no_overflow(B, '온라인 고스톱(게스트)')

        # 봇 대사: 방장이 만들면 게스트 말풍선으로 방송된다
        A.evaluate("""() => {
          const f = window.__fcr; const bot = f.S.online.players.find((p) => p.isBot);
          f.botChatSay(bot, '으악! 쌌다 😭');
          window.__botName = bot.name;
        }""")
        bot_name = A.evaluate("() => window.__botName")
        okB = wait_fn(B, "() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some((e) => e.querySelector('.cp-body').textContent === '으악! 쌌다 😭')", 5000)
        okA = A.evaluate("""() => [...document.querySelectorAll('#chat-pop-root .chat-pop')].some((e) => e.querySelector('.cp-body').textContent === '으악! 쌌다 😭')""")
        check('온라인: 방장이 만든 AI 봇 대사가 WS relay(t:chat)로 게스트에게 말풍선 방송 (방장·게스트 모두 표시)',
              okB and okA, {'okA': okA, 'okB': okB, 'bot': bot_name})
        B.screenshot(path=os.path.join(OUT, 'v8-bot-chat-online.png'))

        ctxA.close(); ctxB.close(); ctxL.close()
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
print(f'fcr-v8 E2E: {ok}/{len(results)} 통과')
sys.exit(0 if ok == len(results) and not errors else 1)
