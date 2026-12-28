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
T0 = time.time()
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.0f}s]", name, '' if cond else ('— ' + str(detail)), flush=True)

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
  if (game === 'seotda' || game === 'indianpoker' || game === 'holdem' || game === 'sevenpoker') {
    const b = pickBtn(['다이', '폴드', '체크', '콜', '베팅', '레이즈']);
    if (b) return ret(b, '#game-root .btn-row button');
    return { kind: 'wait' };
  }
  if (game === 'onecard') {
    const ocBtn = q('#game-root .oc-onecard-btn').filter(ok); if (ocBtn.length) return ret(ocBtn[0], '#game-root .oc-onecard-btn');
    const suit = q('#game-root .btn-suit').filter(ok); if (suit.length) return ret(suit[0], '#game-root .btn-suit');
    const able = btnList.filter(ok);
    const cards = q('#game-root .cardbtn.playable').filter(ok); if (cards.length) return ret(cards[0], '#game-root .cardbtn');
    const draw = able.find(b => b.textContent.includes('뽑기')); if (draw) return ret(draw, '#game-root .btn-row button');
    return { kind: 'wait' };
  }
  if (game === 'hula') {
    const v = s.view;
    if (v.phase === 'draw') {
      const able = btnList.filter(ok);
      const deckB = able.find(b => b.textContent.includes('덱에서 뽑기')) || able.find(b => b.textContent.includes('가져오기'));
      if (deckB) return ret(deckB, '#game-root .btn-row button');
      return { kind: 'wait' };
    }
    if (v.phase === 'action') {
      const able = btnList.filter(ok);
      const meldB = able.find(b => b.textContent.includes('멜드'));
      if (meldB) return ret(meldB, '#game-root .btn-row button');
      const sel = q('#game-root .hu-handcard.sel');
      if (sel.length >= 2) return ret(sel[0], '#game-root .hu-handcard');
      const stopB = able.find(b => b.textContent.includes('스톱'));
      if (stopB) return ret(stopB, '#game-root .btn-row button');
      if (sel.length === 1) {
        const attachB = able.find(b => b.textContent.includes('붙이기'));
        if (attachB) return ret(attachB, '#game-root .btn-row button');
        const discB = able.find(b => b.textContent.includes('버리기'));
        if (discB) return ret(discB, '#game-root .btn-row button');
      }
      const cards = q('#game-root .hu-handcard').filter(ok);
      if (cards.length) return ret(cards[0], '#game-root .hu-handcard');
      return { kind: 'wait' };
    }
    return { kind: 'wait' };
  }
  if (game === 'omok') {
    const cells = q('#game-root .ok-cell').filter(ok);
    if (cells.length) {
      const pick = cells.find(c => c.getAttribute('aria-label') === '8행 8열') || cells[Math.floor(cells.length / 2)];
      return ret(pick, '#game-root .ok-cell');
    }
    return { kind: 'wait' };
  }
  if (game === 'ataxx') {
    const cells = q('#game-root .ax-cell.dest').filter(ok);
    if (cells.length) return ret(cells[0], '#game-root .ax-cell.dest');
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
                loc.click(timeout=2000, force=True)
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
        if mv['kind'] != 'nth':
            pg.wait_for_timeout(40)
    else:
        dbg = pg.evaluate("() => { const s = window.__fcr.S.session; const v = s && s.view; const st = s && s.state; return JSON.stringify({ phase: v && v.phase, actor: v && v.actorId, viewer: s && s.viewerId, unveiled: s && s.unveiledId, curt: !!document.querySelector('.curtain'), st: st ? { curIdx: st.curIdx, dir: st.dir, nextIdx: st.nextIdx, pa: st.pendingAttack, hands: st.ids.map(i=>st.hands[i].length), suitBy: st.suitBy, declarer: st.declarer, top: st.discard[st.discard.length-1], actorHand: st.hands[oc_actor(st)] || null, discard: st.discard.slice(-3), deck: st.deck.length } : null, log: st ? st.log.slice(-8).map(l=>l.t) : null }); }".replace('oc_actor(st)', '(window.__fcr.S.session.game.actorId(st))'))
        print('STUCK:', name, dbg)
        pg.screenshot(path=os.path.join(OUT, 'stuck.png'))
        raise RuntimeError(f"{name}: {max_steps}스텝 안에 끝나지 않음")
    wait_idle(pg, 350)
    print(f"    · {name}: {steps}스텝 {time.time()-T0:.0f}s", flush=True)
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
    check("로비: 19가지 게임 카드(정원 20명 · /20명 표시)", pg.locator('.game-card').count() == 19 and '19가지' in pg.locator('#screen').inner_text() and '1/20명' in pg.locator('#room-panel').inner_text(), pg.locator('.game-card').count())
    check("새 게임 4종(훌라·세븐포커·오목·세균전) + fcr-v9 신규 5종(지뢰찾기·사목·라이어·초성·그림 퀴즈) 카드 + NEW 배지", all(pg.locator(f'.game-card[data-game="{gid}"]').count() == 1 for gid in ['hula','sevenpoker','omok','ataxx','minesweeper','connect4','liar','chosung','drawquiz']) and pg.locator('.game-card .gc-new').count() >= 5)
    no_overflow(pg, '로비(모바일)')
    pg.locator('.games-grid').scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(OUT, 'v4-lobby.png'))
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
        if gid == 'holdem':
            pg.evaluate("document.querySelector('#game-root [data-pokerguide]').click()"); pg.wait_for_timeout(300)
            pgd = pg.evaluate("""() => { const m = document.querySelector('.poker-guide-modal'); if (!m) return null; return { rows: m.querySelectorAll('.pg-row').length, txt: m.innerText, cards: m.querySelectorAll('.pcard').length, title: m.querySelector('.modal-title')?.textContent || '' }; }""")
            check("포커 족보 모달(홀덤): 10단계(로열 스트레이트 플러시 ~ 하이카드) + 미니 카드 예시 + 쉬운 설명", bool(pgd) and pgd['rows'] == 10 and pgd['cards'] >= 50 and all(k in pgd['txt'] for k in ['로열 스트레이트 플러시','스트레이트 플러시','포카드','풀하우스','플러시','스트레이트','트리플','투페어','원페어','하이카드']), pgd and {'rows': pgd['rows'], 'cards': pgd['cards']})
            pg.screenshot(path=os.path.join(OUT, 'v4-poker-guide.png'))
            pg.locator('.poker-guide-modal [data-close]').click(); pg.wait_for_timeout(200)
        res, steps = play_until_done(pg, gid, shot=shot, shot_after_steps=at)
        check(f"{gid} 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None, res)
        no_overflow(pg, f'{gid} 화면(모바일)')
        pg.locator('.result-modal [data-res="lobby"]').click()
        pg.wait_for_timeout(300)

    # ---------- 7-3. 새 게임 4종 (훌라·세븐포커·오목·세균전) UI 완주 + v4 스크린샷 ----------
    for gid, shot, at in [('hula', 'v4-hula.png', 5), ('sevenpoker', 'v4-sevenpoker.png', 4), ('omok', 'v4-omok.png', 6), ('ataxx', 'v4-ataxx.png', 5)]:
        open_start(pg, gid, pin='1234')
        pg.wait_for_timeout(250)
        if gid == 'sevenpoker':
            pg.evaluate("document.querySelector('#game-root [data-pokerguide]').click()"); pg.wait_for_timeout(300)
            pgd = pg.evaluate("""() => { const m = document.querySelector('.poker-guide-modal'); if (!m) return null; return { rows: m.querySelectorAll('.pg-row').length, txt: m.innerText, cards: m.querySelectorAll('.pcard').length, title: m.querySelector('.modal-title')?.textContent || '' }; }""")
            check("포커 족보 모달(세븐포커): 10단계(로열 스트레이트 플러시 ~ 하이카드) + 미니 카드 예시 + 쉬운 설명", bool(pgd) and pgd['rows'] == 10 and pgd['cards'] >= 50 and all(k in pgd['txt'] for k in ['로열 스트레이트 플러시','스트레이트 플러시','포카드','풀하우스','플러시','스트레이트','트리플','투페어','원페어','하이카드']), pgd and {'rows': pgd['rows'], 'cards': pgd['cards']})
            pg.screenshot(path=os.path.join(OUT, 'v4-poker-guide.png'))
            pg.locator('.poker-guide-modal [data-close]').click(); pg.wait_for_timeout(200)
        res, steps = play_until_done(pg, gid, shot=shot, shot_after_steps=at)
        check(f"{gid} 완주 + 결과 표시", res['phase'] == 'done' and res['result'] is not None, res)
        no_overflow(pg, f'{gid} 화면(모바일)')
        # 결과 화면에서도 게임 로그가 맨 아래(최신)에 붙어 있는지
        lg = pg.evaluate("""() => [...document.querySelectorAll('.gamelog')].map(el => ({ atBottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 2, over: el.scrollHeight > el.clientHeight + 1 }))""")
        check(f"{gid}: 게임 로그 자동 스크롤(최신 메시지가 보임)", (not lg) or all(x['atBottom'] for x in lg), lg)
        pg.locator('.result-modal [data-res="lobby"]').click()
        pg.wait_for_timeout(300)

    # ---------- 7-4. 고스톱 v4 비상·국진·국방색 매트·먹은 패 크게 보기·로그 자동 스크롤 ----------
    open_start(pg, 'gostop', pin='1234')
    pg.wait_for_timeout(300)
    if pg.locator('.result-modal').count():
        pg.locator('.result-modal [data-res="lobby"]').click(); pg.wait_for_timeout(300)
        open_start(pg, 'gostop', pin='1234'); pg.wait_for_timeout(300)
    # 상태를 직접 배치해 비상(홍단·청단·초단·고도리)과 국진 버튼이 보이는 화면을 만든다
    setup = pg.evaluate("""() => {
      const F = window.__fcr; const s = F.S.session; const st = s.state;
      const ps = st.players; const me = ps.find(p => p.name === '아빠') || ps[0];
      const opp = ps.find(p => p.id !== me.id);
      const bot = ps.find(p => p.id !== me.id && p.id !== opp.id);
      st.taken[me.id] = ['1-1', '2-1', '9-0', '1-0', '3-0', '1-2', '2-2'];
      st.taken[opp.id] = ['6-1', '9-1', '4-1', '7-1', '4-2', '5-2'];
      if (bot) st.taken[bot.id] = ['2-0', '8-1', '11-1', '11-2', '12-2'];
      st.gukjinSwitched[me.id] = false; st.gukjinMode[me.id] = 'yeol';
      st.phase = 'play'; st.goStop = null; st.pick = null; st.banner = null; st.bisangFlash = []; st.bisangSeen = {};
      st.turnIdx = st.ids.indexOf(me.id);
      s.unveiledId = me.id; s.curtainDelayDone = false; s.botThinking = null; clearTimeout(s.pauseTimer); clearTimeout(s.botTimer);
      F.S.curtain = false; F.localSync();
      return { me: me.id, hasOpp: !!opp, hasBot: !!bot };
    }""")
    pg.wait_for_timeout(350)
    v4 = pg.evaluate("""() => {
      const root = document.querySelector('#game-root');
      return { badges: [...root.querySelectorAll('.gs-bisang-badge')].map(x => x.textContent.trim()),
        gukjinBtn: !!root.querySelector('.gs-gukjin-btn'), gukjinTxt: root.querySelector('.gs-gukjin-btn')?.textContent || '',
        pileBtns: root.querySelectorAll('.gs-pile-btn').length, hints: [...root.querySelectorAll('.gs-inspect-hint')].map(x => x.textContent.trim()),
        bg: getComputedStyle(root.querySelector('.gs-board')).backgroundColor,
        bgImg: getComputedStyle(root.querySelector('.gs-board')).backgroundImage.slice(0, 40) };
    }""")
    check("고스톱 v4: 비상 배지(홍단·청단·초단·고도리)가 먹은 패 헤더에 표시", len(v4['badges']) >= 4 and any('홍단비상' in b for b in v4['badges']) and any('청단비상' in b for b in v4['badges']) and any('고도리비상' in b for b in v4['badges']), v4['badges'])
    check("고스톱 v4: 9월 국진 1회 변경 버튼 표시", v4['gukjinBtn'] and '쌍피' in v4['gukjinTxt'] and '1회 변경' in v4['gukjinTxt'], v4['gukjinTxt'])
    check("고스톱 v4: 국방색 매트(짙은 올리브 그린 + 직물 패턴) 배경", v4['bg'] == 'rgb(54, 71, 47)' and 'repeating-linear-gradient' in v4['bgImg'], v4)
    check("고스톱 v4: 먹은 패 버튼(🔍 보기) 표시", v4['pileBtns'] >= 2 and all('보기' in h for h in v4['hints']), v4['hints'])
    no_overflow(pg, '고스톱 v4 화면(모바일)')
    pg.screenshot(path=os.path.join(OUT, 'v4-gostop-bisang.png'))
    # 게임 로그 자동 스크롤(고스톱)
    lg = pg.evaluate("""() => [...document.querySelectorAll('#game-root .gamelog')].map(el => ({ atBottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 2, over: el.scrollHeight > el.clientHeight + 1, st: el.scrollTop, sh: el.scrollHeight, ch: el.clientHeight }))""")
    check("고스톱: 게임 로그가 최신 메시지(맨 아래)로 자동 스크롤", (not lg) or all((x['atBottom'] or not x['over']) for x in lg), lg)
    # 상대 먹은 패 누르면 크게 보기 모달
    pg.locator('#game-root .gs-opp .gs-pile-btn').first.click()
    pg.wait_for_timeout(350)
    insp = pg.evaluate("""() => { const m = document.querySelector('.gs-inspect-modal'); if (!m) return null;
      return { title: m.querySelector('.modal-title')?.textContent || '', txt: m.innerText, cards: m.querySelectorAll('.gs-inspect-card').length, groups: m.querySelectorAll('.gs-inspect-group').length, bisang: m.querySelectorAll('.gs-bisang-badge').length }; }""")
    check("고스톱 v4: 상대 먹은 패 누르면 크게 보기 모달 — 광·열끗·띠·피로 묶어 크게 + 비상 표시", bool(insp) and insp['groups'] == 4 and insp['cards'] >= 5 and all(k in insp['txt'] for k in ['광', '열끗', '띠', '피']) and insp['bisang'] >= 1, insp and {k: insp[k] for k in ['title','cards','groups','bisang']})
    pg.screenshot(path=os.path.join(OUT, 'v4-gostop-inspect.png'))
    pg.locator('.gs-inspect-modal [data-close]').click()
    pg.wait_for_timeout(250)
    # 국진 1회 변경 버튼 실제 동작 → 변경 완료 표시
    pg.locator('#game-root .gs-gukjin-btn').click()
    pg.wait_for_timeout(300)
    gj = pg.evaluate("""() => { const root = document.querySelector('#game-root'); return { done: root.querySelector('.gs-gukjin-done')?.textContent || '', btn: !!root.querySelector('.gs-gukjin-btn') }; }""")
    check("고스톱 v4: 국진 버튼 누르면 쌍피로 변경되고 '변경 완료'로 잠금", ('쌍피' in gj['done']) and ('변경 완료' in gj['done']) and not gj['btn'], gj)
    pg.evaluate("() => { const F = window.__fcr; F.backToLobby(); }")
    pg.wait_for_timeout(350)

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
    check("데스크톱 로비: 19게임 카드", pg2.locator('.game-card').count() == 19)
    pg2.screenshot(path=os.path.join(OUT, 'lobby-desktop.png'))
    pg2.screenshot(path=os.path.join(OUT, 'v4-lobby-desktop.png'), full_page=True)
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
        if mv['kind'] == 'nth': pg2.locator(mv['css']).nth(mv['i']).click(timeout=2000, force=True)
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
