// 인디언 포커 — 2~4인, 화투 20장(1~10월×2장) 한 장씩 이마에! 남의 패는 보이고 내 패는 안 보여요.
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { seotdaDeck20, getHwatu, hwatuSVG } from '../hwatu.js';
import { startRound, actBet, toCall, potOf, activeIds, canAct, nextActorFrom, buildPots } from '../betting.js';

export function judgeIndian(hands) {
  const pids = Object.keys(hands);
  const val = (p) => getHwatu(hands[p]).m;
  const best = Math.max(...pids.map(val));
  return { winners: pids.filter((p) => val(p) === best), best };
}

function finishFold(st) {
  const cont = activeIds(st);
  const w = cont[0];
  const pot = potOf(st);
  if (w) st.stack[w] += pot;
  st.showdown = { rows: st.ids.map((id) => rowOf(st, id, true)), winners: w ? [w] : [], foldWin: true };
  return settle(st, w ? [w] : []);
}
function rowOf(st, id, reveal, isWin = false) {
  const c = st.cards[id] ? getHwatu(st.cards[id]) : null;
  return { pid: id, card: reveal ? st.cards[id] : null, month: c ? c.m : null, folded: !!st.folded[id], win: isWin, label: st.folded[id] ? '다이' : `${c ? c.m : '?'}월` };
}

function doShowdown(st) {
  const cont = activeIds(st);
  const pots = buildPots(st.ids, st.contrib, st.folded);
  const potResults = [];
  const winnerSet = new Set();
  for (const pot of pots) {
    const elig = pot.eligible.filter((id) => cont.includes(id));
    if (!elig.length) continue;
    const j = judgeIndian(Object.fromEntries(elig.map((id) => [id, st.cards[id]])));
    const share = Math.floor(pot.amount / j.winners.length);
    let rem = pot.amount - share * j.winners.length;
    for (const w of j.winners) { const add = share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; st.stack[w] = (st.stack[w] || 0) + add; winnerSet.add(w); }
    potResults.push({ amount: pot.amount, winners: j.winners });
  }
  const winners = [...winnerSet];
  st.showdown = { rows: st.ids.map((id) => rowOf(st, id, true, winners.includes(id))), winners, pots: potResults, foldWin: false };
  return settle(st, winners);
}

function settle(st, winners) {
  st.phase = 'done';
  const deltas = {};
  for (const id of st.ids) deltas[id] = (st.stack[id] || 0) - (st.startBalances[id] || 0);
  const ranking = st.ids.slice().sort((a, b) => deltas[b] - deltas[a]);
  st.result = {
    emoji: '🪶',
    title: st.showdown?.foldWin ? '다이 승리!' : '인디언 포커 대결!',
    winners, ranking, deltas,
    lines: ranking.map((id, i) => {
      const r = st.showdown?.rows.find((x) => x.pid === id);
      return `${i + 1}위 · ${st.names[id]} — ${r ? r.label : ''} (${deltas[id] > 0 ? '+' : ''}${deltas[id].toLocaleString()}코인)`;
    }),
  };
  st.log.push({ t: `🏆 ${winners.map((id) => st.names[id]).join(', ')} 님 승리!`, k: 'bonus' });
  return { ok: true };
}

function startHand(st) {
  const deck = shuffle(seotdaDeck20());
  st.cards = {};
  for (const id of st.ids) st.cards[id] = deck.pop();
  st.folded = {}; st.contrib = {}; st.rbet = {};
  for (const id of st.ids) {
    st.folded[id] = false; st.contrib[id] = 0;
    const ante = Math.min(st.unit, st.stack[id] || 0);
    st.stack[id] -= ante; st.contrib[id] = ante;
    if ((st.stack[id] || 0) <= 0) { st.folded[id] = true; st.log.push({ t: `${st.names[id]} 님은 코인이 부족해 이번 판을 건너뜁니다.`, k: 'bad' }); }
  }
  st.showdown = null;
  startRound(st, { actorIdx: st.dealerIdx, cur: 0, minRaise: st.unit });
  if (!canAct(st, st.ids[st.dealerIdx])) {
    const nx = nextActorFrom(st, st.dealerIdx);
    if (nx >= 0) st.bet.actorIdx = nx; else st.bet.over = true;
  }
  if (activeIds(st).length <= 1 || st.bet.over) return finishFold(st);
  st.phase = 'bet';
  st.log.push({ t: `🪶 판돈 ${st.unit.toLocaleString()}코인 · ${st.names[st.ids[st.bet.actorIdx]]} 님부터 베팅!`, k: 'info' });
}

function raiseAmount(st) {
  const cur = st.bet.cur;
  return cur > 0 ? Math.max(st.unit, Math.ceil(cur / 2)) : st.unit;
}

export default {
  id: 'indianpoker',
  name: '인디언 포커',
  emoji: '🪶',
  tagline: '남의 패는 보이고 내 패는 안 보여요!',
  desc: '이마에 붙은 내 패는 못 보고 남의 패만 봐요. 상대가 낮은 패일수록 내 패가 높을 확률이 커요.',
  minPlayers: 2, maxPlayers: 4, solo: false, betting: true,
  options: [{
    key: 'unit', label: '판돈 단위', def: 100,
    choices: [{ v: 100, label: '100코인' }, { v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }],
  }],
  rules: [
    '화투 1~10월 카드 두 장씩, 20장 중 한 장씩 받아요.',
    '내 카드는 이마에 있어서 안 보이고, 다른 사람 카드는 다 보여요!',
    '체크 / 콜 / 하프(올리기) / 올인 / 다이로 베팅하고, 숫자가 가장 높은 사람이 승리!',
    '10을 들고 다이하면 페널티로 판돈 단위×2를 추가로 냅니다.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const balances = opts.balances || {};
    const st = {
      phase: 'bet', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit: Number(opts.unit) || 100,
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      stack: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      folded: {}, contrib: {}, rbet: {}, bet: null, cards: {}, dealerIdx: 0,
      showdown: null, log: [], result: null, round: opts.round || 0,
    };
    st.log.push({ t: `🪶 인디언 포커 시작! 판돈 단위 ${st.unit.toLocaleString()}코인`, k: 'info' });
    startHand(st);
    return st;
  },

  actorId(st) { return (st.phase === 'bet' && st.bet) ? st.ids[st.bet.actorIdx] : null; },

  action(st, pid, a) {
    if (st.phase !== 'bet') return { ok: false, error: '지금 베팅할 수 없어요.' };
    if (this.actorId(st) !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const nm = st.names[pid];
    const need = toCall(st, pid);
    let res;
    if (a.type === 'check') res = actBet(st, pid, { type: 'check' });
    else if (a.type === 'call') res = actBet(st, pid, need > 0 ? { type: 'call' } : { type: 'check' });
    else if (a.type === 'raise') res = actBet(st, pid, { type: 'raise', amount: raiseAmount(st) });
    else if (a.type === 'allin') res = actBet(st, pid, { type: 'allin' });
    else if (a.type === 'fold') res = actBet(st, pid, { type: 'fold' });
    else return { ok: false, error: '알 수 없는 행동이에요.' };
    if (res.error) return { ok: false, error: res.error };
    if (a.type === 'fold') {
      st.log.push({ t: `${nm} 님이 다이!`, k: 'bad' });
      const card = getHwatu(st.cards[pid]);
      if (card && card.m === 10) {
        const pen = Math.min(st.unit * 2, st.stack[pid] || 0);
        st.stack[pid] -= pen; st.contrib[pid] = (st.contrib[pid] || 0) + pen;
        st.log.push({ t: `😱 ${nm} 님이 10을 들고 다이! 페널티 ${pen.toLocaleString()}코인을 냈어요.`, k: 'bonus' });
      }
    } else if (res.paid > 0) st.log.push({ t: `${nm} 님이 ${res.paid.toLocaleString()}코인 ${a.type === 'raise' ? '하프 레이즈!' : a.type === 'allin' ? '올인!!' : '콜'}`, k: a.type === 'allin' ? 'bonus' : 'info' });
    else st.log.push({ t: `${nm} 님 체크`, k: 'info' });

    if (res.folded || activeIds(st).length <= 1) return finishFold(st);
    if (res.over) return doShowdown(st);
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'bet' || !st.bet) return null;
    const pid = st.ids[st.bet.actorIdx];
    // 봇은 자기 패를 모른다! 다른 사람들의 보이는 카드만으로 확률을 계산한다.
    const visible = st.ids.filter((id) => id !== pid && !st.folded[id]).map((id) => st.cards[id]);
    const maxOther = Math.max(0, ...visible.map((c) => getHwatu(c).m));
    const deck = seotdaDeck20();
    const pool = deck.filter((c) => !visible.includes(c)); // 내 패도 여기 속해 있음(모름)
    const beat = pool.filter((c) => getHwatu(c).m > maxOther).length;
    const pWin = beat / Math.max(1, pool.length);
    const need = toCall(st, pid);
    const stack = st.stack[pid] || 0;
    const unit = st.unit;
    const r = Math.random();
    if (need === 0) {
      if (pWin >= 0.62) return r < 0.7 ? { type: 'raise' } : { type: 'check' };
      if (pWin >= 0.4) return r < 0.35 ? { type: 'raise' } : { type: 'check' };
      return { type: 'check' };
    }
    if (stack <= need) {
      if (pWin >= 0.6) return { type: 'allin' };
      if (pWin >= 0.4) return r < 0.5 ? { type: 'allin' } : { type: 'fold' };
      return { type: 'fold' };
    }
    if (pWin >= 0.62) return (r < 0.3 && stack > need + unit * 2) ? { type: 'raise' } : { type: 'call' };
    if (pWin >= 0.4) return need <= unit * 4 ? (r < 0.2 ? { type: 'raise' } : { type: 'call' }) : (r < 0.4 ? { type: 'call' } : { type: 'fold' });
    return need <= unit ? (r < 0.3 ? { type: 'call' } : { type: 'fold' }) : { type: 'fold' };
  },

  view(st, viewerId) {
    const actorId = this.actorId(st);
    const need = st.phase === 'bet' && st.bet && viewerId ? toCall(st, viewerId) : 0;
    const done = st.phase === 'done';
    const visible = {};
    for (const id of st.ids) {
      if (id === viewerId && !done) continue;     // 내 패는 안 보여요
      visible[id] = st.cards[id];
    }
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId,
      unit: st.unit, stack: st.stack, contrib: st.contrib, folded: st.folded, pot: potOf(st),
      bet: st.bet ? { cur: st.bet.cur, minRaise: st.bet.minRaise } : { cur: 0, minRaise: st.unit },
      toCall: need, visible, done, showdown: st.showdown,
      log: st.log.slice(-24), result: st.result, raiseAmt: st.bet ? raiseAmount(st) : st.unit,
      myCardId: done ? st.cards[viewerId] : null,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const myTurn = view.actorId === me && view.phase === 'bet';
    const hcard = (id, cls = '') => `<span class="hcard ${cls}">${hwatuSVG(getHwatu(id))}</span>`;
    const backSmall = `<span class="hcard hcard-mini back"><svg viewBox="0 0 120 200"><rect x="1.5" y="1.5" width="117" height="197" rx="14" fill="#FF9E8E" stroke="#F0796B" stroke-width="3"/><text x="60" y="115" text-anchor="middle" font-size="40">🃏</text></svg></span>`;

    const seat = (p) => {
      const on = p.id === view.actorId;
      const folded = view.folded[p.id];
      const isMe = p.id === me;
      let cardHtml;
      if (view.phase === 'done' && view.showdown) {
        const row = view.showdown.rows.find((r) => r.pid === p.id);
        cardHtml = row && row.card ? hcard(row.card, 'hcard-mini') : '';
      } else if (isMe) {
        cardHtml = folded ? '' : backSmall; // 내 패는 못 봄
      } else {
        cardHtml = folded ? '' : hcard(view.visible[p.id], 'hcard-mini');
      }
      return `<div class="ip-seat ${on ? 'on' : ''} ${folded ? 'out' : ''} ${isMe ? 'me' : ''}">
        <div class="ip-avatar">${isMe && view.phase !== 'done' ? `<span class="ii-card">${backSmall}</span>` : (cardHtml || `<span class="ii-av">${esc(p.emoji)}</span>`)}</div>
        <div class="ip-name">${esc(p.emoji)} ${esc(p.name)}${isMe ? ' (나)' : ''}</div>
        <div class="ip-stack">🪙 ${(view.stack[p.id] || 0).toLocaleString()} ${folded ? '· <span class="warn-t">다이</span>' : ''}</div>
        ${isMe ? '<div class="ip-hint">내 패는 나만 못 봐요 🙈</div>' : `<div class="ip-card-label">${(view.visible[p.id] ? getHwatu(view.visible[p.id]).m + '월' : '')}</div>`}
      </div>`;
    };

    let center = '';
    if (view.phase === 'done' && view.showdown) {
      center = `<div class="showdown"><div class="showdown-title">🪶 결과 공개</div><div class="sd-grid">
        ${view.showdown.rows.map((r) => `<div class="sd-row ${r.win ? 'win' : ''} ${r.folded ? 'fold' : ''}">
          <div class="sd-who">${esc(nameOf(r.pid))}${r.win ? ' 🏆' : ''}</div>
          <div class="sd-cards">${r.card ? hcard(r.card, 'hcard-table') : ''}</div>
          <div class="sd-label">${esc(r.label)}</div>
        </div>`).join('')}
      </div></div>`;
    } else {
      center = `<div class="pot-box"><div class="pot-label">판돈</div><div class="pot-amt">🪙 ${view.pot.toLocaleString()}</div>
        <div class="pot-sub">이번 베팅 ${view.bet.cur.toLocaleString()}코인</div></div>`;
    }

    let bar = '';
    if (view.phase === 'done') bar = '<div class="turn-line">🎉 판이 끝났어요!</div>';
    else if (myTurn) {
      const need = view.toCall;
      const canCheck = need === 0;
      const raisable = (view.stack[me] || 0) > need;
      bar = `<div class="action-note">💰 내 코인 ${(view.stack[me] || 0).toLocaleString()} · ${need > 0 ? `콜하려면 ${need.toLocaleString()}코인` : '체크하거나 베팅하세요!'}</div>
        <div class="btn-row">
          ${canCheck
            ? `<button class="btn btn-ghost" data-act='${esc(JSON.stringify({ type: 'check' }))}'>체크</button>
               <button class="btn btn-sage" ${raisable ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'raise' }))}'>베팅 +${view.raiseAmt.toLocaleString()}</button>`
            : `<button class="btn btn-ghost" data-act='${esc(JSON.stringify({ type: 'fold' }))}'>다이</button>
               <button class="btn btn-primary" data-act='${esc(JSON.stringify({ type: 'call' }))}'>콜 ${Math.min(need, view.stack[me] || 0).toLocaleString()}</button>
               <button class="btn btn-sage" ${raisable ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'raise' }))}'>하프 +${view.raiseAmt.toLocaleString()}</button>`}
          <button class="btn btn-peach" data-act='${esc(JSON.stringify({ type: 'allin' }))}'>올인 ${(view.stack[me] || 0).toLocaleString()}</button>
        </div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 베팅 차례…</div>`;
    }

    root.innerHTML = `
      <div class="game-board ip-board felt">
        <div class="ip-seats">${view.players.map(seat).join('')}</div>
        ${center}
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
