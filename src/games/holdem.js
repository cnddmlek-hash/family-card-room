// 텍사스 홀덤 — 2~6인. 블라인드 · 프리플랍/플랍/턴/리버 베팅 · 7장 최고의 핸드 평가 · 사이드 팟 지원
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { deck52, getCard, cardName, pCard, cardBackSVG, SUITS, RANK_LABEL } from '../cards.js';
import { startRound, postBet, actBet, toCall, potOf, activeIds, canAct, nextActorFrom, buildPots } from '../betting.js';

// ---------- 7장 핸드 평가 (테스트용 export) ----------
const CAT_NAMES = ['하이카드', '원페어', '투페어', '트리플', '스트레이트', '플러시', '풀하우스', '포카드', '스트레이트 플러시'];

function findStraight(rankSet) {
  for (let hi = 14; hi >= 5; hi--) {
    let ok = true;
    for (let k = 0; k < 5; k++) if (!rankSet.has(hi - k)) { ok = false; break; }
    if (ok) return hi;
  }
  if (rankSet.has(14) && rankSet.has(2) && rankSet.has(3) && rankSet.has(4) && rankSet.has(5)) return 5; // A-2-3-4-5 휠
  return 0;
}

export function evaluate7(cards) {
  const ids = cards.map((c) => (typeof c === 'string' ? c : c.id));
  const cs = ids.map(getCard);
  const ranks = cs.map((c) => c.r);
  const counts = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;
  const bySuit = { S: [], H: [], D: [], C: [] };
  for (const c of cs) bySuit[c.s].push(c.r);
  let flushSuit = null;
  for (const s in bySuit) if (bySuit[s].length >= 5) flushSuit = s;

  // 스트레이트 플러시
  if (flushSuit) {
    const set = new Set(bySuit[flushSuit]);
    const hi = findStraight(set);
    if (hi) return mk(8, [hi], hi === 14 ? '로얄 스트레이트 플러시' : `스트레이트 플러시 (${RANK_LABEL[hi]} 하이)`);
  }
  const ranksByCount = Object.keys(counts).map(Number).sort((a, b) => counts[b] - counts[a] || b - a);
  // 포카드
  const quad = ranksByCount.find((r) => counts[r] === 4);
  if (quad) {
    const kicker = Math.max(...ranksByCount.filter((r) => r !== quad));
    return mk(7, [quad, kicker], `포카드 (${RANK_LABEL[quad]})`);
  }
  // 풀하우스
  const trips = ranksByCount.filter((r) => counts[r] >= 3).sort((a, b) => b - a);
  if (trips.length) {
    const t = trips[0];
    const pairs = ranksByCount.filter((r) => r !== t && counts[r] >= 2).sort((a, b) => b - a);
    if (pairs.length) return mk(6, [t, pairs[0]], `풀하우스 (${RANK_LABEL[t]} 위에 ${RANK_LABEL[pairs[0]]})`);
  }
  // 플러시
  if (flushSuit) {
    const top = bySuit[flushSuit].slice().sort((a, b) => b - a).slice(0, 5);
    return mk(5, top, `플러시 (${SUITS[flushSuit].sym} ${RANK_LABEL[top[0]]} 하이)`);
  }
  // 스트레이트
  const sHi = findStraight(new Set(ranks));
  if (sHi) return mk(4, [sHi], `스트레이트 (${RANK_LABEL[sHi]} 하이)`);
  // 트리플
  if (trips.length) {
    const t = trips[0];
    const ks = ranksByCount.filter((r) => r !== t).sort((a, b) => b - a).slice(0, 2);
    return mk(3, [t, ...ks], `트리플 (${RANK_LABEL[t]})`);
  }
  // 투페어
  const pairs = ranksByCount.filter((r) => counts[r] === 2).sort((a, b) => b - a);
  if (pairs.length >= 2) {
    const [p1, p2] = pairs;
    const k = Math.max(...ranksByCount.filter((r) => r !== p1 && r !== p2));
    return mk(2, [p1, p2, k], `투페어 (${RANK_LABEL[p1]}, ${RANK_LABEL[p2]})`);
  }
  // 원페어
  if (pairs.length === 1) {
    const p = pairs[0];
    const ks = ranksByCount.filter((r) => r !== p).sort((a, b) => b - a).slice(0, 3);
    return mk(1, [p, ...ks], `원페어 (${RANK_LABEL[p]})`);
  }
  const top = ranksByCount.slice(0, 5);
  return mk(0, top, `하이카드 (${RANK_LABEL[top[0]]})`);

  function mk(cat, kickers, name) { return { cat, kickers, name, catName: CAT_NAMES[cat], cards: ids }; }
}

export function compareEval(a, b) {
  if (a.cat !== b.cat) return a.cat - b.cat;
  for (let i = 0; i < Math.max(a.kickers.length, b.kickers.length); i++) {
    const x = a.kickers[i] || 0, y = b.kickers[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

const STREETS = ['preflop', 'flop', 'turn', 'river'];
const STREET_LABEL = { preflop: '프리플랍', flop: '플랍', turn: '턴', river: '리버' };

function nextStreet(st) {
  const idx = STREETS.indexOf(st.street);
  if (idx >= STREETS.length - 1) return null;
  return STREETS[idx + 1];
}

function firstActiveFrom(st, startIdx) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const j = (startIdx + k) % n;
    const id = st.ids[j];
    if (!st.folded[id] && (st.stack[id] || 0) > 0) return j;
  }
  return -1;
}

function startStreet(st, street) {
  st.street = street;
  if (street === 'flop') st.board.push(...[st.deck.pop(), st.deck.pop(), st.deck.pop()]);
  else if (street === 'turn' || street === 'river') st.board.push(st.deck.pop());
  const actor = firstActiveFrom(st, st.btnIdx);
  startRound(st, { actorIdx: actor < 0 ? 0 : actor, cur: 0, minRaise: st.bb });
  if (actor < 0) { runOutAndShowdown(st); return; }
  st.log.push({ t: `— ${STREET_LABEL[street]} — 바닥 카드: ${st.board.map(cardName).join(' ')}`, k: 'info' });
  const bettors = activeIds(st).filter((id) => (st.stack[id] || 0) > 0);
  if (bettors.length < 2) runOutAndShowdown(st);
}

function runOutAndShowdown(st) {
  while (st.board.length < 5) {
    st.board.push(st.deck.pop());
    if (st.board.length === 3) st.street = 'flop';
    else if (st.board.length === 4) st.street = 'turn';
    else if (st.board.length === 5) st.street = 'river';
  }
  showdown(st);
}

function awardFold(st) {
  const w = activeIds(st)[0];
  const pot = potOf(st);
  if (w) st.stack[w] = (st.stack[w] || 0) + pot;
  st.showdown = {
    foldWin: true, winners: w ? [w] : [], board: st.board.slice(),
    rows: st.ids.map((id) => ({ pid: id, cards: st.cards[id].slice(), eval: null, name: st.folded[id] ? '폴드' : '승리', folded: !!st.folded[id], win: id === w })),
    pots: [{ amount: pot, winners: w ? [w] : [] }],
  };
  return settle(st, w ? [w] : []);
}

function showdown(st) {
  const cont = activeIds(st);
  const pots = buildPots(st.ids, st.contrib, st.folded);
  const evals = {};
  for (const id of st.ids) {
    if (!st.folded[id] && st.cards[id]) evals[id] = evaluate7([...st.cards[id], ...st.board]);
  }
  const potResults = [];
  const winnerSet = new Set();
  for (const pot of pots) {
    const elig = pot.eligible.filter((id) => cont.includes(id));
    if (!elig.length) continue;
    let best = null, ws = [];
    for (const id of elig) {
      const ev = evals[id];
      if (!best || compareEval(ev, best) > 0) { best = ev; ws = [id]; }
      else if (compareEval(ev, best) === 0) ws.push(id);
    }
    const share = Math.floor(pot.amount / ws.length);
    let rem = pot.amount - share * ws.length;
    for (const w of ws) { const add = share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; st.stack[w] = (st.stack[w] || 0) + add; winnerSet.add(w); }
    potResults.push({ amount: pot.amount, winners: ws });
  }
  const winners = [...winnerSet];
  st.showdown = {
    foldWin: false, winners, board: st.board.slice(), pots: potResults,
    rows: st.ids.map((id) => ({ pid: id, cards: st.cards[id].slice(), eval: evals[id] || null, name: st.folded[id] ? '폴드' : (evals[id] ? evals[id].name : '—'), folded: !!st.folded[id], win: winners.includes(id) })),
  };
  st.log.push({ t: `🃏 쇼다운! 바닥: ${st.board.map(cardName).join(' ')}`, k: 'info' });
  return settle(st, winners);
}

function settle(st, winners) {
  st.phase = 'done';
  const deltas = {};
  for (const id of st.ids) deltas[id] = (st.stack[id] || 0) - (st.startBalances[id] || 0);
  const ranking = st.ids.slice().sort((a, b) => deltas[b] - deltas[a]);
  st.result = {
    emoji: '♠️', title: st.showdown?.foldWin ? '모두 폴드! ' : '쇼다운!', winners, ranking, deltas,
    lines: ranking.map((id, i) => {
      const r = st.showdown?.rows.find((x) => x.pid === id);
      return `${i + 1}위 · ${st.names[id]} — ${r && !r.folded && r.name ? r.name : (r ? r.name : '')} (${deltas[id] > 0 ? '+' : ''}${deltas[id].toLocaleString()}코인)`;
    }),
  };
  st.log.push({ t: `🏆 ${winners.map((id) => st.names[id]).join(', ')} 님이 팟을 가져갔어요!`, k: 'bonus' });
  return { ok: true };
}

function afterBet(st) {
  if (activeIds(st).length <= 1) return awardFold(st);
  if (!st.bet.over) return { ok: true };
  const ns = nextStreet(st);
  if (!ns) return showdown(st);
  startStreet(st, ns);
  return { ok: true };
}

function raiseBy(st, size) {
  const pot = potOf(st);
  if (size === 'pot') return Math.max(st.bet.minRaise, pot);
  return Math.max(st.bet.minRaise, Math.ceil(pot / 2));
}

export default {
  id: 'holdem',
  name: '텍사스 홀덤',
  emoji: '♠️',
  tagline: '7장 중 최고의 5장으로 승부!',
  desc: '손에 2장, 바닥에 5장을 합쳐 가장 좋은 5장 조합을 만들어요. 블라인드·레이즈·올인·사이드 팟까지!',
  minPlayers: 2, maxPlayers: 6, solo: false, betting: true,
  options: [{
    key: 'unit', label: '블라인드 단위', def: 100,
    choices: [{ v: 100, label: '100 / 200' }, { v: 500, label: '500 / 1,000' }, { v: 1000, label: '1,000 / 2,000' }],
  }],
  rules: [
    '딜러 버튼 왼쪽 두 사람이 스몰·빅 블라인드를 냅니다.',
    '내 카드 2장 + 바닥 카드 5장(플랍3·턴1·리버1) 중 최고의 5장으로 승부해요.',
    '체크 / 콜 / 레이즈(하프팟) / 올인 / 폴드. 라운드마다 베팅이 끝나면 다음 카드가 열려요.',
    '족보: 로얄 스트레이트 플러시 > 스트레이트 플러시 > 포카드 > 풀하우스 > 플러시 > 스트레이트 > 트리플 > 투페어 > 원페어 > 하이카드',
    '올인이 달라도 사이드 팟까지 정확히 나눠요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const balances = opts.balances || {};
    const unit = Number(opts.unit) || 100;
    const n = ids.length;
    const round = opts.round || 0;
    const st = {
      phase: 'bet', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit, sb: unit, bb: unit * 2,
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      stack: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      folded: {}, contrib: {}, rbet: {}, bet: null, cards: {}, board: [], deck: [],
      btnIdx: round % n, street: 'preflop', showdown: null, log: [], result: null, round,
    };
    st.deck = shuffle(deck52());
    st.cards = {};
    for (const id of ids) { st.cards[id] = [st.deck.pop(), st.deck.pop()]; st.folded[id] = false; st.contrib[id] = 0; }
    const sbIdx = (st.btnIdx + 1) % n, bbIdx = (st.btnIdx + 2) % n;
    const firstActor = (bbIdx + 1) % n;
    startRound(st, { actorIdx: firstActor, cur: 0, minRaise: st.bb });
    const sbAmt = postBet(st, ids[sbIdx], st.sb);
    const bbAmt = postBet(st, ids[bbIdx], st.bb);
    st.log.push({ t: `♠️ 홀덤 시작! ${st.names[ids[st.btnIdx]]} 님이 버튼 · 블라인드 ${st.sb.toLocaleString()}/${st.bb.toLocaleString()}`, k: 'info' });
    st.log.push({ t: `스몰 ${st.names[ids[sbIdx]]} ${sbAmt.toLocaleString()} · 빅 ${st.names[ids[bbIdx]]} ${bbAmt.toLocaleString()}`, k: 'info' });
    for (const id of ids) if ((st.stack[id] || 0) <= 0 && !st.folded[id]) { st.folded[id] = true; st.log.push({ t: `${st.names[id]} 님은 코인이 없어 이번 핸드를 건너뜁니다.`, k: 'bad' }); }
    if (activeIds(st).length <= 1) return awardFold(st);
    // 첫 행동자: 블라인드 다음 사람 중 행동 가능한 사람
    if (!canAct(st, ids[st.bet.actorIdx])) {
      const nx = nextActorFrom(st, st.bet.actorIdx);
      if (nx >= 0) st.bet.actorIdx = nx; else return afterBet(st);
    }
    st.log.push({ t: `${st.names[st.ids[st.bet.actorIdx]]} 님부터 베팅!`, k: 'info' });
    return st;
  },

  actorId(st) { return (st.phase === 'bet' && st.bet) ? st.ids[st.bet.actorIdx] : null; },

  action(st, pid, a) {
    if (st.phase !== 'bet') return { ok: false, error: '지금 베팅할 수 없어요.' };
    if (this.actorId(st) !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const nm = st.names[pid];
    const need = toCall(st, pid);
    let res;
    const t = a.type;
    if (t === 'check') res = actBet(st, pid, { type: 'check' });
    else if (t === 'call') res = actBet(st, pid, need > 0 ? { type: 'call' } : { type: 'check' });
    else if (t === 'raise' || t === 'bet') res = actBet(st, pid, { type: 'raise', amount: raiseBy(st, a.size || 'half') });
    else if (t === 'allin') res = actBet(st, pid, { type: 'allin' });
    else if (t === 'fold') res = actBet(st, pid, { type: 'fold' });
    else return { ok: false, error: '알 수 없는 행동이에요.' };
    if (res.error) return { ok: false, error: res.error };
    if (t === 'fold') st.log.push({ t: `${nm} 님 폴드`, k: 'bad' });
    else if (t === 'allin') st.log.push({ t: `🔥 ${nm} 님 올인 ${res.paid.toLocaleString()}코인!`, k: 'bonus' });
    else if (t === 'raise' || t === 'bet') st.log.push({ t: `${nm} 님이 ${res.paid.toLocaleString()}코인 레이즈 (이번 베팅 ${res.cur.toLocaleString()})`, k: 'good' });
    else if (res.paid > 0) st.log.push({ t: `${nm} 님 콜 ${res.paid.toLocaleString()}코인`, k: 'info' });
    else st.log.push({ t: `${nm} 님 체크`, k: 'info' });
    return afterBet(st);
  },

  bot(st) {
    if (st.phase !== 'bet' || !st.bet) return null;
    const pid = st.ids[st.bet.actorIdx];
    const hole = st.cards[pid];
    const need = toCall(st, pid);
    const stack = st.stack[pid] || 0;
    const pot = potOf(st);
    const r = Math.random();
    let tier = 1; // 0 약함, 1 보통, 2 강함
    if (st.street === 'preflop') {
      const [a, b] = hole.map(getCard).sort((x, y) => y.r - x.r);
      let sc = 0;
      if (a.r === b.r) sc += a.r >= 10 ? 4 : 2;
      if (a.r >= 13) sc += 2; if (b.r >= 11) sc += 1; if (a.r >= 11 && b.r >= 10) sc += 1;
      if (a.s === b.s) sc += 1;
      tier = sc >= 4 ? 2 : sc >= 2 ? 1 : 0;
    } else {
      const ev = evaluate7([...hole, ...[...st.board]]);
      // 보드만으로 완성되는지 대략 구분: cat>=3 이거나 페어지만
      tier = ev.cat >= 3 ? 2 : ev.cat >= 1 ? 1 : 0;
      if (ev.cat === 1 && ev.kickers[0] < 10 && st.board.length >= 3) tier = 0;
    }
    if (need === 0) {
      if (tier === 2) return r < 0.6 ? { type: 'raise' } : { type: 'check' };
      if (tier === 1) return r < 0.2 ? { type: 'raise' } : { type: 'check' };
      return { type: 'check' };
    }
    if (stack <= need) return tier === 2 ? { type: 'allin' } : tier === 1 ? (r < 0.5 ? { type: 'allin' } : { type: 'fold' }) : (r < 0.15 ? { type: 'allin' } : { type: 'fold' });
    if (tier === 2) {
      if (pot > 0 && r < 0.35 && stack > need + st.bb * 2) return { type: 'raise' };
      return { type: 'call' };
    }
    if (tier === 1) return need <= Math.max(st.bb * 2, Math.ceil(pot * 0.4)) ? (r < 0.15 ? { type: 'raise' } : { type: 'call' }) : (r < 0.35 ? { type: 'call' } : { type: 'fold' });
    return need <= st.bb ? (r < 0.35 ? { type: 'call' } : { type: 'fold' }) : { type: 'fold' };
  },

  view(st, viewerId) {
    const phase = st.phase;
    const done = phase === 'done';
    const actorId = this.actorId(st);
    const need = st.phase === 'bet' && st.bet && viewerId ? toCall(st, viewerId) : 0;
    const revealAll = done;
    const handsView = {};
    for (const id of st.ids) {
      if (id === viewerId || revealAll) handsView[id] = st.cards[id].slice();
      else if (st.showdown && !st.showdown.foldWin) handsView[id] = st.cards[id].slice(); // 쇼다운 공개
    }
    const myCards = viewerId ? st.cards[viewerId] : null;
    const myEval = viewerId && myCards && st.board.length >= 3 ? evaluate7([...myCards, ...st.board]) : null;
    return {
      phase, players: st.players, me: viewerId, actorId, street: st.street, done,
      stack: st.stack, contrib: st.contrib, folded: st.folded, pot: potOf(st),
      bet: st.bet ? { cur: st.bet.cur, minRaise: st.bet.minRaise } : { cur: 0, minRaise: st.bb },
      toCall: need, sb: st.sb, bb: st.bb, btnIdx: st.btnIdx,
      board: st.board.slice(), myCards, myEval, hands: handsView,
      handCounts: Object.fromEntries(st.ids.map((id) => [id, st.cards[id] ? st.cards[id].length : 0])),
      showdown: st.showdown, deckCount: st.deck.length,
      log: st.log.slice(-22), result: st.result,
      halfRaise: st.bet ? raiseBy(st, 'half') : st.bb,
      canCheck: need === 0,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const myTurn = view.actorId === me && view.phase === 'bet';
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const chips = view.players.map((p, i) => {
      const on = p.id === view.actorId;
      const folded = view.folded[p.id];
      return `<div class="pchip ${on ? 'on' : ''} ${folded ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">🪙 ${(view.stack[p.id] || 0).toLocaleString()}</span>
        ${i === view.btnIdx ? '<span class="mini-tag">D</span>' : ''}
        ${folded ? '<span class="mini-tag warn">폴드</span>' : (view.contrib[p.id] ? `<span class="mini-tag">${view.contrib[p.id].toLocaleString()}</span>` : '')}
      </div>`;
    }).join('');

    const boardCards = Array.from({ length: 5 }, (_, i) => view.board[i]
      ? pCard(view.board[i], { cls: 'md' })
      : `<span class="pcard md slot">${cardBackSVG()}</span>`).join('');

    // 상대 홀 카드 (뒷면 또는 공개)
    const oppHands = view.players.filter((p) => p.id !== me && !view.folded[p.id]).map((p) => {
      const shown = view.hands[p.id];
      return `<div class="hm-opp"><span class="hm-opp-name">${esc(p.emoji)} ${esc(p.name)}</span>
        <span class="hm-opp-cards">${shown ? shown.map((c) => pCard(c, { cls: 'xs' })).join('') : (view.handCounts[p.id] ? Array.from({ length: view.handCounts[p.id] }, () => `<span class="pcard xs">${cardBackSVG()}</span>`).join('') : '')}</span></div>`;
    }).join('');

    const myCards = (view.myCards || []).map((c) => pCard(c, { cls: 'md' })).join('');
    const sd = view.phase === 'done' && view.showdown;
    const showdownBox = sd ? `<div class="showdown"><div class="showdown-title">${sd.foldWin ? '🏆 모두 폴드!' : '♠️ 쇼다운'}</div>
      <div class="sd-grid">${sd.rows.map((r) => `<div class="sd-row ${r.win ? 'win' : ''} ${r.folded ? 'fold' : ''}">
        <div class="sd-who">${esc(nameOf(r.pid))}${r.win ? ' 🏆' : ''}</div>
        <div class="sd-cards">${r.cards.map((c) => pCard(c, { cls: 'xs' })).join('')}</div>
        <div class="sd-label">${esc(r.name)}</div>
      </div>`).join('')}</div></div>` : '';

    let bar = '';
    if (view.phase === 'done') bar = '<div class="turn-line">🎉 핸드 끝!</div>';
    else if (myTurn) {
      const need = view.toCall;
      const stack = view.stack[me] || 0;
      const canRaise = stack > need;
      bar = `<div class="action-note">💰 내 코인 ${stack.toLocaleString()} · 팟 ${view.pot.toLocaleString()} · ${need > 0 ? `콜 ${need.toLocaleString()}코인` : '체크 가능!'} ${view.myEval ? `· 내 조합: <b>${esc(view.myEval.name)}</b>` : ''}</div>
        <div class="btn-row">
          ${need === 0
            ? `<button class="btn btn-ghost" data-act='${esc(JSON.stringify({ type: 'check' }))}'>체크</button>`
            : `<button class="btn btn-ghost" data-act='${esc(JSON.stringify({ type: 'fold' }))}'>폴드</button>
               <button class="btn btn-primary" data-act='${esc(JSON.stringify({ type: 'call' }))}'>콜 ${Math.min(need, stack).toLocaleString()}</button>`}
          <button class="btn btn-sage" ${canRaise ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'raise', size: 'half' }))}'>레이즈 +${view.halfRaise.toLocaleString()}</button>
          <button class="btn btn-peach" data-act='${esc(JSON.stringify({ type: 'allin' }))}'>올인 ${stack.toLocaleString()}</button>
          ${need === 0 ? '' : `<button class="btn btn-ghost" data-act='${esc(JSON.stringify({ type: 'fold' }))}'>폴드</button>`}
        </div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 베팅 차례…</div>`;
    }

    root.innerHTML = `
      <div class="game-board hm-board felt">
        <div class="pchips">${chips}</div>
        <div class="pot-box"><div class="pot-label">팟</div><div class="pot-amt">🪙 ${view.pot.toLocaleString()}</div><div class="pot-sub">${STREET_LABEL[view.street] || ''} · 이번 베팅 ${view.bet.cur.toLocaleString()}</div></div>
        <div class="hm-board-cards">${boardCards}</div>
        ${oppHands ? `<div class="hm-opps">${oppHands}</div>` : ''}
        <div class="myhand-wrap">
          <div class="hand-label">내 홀 카드 ${view.myEval ? `<span class="eval-pill">${esc(view.myEval.name)}</span>` : ''}</div>
          <div class="hand-row">${myCards || '<div class="empty-note">카드 없음</div>'}</div>
        </div>
        ${showdownBox}
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
