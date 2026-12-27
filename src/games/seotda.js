// 섯다 (2장 섯다) — 화투 20장(1~10월×2장), 2~6인 베팅 게임
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { seotdaDeck20, getHwatu, hwatuSVG } from '../hwatu.js';
import { startRound, postBet, actBet, toCall, potOf, activeIds, canAct, nextActorFrom, isRoundOver, buildPots } from '../betting.js';

// ---------- 족보 판정 (테스트용으로 export) ----------
const MIDDLE = [
  { key: 'ali', months: [1, 2], base: 610, name: '알리' },
  { key: 'doksa', months: [1, 4], base: 600, name: '독사' },
  { key: 'gubping', months: [1, 9], base: 590, name: '구삥' },
  { key: 'jangping', months: [1, 10], base: 580, name: '장삥' },
  { key: 'jangsa', months: [4, 10], base: 570, name: '장사' },
  { key: 'seryuk', months: [4, 6], base: 560, name: '세륙' },
];

export function evalSeotda(cardIds) {
  const c1 = getHwatu(cardIds[0]), c2 = getHwatu(cardIds[1]);
  const m1 = c1.m, m2 = c2.m;
  const has = (m) => m1 === m || m2 === m;
  const pair = [Math.min(m1, m2), Math.max(m1, m2)];
  const isYeol = (card, m) => card.m === m && card.kind === 'yeol';
  const yeolOf = (m) => (isYeol(c1, m) || isYeol(c2, m));

  // 광땡
  const gw = (a, b) => (pair[0] === a && pair[1] === b && c1.kind === c2.kind && c1.kind === 'gwang' && c2.kind === 'gwang');
  if (m1 === m2) { // 땡
    const n = m1;
    const name = n === 10 ? '장땡' : n === 1 ? '삥땡' : `${n}땡`;
    return { kind: 'ttang', base: 700 + n, name, month: n };
  }
  if (gw(3, 8)) return { kind: 'gwang38', base: 1000, name: '38광땡' };
  if (gw(1, 8)) return { kind: 'gwang18', base: 900, name: '18광땡' };
  if (gw(1, 3)) return { kind: 'gwang13', base: 900, name: '13광땡' };

  // 특수 족보
  if (has(4) && has(7) && yeolOf(4) && yeolOf(7)) return { kind: 'amhaeng', base: 501, name: '암행어사' };
  if (has(3) && has(7) && yeolOf(7)) return { kind: 'ttangjabi', base: 500, name: '땡잡이' };
  if (has(4) && has(9)) {
    if (yeolOf(4) && yeolOf(9)) return { kind: 'munggusa', base: 503, name: '멍텅구리 구사' };
    return { kind: 'gusa', base: 503, name: '구사' };
  }

  // 중간 족보
  for (const md of MIDDLE) {
    if (pair[0] === md.months[0] && pair[1] === md.months[1]) return { kind: md.key, base: md.base, name: md.name };
  }
  // 끗
  const k = (m1 + m2) % 10;
  const name = k === 9 ? '갑오' : k === 0 ? '망통' : `${k}끗`;
  return { kind: 'kkeut', base: 500 + k, name, kkeut: k };
}

// 참가자들의 패를 비교해 승자/재경기 판정
export function judgeSeotda(hands, opts = {}) {
  const pids = Object.keys(hands);
  const evals = Object.fromEntries(pids.map((p) => [p, evalSeotda(hands[p])]));
  const gusaPids = pids.filter((p) => evals[p].kind === 'gusa' || evals[p].kind === 'munggusa');
  if (!opts.noRematch && gusaPids.length && pids.length > 1) {
    const hasMung = gusaPids.some((p) => evals[p].kind === 'munggusa');
    const others = pids.filter((p) => !gusaPids.includes(p));
    const maxOther = others.length ? Math.max(...others.map((p) => evals[p].base)) : 0;
    if ((hasMung && maxOther <= 709) || maxOther <= 610) {
      return { rematch: true, reason: hasMung ? '멍텅구리 구사!' : '구사!', evals };
    }
  }
  const eff = {};
  for (const p of pids) {
    const e = evals[p];
    const oppBest = Math.max(0, ...pids.filter((q) => q !== p).map((q) => evals[q].base));
    let v = e.base;
    if (e.kind === 'amhaeng') v = oppBest === 900 ? 950 : 501;
    else if (e.kind === 'ttangjabi') v = oppBest >= 701 && oppBest <= 709 ? 750 : 500;
    eff[p] = v;
  }
  const top = Math.max(...pids.map((p) => eff[p]));
  const winners = pids.filter((p) => eff[p] === top);
  return { rematch: false, winners, eff, evals };
}

export function seotdaLabel(e, effVal) {
  if (e.kind === 'amhaeng') return effVal === 950 ? '암행어사 ✨' : '암행어사 → 1끗';
  if (e.kind === 'ttangjabi') return effVal === 750 ? '땡잡이 ✨' : '땡잡이 → 망통';
  if (e.kind === 'gusa' || e.kind === 'munggusa') return `${e.name} → 3끗`;
  return e.name;
}

const MAX_REMATCH = 3;

function deal(st) {
  const deck = shuffle(seotdaDeck20());
  st.cards = {};
  for (const id of st.ids) st.cards[id] = [deck.pop(), deck.pop()];
  st.folded = {};
  st.contrib = {};
  st.rbet = {};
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
    if (nx >= 0) st.bet.actorIdx = nx;
    else st.bet.over = true;
  }
  if (activeIds(st).length <= 1 || st.bet.over) return finishFoldOrShowdown(st);
  st.phase = 'bet';
  st.log.push({ t: `🀄 ${st.log?.[0] ? '' : ''}판돈 ${st.unit.toLocaleString()}코인 · ${st.names[st.ids[st.bet.actorIdx]]} 님부터 베팅!`, k: 'info' });
}

function raiseAmount(st) {
  const cur = st.bet.cur;
  return cur > 0 ? Math.max(st.unit, Math.ceil(cur / 2)) : st.unit;
}

function finishFoldOrShowdown(st) {
  const cont = activeIds(st);
  if (cont.length <= 1) {
    // 모두 다이 → 남은 한 명이 팟 획득
    const w = cont[0];
    const pot = potOf(st);
    if (w) st.stack[w] += pot;
    st.showdown = { rows: st.ids.map((id) => makeRow(st, id, null, st.folded[id])), winners: w ? [w] : [], pots: [{ amount: pot, winners: w ? [w] : [] }], foldWin: true };
    return settle(st, w ? [w] : []);
  }
  return doShowdown(st);
}

function makeRow(st, id, eff, folded) {
  const e = evalSeotda(st.cards[id]);
  return { pid: id, cards: st.cards[id].slice(), eval: e, label: folded ? '다이' : seotdaLabel(e, eff ? eff[id] : e.base), folded: !!folded, eff: eff ? eff[id] : e.base };
}

function doShowdown(st) {
  const cont = activeIds(st);
  const hands = Object.fromEntries(cont.map((id) => [id, st.cards[id]]));
  const capped = (st.rematchCount || 0) >= MAX_REMATCH;
  const j = judgeSeotda(hands, { noRematch: capped });
  if (j.rematch) {
    // 무승부 → 판돈 반환 후 재경기
    st.rematchCount = (st.rematchCount || 0) + 1;
    for (const id of st.ids) { st.stack[id] = (st.stack[id] || 0) + (st.contrib[id] || 0); }
    st.log.push({ t: `🔄 ${j.reason} 승부가 무효! 판돈을 돌려받고 다시 칩니다. (${st.rematchCount}번째 재경기)`, k: 'bonus' });
    st.dealerIdx = (st.dealerIdx + 1) % st.ids.length;
    deal(st);
    return;
  }
  // 사이드 팟까지 고려해 팟별 승자 결정
  const pots = buildPots(st.ids, st.contrib, st.folded);
  const potResults = [];
  for (const pot of pots) {
    const elig = pot.eligible.filter((id) => cont.includes(id));
    if (!elig.length) continue;
    const sub = Object.fromEntries(elig.map((id) => [id, st.cards[id]]));
    const jj = judgeSeotda(sub, { noRematch: capped });
    const ws = jj.rematch ? elig : jj.winners;
    const share = Math.floor(pot.amount / ws.length);
    let rem = pot.amount - share * ws.length;
    for (const w of ws) { const add = share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; st.stack[w] = (st.stack[w] || 0) + add; }
    potResults.push({ amount: pot.amount, winners: ws });
  }
  const allWinners = [...new Set(potResults.flatMap((p) => p.winners))];
  const effAll = {};
  for (const id of cont) effAll[id] = j.eff ? j.eff[id] : j.evals[id].base;
  st.showdown = { rows: st.ids.map((id) => makeRow(st, id, effAll, st.folded[id])), winners: allWinners, pots: potResults, foldWin: false };
  return settle(st, allWinners);
}

function settle(st, winnerIds) {
  st.phase = 'done';
  const deltas = {};
  for (const id of st.ids) deltas[id] = (st.stack[id] || 0) - (st.startBalances[id] || 0);
  // 팟에 남은 돈(아무도 못 가져간 경우)은 무시 — 위 로직상 없음
  const ranking = st.ids.slice().sort((a, b) => deltas[b] - deltas[a]);
  const best = Math.max(...st.ids.map((id) => deltas[id]));
  const winners = winnerIds && winnerIds.length ? winnerIds : st.ids.filter((id) => deltas[id] === best && best > 0);
  const cardTxt = (id) => st.cards[id].map((c) => getHwatu(c).m).sort((a, b) => a - b).join('·');
  const nameOfHand = (row) => `${row.label} (${cardTxt(row.pid)})`;
  st.result = {
    emoji: '🀄',
    title: st.showdown?.foldWin ? '다이 승리!' : '섯다 대결!',
    winners, ranking, deltas,
    lines: ranking.map((id, i) => {
      const row = st.showdown?.rows.find((x) => x.pid === id);
      return `${i + 1}위 · ${st.names[id]} — ${row ? nameOfHand(row) : ''} (${deltas[id] > 0 ? '+' : ''}${deltas[id].toLocaleString()}코인)`;
    }),
  };
  const winTxt = winners.map((id) => st.names[id]).join(', ');
  st.log.push({ t: `🏆 ${winTxt} 님 승리!`, k: 'bonus' });
  return { ok: true };
}

function afterBet(st) {
  if (activeIds(st).length <= 1) return finishFoldOrShowdown(st);
  if (st.bet.over) {
    // 베팅 종료 → 쇼다운
    return doShowdown(st);
  }
  st.phase = 'bet';
  return { ok: true };
}

export default {
  id: 'seotda',
  name: '섯다',
  emoji: '🀄',
  tagline: '2장으로 겨루는 족보 베팅!',
  desc: '화투 20장으로 두 장씩 받아 족보를 겨뤄요. 광땡·땡·알리~세륙·끗, 그리고 암행어사·땡잡이·구사까지!',
  minPlayers: 2, maxPlayers: 6, solo: false, betting: true,
  options: [{
    key: 'unit', label: '판돈 단위', def: 100,
    choices: [{ v: 100, label: '100코인' }, { v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }],
  }],
  rules: [
    '각자 화투 2장을 받고 판돈을 냅니다. 자기 패만 볼 수 있어요.',
    '차례로 체크 / 콜 / 하프(50% 올리기) / 올인 / 다이 중에 고릅니다.',
    '족보: 38광땡 > 18·13광땡 > 장땡~1땡 > 알리 > 독사 > 구삥 > 장삥 > 장사 > 세륙 > 갑오 > 끗 > 망통',
    '특수패: 암행어사(4+7열)는 18·13광땡을 잡고, 땡잡이(3광+7열)는 1~9땡을 잡아요. 구사/멍텅구리 구사는 조건이 맞으면 무승부 재경기!',
    '코인 변동: 베팅 결과 그대로 지갑에 반영돼요. AI 봇과 하면 코인은 은행에서 나와요.',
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
      rematchCount: 0, showdown: null, log: [], result: null, round: opts.round || 0,
    };
    st.log.push({ t: `🀄 섯다 시작! 판돈 단위 ${st.unit.toLocaleString()}코인`, k: 'info' });
    deal(st);
    return st;
  },

  actorId(st) {
    if (st.phase !== 'bet' || !st.bet) return null;
    return st.ids[st.bet.actorIdx];
  },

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
    if (a.type === 'fold') st.log.push({ t: `${nm} 님이 다이!`, k: 'bad' });
    else if (res.paid > 0) st.log.push({ t: `${nm} 님이 ${res.paid.toLocaleString()}코인 ${a.type === 'raise' ? '하프 레이즈!' : a.type === 'allin' ? '올인!!' : (need > 0 ? '콜' : '베팅')}`, k: a.type === 'allin' ? 'bonus' : 'info' });
    else st.log.push({ t: `${nm} 님 체크`, k: 'info' });
    if (res.folded) return afterBet(st);
    if (activeIds(st).length <= 1) return finishFoldOrShowdown(st);
    if (res.over) return afterBet(st);
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'bet' || !st.bet) return null;
    const pid = st.ids[st.bet.actorIdx];
    const hand = st.cards[pid];
    const e = evalSeotda(hand);
    const need = toCall(st, pid);
    const stack = st.stack[pid] || 0;
    const unit = st.unit;
    let tier;
    if (e.kind === 'gwang38' || e.kind === 'gwang18' || e.kind === 'gwang13') tier = 5;
    else if (e.kind === 'ttang') tier = e.base >= 707 ? 5 : 4;
    else if (['ali', 'doksa', 'gubping', 'jangping', 'jangsa', 'seryuk'].includes(e.kind)) tier = 3;
    else if (e.kind === 'amhaeng' || e.kind === 'ttangjabi' || e.kind === 'gusa' || e.kind === 'munggusa') tier = 2;
    else { const k = e.base - 500; tier = k >= 8 ? 4 : k >= 6 ? 2 : k >= 3 ? 1 : 0; }
    const r = Math.random();
    if (need === 0) {
      if (tier >= 5) return { type: 'raise' };
      if (tier === 4) return r < 0.75 ? { type: 'raise' } : { type: 'check' };
      if (tier === 3) return r < 0.45 ? { type: 'raise' } : { type: 'check' };
      if (tier === 2) return r < 0.2 ? { type: 'raise' } : { type: 'check' };
      return { type: 'check' };
    }
    if (stack <= need) { // 콜하려면 스택 전부
      if (tier >= 4) return { type: 'allin' };
      if (tier === 3) return r < 0.6 ? { type: 'allin' } : { type: 'fold' };
      return r < 0.25 ? { type: 'allin' } : { type: 'fold' };
    }
    if (tier >= 4) return (r < 0.35 && stack > need + unit * 2) ? { type: 'raise' } : { type: 'call' };
    if (tier === 3) return need <= unit * 8 ? (r < 0.2 ? { type: 'raise' } : { type: 'call' }) : (r < 0.5 ? { type: 'call' } : { type: 'fold' });
    if (tier === 2) return need <= unit * 3 ? (r < 0.15 ? { type: 'raise' } : { type: 'call' }) : (r < 0.3 ? { type: 'call' } : { type: 'fold' });
    if (tier === 1) return need <= unit * 2 ? (r < 0.65 ? { type: 'call' } : { type: 'fold' }) : { type: 'fold' };
    return need <= unit ? (r < 0.35 ? { type: 'call' } : { type: 'fold' }) : { type: 'fold' };
  },

  view(st, viewerId) {
    const pot = st.folded ? potOf(st) : 0;
    const need = st.phase === 'bet' && st.bet && viewerId ? toCall(st, viewerId) : 0;
    const actorId = this.actorId(st);
    const revealed = st.phase === 'done' ? st.cards : null;
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId,
      unit: st.unit, stack: st.stack, contrib: st.contrib, folded: st.folded, pot,
      bet: st.bet ? { cur: st.bet.cur, minRaise: st.bet.minRaise } : { cur: 0, minRaise: st.unit },
      toCall: need, myCards: viewerId ? (st.cards[viewerId] || null) : null,
      myEval: viewerId && st.cards[viewerId] && st.phase === 'bet' ? evalSeotda(st.cards[viewerId]) : null,
      revealed, showdown: st.showdown, rematchCount: st.rematchCount || 0,
      log: st.log.slice(-24), result: st.result, round: st.round, dealerIdx: st.dealerIdx,
      raiseAmt: st.bet ? raiseAmount(st) : st.unit,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const myTurn = view.actorId === me && view.phase === 'bet';
    const chips = view.players.map((p, i) => {
      const on = p.id === view.actorId;
      const folded = view.folded[p.id];
      return `<div class="pchip ${on ? 'on' : ''} ${folded ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">🪙 ${(view.stack[p.id] || 0).toLocaleString()}</span>
        ${i === view.dealerIdx && view.phase === 'bet' ? '<span class="mini-tag">선</span>' : ''}
        ${folded ? '<span class="mini-tag warn">다이</span>' : (view.contrib[p.id] ? `<span class="mini-tag">${(view.contrib[p.id]).toLocaleString()}</span>` : '')}
      </div>`;
    }).join('');

    const hcard = (id) => `<span class="hcard hcard-table">${hwatuSVG(getHwatu(id))}</span>`;
    let center = '';
    if (view.phase === 'done' && view.revealed) {
      const rows = view.showdown.rows.map((r) => {
        const isW = view.showdown.winners.includes(r.pid);
        const cards = (view.revealed[r.pid] || []).map(hcard).join('');
        return `<div class="sd-row ${isW ? 'win' : ''} ${r.folded ? 'fold' : ''}">
          <div class="sd-who">${esc(nameOf(r.pid))}${isW ? ' 🏆' : ''}</div>
          <div class="sd-cards">${cards}</div>
          <div class="sd-label">${esc(r.label)}</div>
        </div>`;
      }).join('');
      center = `<div class="showdown"><div class="showdown-title">🀄 결과 공개</div><div class="sd-grid">${rows}</div></div>`;
    } else {
      const myCards = (view.myCards || []).map((c) => `<span class="hcard hcard-big">${hwatuSVG(getHwatu(c))}</span>`).join('');
      const others = view.players.filter((p) => p.id !== me).map((p) => {
        const folded = view.folded[p.id];
        const backs = folded ? '' : `<span class="hback">${''}</span>`;
        return `<div class="opp-cards"><span class="opp-name">${esc(p.name)}</span>${folded ? '<span class="mini-tag warn">다이</span>' : `<span class="hcard hcard-mini back"><svg viewBox="0 0 120 200"><rect x="1.5" y="1.5" width="117" height="197" rx="14" fill="#FF9E8E" stroke="#F0796B" stroke-width="3"/><text x="60" y="115" text-anchor="middle" font-size="40">🃏</text></svg></span>`}</div>`;
      }).join('');
      center = `
        <div class="pot-box"><div class="pot-label">판돈</div><div class="pot-amt">🪙 ${view.pot.toLocaleString()}</div>
          <div class="pot-sub">이번 베팅 ${view.bet.cur.toLocaleString()}코인</div></div>
        <div class="opp-cards-row">${others}</div>
        <div class="my-cards-wrap">
          <div class="hand-label">내 패 ${view.myEval ? `<span class="eval-pill">${esc(view.myEval.name)}</span>` : ''}</div>
          <div class="my-cards">${myCards || '<div class="empty-note">이 판에는 참여하지 않았어요</div>'}</div>
        </div>`;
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
      <div class="game-board seotda-board felt">
        <div class="pchips">${chips}</div>
        ${center}
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
