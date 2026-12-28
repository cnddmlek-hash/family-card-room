// 도둑잡기 (올드메이드) — 52장 + 조커 1장, 2~6인
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { deck52, cardName, getCard, pCard, cardBackSVG } from '../cards.js';
import { sortHandForDisplay, sortButtonHtml } from '../cardsort.js';

const BONUS = 3000;

function active(st, id) { return (st.hands[id] || []).length > 0; }
function activeIds(st) { return st.ids.filter((id) => active(st, id)); }

function finish(st) {
  const left = activeIds(st);
  const ranking = [...st.finished, ...left];
  const doduk = left[0];
  const winners = [ranking[0]];
  const deltas = {};
  st.ids.forEach((id) => { deltas[id] = id === winners[0] ? BONUS : 0; });
  st.phase = 'done';
  st.result = {
    emoji: '🃏',
    title: '도둑잡기 끝!',
    winners, ranking, deltas, bonus: BONUS, doduk,
    lines: ranking.map((id, i) => {
      if (i === ranking.length - 1 && st.ids.length > 1) return `${i + 1}위 · ${st.names[id]} — 🃏 조커(도둑)!`;
      return `${i + 1}위 · ${st.names[id]} — 골인!`;
    }),
  };
  st.log.push({ t: `${st.names[doduk]} 님이 조커(도둑)를 들고 있어요! 🃏`, k: 'bad' });
}

export default {
  id: 'oldmaid',
  name: '도둑잡기',
  emoji: '🃏',
  tagline: '조커를 피해 카드를 다 털어요',
  desc: '옆 사람의 손에서 카드를 한 장씩 뽑아 같은 숫자 짝을 버려요. 조커를 마지막에 들고 있으면 도둑!',
  minPlayers: 2, maxPlayers: 6, solo: false, betting: false,
  options: [],
  rules: [
    '모두 카드를 나눠 갖고, 같은 숫자 짝은 바로 버려요.',
    '차례가 되면 다음 사람의 손에서 카드 한 장을 골라 뽑아요.',
    '뽑은 카드로 짝이 맞으면 그것도 버려요.',
    '먼저 카드를 다 털면 골인! 조커를 가진 사람이 마지막 도둑.',
    '1등에게 우승 보너스 +3,000코인!',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const hands = Object.fromEntries(ids.map((id) => [id, []]));
    const deck = shuffle([...deck52(), 'BJ']);
    deck.forEach((c, i) => hands[ids[i % ids.length]].push(c));
    // 같은 숫자 짝 자동 버리기
    const pairsInfo = [];
    for (const id of ids) {
      const cnt = {};
      for (const c of hands[id]) { const r = getCard(c).r; if (r > 0) cnt[r] = (cnt[r] || 0) + 1; }
      const drop = {};
      let n = 0;
      for (const r in cnt) { const pairs = Math.floor(cnt[r] / 2); drop[r] = pairs * 2; n += pairs; }
      if (n > 0) {
        const keep = [];
        for (const c of hands[id]) {
          const r = getCard(c).r;
          if (r > 0 && drop[r] > 0) { drop[r]--; continue; }
          keep.push(c);
        }
        hands[id] = keep;
        pairsInfo.push(`${players.find((p) => p.id === id).name} ${n}쌍`);
      }
    }
    const st = {
      phase: 'play', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      hands, finished: [], lastPick: null, log: [], result: null, round: opts.round || 0,
    };
    if (pairsInfo.length) st.log.push({ t: `처음 받은 짝을 버렸어요 — ${pairsInfo.join(', ')}`, k: 'info' });
    // 시작할 사람: 아직 카드가 있는 첫 사람
    const firstActive = activeIds(st);
    st.curIdx = ids.indexOf(firstActive[0]);
    if (firstActive.length <= 1) finish(st);
    else st.log.push({ t: `${st.names[ids[st.curIdx]]} 님이 먼저 시작!`, k: 'info' });
    return st;
  },

  actorId(st) { return st.phase === 'done' ? null : st.ids[st.curIdx]; },

  _targetIdx(st) {
    const n = st.ids.length;
    for (let k = 1; k <= n; k++) {
      const j = (st.curIdx + k) % n;
      if (active(st, st.ids[j]) && j !== st.curIdx) return j;
    }
    return -1;
  },

  action(st, pid, a) {
    if (st.phase !== 'play') return { ok: false };
    if (st.ids[st.curIdx] !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    if (a.type !== 'pick') return { ok: false };
    const ti = this._targetIdx(st);
    if (ti < 0) { finish(st); return { ok: true }; }
    const target = st.ids[ti];
    const th = st.hands[target];
    const i = Number(a.i);
    if (!(i >= 0 && i < th.length)) return { ok: false, error: '카드를 골라 주세요.' };

    const card = th.splice(i, 1)[0];
    const hand = st.hands[pid];
    hand.push(card);
    // 짝 확인
    const r = getCard(card).r;
    let paired = false;
    if (r > 0) {
      const mi = hand.findIndex((c, idx) => idx !== hand.length - 1 && getCard(c).r === r);
      if (mi >= 0) {
        const mate = hand[mi];
        hand.splice(hand.length - 1, 1);
        hand.splice(mi, 1);
        paired = true;
        st.log.push({ t: `${st.names[pid]} 님이 ${cardName(card)}·${cardName(mate)} 짝을 버렸어요!`, k: 'good' });
      }
    }
    if (!paired) st.log.push({ t: `${st.names[pid]} 님이 ${st.names[target]} 님에게서 카드 한 장을 뽑았어요.`, k: 'info' });
    st.lastPick = { picker: pid, target, paired };

    if (hand.length === 0) {
      st.finished.push(pid);
      st.log.push({ t: `${st.names[pid]} 님 골인! 🎉`, k: 'good' });
    }
    if (th.length === 0 && target !== pid && !st.finished.includes(target)) {
      st.finished.push(target);
      st.log.push({ t: `${st.names[target]} 님도 골인! 🎉`, k: 'good' });
    }
    const left = activeIds(st);
    if (left.length <= 1) { finish(st); return { ok: true }; }

    // 다음 차례: 뽑힌 사람(target)이 다음에 뽑는다. 카드가 없으면 그 다음 사람.
    let ni = ti;
    if (!active(st, target)) {
      const n = st.ids.length;
      for (let k = 1; k <= n; k++) { const j = (ti + k) % n; if (active(st, st.ids[j])) { ni = j; break; } }
    }
    st.curIdx = ni;
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    const ti = this._targetIdx(st);
    if (ti < 0) return null;
    const len = st.hands[st.ids[ti]].length;
    return { type: 'pick', i: Math.floor(Math.random() * len) };
  },

  view(st, viewerId) {
    const ti = st.phase === 'done' ? -1 : this._targetIdx(st);
    const counts = Object.fromEntries(st.ids.map((id) => [id, (st.hands[id] || []).length]));
    return {
      phase: st.phase, players: st.players, me: viewerId,
      actorId: st.phase === 'done' ? null : st.ids[st.curIdx],
      myHand: viewerId && st.hands[viewerId] ? st.hands[viewerId].slice() : [],
      counts, targetId: ti >= 0 ? st.ids[ti] : null, targetCount: ti >= 0 ? counts[st.ids[ti]] : 0,
      finished: st.finished.slice(), lastPick: st.lastPick, log: st.log.slice(-20), result: st.result,
      curName: st.names[st.ids[st.curIdx]],
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const seat = (p) => {
      const isCur = p.id === view.actorId;
      const isTarget = p.id === view.targetId;
      const fin = view.finished.includes(p.id);
      const cnt = view.counts[p.id] || 0;
      return `<div class="pchip ${isCur ? 'on' : ''} ${fin ? 'out' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">${fin ? '🎉 골인' : '🎴 ' + cnt}</span>
        ${isTarget ? '<span class="mini-tag">고르는 중</span>' : ''}
      </div>`;
    };
    const seats = view.players.map(seat).join('');
    let myHand = '';
    if (me && view.phase !== 'done') {
      myHand = view.myHand.length
        ? sortHandForDisplay('oldmaid', view.myHand).map((c) => pCard(c)).join('')
        : '<div class="empty-note">내 카드를 모두 털었어요! 🎉</div>';
    }
    let center = '';
    if (view.phase === 'done') {
      center = '<div class="turn-line">🃏 게임 끝! 결과를 확인하세요.</div>';
    } else if (view.actorId === me && view.targetId) {
      const backs = Array.from({ length: view.targetCount }, (_, i) =>
        `<button class="pickcard" ${actAttr({ type: 'pick', i })} aria-label="카드 ${i + 1} 뽑기">${cardBackSVG()}</button>`).join('');
      center = `
        <div class="pick-title">👉 <b>${esc(nameOf(view.targetId))}</b> 님의 손에서 카드 한 장을 뽑으세요!</div>
        <div class="pickrow">${backs}</div>`;
    } else {
      center = `<div class="turn-line">⏳ <b>${esc(nameOf(view.actorId))}</b> 님이 <b>${esc(nameOf(view.targetId))}</b> 님에게서 카드를 뽑는 중…</div>`;
    }
    root.innerHTML = `
      <div class="game-board oldmaid-board">
        <div class="pchips">${seats}</div>
        ${center}
        <div class="myhand-wrap">
          <div class="hand-label">내 손패 ${me ? `(${view.myHand.length}장) ${sortButtonHtml('oldmaid')}` : ''}</div>
          <div class="hand-row">${myHand}</div>
        </div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};

function actAttr(o) { return `data-act='${esc(JSON.stringify(o))}'`; }
