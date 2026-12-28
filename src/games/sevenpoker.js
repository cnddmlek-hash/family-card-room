// 세븐포커 (7-Card Stud, 간단 규칙) — 2~5인, 52장.
// 3장 히든 + 4구 오픈 → 5구 오픈 → 6구 오픈 → 7구 히든, 4번의 베팅 라운드 후 7장 중 최고 5장(홀덤 eval7 재사용)으로 승부!
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { deck52, getCard, cardName, pCard, cardBackSVG, RANK_LABEL } from '../cards.js';
import { sortHandForDisplay, sortButtonHtml } from '../cardsort.js';
import { evaluate7, compareEval } from './holdem.js';
import { startRound, postBet, actBet, toCall, potOf, activeIds, canAct, nextActorFrom, buildPots, betControlsHtml } from '../betting.js';

// 표시 전용. 기존 판정과 동일한 다섯 장만 강조한다.
export function bestFive(cards, evaluation) {
  if (!evaluation || cards.length !== 7) return [];
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 7; j++) {
      const five = cards.filter((_, k) => k !== i && k !== j);
      if (compareEval(evaluate7(five), evaluation) === 0) return five;
    }
  }
  return [];
}

const STREETS = ['4구', '5구', '6구', '7구'];
// 카드 배열 인덱스: 0,1,2 = 히든(3장) · 3,4,5 = 4·5·6구 오픈 · 6 = 7구 히든
export function isOpenCard(i) { return i >= 3 && i <= 5; }

function firstActiveFrom(st, startIdx) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const j = (startIdx + k) % n;
    const id = st.ids[j];
    if (!st.folded[id] && (st.stack[id] || 0) > 0) return j;
  }
  return -1;
}

function dealStreetCards(st, idx) {
  for (const id of st.ids) {
    if (st.folded[id]) continue;
    if ((st.cards[id] || []).length < idx + 4) st.cards[id].push(st.deck.pop());
  }
  st.log.push({ t: `— ${STREETS[idx]} — 한 장씩 오픈${idx === 3 ? ' (7구는 히든!)' : ''}`, k: 'info' });
}

function startStreet(st, idx) {
  st.streetIdx = idx;
  st.street = STREETS[idx];
  if (idx > 0) dealStreetCards(st, idx);
  if (activeIds(st).length <= 1) { awardFold(st); return; }
  const actor = firstActiveFrom(st, st.btnIdx);
  if (actor < 0) { runOutAndShowdown(st); return; }
  startRound(st, { actorIdx: actor, cur: 0, minRaise: st.unit });
  if (!canAct(st, st.ids[actor])) {
    const nx = nextActorFrom(st, actor);
    if (nx >= 0) st.bet.actorIdx = nx; else { st.bet.over = true; runOutAndShowdown(st); return; }
  }
  const bettors = activeIds(st).filter((id) => (st.stack[id] || 0) > 0);
  if (bettors.length < 2) runOutAndShowdown(st);
}

function runOutAndShowdown(st) {
  for (let idx = st.streetIdx + 1; idx <= 3; idx++) {
    st.streetIdx = idx; st.street = STREETS[idx];
    dealStreetCards(st, idx);
  }
  showdown(st);
}

function awardFold(st) {
  const w = activeIds(st)[0];
  const pot = potOf(st);
  if (w) st.stack[w] = (st.stack[w] || 0) + pot;
  st.showdown = {
    foldWin: true, winners: w ? [w] : [], pots: [{ amount: pot, winners: w ? [w] : [] }],
    rows: st.ids.map((id) => ({ pid: id, cards: (st.cards[id] || []).slice(), name: st.folded[id] ? '폴드' : '승리', folded: !!st.folded[id], win: id === w })),
  };
  st.log.push({ t: `🏆 모두 폴드! ${w ? st.names[w] + ' 님이 팟을 가져갔어요!' : ''}`, k: 'bonus' });
  return settle(st, w ? [w] : []);
}

function showdown(st) {
  const cont = activeIds(st);
  const pots = buildPots(st.ids, st.contrib, st.folded);
  const evals = {};
  for (const id of st.ids) {
    if (!st.folded[id] && st.cards[id] && st.cards[id].length) evals[id] = evaluate7(st.cards[id]);
  }
  const potResults = [];
  const winnerSet = new Set();
  for (const pot of pots) {
    const elig = pot.eligible.filter((id) => cont.includes(id) && evals[id]);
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
    foldWin: false, winners, pots: potResults,
    rows: st.ids.map((id) => ({ pid: id, cards: (st.cards[id] || []).slice(), eval: evals[id] || null, name: st.folded[id] ? '폴드' : (evals[id] ? evals[id].name : '—'), folded: !!st.folded[id], win: winners.includes(id) })),
  };
  st.log.push({ t: `🃏 쇼다운! ${winners.map((id) => `${st.names[id]}(${evals[id] ? evals[id].name : ''})`).join(', ')}`, k: 'info' });
  return settle(st, winners);
}

function settle(st, winners) {
  st.phase = 'done';
  const deltas = {};
  for (const id of st.ids) deltas[id] = (st.stack[id] || 0) - (st.startBalances[id] || 0);
  const ranking = st.ids.slice().sort((a, b) => deltas[b] - deltas[a]);
  st.result = {
    emoji: '🃏', title: st.showdown && st.showdown.foldWin ? '모두 폴드! ' : '쇼다운!', winners, ranking, deltas,
    lines: ranking.map((id, i) => {
      const r = st.showdown && st.showdown.rows.find((x) => x.pid === id);
      return `${i + 1}위 · ${st.names[id]} — ${r && r.name ? r.name : ''} (${deltas[id] > 0 ? '+' : ''}${deltas[id].toLocaleString()}코인)`;
    }),
  };
  st.log.push({ t: `🏆 ${winners.map((id) => st.names[id]).join(', ')} 님이 팟을 가져갔어요!`, k: 'bonus' });
  return { ok: true };
}

function afterBet(st) {
  if (activeIds(st).length <= 1) return awardFold(st);
  if (!st.bet.over) return { ok: true };
  if (st.streetIdx >= 3) return showdown(st);
  startStreet(st, st.streetIdx + 1);
  return { ok: true };
}

function raiseBy(st, size) {
  const pot = potOf(st);
  if (size === 'pot') return Math.max(st.bet.minRaise, pot);
  return Math.max(st.bet.minRaise, Math.ceil(pot / 2));
}

export default {
  id: 'sevenpoker',
  name: '세븐포커',
  emoji: '🃏',
  tagline: '7장 중 최고 5장! 4구→7구 베팅 승부',
  desc: '3장 히든 + 4구 오픈 카드로 시작해 5구·6구는 오픈, 7구는 히든으로 한 장씩 받으며 4번 베팅해요. 7장 중 최고의 5장 조합(홀덤과 같은 평가)으로 팟을 가져가요!',
  minPlayers: 2, maxPlayers: 5, solo: false, betting: true, badge: 'NEW',
  options: [{
    key: 'unit', label: '기본 베팅 단위 (앤티)', def: 100,
    choices: [{ v: 100, label: '100코인' }, { v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }],
  }],
  rules: [
    '모두 같은 앤티를 내고, 3장은 뒤집어(히든) + 1장은 오픈(4구)으로 받아요.',
    '4구 → 5구(오픈) → 6구(오픈) → 7구(히든) 순서로 한 장씩 받고, 구마다 체크/콜/레이즈/올인/폴드 베팅을 해요.',
    '5구·6구 오픈 카드는 모두가 보고, 히든 카드는 내 것만 볼 수 있어요. 쇼다운 때 모두 공개!',
    '7장 중 가장 좋은 5장으로 승부: 로얄 스트레이트 플러시 > 포카드 > 풀하우스 > 플러시 > 스트레이트 > 트리플 > 투페어 > 원페어 > 하이카드',
    '올인이 달라도 사이드 팟까지 정확히 나눠요. 승자가 팟을 가져가요.',
    '연속으로 한 판 더 하면 전 판 승자가 선(먼저 베팅)으로 시작해요!',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const balances = opts.balances || {};
    const unit = Math.max(1, Math.round(Number(opts.unit) || 100));
    const round = opts.round || 0;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const st = {
      phase: 'bet', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit, ante: unit,
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      stack: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      folded: {}, contrib: {}, rbet: {}, bet: null, cards: {}, deck: shuffle(deck52()),
      btnIdx: hasStart ? (opts.startSeat + n - 1) % n : round % n,
      streetIdx: -1, street: '', showdown: null, log: [], result: null, round,
      starterId: null, starterFromWinner: hasStart,
    };
    for (const id of ids) { st.folded[id] = false; st.contrib[id] = 0; st.cards[id] = []; }
    // 앤티
    for (const id of ids) {
      const stack = st.stack[id] || 0;
      if (stack <= 0) { st.folded[id] = true; st.log.push({ t: `${st.names[id]} 님은 코인이 없어 이번 핸드를 건너뜁니다.`, k: 'bad' }); continue; }
      const paid = Math.min(unit, stack);
      st.stack[id] -= paid; st.contrib[id] += paid;
    }
    if (activeIds(st).length === 0) {
      st.phase = 'done';
      st.result = { emoji: '🃏', title: '게임 불가 (코인 부족)', winners: [], ranking: ids.slice(), deltas: Object.fromEntries(ids.map((id) => [id, 0])), lines: ['모두 코인이 부족해 판을 시작할 수 없어요.'] };
      return st;
    }
    // 3장 히든 + 4구 오픈 1장
    for (let k = 0; k < 3; k++) for (const id of ids) if (!st.folded[id]) st.cards[id].push(st.deck.pop());
    for (const id of ids) if (!st.folded[id]) st.cards[id].push(st.deck.pop());
    st.starterId = ids[(st.btnIdx + 1) % n];
    st.log.push({ t: `🃏 세븐포커 시작! 앤티 ${unit.toLocaleString()}코인 · 3장 히든 + 4구 오픈 · 선: ${st.names[st.starterId]}${hasStart ? ' (전 판 승자)' : ''}`, k: 'info' });
    if (activeIds(st).length <= 1) { awardFold(st); return st; }
    startStreet(st, 0);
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
    else if (t === 'raise' || t === 'bet') {
      const amt = Math.round(Number(a.amount) || 0);
      res = actBet(st, pid, { type: 'raise', amount: amt > 0 ? amt : raiseBy(st, a.size || 'half') });
    }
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
    const mine = st.cards[pid] || [];
    const need = toCall(st, pid);
    const stack = st.stack[pid] || 0;
    const pot = potOf(st);
    const r = Math.random();
    const ev = evaluate7(mine);
    let tier = 0; // 0 약함, 1 보통, 2 강함
    if (ev.cat >= 2) tier = 2;                 // 투페어 이상
    else if (ev.cat === 1) tier = ev.kickers[0] >= 11 ? 2 : 1; // 페어 (높은 페어는 강함)
    else {
      const rs = mine.map((c) => getCard(c).r).sort((a, b) => b - a);
      tier = (rs[0] >= 13 || (rs[0] === 14 && rs[1] >= 12)) ? 1 : 0;
      // 같은 무늬 4장 이상이면 플러시 기대
      const suitCnt = {};
      for (const c of mine) { const s = getCard(c).s; suitCnt[s] = (suitCnt[s] || 0) + 1; }
      if (Math.max(...Object.values(suitCnt)) >= 4) tier = Math.max(tier, 1);
    }
    if (need === 0) {
      if (tier === 2) return r < 0.6 ? { type: 'raise' } : { type: 'check' };
      if (tier === 1) return r < 0.22 ? { type: 'raise' } : { type: 'check' };
      return r < 0.08 ? { type: 'raise' } : { type: 'check' };
    }
    if (stack <= need) return tier === 2 ? { type: 'allin' } : tier === 1 ? (r < 0.5 ? { type: 'allin' } : { type: 'fold' }) : (r < 0.15 ? { type: 'allin' } : { type: 'fold' });
    if (tier === 2) {
      if (pot > 0 && r < 0.35 && stack > need + st.unit * 2) return { type: 'raise' };
      return { type: 'call' };
    }
    if (tier === 1) return need <= Math.max(st.unit * 3, Math.ceil(pot * 0.4)) ? (r < 0.15 ? { type: 'raise' } : { type: 'call' }) : (r < 0.35 ? { type: 'call' } : { type: 'fold' });
    return need <= st.unit * 2 ? (r < 0.3 ? { type: 'call' } : { type: 'fold' }) : { type: 'fold' };
  },

  view(st, viewerId) {
    const done = st.phase === 'done';
    const actorId = this.actorId(st);
    const need = st.phase === 'bet' && st.bet && viewerId ? toCall(st, viewerId) : 0;
    const revealAll = done;
    const rowsUp = {}; const rowsDown = {}; const totals = {};
    for (const id of st.ids) {
      const cs = st.cards[id] || [];
      rowsUp[id] = []; rowsDown[id] = 0;
      cs.forEach((c, i) => { if (isOpenCard(i)) rowsUp[id].push(c); else rowsDown[id]++; });
      totals[id] = cs.length;
    }
    const myCards = !done && viewerId && st.cards[viewerId] ? st.cards[viewerId].slice() : null;
    const myEval = !done && myCards && myCards.length >= 4 ? evaluate7(myCards) : null;
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId, done,
      street: st.street, streetIdx: st.streetIdx, unit: st.unit,
      stack: st.stack, contrib: st.contrib, folded: st.folded, pot: potOf(st),
      bet: st.bet ? { cur: st.bet.cur, minRaise: st.bet.minRaise } : { cur: 0, minRaise: st.unit },
      toCall: need, btnIdx: st.btnIdx, starterId: st.starterId, starterFromWinner: !!st.starterFromWinner,
      rowsUp, rowsDown, totals, myCards, myEval,
      showdown: st.showdown, deckCount: st.deck.length,
      log: st.log.slice(-22), result: st.result,
      halfRaise: st.bet ? raiseBy(st, 'half') : st.unit,
      canCheck: need === 0, revealAll,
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

    const sd = view.phase === 'done' && view.showdown;
    const sdRow = (pid) => sd && sd.rows.find((r) => r.pid === pid);
    const playerRows = view.players.map((p) => {
      const isMe = p.id === me;
      const r = sdRow(p.id);
      let cardsHtml = '';
      if (r) {
        const best = bestFive(r.cards, r.eval);
        cardsHtml = r.cards.map(c => pCard(c, { cls: 'xs ' + (best.includes(c) ? 'vx-best' : best.length ? 'vx-extra' : '') })).join('');
      }
      else if (isMe && view.myCards) {
        // fcr-v9: ⇄ 정리 — 내 카드만 표시용으로 정렬하고, 공개(4·5·6구)/히든 표시는 카드 원래 자리에 그대로 따라간다
        const sorted = sortHandForDisplay('sevenpoker', view.myCards);
        cardsHtml = sorted.map((c) => {
          const oi = view.myCards.indexOf(c);
          return pCard(c, { cls: 'xs ' + (isOpenCard(oi) ? 'sp-open' : 'sp-down') });
        }).join('');
      }
      else {
        cardsHtml = (view.rowsUp[p.id] || []).map((c) => pCard(c, { cls: 'xs' })).join('')
          + Array.from({ length: view.rowsDown[p.id] || 0 }, () => `<span class="pcard xs slot">${cardBackSVG()}</span>`).join('');
      }
      const evName = r && r.eval ? r.eval.name : '';
      return `<div class="sp-prow ${p.id === view.actorId ? 'on' : ''} ${view.folded[p.id] ? 'out' : ''} ${r && r.win ? 'win' : ''}">
        <div class="sp-pwho">${esc(p.emoji)} ${esc(p.name)}${isMe ? ' <i>(나)</i>' : ''}${view.folded[p.id] ? ' <span class="mini-tag warn">폴드</span>' : ''}</div>
        <div class="sp-pcards">${cardsHtml || '<span class="empty-note">카드 없음</span>'}</div>
        ${evName ? `<div class="sp-ename">${esc(evName)}${r && r.win ? ' 🏆' : ''}</div>` : ''}
      </div>`;
    }).join('');

    let bar = '';
    if (view.phase === 'done') bar = '<div class="turn-line">🎉 핸드 끝!</div>';
    else if (myTurn) {
      const need = view.toCall;
      const stack = view.stack[me] || 0;
      const canRaise = stack > need;
      bar = `<div class="action-note">💰 내 코인 ${stack.toLocaleString()} · 팟 ${view.pot.toLocaleString()} · ${need > 0 ? `콜 ${need.toLocaleString()}코인` : '체크 가능!'} ${view.myEval ? `· 내 조합: <b>${esc(view.myEval.name)}</b>` : ''}</div>
        ${betControlsHtml(view, me, { foldLabel: '폴드' })}`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 베팅 차례…</div>`;
    }

    root.innerHTML = `
      <div class="game-board sp-board felt">
        <div class="pchips">${chips}</div>
        <div class="pot-box"><div class="pot-label">팟</div><div class="pot-amt">🪙 ${view.pot.toLocaleString()}</div><div class="pot-sub">${esc(view.street || '')} · 이번 베팅 ${view.bet.cur.toLocaleString()} · 선: ${esc(nameOf(view.starterId))}${view.starterFromWinner ? ' (전 판 승자)' : ''}</div></div>
        ${me && view.myCards ? `<div class="hand-label sp-sort-label">내 카드 정렬 ${sortButtonHtml('sevenpoker')}</div>` : ''}
        <div class="sp-rows">${playerRows}</div>
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
