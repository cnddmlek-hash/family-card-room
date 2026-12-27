// 블랙잭 (21) — 1~6인 vs 딜러. 코인 베팅, 히트/스탠드/더블다운, 블랙잭 1.5배
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { deck52, getCard, cardName, pCard, cardBackSVG, bjValue, rankOf } from '../cards.js';

const OUTCOME_LABEL = { win: '승리 🎉', lose: '패배', push: '무승부 (돌려받음)', blackjack: '블랙잭! 🃏', bust: '버스트 💥' };

function betOptions(st, pid) {
  const stack = st.stack[pid] || 0;
  const raw = [1000, 5000, 10000, 25000, stack];
  const out = [];
  for (const v of raw) { const x = Math.min(v, stack); if (x >= 100 && !out.includes(x)) out.push(x); }
  return out;
}

function nextBettor(st, from = -1) {
  for (let i = from + 1; i < st.ids.length; i++) {
    const id = st.ids[i];
    if (st.status[id] === 'betting') { st.betIdx = i; return true; }
  }
  return false;
}
function nextPlayer(st, from = -1) {
  for (let i = from + 1; i < st.ids.length; i++) {
    const id = st.ids[i];
    if (st.status[id] === 'playing') { st.playIdx = i; return true; }
  }
  return false;
}

function deal(st) {
  st.deck = shuffle(deck52());
  st.hands = {}; st.dealer = [];
  for (const id of st.ids) {
    if (st.status[id] === 'skip') continue;
    const c1 = st.deck.pop(), c2 = st.deck.pop();
    st.hands[id] = [c1, c2];
    const v = bjValue(st.hands[id]).total;
    st.status[id] = v === 21 ? 'blackjack' : 'playing';
    if (v === 21) st.log.push({ t: `🃏 ${st.names[id]} 님 블랙잭!`, k: 'bonus' });
  }
  st.dealer = [st.deck.pop(), st.deck.pop()];
  st.dealerRevealed = false;
  st.phase = 'play';
  st.log.push({ t: '🎴 카드를 나눠 줬어요! 딜러의 두 번째 카드는 숨겨져 있어요.', k: 'info' });
  if (!nextPlayer(st, -1)) dealerPlay(st);
}

function dealerPlay(st) {
  st.dealerRevealed = true;
  st.phase = 'dealer';
  let guard = 0;
  while (bjValue(st.dealer).total < 17 && guard++ < 10) st.dealer.push(st.deck.pop());
  st.log.push({ t: `🎩 딜러: ${st.dealer.map(cardName).join(' ')} → ${bjValue(st.dealer).total}점`, k: 'info' });
  settle(st);
}

function settle(st) {
  const db = bjValue(st.dealer);
  const dNat = st.dealer.length === 2 && db.total === 21;
  st.results = {};
  for (const id of st.ids) {
    if (st.status[id] === 'skip') continue;
    const hand = st.hands[id];
    const pb = bjValue(hand);
    const bet = st.bets[id];
    let outcome, payout = 0;
    if (st.status[id] === 'bust') { outcome = 'bust'; payout = 0; }
    else if (st.status[id] === 'blackjack') {
      if (dNat) { outcome = 'push'; payout = bet; }
      else { outcome = 'blackjack'; payout = bet + Math.floor(bet * 1.5); }
    } else if (dNat) { outcome = 'lose'; payout = 0; }
    else if (db.total > 21) { outcome = 'win'; payout = bet * 2; }
    else if (db.total > pb.total) { outcome = 'lose'; payout = 0; }
    else if (db.total === pb.total) { outcome = 'push'; payout = bet; }
    else { outcome = 'win'; payout = bet * 2; }
    st.stack[id] = (st.stack[id] || 0) + payout;
    st.results[id] = { outcome, bet, payout, total: pb.total, natural: st.status[id] === 'blackjack' };
    const net = payout - bet;
    st.log.push({ t: `${st.names[id]} 님 ${OUTCOME_LABEL[outcome]} · ${pb.total}점 · ${net > 0 ? '+' : ''}${net.toLocaleString()}코인`, k: net > 0 ? 'good' : net < 0 ? 'bad' : 'info' });
  }
  st.phase = 'done';
  const deltas = {};
  for (const id of st.ids) deltas[id] = (st.stack[id] || 0) - (st.startBalances[id] || 0);
  const active = st.ids.filter((id) => st.status[id] !== 'skip');
  const ranking = active.slice().sort((a, b) => deltas[b] - deltas[a]);
  const best = active.length ? Math.max(...active.map((id) => deltas[id])) : 0;
  const winners = best > 0 ? active.filter((id) => deltas[id] === best) : [];
  st.result = {
    emoji: '🃏', title: '블랙잭 결과', winners, ranking, deltas,
    lines: ranking.map((id) => {
      const r = st.results[id];
      return `${st.names[id]} — ${OUTCOME_LABEL[r.outcome]} (${r.total}점) · ${deltas[id] > 0 ? '+' : ''}${deltas[id].toLocaleString()}코인`;
    }),
  };
}

export default {
  id: 'blackjack',
  name: '블랙잭',
  emoji: '🃏',
  tagline: '21을 넘지 않게 딜러와 승부!',
  desc: '코인을 걸고 딜러와 21을 겨뤄요. 히트·스탠드·더블다운, 블랙잭은 1.5배!',
  minPlayers: 1, maxPlayers: 6, solo: true, betting: true,
  options: [],
  rules: [
    '각자 코인을 베팅하고 카드 두 장을 받아요. 딜러는 한 장을 숨깁니다.',
    '카드 합이 21을 넘지 않으면서 딜러보다 높으면 승리! A는 1 또는 11, J·Q·K는 10.',
    '히트(한 장 더) / 스탠드(멈추기) / 더블다운(처음 두 장에서만, 베팅 두 배 + 한 장).',
    '처음 두 장으로 21이면 블랙잭! 베팅의 1.5배를 받아요. 딜러는 16 이하면 계속 뽑아요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const balances = opts.balances || {};
    const st = {
      phase: 'bet', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      stack: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      bets: {}, hands: {}, dealer: [], deck: [], status: {}, results: {},
      betIdx: 0, playIdx: 0, dealerRevealed: false, log: [], result: null, round: opts.round || 0,
    };
    for (const id of ids) { st.status[id] = (st.stack[id] || 0) >= 100 ? 'betting' : 'skip'; if (st.status[id] === 'skip') st.log.push({ t: `${st.names[id]} 님은 코인이 부족해 이번 판을 건너뜁니다.`, k: 'bad' }); }
    st.log.push({ t: '🃏 블랙잭 시작! 베팅할 코인을 골라 주세요.', k: 'info' });
    if (!nextBettor(st, -1)) deal(st);
    return st;
  },

  actorId(st) {
    if (st.phase === 'bet') return st.ids[st.betIdx];
    if (st.phase === 'play') return st.ids[st.playIdx];
    return null;
  },

  action(st, pid, a) {
    if (st.phase === 'bet') {
      if (this.actorId(st) !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
      if (a.type !== 'bet') return { ok: false };
      const amt = Math.round(Number(a.amount) || 0);
      if (amt < 100 || amt > (st.stack[pid] || 0)) return { ok: false, error: '베팅 금액을 확인해 주세요.' };
      st.stack[pid] -= amt;
      st.bets[pid] = amt;
      st.status[pid] = 'betted';
      st.log.push({ t: `${st.names[pid]} 님이 ${amt.toLocaleString()}코인 베팅`, k: 'info' });
      if (!nextBettor(st, st.betIdx)) deal(st);
      return { ok: true };
    }
    if (st.phase === 'play') {
      if (this.actorId(st) !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
      const hand = st.hands[pid];
      const nm = st.names[pid];
      if (a.type === 'hit') {
        hand.push(st.deck.pop());
        const v = bjValue(hand);
        if (v.total > 21) {
          st.status[pid] = 'bust';
          st.log.push({ t: `💥 ${nm} 님 버스트! ${v.total}점`, k: 'bad' });
        } else {
          st.log.push({ t: `${nm} 님 히트 → ${v.total}점`, k: 'info' });
          if (v.total === 21) { st.status[pid] = 'stand'; st.log.push({ t: `${nm} 님 21점! 자동 스탠드`, k: 'good' }); }
        }
      } else if (a.type === 'stand') {
        st.status[pid] = 'stand';
        st.log.push({ t: `${nm} 님 스탠드 (${bjValue(hand).total}점)`, k: 'info' });
      } else if (a.type === 'double') {
        if (hand.length !== 2) return { ok: false, error: '더블다운은 처음 두 장에서만 가능해요.' };
        const bet = st.bets[pid];
        if ((st.stack[pid] || 0) < bet) return { ok: false, error: '코인이 부족해 더블다운을 할 수 없어요.' };
        st.stack[pid] -= bet; st.bets[pid] = bet * 2;
        hand.push(st.deck.pop());
        const v = bjValue(hand);
        st.status[pid] = v.total > 21 ? 'bust' : 'stand';
        st.log.push({ t: `${nm} 님 더블다운! 베팅 ${(bet * 2).toLocaleString()}코인 → ${v.total}점${v.total > 21 ? ' (버스트 💥)' : ''}`, k: v.total > 21 ? 'bad' : 'good' });
      } else return { ok: false };
      if (!nextPlayer(st, st.playIdx)) dealerPlay(st);
      return { ok: true };
    }
    return { ok: false };
  },

  bot(st) {
    if (st.phase === 'bet') {
      const pid = st.ids[st.betIdx];
      const opts = betOptions(st, pid);
      if (!opts.length) return null;
      const cap = Math.floor((st.stack[pid] || 0) * 0.1);
      const pick = opts.filter((v) => v <= Math.max(1000, cap)).pop() || opts[0];
      return { type: 'bet', amount: pick };
    }
    if (st.phase === 'play') {
      const pid = st.ids[st.playIdx];
      const hand = st.hands[pid];
      const v = bjValue(hand);
      if (hand.length === 2 && (st.stack[pid] || 0) >= st.bets[pid] && v.total >= 10 && v.total <= 11) return { type: 'double' };
      if (v.total >= 17 || (v.total === 16 && Math.random() < 0.3)) return { type: 'stand' };
      return { type: 'hit' };
    }
    return null;
  },

  view(st, viewerId) {
    const dealerRevealed = st.dealerRevealed || st.phase === 'done';
    const dealerCards = st.dealer.map((c, i) => (i === 1 && !dealerRevealed ? null : c));
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId: this.actorId(st),
      stack: st.stack, bets: st.bets, status: st.status, hands: st.hands, results: st.results,
      dealer: dealerCards, dealerTotal: dealerRevealed ? bjValue(st.dealer).total : bjValue([st.dealer[0]]).total,
      dealerRevealed, deckCount: st.deck.length,
      betOpts: st.phase === 'bet' ? betOptions(st, st.ids[st.betIdx]) : [],
      myTotal: viewerId && st.hands[viewerId] ? bjValue(st.hands[viewerId]).total : 0,
      log: st.log.slice(-20), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const myTurn = view.actorId === me && (view.phase === 'bet' || view.phase === 'play');
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const dealerCards = view.dealer.map((c) => (c ? pCard(c, { cls: 'md' }) : `<span class="pcard md">${cardBackSVG()}</span>`)).join('');
    const chips = view.players.map((p) => {
      const on = p.id === view.actorId;
      const stt = view.status[p.id];
      const tag = stt === 'blackjack' ? '🃏 블랙잭' : stt === 'bust' ? '💥 버스트' : stt === 'stand' ? '✋ 스탠드' : stt === 'skip' ? '건너뜀' : '';
      const total = view.hands[p.id] ? bjValue(view.hands[p.id]).total : null;
      return `<div class="pchip ${on ? 'on' : ''} ${['bust', 'skip'].includes(stt) ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">🪙 ${(view.stack[p.id] || 0).toLocaleString()}${view.bets[p.id] ? ` · 베팅 ${view.bets[p.id].toLocaleString()}` : ''}</span>
        ${total !== null ? `<span class="mini-tag">${total}점</span>` : ''}${tag ? `<span class="mini-tag ${stt === 'bust' ? 'warn' : ''}">${tag}</span>` : ''}
      </div>`;
    }).join('');

    const allHands = view.phase === 'done'
      ? `<div class="bj-allhands">${view.players.filter((p) => view.hands[p.id]).map((p) => {
          const r = view.results[p.id] || {};
          const tot = bjValue(view.hands[p.id]).total;
          return `<div class="bj-handrow ${r.outcome && ['win', 'blackjack'].includes(r.outcome) ? 'win' : ''}">
            <span class="bj-who">${esc(p.emoji)} ${esc(p.name)} <b>${tot}점</b> · ${esc(OUTCOME_LABEL[r.outcome] || '')}</span>
            <span class="bj-cards">${view.hands[p.id].map((c) => pCard(c, { cls: 'sm' })).join('')}</span>
          </div>`;
        }).join('')}</div>` : '';

    const myHand = me && view.hands[me] ? view.hands[me].map((c) => pCard(c, { cls: 'md' })).join('') : '';

    let bar = '';
    if (view.phase === 'done') bar = '<div class="turn-line">🎉 판이 끝났어요!</div>';
    else if (view.phase === 'bet' && myTurn) {
      bar = `<div class="action-note">💰 내 코인 ${(view.stack[me] || 0).toLocaleString()} · 얼마를 걸까요?</div>
        <div class="btn-row">${view.betOpts.map((v) => `<button class="btn btn-primary betbtn" data-act='${esc(JSON.stringify({ type: 'bet', amount: v }))}'>${v.toLocaleString()}코인</button>`).join('')}</div>`;
    } else if (view.phase === 'play' && myTurn) {
      const canDouble = view.hands[me].length === 2 && (view.stack[me] || 0) >= view.bets[me];
      bar = `<div class="action-note">🃏 내 카드 <b>${view.myTotal}점</b> · 무엇을 할까요?</div>
        <div class="btn-row">
          <button class="btn btn-sage big" data-act='${esc(JSON.stringify({ type: 'hit' }))}'>🃏 히트</button>
          <button class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'stand' }))}'>✋ 스탠드</button>
          <button class="btn btn-peach" ${canDouble ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'double' }))}'>✌️ 더블다운</button>
        </div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    }

    root.innerHTML = `
      <div class="game-board bj-board felt">
        <div class="pchips">${chips}</div>
        <div class="bj-dealer">
          <div class="bj-dealer-label">🎩 딜러 <span class="eval-pill">${view.dealerTotal}점${view.dealerRevealed ? '' : ' + ?'}</span></div>
          <div class="bj-dealer-cards">${dealerCards}</div>
        </div>
        <div class="myhand-wrap">
          <div class="hand-label">내 카드 ${me && view.hands[me] ? `<span class="eval-pill">${view.myTotal}점</span>` : ''}</div>
          <div class="hand-row">${myHand || '<div class="empty-note">아직 카드가 없어요</div>'}</div>
        </div>
        ${allHands}
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
