// 하이로우 — 다음 카드가 높을까 낮을까? 연승 배당으로 코인을 불려요 (1~6인, 솔로 가능)
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { deck52, getCard, cardName, pCard, cardBackSVG } from '../cards.js';

const mod = (a, n) => ((a % n) + n) % n;

function betOptions(st, pid) {
  const stack = st.stack[pid] || 0;
  if (stack <= 0) return [];
  const raw = [st.unit, st.unit * 2, st.unit * 5, stack];
  const out = [];
  for (const v of raw) { const x = Math.min(v, stack); if (x >= 1 && !out.includes(x)) out.push(x); }
  return out;
}

function profitFor(bet, dir, streakBefore) {
  const base = dir === 'same' ? 4 : 1;
  const bonus = Math.floor(bet * 0.5 * Math.min(streakBefore, 4));
  return bet * base + bonus;
}

function nextPlayer(st) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const i = mod(st.curIdx + k, n);
    const id = st.ids[i];
    if (!st.turnDone[id] && (st.stack[id] || 0) > 0) {
      st.curIdx = i; st.streak = 0; st.runProfit = 0; st.lastResult = null; st.phase = 'guess';
      st.betSel = (betOptions(st, id)[0] || 0);
      st.log.push({ t: `👉 ${st.names[id]} 님 차례!`, k: 'info' });
      return true;
    }
  }
  return false;
}

function finish(st) {
  const deltas = {};
  for (const id of st.ids) deltas[id] = (st.stack[id] || 0) - (st.startBalances[id] || 0);
  const ranking = st.ids.slice().sort((a, b) => deltas[b] - deltas[a]);
  const best = Math.max(...st.ids.map((id) => deltas[id]));
  const winners = best > 0 ? st.ids.filter((id) => deltas[id] === best) : [];
  st.phase = 'done';
  st.result = {
    emoji: '📈', title: '하이로우 끝!', winners, ranking, deltas,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — ${deltas[id] > 0 ? '+' : ''}${deltas[id].toLocaleString()}코인 (최고 연승 ${st.maxStreak[id] || 0})`),
  };
  st.log.push({ t: winners.length ? `🏆 ${winners.map((id) => st.names[id]).join(', ')} 님 승리!` : '이번 판은 보너스 없이 끝났어요.', k: 'bonus' });
}

function drawCard(st) {
  if (!st.deck.length) { st.deck = shuffle(deck52()); st.log.push({ t: '🔀 카드가 떨어져 새 덱을 섞었어요.', k: 'info' }); }
  return st.deck.pop();
}

export default {
  id: 'highlow',
  name: '하이로우',
  emoji: '📈',
  tagline: '다음 카드는 높을까, 낮을까?',
  desc: '보이는 카드 다음에 나올 카드가 더 높을지 낮을지 맞혀 보세요. 연승할수록 배당이 커져요!',
  minPlayers: 1, maxPlayers: 6, solo: true, betting: true,
  options: [{
    key: 'unit', label: '기본 베팅', def: 500,
    choices: [{ v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }, { v: 5000, label: '5,000코인' }],
  }],
  rules: [
    '보이는 카드 다음에 나올 카드가 높음(⬆️) / 낮음(⬇️) / 같은 숫자(🟰) 중 무엇일지 맞혀요.',
    '높음·낮음 성공: 배당 1배. 같은 숫자 성공: 배당 4배!',
    '연승할수록 보너스 배당이 커져요 (연승 1마다 +0.5배, 최대 +2배).',
    '한 번 이긴 뒤에는 🏦 뱅크(코인 챙기고 끝내기) 또는 🔥 한 번 더 중에 고를 수 있어요.',
    '틀리면 건 코인을 잃어요. 모두 한 번씩 차례를 마치면 끝!',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const balances = opts.balances || {};
    const deck = shuffle(deck52());
    const st = {
      phase: 'guess', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit: Number(opts.unit) || 500,
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      stack: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      deck, curCard: deck.pop(), curIdx: 0, streak: 0, runProfit: 0,
      turnDone: Object.fromEntries(ids.map((id) => [id, (balances[id] ?? 0) <= 0])),
      maxStreak: Object.fromEntries(ids.map((id) => [id, 0])),
      lastResult: null, betSel: 0, log: [], result: null, round: opts.round || 0,
    };
    st.betSel = betOptions(st, ids[0])[0] || 0;
    st.log.push({ t: `📈 하이로우 시작! 기본 베팅 ${st.unit.toLocaleString()}코인`, k: 'info' });
    if (st.turnDone[ids[0]]) { if (!nextPlayer(st)) finish(st); }
    else st.log.push({ t: `👉 ${st.names[ids[0]]} 님 차례!`, k: 'info' });
    return st;
  },

  actorId(st) {
    if (st.phase === 'done') return null;
    return st.ids[st.curIdx];
  },

  action(st, pid, a) {
    if (st.phase === 'done') return { ok: false };
    if (this.actorId(st) !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const nm = st.names[pid];
    const stack = st.stack[pid] || 0;

    if (st.phase === 'choice') {
      if (a.type === 'bank') {
        st.turnDone[pid] = true;
        st.log.push({ t: `🏦 ${nm} 님이 뱅크! 이번 턴 수익 ${st.runProfit > 0 ? '+' : ''}${st.runProfit.toLocaleString()}코인을 챙겼어요.`, k: 'good' });
        if (!nextPlayer(st)) finish(st);
        return { ok: true };
      }
      if (a.type === 'again') {
        st.phase = 'guess';
        st.betSel = Math.min(betOptions(st, pid)[0] || 0, Math.max(st.unit, st.betSel || 0)) || (betOptions(st, pid)[0] || 0);
        return { ok: true };
      }
      return { ok: false };
    }

    if (a.type === 'setBet') {
      const amt = Math.round(Number(a.amount) || 0);
      if (amt < 1 || amt > stack) return { ok: false, error: '낼 수 없는 금액이에요.' };
      st.betSel = amt;
      return { ok: true };
    }

    if (a.type === 'guess') {
      const dir = a.dir;
      if (!['high', 'low', 'same'].includes(dir)) return { ok: false };
      const bet = Math.round(Number(a.bet ?? st.betSel) || 0);
      if (bet < 1 || bet > stack) return { ok: false, error: '베팅 금액을 확인해 주세요.' };
      const prev = getCard(st.curCard);
      if (dir === 'high' && prev.r === 14) return { ok: false, error: 'A 다음에는 더 높은 카드가 없어요!' };
      if (dir === 'low' && prev.r === 2) return { ok: false, error: '2 다음에는 더 낮은 카드가 없어요!' };
      const next = drawCard(st);
      const nc = getCard(next);
      const win = dir === 'high' ? nc.r > prev.r : dir === 'low' ? nc.r < prev.r : nc.r === prev.r;
      st.curCard = next;
      if (win) {
        const profit = profitFor(bet, dir, st.streak);
        st.stack[pid] = stack + profit;
        st.runProfit += profit;
        st.streak += 1;
        st.maxStreak[pid] = Math.max(st.maxStreak[pid] || 0, st.streak);
        st.lastResult = { win: true, prev: prev.id, next, dir, bet, profit, streak: st.streak };
        st.log.push({ t: `✅ ${nm} 님 ${dir === 'high' ? '높음' : dir === 'low' ? '낮음' : '같은 숫자'} 적중! ${cardName(prev.id)} → ${cardName(next)} · +${profit.toLocaleString()}코인 (${st.streak}연승)`, k: 'good' });
        st.phase = 'choice';
        return { ok: true };
      }
      st.stack[pid] = stack - bet;
      st.runProfit -= bet;
      st.lastResult = { win: false, prev: prev.id, next, dir, bet, profit: -bet, streak: 0 };
      st.log.push({ t: `❌ ${nm} 님 ${dir === 'high' ? '높음' : dir === 'low' ? '낮음' : '같은 숫자'} 실패… ${cardName(prev.id)} → ${cardName(next)} · −${bet.toLocaleString()}코인`, k: 'bad' });
      st.turnDone[pid] = true;
      st.streak = 0;
      if (!nextPlayer(st)) finish(st);
      return { ok: true };
    }
    return { ok: false };
  },

  bot(st) {
    if (st.phase === 'done') return null;
    const pid = st.ids[st.curIdx];
    const stack = st.stack[pid] || 0;
    if (st.phase === 'choice') {
      if (st.streak >= 2 || st.runProfit >= st.unit * 3) return { type: 'bank' };
      return Math.random() < 0.6 ? { type: 'again' } : { type: 'bank' };
    }
    const r = getCard(st.curCard).r;
    // 다음 카드가 높을 확률 vs 낮을 확률 (덱 52장 기준)
    const higher = (14 - r) * 4, lower = (r - 2) * 4;
    let dir;
    if (r === 14) dir = 'low';
    else if (r === 2) dir = 'high';
    else if (higher === lower) dir = Math.random() < 0.5 ? 'high' : 'low';
    else dir = higher > lower ? 'high' : 'low';
    const opts = betOptions(st, pid);
    let bet = Math.min(st.unit * (st.streak >= 1 ? 2 : 1), stack);
    if (!opts.includes(bet)) bet = opts[0] || 0;
    return { type: 'guess', dir, bet };
  },

  view(st, viewerId) {
    const cur = st.ids[st.curIdx];
    return {
      phase: st.phase, players: st.players, me: viewerId,
      actorId: this.actorId(st), curId: cur, curCard: st.curCard, deckCount: st.deck.length,
      stack: st.stack, streak: st.streak, runProfit: st.runProfit, turnDone: st.turnDone,
      lastResult: st.lastResult, betSel: st.betSel,
      betOpts: this.actorId(st) ? betOptions(st, cur) : [],
      unit: st.unit, log: st.log.slice(-20), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const myTurn = view.actorId === me && view.phase !== 'done';
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const chips = view.players.map((p) => {
      const on = p.id === view.actorId;
      const done = view.turnDone[p.id];
      return `<div class="pchip ${on ? 'on' : ''} ${done ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">🪙 ${(view.stack[p.id] || 0).toLocaleString()}</span>
        ${done ? '<span class="mini-tag">턴 완료</span>' : ''}
      </div>`;
    }).join('');

    const cur = getCard(view.curCard);
    const lr = view.lastResult;
    const dirIcon = lr ? (lr.dir === 'high' ? '⬆️ 높음' : lr.dir === 'low' ? '⬇️ 낮음' : '🟰 같은 숫자') : '';
    const resultBox = lr ? `<div class="hl-result ${lr.win ? 'win' : 'lose'}">
        <span class="hl-prev">${pCard(lr.prev, { cls: 'mini' })}</span>
        <span class="hl-arrow">${dirIcon} →</span>
        <span class="hl-next">${pCard(lr.next, { cls: 'mini' })}</span>
        <span class="hl-text">${lr.win ? `✅ 성공! +${lr.profit.toLocaleString()}코인 · ${lr.streak}연승 🔥` : `❌ 실패 −${Math.abs(lr.profit).toLocaleString()}코인`}</span>
      </div>` : '';

    let bar = '';
    if (view.phase === 'done') bar = '<div class="turn-line">🎉 게임 끝!</div>';
    else if (myTurn && view.phase === 'guess') {
      const r = cur.r;
      const opts = view.betOpts;
      const betChips = opts.map((v) => `<button class="btn btn-bet ${view.betSel === v ? 'sel' : ''}" data-act='${esc(JSON.stringify({ type: 'setBet', amount: v }))}'>${v.toLocaleString()}</button>`).join('');
      bar = `
        <div class="action-note">💰 내 코인 ${(view.stack[me] || 0).toLocaleString()} ${view.streak > 0 ? `· 🔥 ${view.streak}연승 (보너스 +${Math.min(view.streak, 4) * 0.5}배)` : ''}</div>
        <div class="hl-bet-row"><span class="hl-bet-label">건 코인</span>${betChips}</div>
        <div class="btn-row hl-dir-row">
          <button class="btn btn-peach dir" ${r === 14 ? 'disabled' : ''} data-act='${esc(JSON.stringify({ type: 'guess', dir: 'high', bet: view.betSel }))}'>⬆️ 높음</button>
          <button class="btn btn-sage dir" ${r === 2 ? 'disabled' : ''} data-act='${esc(JSON.stringify({ type: 'guess', dir: 'low', bet: view.betSel }))}'>⬇️ 낮음</button>
          <button class="btn btn-primary dir" data-act='${esc(JSON.stringify({ type: 'guess', dir: 'same', bet: view.betSel }))}'>🟰 같은 숫자 <small>4배</small></button>
        </div>`;
    } else if (myTurn && view.phase === 'choice') {
      bar = `
        <div class="action-note">✅ 성공! 이번 턴 수익 <b>+${view.runProfit.toLocaleString()}코인</b> · 🔥 ${view.streak}연승</div>
        <div class="btn-row">
          <button class="btn btn-sage big" data-act='${esc(JSON.stringify({ type: 'bank' }))}'>🏦 뱅크 (코인 챙기기)</button>
          <button class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'again' }))}'>🔥 한 번 더!</button>
        </div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    }

    root.innerHTML = `
      <div class="game-board hl-board felt">
        <div class="pchips">${chips}</div>
        <div class="hl-table">
          <div class="hl-card">${pCard(view.curCard, { cls: 'big' })}</div>
          <div class="hl-meta">
            <span class="hl-rank">지금 카드: <b>${cardName(view.curCard)}</b></span>
            <span class="hl-deck">남은 카드 ${view.deckCount}장</span>
          </div>
        </div>
        ${resultBox}
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
