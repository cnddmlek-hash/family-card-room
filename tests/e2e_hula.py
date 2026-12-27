# -*- coding: utf-8 -*-
"""훌라(fcr-v5): 덱 0장일 때 버린 패 재활용 + 봇 ♠J 되받기·되버리기 루프 방지 검증."""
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
    print(('✅' if cond else '❌'), f"[{time.time()-T0:.0f}s]", name, '' if cond else ('— ' + str(detail)), flush=True)

JS = r"""
async () => {
  const hula = (await import('./src/games/hula.js')).default;
  const { recycleDiscard } = await import('./src/games/hula.js');
  const P = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }, { id: 'd', name: '라' }];
  const out = {};

  // 1) 덱 0장 + 버린 패 여러 장: 덱에서 뽑기 → 맨 위(♠J)는 남기고 나머지를 섞어 새 덱으로
  {
    const st = hula.create(P, { unit: 10 });
    st.phase = 'draw'; st.turnIdx = 0;
    st.deck = []; st.discard = ['2H', '3H', '4H', 'JS'];
    const r = hula.action(st, st.ids[0], { type: 'draw', from: 'deck' });
    out.draw = {
      ok: !!(r && r.ok), drawn: st.drawn, deckLen: st.deck.length,
      discard: st.discard.slice(), recycled: (st.recycleCount || 0) === 1,
      logHasRecycle: st.log.some(l => l.t.includes('♻️')),
      drawnInRest: ['2H', '3H', '4H'].includes(st.drawn),
    };
  }

  // 2) 뽑기 차례에 덱 0장이면 차례 시작/행동 시점에 재활용 (뽑기 버튼이 0장으로 막히지 않음)
  {
    const st = hula.create(P, { unit: 10 });
    st.phase = 'action'; st.turnIdx = 0;
    st.deck = []; st.discard = ['5H', '6H', '7H'];
    const pid = st.ids[0];
    const card = st.hands[pid][0];
    const r = hula.action(st, pid, { type: 'discard', card });
    // 버린 뒤 nextTurn에서 재활용: top(방금 버린 card)만 남고 나머지 3장이 새 덱
    out.turnStart = {
      ok: !!(r && r.ok), phase: st.phase, deckLen: st.deck.length,
      discard: st.discard.slice(), keptDiscarded: st.discard[0] === card,
      discardLen1: st.discard.length === 1, recycled: (st.recycleCount || 0) === 1,
    };
  }

  // 3) 덱 0장 + 버린 패 맨 위 ♠J: 봇은 쓸 수 없는 ♠J를 집지 않고 새 덱에서 뽑는다
  {
    const st = hula.create(P, { unit: 10 });
    st.phase = 'draw'; st.turnIdx = 0;
    const pid = st.ids[0];
    st.hands[pid] = ['AH', '3D', '6C', '9H', '2S', '4C', '7D'];
    st.deck = []; st.discard = ['5H', '5S', '5D', '10H', '10S', '10C', '8H', '8S', '8D', '8C', 'JS'];
    const a = hula.bot(st);
    out.botDraw = { action: a, deckAfterRecycle: st.deck.length };
  }

  // 4) 버린 패에서 집어온 카드(♠J)를 그대로 다시 버리지 않는다
  {
    const st = hula.create(P, { unit: 10 });
    st.phase = 'action'; st.turnIdx = 0;
    const pid = st.ids[0];
    st.hands[pid] = ['AH', 'KS', 'JS'];
    st.drawn = 'JS'; st.drawnFrom = 'discard';
    const a = hula.bot(st);
    out.noReback = { action: a, notSame: !(a && a.type === 'discard' && a.card === 'JS') };
  }

  // 5) 봇 4인 전체 게임 20판 시뮬레이션: 뽑기 차례에 덱 0장+버린 패>1 상태가 한 번도 없고, 되받기 루프로 무승부 나지 않음
  let badState = 0, loopDraw = 0, draws = 0, done = 0, drawsFromDeck = 0, drawsFromDiscard = 0;
  for (let g = 0; g < 20; g++) {
    const st = hula.create(P, { unit: 10, round: g });
    let steps = 0;
    while (st.phase !== 'done' && steps < 4000) {
      steps++;
      if (st.phase === 'draw') {
        if (st.deck.length === 0 && st.discard.length > 1) badState++;
        const topBefore = st.discard[st.discard.length - 1];
        const actor = st.ids[st.turnIdx];
        const a = hula.bot(st);
        if (a && a.type === 'draw') {
          draws++;
          if (a.from === 'deck') drawsFromDeck++; else drawsFromDiscard++;
        }
        hula.action(st, actor, a);
      } else {
        const actor = st.ids[st.turnIdx];
        const a = hula.bot(st);
        const r = hula.action(st, actor, a);
        if (!r || r.ok === false) { loopDraw++; break; }
      }
    }
    if (st.phase === 'done') done++;
  }
  out.sim = { done, badState, stuck: loopDraw, draws, drawsFromDeck, drawsFromDiscard };
  return out;
}
"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.goto(BASE)
    pg.wait_for_timeout(400)
    out = pg.evaluate(JS)
    b.close()
srv.shutdown()

d = out['draw']
check("① 덱 0장에서 덱 뽑기 → ♠J 맨 위 유지 + 나머지 재섞어 새 덱", d['ok'] and d['discard'] == ['JS'] and d['deckLen'] == 2 and d['recycled'] and d['drawnInRest'] and d['logHasRecycle'], d)
t = out['turnStart']
check("② 버린 뒤 다음 차례 시작 때 덱 재활용(방금 버린 패만 버린 더미에)", t['ok'] and t['phase'] == 'draw' and t['deckLen'] == 3 and t['keptDiscarded'] and t['discardLen1'] and t['recycled'], t)
bd = out['botDraw']
check("③ 봇: 쓸 수 없는 ♠J 안 집고 새 덱에서 뽑음", bd['action'] and bd['action'].get('from') == 'deck' and bd['deckAfterRecycle'] == 10, bd)
nb = out['noReback']
check("④ 봇: 버린 패에서 집어온 ♠J를 그대로 되버리지 않음", nb['notSame'], nb)
s = out['sim']
check("⑤ 봇 4인 20판: 전부 정상 종료 · 덱 0장+버린 패>1 상태 0회 · 막힘 0회", s['done'] == 20 and s['badState'] == 0 and s['stuck'] == 0, s)

print('\n콘솔/네트워크 에러:', errors[:12] if errors else '없음 (0개)')
ok = sum(1 for r in results if r[1])
print(f"훌라 E2E 결과: {ok}/{len(results)} 통과")
if errors:
    sys.exit(1)
sys.exit(0 if ok == len(results) else 1)
