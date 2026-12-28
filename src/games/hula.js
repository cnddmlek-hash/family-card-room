// 훌라 (Hula) — 2~4인, 52장.
// 7장씩 나눠 갖고 덱/버린 패에서 1장 가져온 뒤, 같은 숫자 3~4장(세트) 또는 같은 무늬 연속 3장+(런)을 내고, 남은 카드에 붙이기(붙이기), 마지막에 1장 버리기.
// 손패 합 5점 이하이면 스톱(이기기), 손패가 비면(합 0) 훌라 ×2 배당!
import { shuffle, bindActs, esc, logHtml, fmt, fmtSigned } from '../core.js';
import { deck52, getCard, cardName, pCard, cardBackSVG, SUITS, RANK_LABEL } from '../cards.js';
import { sortHandForDisplay, sortButtonHtml } from '../cardsort.js';

export const HULA_STOP_MAX = 5;

export function hulaPoint(id) {
  const c = getCard(id);
  if (!c || !c.r) return 0;
  return c.r === 14 ? 1 : c.r; // A=1, 2~10 숫자, J=11, Q=12, K=13
}
export function handSum(ids) { return (ids || []).reduce((a, c) => a + hulaPoint(c), 0); }

// 같은 숫자 3~4장(세트) / 같은 무늬 연속 3장+(런, A는 K 뒤 14로만)
export function classifyMeld(cards) {
  const ids = cards || [];
  if (ids.length < 3) return null;
  const cs = ids.map(getCard);
  if (cs.some((c) => !c || !c.r)) return null;
  if (new Set(ids).size !== ids.length) return null;
  if (cs.every((c) => c.r === cs[0].r)) return ids.length <= 4 ? { type: 'set', rank: cs[0].r } : null;
  if (!cs.every((c) => c.s === cs[0].s)) return null;
  const rs = cs.map((c) => c.r).sort((a, b) => a - b);
  for (let i = 1; i < rs.length; i++) if (rs[i] !== rs[i - 1] + 1) return null;
  if (rs[rs.length - 1] > 14) return null;
  return { type: 'run', suit: cs[0].s, low: rs[0], high: rs[rs.length - 1] };
}

export function canAttachTo(meld, cardId) {
  const c = getCard(cardId);
  if (!c || !meld || !meld.cards || meld.cards.includes(cardId)) return false;
  if (meld.type === 'set') return meld.cards.length === 3 && getCard(meld.cards[0]).r === c.r;
  if (meld.type === 'run') {
    if (c.s !== meld.suit) return false;
    return c.r === meld.low - 1 || c.r === meld.high + 1;
  }
  return false;
}

export function meldLabel(m) {
  if (m.type === 'set') return `${RANK_LABEL[getCard(m.cards[0]).r]} 세트 ${m.cards.length}장`;
  const cs = m.cards.map(getCard).sort((a, b) => a.r - b.r);
  return `${SUITS[m.suit].sym} ${cs.map((c) => RANK_LABEL[c.r]).join('-')}`;
}

// 손패에서 가장 점수(합)가 큰 멜드 조합 찾기 — mustInclude 카드가 포함된 조합만 허용 가능
export function findMeldInHand(cards, mustInclude = null) {
  let best = null, bestVal = -1;
  const byRank = {};
  for (const c of cards) { const card = getCard(c); if (card && card.r) (byRank[card.r] = byRank[card.r] || []).push(c); }
  for (const r in byRank) {
    const arr = byRank[r];
    if (arr.length < 3) continue;
    const pick = arr.slice(0, 4);
    if (mustInclude && !pick.includes(mustInclude)) continue;
    const val = pick.reduce((a, c) => a + hulaPoint(c), 0);
    if (val > bestVal) { bestVal = val; best = pick; }
  }
  const bySuit = {};
  for (const c of cards) { const card = getCard(c); if (card && card.r) (bySuit[card.s] = bySuit[card.s] || []).push(c); }
  for (const s in bySuit) {
    const arr = bySuit[s].slice().sort((a, b) => getCard(a).r - getCard(b).r);
    let start = 0;
    for (let i = 1; i <= arr.length; i++) {
      const cont = i < arr.length && getCard(arr[i]).r === getCard(arr[i - 1]).r + 1;
      if (!cont) {
        const seg = arr.slice(start, i);
        if (seg.length >= 3 && (!mustInclude || seg.includes(mustInclude))) {
          const val = seg.reduce((a, c) => a + hulaPoint(c), 0);
          if (val > bestVal) { bestVal = val; best = seg; }
        }
        start = i;
      }
    }
  }
  return best;
}

function finish(st, winnerPid, hula) {
  const unit = st.unit;
  const mult = hula ? 2 : 1;
  const deltas = {};
  let gain = 0;
  const lines = [];
  const winnerSum = handSum(st.hands[winnerPid] || []);
  lines.push(hula ? `🃏 ${st.names[winnerPid]} 님 훌라!! (손패 0점 · 배당 ×2)` : `🛑 ${st.names[winnerPid]} 님 스톱! (남은 손패 합 ${winnerSum}점)`);
  for (const id of st.ids) {
    if (id === winnerPid) continue;
    const sum = handSum(st.hands[id] || []);
    const raw = sum * unit * mult;
    const cap = Math.max(0, st.startBalances[id] ?? 0);
    const paid = Math.min(raw, cap);
    deltas[id] = -paid;
    gain += paid;
    lines.push(`${st.names[id]}: 손패 합 ${sum}점 × ${unit.toLocaleString()}코인${hula ? ' × 2(훌라)' : ''} = ${raw.toLocaleString()}코인${paid < raw ? ` → 잔액 한도 ${paid.toLocaleString()}코인` : ''}`);
  }
  deltas[winnerPid] = gain;
  st.phase = 'done';
  const losers = st.ids.filter((id) => id !== winnerPid);
  st.result = {
    emoji: hula ? '🃏' : '🛑', customTitle: true, reason: hula ? '훌라' : '스톱',
    title: hula ? `${st.names[winnerPid]} 훌라!! 🎉` : `${st.names[winnerPid]} 스톱!`,
    winners: [winnerPid],
    ranking: [winnerPid, ...losers.slice().sort((a, b) => handSum(st.hands[a]) - handSum(st.hands[b]))],
    deltas, lines,
  };
  st.log.push({ t: `🏆 ${st.names[winnerPid]} 님 ${hula ? '훌라!! (×2)' : '스톱!'} → ${fmtSigned(gain)}코인`, k: 'bonus' });
  return { ok: true };
}

function noWinner(st, reason) {
  st.phase = 'done';
  const deltas = Object.fromEntries(st.ids.map((id) => [id, 0]));
  st.result = {
    emoji: '🌫️', title: `나가리! (${reason})`, reason, winners: [], ranking: st.ids.slice(), deltas,
    lines: ['점수 정산 없음', ...st.ids.map((id) => `${st.names[id]} — 손패 합 ${handSum(st.hands[id])}점`)],
  };
  st.log.push({ t: `🌫️ ${reason} — 점수 정산 없이 끝났어요.`, k: 'info' });
}

// 덱이 비었으면 버린 패 맨 위 1장만 남기고 나머지를 섞어 새 덱으로 올린다.
// (예전에는 덱이 0장이면 '덱에서 뽑기'가 막히고, 봇들이 버린 패만 계속 집어 다시 버리는 무한 루프가 났다)
export function recycleDiscard(st) {
  if (st.deck.length || st.discard.length <= 1) return false;
  const top = st.discard[st.discard.length - 1];
  const rest = st.discard.slice(0, -1);
  st.deck = shuffle(rest);
  st.discard = [top];
  st.recycleCount = (st.recycleCount || 0) + 1;
  st.log.push({ t: `♻️ 덱이 비어 버린 패 ${rest.length}장을 섞어 새 덱으로 만들었어요.`, k: 'info' });
  return true;
}

function nextTurn(st) {
  st.sel = {};
  st.drawn = null;
  st.drawnFrom = null;
  st.turnCount = (st.turnCount || 0) + 1;
  if (st.turnCount > 240) { noWinner(st, '오래 끌어 무승부'); return; }
  st.turnIdx = (st.turnIdx + 1) % st.ids.length;
  st.phase = 'draw';
  recycleDiscard(st); // 차례가 넘어갈 때 덱이 비어 있으면 바로 버린 패를 섞어 채워 둔다
}

function afterMeld(st, pid) {
  const hs = st.hands[pid];
  if (hs.length === 0 || handSum(hs) === 0) return finish(st, pid, true);
  return null;
}

function botWouldUse(st, pid, hand, top) {
  for (const m of st.melds) if (canAttachTo(m, top)) return true;
  const combo = findMeldInHand([...hand, top], top);
  return !!combo;
}

export default {
  id: 'hula',
  name: '훌라',
  emoji: '🃏',
  tagline: '멜드·붙이기 후 손패 5점 이하 스톱!',
  desc: '7장씩 나눠 갖고 덱이나 버린 패에서 1장 가져와 같은 숫자 3~4장(세트) 또는 같은 무늬 연속 3장+(런)을 내요. 남은 카드는 멜드에 붙이고 1장 버리며, 손패 합 5점 이하에서 스톱! 손이 비면 훌라 ×2!',
  minPlayers: 2, maxPlayers: 4, solo: false, betting: true, badge: 'NEW',
  options: [{
    key: 'unit', label: '점당', def: 10,
    choices: [{ v: 10, label: '10코인' }, { v: 50, label: '50코인' }, { v: 100, label: '100코인' }, { v: 500, label: '500코인' }],
  }],
  rules: [
    '각자 7장을 받고, 자기 차례에 덱에서 1장 뽑거나 버린 패 맨 위 1장을 가져와요.',
    '같은 숫자 3~4장(세트) 또는 같은 무늬 연속 3장+(런, Q-K-A 가능 · A-2-3 불가)을 테이블에 내려놓아요.',
    '손에 있는 카드를 테이블 멜드에 붙일 수 있어요: 세트(3장)에 같은 숫자 1장 / 런의 양 끝에 이어지는 같은 무늬 1장.',
    '멜드·붙이기 후 1장 버려서 차례를 넘겨요. (손이 비면 그 자리에서 훌라!)',
    '내 차례에 손패 합이 5점 이하이면 버리지 않고 🛑 스톱! (A=1, 2~10 숫자, J=11, Q=12, K=13)',
    '정산: 진 사람은 각자 남은 손패 합 × 점당 코인을 승자에게! 훌라는 ×2 배당!',
    '연속으로 한 판 더 하면 전 판 승자가 선으로 먼저 시작해요!',
  ],

  create(players, opts = {}) {
    const allIds = players.map((p) => p.id);
    const n = allIds.length;
    const round = opts.round || 0;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const shift = hasStart ? opts.startSeat : (round % n);
    const ids = allIds.map((_, k) => allIds[(shift + k) % n]);
    const unit = Math.max(1, Math.round(Number(opts.unit) || 10));
    const deck = shuffle(deck52());
    const hands = {}; ids.forEach((id) => { hands[id] = []; });
    for (let k = 0; k < 7; k++) for (const id of ids) hands[id].push(deck.pop());
    const discard = [deck.pop()];
    const balances = opts.balances || {};
    const st = {
      phase: 'draw', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit, startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      hands, deck, discard, melds: [], meldSeq: 0,
      turnIdx: 0, turnCount: 0, drawn: null, sel: {}, log: [], result: null, round,
      starterId: ids[0], starterFromWinner: hasStart,
    };
    st.log.push({ t: `🃏 훌라 시작! 각자 7장 · 점당 ${fmt(unit)}코인 · 선: ${st.names[ids[0]]}${hasStart ? ' (전 판 승자)' : ''}`, k: 'info' });
    return st;
  },

  actorId(st) { return st.phase === 'done' ? null : st.ids[st.turnIdx]; },

  action(st, pid, a) {
    if (st.phase === 'done') return { ok: false };
    if (this.actorId(st) !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const hand = st.hands[pid];
    const nm = st.names[pid];
    if (st.phase === 'draw') {
      if (a.type !== 'draw') return { ok: false, error: '먼저 덱이나 버린 패에서 한 장 가져와요.' };
      recycleDiscard(st); // 덱이 0장인 상태로 뽑기 차례가 와도 버린 패를 새 덱으로 올려 뽑을 수 있게
      if (a.from === 'discard') {
        if (!st.discard.length) return { ok: false, error: '버린 패가 없어요.' };
        const c = st.discard.pop();
        hand.push(c); st.drawn = c; st.drawnFrom = 'discard'; st.sel[pid] = []; st.phase = 'action';
        st.log.push({ t: `${nm} 님이 버린 패 ${cardName(c)}를 가져왔어요.`, k: 'info' });
        return { ok: true };
      }
      if (!st.deck.length) return { ok: false, error: '덱에 카드가 없어요. 버린 패를 가져와 주세요.' };
      const c = st.deck.pop();
      hand.push(c); st.drawn = c; st.drawnFrom = 'deck'; st.sel[pid] = []; st.phase = 'action';
      st.log.push({ t: `${nm} 님이 덱에서 1장 뽑았어요.`, k: 'info' });
      recycleDiscard(st); // 방금 마지막 장을 뽑아 덱이 비었으면 곧바로 버린 패를 섞어 채운다
      return { ok: true };
    }
    if (a.type === 'select') {
      if (!hand.includes(a.card)) return { ok: false, error: '손에 없는 카드예요.' };
      const cur = st.sel[pid] || (st.sel[pid] = []);
      st.sel[pid] = cur.includes(a.card) ? cur.filter((c) => c !== a.card) : [...cur, a.card];
      return { ok: true };
    }
    if (a.type === 'meld') {
      const cards = (a.cards || st.sel[pid] || []).slice();
      if (!cards.length || !cards.every((c) => hand.includes(c))) return { ok: false, error: '손에 있는 카드만 낼 수 있어요.' };
      const cls = classifyMeld(cards);
      if (!cls) return { ok: false, error: '같은 숫자 3~4장 또는 같은 무늬 연속 3장 이상만 낼 수 있어요.' };
      const set = new Set(cards);
      st.hands[pid] = hand.filter((c) => !set.has(c));
      const m = { id: ++st.meldSeq, owner: pid, cards: cards.slice().sort((x, y) => getCard(x).r - getCard(y).r), ...cls };
      st.melds.push(m);
      st.sel[pid] = [];
      st.log.push({ t: `${nm} 님이 ${meldLabel(m)} 냈어요!`, k: 'good' });
      return afterMeld(st, pid) || { ok: true };
    }
    if (a.type === 'attach') {
      const card = a.card || (st.sel[pid] || [])[0];
      const m = st.melds.find((x) => x.id === a.meldId);
      if (!card || !hand.includes(card)) return { ok: false, error: '붙일 카드를 손에서 하나 골라 주세요.' };
      if (!m) return { ok: false, error: '붙일 멜드를 골라 주세요.' };
      if (!canAttachTo(m, card)) return { ok: false, error: '그 멜드에는 이 카드를 붙일 수 없어요.' };
      st.hands[pid] = hand.filter((c) => c !== card);
      m.cards.push(card);
      m.cards.sort((x, y) => getCard(x).r - getCard(y).r);
      if (m.type === 'run') { const rs = m.cards.map((c) => getCard(c).r).sort((x, y) => x - y); m.low = rs[0]; m.high = rs[rs.length - 1]; }
      st.sel[pid] = [];
      st.log.push({ t: `${nm} 님이 ${meldLabel(m)}에 ${cardName(card)} 붙이기!`, k: 'good' });
      return afterMeld(st, pid) || { ok: true };
    }
    if (a.type === 'discard') {
      const card = a.card || (st.sel[pid] || [])[0];
      if (!card || !hand.includes(card)) return { ok: false, error: '버릴 카드를 손에서 하나 골라 주세요.' };
      st.hands[pid] = hand.filter((c) => c !== card);
      st.discard.push(card);
      st.sel[pid] = [];
      st.drawn = null;
      st.drawnFrom = null;
      st.log.push({ t: `${nm} 님이 ${cardName(card)} 버렸어요.`, k: 'info' });
      if (st.hands[pid].length === 0) return finish(st, pid, true);
      nextTurn(st);
      return { ok: true };
    }
    if (a.type === 'stop') {
      const sum = handSum(hand);
      if (sum > HULA_STOP_MAX) return { ok: false, error: `손패 합이 ${sum}점이라 아직 스톱할 수 없어요 (${HULA_STOP_MAX}점 이하일 때 가능).` };
      return finish(st, pid, sum === 0);
    }
    return { ok: false, error: '알 수 없는 행동이에요.' };
  },

  bot(st) {
    if (st.phase === 'done') return null;
    const pid = st.ids[st.turnIdx];
    const hand = st.hands[pid];
    if (st.phase === 'draw') {
      recycleDiscard(st);
      const top = st.discard[st.discard.length - 1];
      if (top && botWouldUse(st, pid, hand, top)) return { type: 'draw', from: 'discard' };
      if (st.deck.length) return { type: 'draw', from: 'deck' };
      return top ? { type: 'draw', from: 'discard' } : null;
    }
    if (st.phase !== 'action') return null;
    const sum = handSum(hand);
    if (sum <= HULA_STOP_MAX) return { type: 'stop' };
    const combo = findMeldInHand(hand);
    if (combo) return { type: 'meld', cards: combo };
    for (const m of st.melds) {
      const c = hand.find((x) => canAttachTo(m, x));
      if (c) return { type: 'attach', meldId: m.id, card: c };
    }
    // 방금 버린 패에서 집어온 카드를 그대로 다시 버리지 않는다 (♠J 무한 되받기·되버리기 루프 방지)
    const fromDiscard = st.drawnFrom === 'discard' ? st.drawn : null;
    const pool = hand.length > 1 && fromDiscard ? hand.filter((c) => c !== fromDiscard) : hand;
    let best = pool[0], bestV = -1;
    for (const c of pool) {
      const v = hulaPoint(c) + Math.random() * 0.5;
      if (v > bestV) { bestV = v; best = c; }
    }
    return { type: 'discard', card: best };
  },

  view(st, viewerId) {
    const me = viewerId && st.ids.includes(viewerId) ? viewerId : null;
    const myTurn = me && st.phase !== 'done' && this.actorId(st) === me;
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId: this.actorId(st),
      turnId: st.ids[st.turnIdx], unit: st.unit,
      myHand: me ? st.hands[me].slice() : [],
      mySel: me ? (st.sel[me] || []).slice() : [],
      handCounts: Object.fromEntries(st.ids.map((id) => [id, st.hands[id].length])),
      deckCount: st.deck.length, discardCount: st.discard.length,
      discardTop: st.discard.length ? st.discard[st.discard.length - 1] : null,
      melds: st.melds.map((m) => ({ id: m.id, owner: m.owner, type: m.type, suit: m.suit, low: m.low, high: m.high, cards: m.cards.slice(), label: meldLabel(m) })),
      mySum: me ? handSum(st.hands[me]) : null,
      canStop: !!(myTurn && st.phase === 'action' && handSum(st.hands[me]) <= HULA_STOP_MAX),
      starterId: st.starterId, starterFromWinner: !!st.starterFromWinner,
      log: st.log.slice(-24), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const myTurn = view.actorId === me && view.phase !== 'done';
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const chips = view.players.map((p) => `<div class="pchip ${p.id === view.actorId ? 'on' : ''} ${p.id === me ? 'me' : ''}">
      <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
      <span class="ppts">${view.handCounts[p.id]}장</span>${p.id === view.starterId ? '<span class="mini-tag me">선</span>' : ''}
    </div>`).join('');

    const top = view.discardTop;
    const meldsHtml = view.melds.length
      ? view.melds.map((m) => `<div class="hu-meld"><div class="hu-meld-head">${esc(nameOf(m.owner))} · ${esc(m.label)}</div>
          <div class="hu-meld-cards">${m.cards.map((c) => pCard(c, { cls: 'xs' })).join('')}</div></div>`).join('')
      : '<div class="gs-taken-empty">아직 테이블에 낸 멜드가 없어요</div>';

    let bar = '';
    if (view.phase === 'done') {
      bar = '<div class="turn-line">🎉 판이 끝났어요! 결과를 확인하세요.</div>';
    } else if (!myTurn) {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    } else if (view.phase === 'draw') {
      bar = `<div class="action-note">👉 ${top ? `버린 패 <b>${esc(cardName(top))}</b> 가져오기 또는 ` : ''}덱에서 1장 뽑기</div>
        <div class="btn-row">
          ${top ? `<button class="btn btn-sage" data-act='${esc(JSON.stringify({ type: 'draw', from: 'discard' }))}'>♻️ 버린 패 가져오기 (${esc(cardName(top))})</button>` : ''}
          <button class="btn btn-primary" data-act='${esc(JSON.stringify({ type: 'draw', from: 'deck' }))}' ${view.deckCount ? '' : 'disabled'}>🂠 덱에서 뽑기 (${view.deckCount}장)</button>
        </div>`;
    } else {
      const sel = view.mySel;
      const meldOk = sel.length >= 3 && !!classifyMeld(sel);
      const attachables = sel.length === 1 ? view.melds.filter((m) => canAttachTo(m, sel[0])) : [];
      bar = `<div class="action-note">손패 합 <b>${view.mySum}점</b> · ${sel.length ? `${sel.length}장 선택` : '카드를 눌러 고르세요'} ${view.canStop ? '· 🛑 스톱 가능!' : `(스톱은 ${HULA_STOP_MAX}점 이하)`}</div>
        <div class="btn-row">
          ${view.canStop ? `<button class="btn btn-primary" data-act='${esc(JSON.stringify({ type: 'stop' }))}'>🛑 스톱!</button>` : ''}
          <button class="btn btn-sage" ${meldOk ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'meld' }))}'>🃏 멜드 내기 (3장+)</button>
          ${attachables.map((m) => `<button class="btn btn-peach" data-act='${esc(JSON.stringify({ type: 'attach', meldId: m.id }))}'>📎 붙이기 → ${esc(m.label)}</button>`).join('')}
          <button class="btn btn-ghost" ${sel.length === 1 ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'discard' }))}'>🗑️ 버리기</button>
        </div>`;
    }

    // fcr-v9: ⇄ 정리 — 내 화면에만 적용되는 표시용 정렬 (선택 view.mySel은 원본 카드 id 기준 그대로)
    const hand = sortHandForDisplay('hula', view.myHand || []).map((c) => {
      const isSel = view.mySel.includes(c);
      const dis = (!myTurn || view.phase !== 'action') ? 'disabled' : '';
      return `<button class="cardbtn hu-handcard ${isSel ? 'sel' : ''} ${myTurn && view.phase === 'action' ? 'playable' : 'dim'}" ${dis} data-act='${esc(JSON.stringify({ type: 'select', card: c }))}' aria-label="${esc(cardName(c))}">${pCard(c, { cls: 'sm' })}</button>`;
    }).join('');

    root.innerHTML = `
      <div class="game-board hu-board felt">
        <div class="pchips">${chips}</div>
        <div class="hu-table">
          <div class="hu-pile">
            <div class="pile-label">버린 패 (${view.discardCount}장)</div>
            <div class="hu-discard">${top ? pCard(top, { cls: 'md' }) : '<span class="empty-note">없음</span>'}</div>
          </div>
          <div class="hu-pile">
            <div class="pile-label">덱</div>
            <div class="deckpile"><span class="pcard md slot">${cardBackSVG()}</span>
              <span class="pile-count">${view.deckCount}</span></div>
          </div>
        </div>
        <div class="hu-melds">${meldsHtml}</div>
        ${bar}
        <div class="myhand-wrap">
          <div class="hand-label">내 손패 (${(view.myHand || []).length}장 · ${view.mySum ?? 0}점) ${sortButtonHtml('hula')}</div>
          <div class="hand-row hu-hand">${hand || '<div class="empty-note">손패가 없어요</div>'}</div>
        </div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
