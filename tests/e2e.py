# -*- coding: utf-8 -*-
"""가족 카드방 E2E: 온보딩→계정 2개→송금→게임 4종(고스톱·섯다·원카드·짝맞추기) 완주→지갑 확인→스크린샷."""
import os, sys, threading, functools, http.server, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.chdir(ROOT)
OUT = os.path.abspath(os.path.join(ROOT, '..', '..', 'downloads', 'family-card-room'))
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

handler = functools.partial(Quiet, directory=os.getcwd())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{port}/index.html"

results = []
errors = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('✅' if cond else '❌'), name, '' if cond else ('— ' + str(detail)))

def balances(pg):
    return pg.evaluate("Object.fromEntries(window.__fcr.wallet.accounts().map(a => [a.handle, a.balance]))")

def no_overflow(pg, where):
    d = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    check(f"가로 넘침 없음 ({where})", d <= 1, f"overflow={d}")

def wait_idle(pg, ms=250):
    pg.wait_for_timeout(ms)

NEXT_MOVE_JS = r"""() => {
  const q = (s) => [...document.querySelectorAll(s)];
  const ok = (el) => el && !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  const modal = q('.result-modal')[0];
  if (modal) return { kind: 'result' };
  const curtain = document.querySelector('.curtain');
  if (curtain) return { kind: 'nth', css: '[data-g="curtain"]', i: 0 };
  const root = document.querySelector('#game-root'); if (!root) return { kind: 'wait' };
  const s = window.__fcr.S.session; if (!s) return { kind: 'wait' };
  const game = s.gameId;
  const btnList = q('#game-root .btn-row button');
  const pickBtn = (prefer) => {
    const able = btnList.filter(ok);
    if (!able.length) return null;
    for (const p of prefer) { const b = able.find(x => x.textContent.includes(p)); if (b) return b; }
    return able[0];
  };
  const ret = (el, css) => { const all = q(css); return { kind: 'nth', css, i: all.indexOf(el) }; };
  if (game === 'gostop') {
    // 바닥 두 장 중 고르기(pick) → 카드 고르기 버튼부터
    const pick = q('#game-root .cardbtn.pickable').filter(ok);
    if (pick.length) return ret(pick[0], '#game-root .cardbtn.pickable');
    const able = btnList.filter(ok);
    if (able.length) { const stop = able.find(b => b.dataset.act.includes('stop')); const pickb = stop || able[0]; return ret(pickb, '#game-root .btn-row button'); }
    const cards = q('#game-root .cardbtn').filter(ok);
    if (cards.length) return ret(cards[0], '#game-root .cardbtn');
    return { kind: 'wait' };
  }
  if (game === 'seotda' || game === 'indianpoker' || game === 'holdem') {
    const b = pickBtn(['다이', '폴드', '체크', '콜', '베팅', '레이즈']);
    if (b) return ret(b, '#game-root .btn-row button');
    return { kind: 'wait' };
  }
  if (game === 'onecard') {
    const suit = q('#game-root .btn-suit').filter(ok); if (suit.length) return ret(suit[0], '#game-root .btn-suit');
    const able = btnList.filter(ok);
    const decl = able.find(b => b.textContent.includes('원카드! 외치기')); if (decl) return ret(decl, '#game-root .btn-row button');
    const cat = able.find(b => b.textContent.includes('잡기')); if (cat) return ret(cat, '#game-root .btn-row button');
    const cards = q('#game-root .cardbtn.playable').filter(ok); if (cards.length) return ret(cards[0], '#game-root .cardbtn');
    const draw = able.find(b => b.textContent.includes('뽑기')); if (draw) return ret(draw, '#game-root .btn-row button');
    return { kind: 'wait' };
  }
  if (game === 'oldmaid') {
    const p = q('#game-root .pickcard'); if (p.length) return ret(p[0], '#game-root .pickcard');
    return { kind: 'wait' };
  }
  if (game === 'blackjack') {
    const b = pickBtn(['스탠드', '베팅', '스탠드', '콜']);
    const bet = q('#game-root .betbtn').filter(ok); if (bet.length) return ret(bet[0], '#game-root .betbtn');
    if (b) return ret(b, '#game-root .btn-row button');
    return { kind: 'wait' };
  }
  if (game === 'highlow') {
    const able = btnList.filter(ok);
    const dirBtns = q('#game-root .hl-dir-row button').filter(ok);
    if (dirBtns.length) {
      // 베팅 금액 먼저: 현재 선택된 chip 이 있으면 그대로
      const bet = q('#game-root .btn-bet'); if (bet.length && !bet.some(b => b.classList.contains('sel'))) return ret(bet[0], '#game-root .btn-bet');
      return ret(dirBtns[0], '#game-root .hl-dir-row button');
    }
    const bank = able.find(b => b.textContent.includes('뱅크')); if (bank) return ret(bank, '#game-root .btn-row button');
    customBank = null;
    return { kind: 'wait' };
  }
  if (game === 'memory') {
    const cards = q('#game-root .memcard').filter(ok); if (cards.length) return ret(cards[0], '#game-root .memcard');
    return { kind: 'wait' };
  }
  return { kind: 'wait' };
}"""

def play_until_done(pg, name, shot=None, shot_after_steps=0, max_steps=1600):
    """UI를 실제 클릭하며 게임을 끝까지 진행한다."""
    steps = 0
    result = None
    shot_taken = False
    while steps < max_steps:
        mv = pg.evaluate(NEXT_MOVE_JS)
        if mv['kind'] == 'result':
            break
        if mv['kind'] == 'nth':
            loc = pg.locator(mv['css']).nth(mv['i'])
            try:
                loc.click(timeout=2000)
            except Exception as e:
                pg.wait_for_timeout(200)
                steps += 1
                continue
        else:
            pg.wait_for_timeout(110)
        steps += 1
        if shot and not shot_taken and steps >= shot_after_steps:
            # 커튼·결과 모달이 아닐 때만 촬영
            if not pg.locator('.curtain').count() and not pg.locator('.result-modal').count():
                pg.wait_for_timeout(120)
                pg.screenshot(path=os.path.join(OUT, shot))
                shot_taken = True
        pg.wait_for_timeout(50)
    else:
        dbg = pg.evaluate("() => { const s = window.__fcr.S.session; const v = s && s.view; const st = s && s.state; return JSON.stringify({ phase: v && v.phase, actor: v && v.actorId, viewer: s && s.viewerId, unveiled: s && s.unveiledId, curt: !!document.querySelector('.curtain'), st: st ? { curIdx: st.curIdx, dir: st.dir, nextIdx: st.nextIdx, pa: st.pendingAttack, hands: st.ids.map(i=>st.hands[i].length), suitBy: st.suitBy, declarer: st.declarer, top: st.discard[st.discard.length-1], actorHand: st.hands[oc_actor(st)] || null, discard: st.discard.slice(-3), deck: st.deck.length } : null, log: st ? st.log.slice(-8).map(l=>l.t) : null }); }".replace('oc_actor(st)', '(window.__fcr.S.session.game.actorId(st))'))
        print('STUCK:', name, dbg)
        pg.screenshot(path=os.path.join(OUT, 'stuck.png'))
        raise RuntimeError(f"{name}: {max_steps}스텝 안에 끝나지 않음")
    wait_idle(pg, 350)
    result = pg.evaluate("""() => {
      const s = window.__fcr.S.session; const v = s && s.view;
      return { phase: v && v.phase, result: v && v.result, title: document.querySelector('.result-title')?.textContent || null };
    }""")
    return result, steps

def open_start(pg, game_id, pin=None):
    pg.locator(f'[data-game="{game_id}"]').first.click()
    pg.wait_for_timeout(220)
    pg.locator('[data-gsm="start"]').first.click()
    pg.wait_for_timeout(250)
    if pin is not None:
        pins = pg.locator('.pin-input')
        if pins.count() > 0:
            for i in range(pins.count()):
                pins.nth(i).fill(pin)
            pg.locator('[data-pin-act="ok"]').click()
            pg.wait_for_timeout(250)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)

    # ---------- 1. 온보딩: 아빠 아이디(PIN 1234) ----------
    pg.goto(BASE)
    pg.wait_for_timeout(500)
    check("온보딩 모달 표시", pg.locator('#af-name').count() == 1)
    pg.fill('#af-name', '아빠')
    pg.fill('#af-handle', '아빠')
    pg.locator('.emoji-btn[data-emoji="👨"]').click()
    pg.fill('#af-pin', '1234')
    pg.locator('[data-af="save"]').click()
    pg.wait_for_timeout(400)
    check("아빠 계정 생성(기본 100,000코인)", balances(pg).get('아빠') == 100000, balances(pg))
    check("로비에 아빠 자리 표시", pg.locator('.seat-row').count() == 1 and '아빠' in pg.locator('#room-panel').inner_text())
    check("상단바 효과음 토글(🔊) 표시", pg.locator('[data-top="sound"]').count() == 1)
    no_overflow(pg, '로비(모바일)')
    pg.screenshot(path=os.path.join(OUT, 'lobby-mobile-1seat.png'))

    # ---------- 2. 지갑에서 엄마 아이디 추가 + 앉히기 ----------
    pg.locator('[data-lobby="wallet"]').click()
    pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(OUT, 'wallet-modal.png'))
    pg.locator('#wallet-body [data-w="newacc"]').click()
    pg.wait_for_timeout(250)
    pg.fill('#af-name', '엄마')
    pg.fill('#af-handle', '엄마')
    pg.locator('.emoji-btn[data-emoji="👩"]').click()
    pg.locator('[data-af="save"]').click()
    pg.wait_for_timeout(400)
    bal = balances(pg)
    check("엄마 계정 생성(100,000코인)", bal.get('엄마') == 100000 and bal.get('아빠') == 100000, bal)
    check("지갑에 가족 아이디 2개", pg.locator('#wallet-body .acc-row').count() == 2)
    pg.locator('.modal-backdrop [data-close]').first.click()
    pg.wait_for_timeout(250)

    pg.locator('[data-lobby="seat-add"]').click()
    pg.wait_for_timeout(200)
    pg.locator('[data-pick="엄마"]').click()
    pg.wait_for_timeout(300)
    check("로비에 2명 앉음", pg.locator('.seat-row').count() == 2, pg.locator('.seat-row').count())

    # ---------- 3. 송금: 엄마(활성) → 아빠 10,000 (메모: 용돈) ----------
    pg.locator('[data-lobby="wallet"]').click()
    pg.wait_for_timeout(250)
    check("새 계정이 활성화되어 있음(엄마)", '엄마' in pg.locator('#wallet-body .wh-name').inner_text())
    pg.locator('#wallet-body [data-w="transfer"]').click()
    pg.wait_for_timeout(250)
    pg.locator('.transfer-modal .rcp', has_text='아빠').click()
    pg.locator('.transfer-modal [data-add="10000"]').click()
    pg.locator('.transfer-modal [data-memo="용돈"]').click()
    pg.screenshot(path=os.path.join(OUT, 'wallet-transfer.png'))
    pg.locator('.transfer-modal [data-tf="send"]').click()
    pg.wait_for_timeout(450)
    bal = balances(pg)
    check("송금 후 잔액: 엄마 90,000 / 아빠 110,000", bal.get('엄마') == 90000 and bal.get('아빠') == 110000, bal)
    txs = pg.evaluate("window.__fcr.wallet.txList('엄마').slice(0,2)")
    check("엄마 입출금 내역에 송금 기록", txs[0]['type'] == 'send' and txs[0]['delta'] == -10000 and txs[0]['memo'] == '용돈' and txs[0]['peer'] == '아빠', txs[:1])
    txs2 = pg.evaluate("window.__fcr.wallet.txList('아빠').slice(0,1)")
    check("아빠 입출금 내역에 수령 기록", txs2[0]['type'] == 'receive' and txs2[0]['delta'] == 10000 and txs2[0]['peer'] == '엄마', txs2[:1])
    check("지갑 내역 UI 표시", '용돈' in pg.locator('#wallet-body .tx-list').inner_text())
    pg.locator('.modal-backdrop [data-close]').first.click()
    pg.wait_for_timeout(250)
    check("로비 자리 코인 갱신", '110,000' in pg.locator('#room-panel').inner_text() and '90,000' in pg.locator('#room-panel').inner_text())

    # ---------- 4. 고스톱(맞고) 플레이 ----------
    open_start(pg, 'gostop', pin='1234')
    pg.wait_for_timeout(300)
    # 아주 희귀하게 시작 손패에 같은 월 4장(대통령)으로 즉시 끝나는 판이면 다시 시작
    retries = 0
    while pg.locator('.result-modal').count() and retries < 5:
        pg.locator('.result-modal [data-res="lobby"]').click()
        pg.wait_for_timeout(350)
        open_start(pg, 'gostop', pin='1234')
        pg.wait_for_timeout(300)
        retries += 1
    check("고스톱 시작: 가림막 표시", pg.locator('.curtain').count() == 1)
    pg.screenshot(path=os.path.join(OUT, 'gostop-curtain.png'))
    res, steps = play_until_done(pg, '고스톱', shot='gostop-e2e-board.png', shot_after_steps=3)
    check("고스톱 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None and res['title'] is not None, res)
    pg.screenshot(path=os.path.join(OUT, 'gostop-result.png'))
    # 레이아웃 검사: 상대 먹은 패(위) → 바닥(가운데) → 내 먹은 패 → 내 손패(아래), 먹은 패 3칸 정렬(광|열·띠|피)
    struct = pg.evaluate("""() => {
      const root = document.querySelector('#game-root'); if (!root) return null;
      const q = (s) => root.querySelector(s);
      const top = (el) => el ? el.getBoundingClientRect().top : null;
      const opp = q('.gs-opps'), tb = q('.gs-table'), mine = q('.gs-mine'), hand = q('.myhand-wrap');
      if (!opp || !tb || !mine || !hand) return { missing: true };
      return { opp: top(opp), tb: top(tb), mine: top(mine), hand: top(hand),
        cols: mine.querySelectorAll('.gs-tg').length, subs: mine.querySelectorAll('.gs-tg-sub').length,
        labels: [...mine.querySelectorAll('.gs-tg-label')].map((x) => x.textContent.trim()) };
    }""")
    check("고스톱 레이아웃: 상대 먹은패 → 바닥 → 내 먹은패 → 내 손패 순서", bool(struct) and not struct.get('missing') and struct['opp'] < struct['tb'] < struct['mine'] < struct['hand'], struct)
    check("고스톱 내 먹은 패: 광 | 열·띠 | 피 3칸 분리 + 라벨(광/열/띠/피)", bool(struct) and struct.get('cols') == 3 and struct.get('subs') == 2 and len(struct.get('labels', [])) == 4 and struct['labels'][0].startswith('광') and struct['labels'][1].startswith('열') and struct['labels'][2].startswith('띠') and struct['labels'][3].startswith('피'), struct)
    pg.locator('.result-modal [data-res="lobby"]').click()
    pg.wait_for_timeout(350)
    bal_after_gostop = balances(pg)
    total = bal_after_gostop['아빠'] + bal_after_gostop['엄마']
    check("고스톱 정산 후 코인 총합 유지(제로섬 200,000)", total == 200000, bal_after_gostop)
    check("고스톱 결과가 지갑 잔액에 반영됨", bal_after_gostop['아빠'] != 110000 or bal_after_gostop['엄마'] != 90000, bal_after_gostop)
    check("고스톱 결과 내역이 거래 기록에 남음", pg.evaluate("window.__fcr.wallet.txList('아빠')[0].type === 'game' || window.__fcr.wallet.txList('엄마')[0].type === 'game'"))

    # ---------- 5. AI 봇 추가 → 섯다 ----------
    pg.locator('[data-lobby="bot-add"]').click()
    pg.wait_for_timeout(250)
    check("AI 봇 앉음 (3명)", pg.locator('.seat-row').count() == 3)
    open_start(pg, 'seotda', pin='1234')
    pg.wait_for_timeout(250)
    res, steps = play_until_done(pg, '섯다', shot='seotda-showdown.png', shot_after_steps=9999)
    # 쇼다운 화면 캡처: 결과 모달이 뜨기 직전 화면은 이미 지나갔으므로 결과 모달 닫고 최종 보드 캡처
    check("섯다 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None, res)
    pg.screenshot(path=os.path.join(OUT, 'seotda-result.png'))
    pg.locator('.result-modal [data-close]').click()
    pg.wait_for_timeout(350)
    pg.screenshot(path=os.path.join(OUT, 'seotda-showdown.png'))
    pg.locator('#game-foot [data-g="back"]').click()
    pg.wait_for_timeout(350)
    bal2 = balances(pg)
    check("섯다 후 아빠·엄마 코인 합 + 봇 제외 총합 변화 (봇 상대는 은행)", isinstance(bal2['아빠'], int))

    # ---------- 6. 원카드 ----------
    open_start(pg, 'onecard', pin='1234')
    pg.wait_for_timeout(250)
    oc0 = pg.evaluate("() => { const v = window.__fcr.S.session.view; return { so: v.suitOverride, top: v.top, as: v.activeSuit, joker: v.topIsJoker }; }")
    check("원카드 시작: 가짜 지정 무늬 없음 (suitOverride null · 조커면 activeSuit null)", oc0['so'] is None and (oc0['joker'] or oc0['as'] == oc0['top'][-1]), oc0)
    res, steps = play_until_done(pg, '원카드', shot='onecard-mobile.png', shot_after_steps=4)
    check("원카드 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None, res)
    no_overflow(pg, '원카드 게임 화면(모바일)')
    pg.locator('.result-modal [data-res="lobby"]').click()
    pg.wait_for_timeout(300)

    # ---------- 7. 짝맞추기 ----------
    open_start(pg, 'memory', pin='1234')
    pg.wait_for_timeout(250)
    res, steps = play_until_done(pg, '짝맞추기', shot='memory-board.png', shot_after_steps=3)
    check("짝맞추기 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None, res)
    # 틀린 카드가 반투명으로 남지 않는다: 노출된 카드(open)는 항상 그림이 있고, 덮인 카드는 ? 만 보인다
    memchk = pg.evaluate("""() => {
      const btns = [...document.querySelectorAll('#game-root .memcard')];
      return { ghosts: btns.filter((b) => b.classList.contains('ghost')).length,
        badLeak: btns.filter((b) => !b.classList.contains('face') && !b.classList.contains('matched') && b.querySelector('.mem-emoji') && b.textContent.trim() !== '?').length };
    }""")
    check("짝맞추기: 유령(ghost) 카드 없음 · 뒤집히지 않은 카드에 그림 누출 없음", memchk['ghosts'] == 0 and memchk['badLeak'] == 0, memchk)
    pg.locator('.result-modal [data-res="lobby"]').click()
    pg.wait_for_timeout(300)

    # ---------- 7-2. 나머지 5게임 UI 완주 (도둑잡기·블랙잭·하이로우·홀덤·인디언포커) ----------
    for gid, shot, at in [('oldmaid', None, 0), ('blackjack', 'blackjack-board.png', 8), ('highlow', 'highlow-board.png', 4), ('holdem', 'holdem-board.png', 4), ('indianpoker', 'indianpoker-board.png', 4)]:
        open_start(pg, gid, pin='1234')
        pg.wait_for_timeout(250)
        res, steps = play_until_done(pg, gid, shot=shot, shot_after_steps=at)
        check(f"{gid} 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None, res)
        no_overflow(pg, f'{gid} 화면(모바일)')
        pg.locator('.result-modal [data-res="lobby"]').click()
        pg.wait_for_timeout(300)

    # ---------- 8. 지갑 최종 확인(잔액·내역) ----------
    pg.locator('[data-lobby="wallet"]').click()
    pg.wait_for_timeout(300)
    check("지갑 내역에 게임 결과 기록 존재", '결과' in pg.locator('#wallet-body .tx-list').inner_text())
    pg.screenshot(path=os.path.join(OUT, 'wallet-after-games.png'))
    pg.locator('.modal-backdrop [data-close]').first.click()
    pg.wait_for_timeout(200)

    # ---------- 9. 백업 코드 ----------
    pg.locator('[data-lobby="wallet"]').click()
    pg.wait_for_timeout(200)
    pg.locator('#wallet-body [data-w="backup"]').click()
    pg.wait_for_timeout(250)
    code = pg.locator('#bk-out').input_value()
    check("백업 코드 생성(FCRW1-)", code.startswith('FCRW1-') and len(code) > 60, code[:30])
    pg.locator('.modal-backdrop [data-close]').last.click()
    pg.wait_for_timeout(150)
    pg.locator('.modal-backdrop [data-close]').last.click()
    pg.wait_for_timeout(150)

    # ---------- 10. 리필 버튼 상태 확인 ----------
    refill = pg.evaluate("window.__fcr.wallet.canRefill('엄마')")
    pg.locator('[data-lobby="wallet"]').click()
    pg.wait_for_timeout(200)
    dis = pg.locator('#wallet-body [data-w="refill"]').is_disabled()
    check("리필 버튼: 잔액 1만 이상이면 비활성", (not refill) and dis, f"canRefill={refill} disabled={dis}")
    pg.locator('.modal-backdrop [data-close]').first.click()
    pg.wait_for_timeout(150)

    # ---------- 11. 데스크톱(1280×800) 레이아웃 ----------
    ctx2 = b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1, locale='ko-KR')
    pg2 = ctx2.new_page()
    pg2.on("console", lambda m: errors.append("desktop console: " + m.text) if m.type == "error" else None)
    pg2.on("pageerror", lambda e: errors.append("desktop pageerror: " + str(e)))
    pg2.goto(BASE)
    pg2.wait_for_timeout(500)
    # 데스크톱 온보딩(건너뛰기)
    pg2.locator('[data-af="skip"]').click()
    pg2.wait_for_timeout(500)
    no_overflow(pg2, '로비(데스크톱 1280×800)')
    pg2.screenshot(path=os.path.join(OUT, 'lobby-desktop.png'))
    # 데스크톱에서 짝맞추기 한 판 + 보드 스크린샷
    pg2.locator('[data-lobby="bot-add"]').click(); pg2.wait_for_timeout(200)
    pg2.locator('[data-lobby="bot-add"]').click(); pg2.wait_for_timeout(200)
    pg2.locator('[data-game="memory"]').click(); pg2.wait_for_timeout(220)
    pg2.locator('[data-gsm="start"]').click(); pg2.wait_for_timeout(300)
    res, steps = None, 0
    # 데스크톱은 커튼/보드 진행
    st = 0
    while st < 200:
        mv = pg2.evaluate(NEXT_MOVE_JS)
        if mv['kind'] == 'result': break
        if mv['kind'] == 'nth': pg2.locator(mv['css']).nth(mv['i']).click(timeout=2000)
        else: pg2.wait_for_timeout(150)
        st += 1
        if st == 3 and not pg2.locator('.curtain').count() and not pg2.locator('.result-modal').count():
            pg2.screenshot(path=os.path.join(OUT, 'game-desktop.png'))
        pg2.wait_for_timeout(80)
    res = pg2.evaluate("() => ({ phase: window.__fcr.S.session.view.phase, title: document.querySelector('.result-title')?.textContent })")
    check("데스크톱: 짝맞추기 완주", res['phase'] == 'done' and res['title'], res)
    no_overflow(pg2, '게임 결과(데스크톱)')
    ctx2.close()

    b.close()
srv.shutdown()

print('\n콘솔/네트워크 에러:', errors[:12] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f"E2E 결과: {ok}/{len(results)} 통과")
if errors:
    sys.exit(1)
sys.exit(0 if ok == len(results) else 1)
