# -*- coding: utf-8 -*-
"""고스톱 진행 속도 (fcr-v8) E2E
- 기본(🌸 여유 있게): 뒤집은(두 번째) 패로 먹은 턴 멈춤 4.2초 (fcr-v14 에서 3.4초 → 4.2초)
- 🐢 아주 느리게(부모님 모드): 6.3초 (×1.5) · ⚡ 빠르게: 2.2초 (예전 속도)
- 봇 차례 간격(기본 2.35초) · 봇 고/스톱 결정 간격(기본 2.45초, 최소 1.5초 이상)
- 시작 모달 '진행 속도' 선택 + 게임 중 ⚙️ 빠른 설정에서 바로 변경(localStorage 저장)
"""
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
  st.phase = 'play'; st.goStop = null; st.pick = null;
  st.lastAction = { pid, handCard: null, drawCard: d, drawTook: [d], handTook: [], events: ['🃏 뒤집은 패로 1장 먹음'], bonusDraw: [] };
  st.turnIdx = (st.turnIdx + 1) % st.ids.length;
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
    inPause: !!s.pauseTimer, speed: s.opts && s.opts.speed };
}"""


def start_gostop(pg, speed=None):
    """(speed 지정 시 localStorage 옵션 먼저 저장) → 시작 모달 열기 → 시작 → 게임 화면 준비."""
    if speed is not None:
        pg.evaluate("""(sp) => {
          const f = window.__fcr; const g = f.GAME_BY_ID.gostop;
          const o = f.loadSavedOpts(g); o.speed = sp; f.saveOpts(g, o);
        }""", speed)
    pg.locator('[data-game="gostop"]').click(); pg.wait_for_timeout(260)
    modal_txt = pg.locator('.modal-backdrop').last.inner_text()
    pg.locator('[data-gsm="start"]').click(); pg.wait_for_timeout(260)
    pins = pg.locator('.pin-input')
    if pins.count():
        for i in range(pins.count()): pins.nth(i).fill('1234')
        pg.locator('[data-pin-act="ok"]').click(); pg.wait_for_timeout(280)
    pg.wait_for_function("() => window.__fcr.S.screen === 'game' && window.__fcr.S.session && window.__fcr.S.session.view", timeout=8000)
    return modal_txt


def back_to_lobby(pg):
    if pg.locator('.curtain').count():
        pg.locator('.curtain [data-g="curtain"]').first.click(); pg.wait_for_timeout(200)
    pg.locator('[data-g="back"]').first.click(); pg.wait_for_timeout(220)
    if pg.locator('[data-cf="ok"]').count():
        pg.locator('[data-cf="ok"]').click(); pg.wait_for_timeout(200)
    pg.wait_for_function("() => window.__fcr.S.screen === 'lobby'", timeout=5000)


def measure_pause(pg, label, pause_ms):
    pg.evaluate("() => { const s = window.__fcr.S.session; s.flipPauseKey = null; s.botChatQuietAt = Date.now() + 60000; }")
    inj = pg.evaluate(INJECT)
    check(f"{label}: 뒤집은 패로 먹은 턴 직후 멈춤 시작 + 전체 판(뒤집은 패 미리보기) 표시 · 가림막 없음",
          inj['viewerId'] is None and inj['hasDrawCard'] and not inj['curtain'] and '뒤집은 패' in inj['logStrip'], inj)
    early = pause_ms - 600
    pg.wait_for_timeout(early)
    st = pg.evaluate(STATE)
    check(f"{label}: {early}ms 시점에도 멈춤 유지(뒤집은 패 미리보기 그대로 · pauseTimer 살아 있음)",
          st['inPause'] and st['hasDrawCard'] and '뒤집은 패' in st['logStrip'] and not st['curtain'] and st['viewerId'] is None and not st['botThinking'], st)
    pg.wait_for_timeout(1200)
    st2 = pg.evaluate(STATE)
    resumed = (st2['viewerId'] is not None) or bool(st2['botThinking']) or st2['curtain']
    check(f"{label}: 약 {pause_ms}ms 멈춤 뒤 다음 차례로 재개 (가림막·봇 차례·내 차례 중 하나로 넘어감)",
          resumed and not (st2['viewerId'] is None and not st2['botThinking'] and not st2['curtain']), st2)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.goto(BASE + '?server=off')
    pg.wait_for_timeout(500)
    # 계정 하나(나) + AI 봇 2명 = 3인 고스톱
    pg.fill('#af-name', '나'); pg.fill('#af-handle', '나비'); pg.locator('.emoji-btn[data-emoji="👨"]').first.click(); pg.fill('#af-pin', '1234')
    pg.locator('[data-af="save"]').click(); pg.wait_for_timeout(500)
    pg.wait_for_function("() => window.__fcr.wallet.accounts().length === 1 && !document.querySelector('#af-name')", timeout=6000)
    pg.locator('[data-lobby="bot-add"]').click(); pg.wait_for_timeout(160)
    pg.locator('[data-lobby="bot-add"]').click(); pg.wait_for_timeout(160)

    # ---------- 0. 속도 프리셋 값 ----------
    pace = pg.evaluate("() => window.__fcr.GOSTOP_PACE")
    check("속도 프리셋: 기본(normal) 멈춤 4.2초 · 아주 느리게 6.3초(×1.5) · 빠르게 2.2초(예전)",
          pace['normal']['flipPause'] == 4200 and pace['slow']['flipPause'] == 6300 and pace['fast']['flipPause'] == 2200,
          pace)
    check("속도 프리셋: 봇 차례 간격 — 기본 2.35초(≥1.6초) · 봇 선택(고/스톱·pick) 2.45초(≥1.5초) · 느리게 더 김 · 빠르게 예전 1.25초",
          pace['normal']['botTurn'] >= 2300 and pace['normal']['botDecision'] >= 2400 and pace['slow']['botTurn'] > pace['normal']['botTurn']
          and pace['slow']['botDecision'] > pace['normal']['botDecision'] and pace['fast']['botTurn'] == 1250 and pace['fast']['botDecision'] == 1250,
          pace)

    # ---------- 1. 시작 모달에 진행 속도·광팔기 방식 옵션 ----------
    modal_txt = start_gostop(pg, 'normal')
    check("시작 모달: '진행 속도' 3선택(🐢 아주 느리게 / 🌸 여유 있게 (기본) / ⚡ 빠르게) + '광팔기 방식'(직접 선택 / 자동 지정)",
          '진행 속도' in modal_txt and '아주 느리게' in modal_txt and '여유 있게' in modal_txt and '빠르게' in modal_txt
          and '광팔기 방식' in modal_txt and '직접 선택' in modal_txt and '자동 지정' in modal_txt, modal_txt[:400])
    check("기본값: speed = 'normal' (🌸 여유 있게)", pg.evaluate("() => window.__fcr.S.session.opts.speed") == 'normal',
          pg.evaluate("() => window.__fcr.S.session.opts.speed"))

    # ---------- 2. 기본(여유 있게): 멈춤 4.2초 ----------
    measure_pause(pg, "기본(🌸 여유 있게)", 4200)
    back_to_lobby(pg)

    # ---------- 3. 🐢 아주 느리게: 멈춤 6.3초 ----------
    start_gostop(pg, 'slow')
    check("아주 느리게 선택 → 게임 opts.speed = 'slow' · localStorage 저장", pg.evaluate("""() => {
      const f = window.__fcr; const saved = JSON.parse(localStorage.getItem('fcr_opts_gostop_v1') || '{}');
      return f.S.session.opts.speed === 'slow' && saved.speed === 'slow';
    }"""))
    measure_pause(pg, "🐢 아주 느리게(부모님 모드)", 6300)

    # ---------- 4. 게임 중 ⚙️ 빠른 설정 → ⚡ 빠르게로 바로 변경 ----------
    pg.evaluate("() => { const s = window.__fcr.S.session; s.flipPauseKey = null; s.pauseTimer && clearTimeout(s.pauseTimer); }")
    if pg.locator('.curtain').count():
        pg.locator('.curtain [data-g="curtain"]').first.click(); pg.wait_for_timeout(200)
    pg.locator('[data-g="gset"]').click(); pg.wait_for_timeout(260)
    qtxt = pg.locator('.modal-backdrop').last.inner_text()
    check("게임 중 ⚙️ 빠른 설정 모달: 진행 속도 · 광팔기 방식 · 도움말 표시",
          '진행 속도' in qtxt and '광팔기 방식' in qtxt and '여유 있게' in qtxt and '아주 느리게' in qtxt and '다음 판' in qtxt, qtxt[:320])
    pg.locator('[data-qset="speed"][data-val="fast"]').click(); pg.wait_for_timeout(200)
    check("⚙️ 빠른 설정에서 ⚡ 빠르게 클릭 → 즉시 opts.speed='fast' + localStorage 저장",
          pg.evaluate("""() => {
            const f = window.__fcr; const saved = JSON.parse(localStorage.getItem('fcr_opts_gostop_v1') || '{}');
            return f.S.session.opts.speed === 'fast' && saved.speed === 'fast';
          }"""))
    pg.locator('.modal-backdrop [data-close]').first.click(); pg.wait_for_timeout(220)

    # ---------- 5. ⚡ 빠르게: 멈춤 2.2초 (예전 속도) ----------
    measure_pause(pg, "⚡ 빠르게(예전 속도)", 2200)
    back_to_lobby(pg)

    # ---------- 6. 봇 차례 간격 · 봇 고/스톱 결정 간격 (기본 normal) ----------
    start_gostop(pg, 'normal')
    bot_info = pg.evaluate("""() => {
      const f = window.__fcr; const st = f.S.session.state;
      const botSeats = f.S.local.seats.filter((s) => s.bot).map((s) => s.id);
      const botId = st.ids.find((id) => botSeats.includes(id));
      window.__botId = botId;
      st.phase = 'play'; st.goStop = null; st.pick = null;
      st.lastAction = null;
      st.turnIdx = st.ids.indexOf(botId);
      const s = f.S.session; s.botChatQuietAt = Date.now() + 60000; s.curtainDelayDone = true; s.botThinking = null; s.botPendingActor = null; s.unveiledId = null; s.flipPauseKey = null; s.pauseTimer && clearTimeout(s.pauseTimer);
      const before = s.botScheduledAt;
      f.localSync();
      return { botId, at: s.botScheduledAt, before, thinking: s.botThinking };
    }""")
    check("봇 차례 예약됨 (botThinking + botScheduledAt)", bool(bot_info['botId']) and bool(bot_info['thinking']) and bot_info['at'] > 0, bot_info)
    t0 = bot_info['at']
    acted_at = None
    for _ in range(80):
        pg.wait_for_timeout(100)
        cur = pg.evaluate("() => { const s = window.__fcr.S.session; return { at: s.botScheduledAt, thinking: s.botThinking || null }; }")
        if cur['at'] != t0 or cur['thinking'] != bot_info['thinking']:
            acted_at = pg.evaluate("() => Date.now()")
            break
    gap = (acted_at - t0) if acted_at else -1
    check(f"봇 차례 간격: 기본 2.35초 이상 (측정 {gap}ms ≥ 2200ms)", gap >= 2200, {'gap': gap, 't0': t0, 'acted_at': acted_at})

    # 봇 고/스톱 결정 — botDecision 간격 (기본 1.9초, 최소 1.5초 이상)
    pg.wait_for_timeout(1600)
    go_info = pg.evaluate("""() => {
      const f = window.__fcr; const s = f.S.session; const st = s.state; const botId = window.__botId;
      st.phase = 'goStop'; st.goStop = { pid: botId, score: st.threshold + 1, isLast: false };
      st.lastAction = null; st.pick = null;
      st.turnIdx = st.ids.indexOf(botId);
      s.botThinking = null; s.botPendingActor = null; s.pauseTimer && clearTimeout(s.pauseTimer); s.flipPauseKey = null; s.curtainDelayDone = true; s.unveiledId = null;
      const before = s.botScheduledAt;
      f.localSync();
      return { at: s.botScheduledAt, before, thinking: s.botThinking };
    }""")
    t0b = go_info['at']
    acted_b = None
    for _ in range(80):
        pg.wait_for_timeout(100)
        cur = pg.evaluate("() => { const s = window.__fcr.S.session; const st = s.state; return { at: s.botScheduledAt, thinking: s.botThinking || null, phase: st.phase }; }")
        if cur['at'] != t0b or cur['thinking'] != go_info['thinking'] or cur['phase'] != 'goStop':
            acted_b = pg.evaluate("() => Date.now()")
            break
    gap_b = (acted_b - t0b) if acted_b else -1
    check(f"봇 고/스톱 결정 간격: 기본 2.45초(≥1500ms) — 측정 {gap_b}ms · 결정 후 phase 전환",
          gap_b >= 2300 and gap_b <= 5200, {'gap': gap_b})

    # ---------- 7. 옵션 기본값 복원 확인(리셋 버튼 없이도 저장값 유지) ----------
    saved = pg.evaluate("() => JSON.parse(localStorage.getItem('fcr_opts_gostop_v1') || '{}')")
    check("localStorage에 진행 속도 저장 유지 (speed='normal')", saved.get('speed') == 'normal', saved)

    ctx_err = errors[:8]
    check("콘솔 에러 0개", len(errors) == 0, ctx_err)
    b.close()
srv.shutdown()

print('\n콘솔/네트워크 에러:', errors[:12] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f"고스톱 진행 속도 E2E 결과: {ok}/{len(results)} 통과")
sys.exit(0 if ok == len(results) else 1)
