// 원카드 — 2~6인 (52장 + 조커 2장). 2=+2, A=+3, 흑조커=+5, 컬러조커=+7 / 7=무늬 지정 / J=건너뛰기 / Q=역방향 / K=한 번 더
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { deck54, getCard, cardName, SUITS, pCard, cardBackSVG } from '../cards.js';
import { sortHandForDisplay, sortButtonHtml } from '../cardsort.js';

const BONUS = 3000;
const SUIT_LIST = ['S', 'H', 'D', 'C'];
const mod = (a, n) => ((a % n) + n) % n;

export function attackVal(cardId) {
  const c = getCard(cardId);
  if (!c) return 0;
  if (c.joker) return c.joker === 'black' ? 5 : 7;
  if (c.r === 2) return 2;
  if (c.r === 14) return 3;
  return 0;
}
const isSeven = (id) => getCard(id).r === 7;
const topId = (st) => st.discard[st.discard.length - 1];
// 7을 낼 때만 바뀌는 '지정 무늬' (없으면 null → 바닥 카드의 무늬를 따라간다)
export function requiredSuit(st) {
  if (st.suitOverride) return st.suitOverride;
  const top = getCard(topId(st));
  return top && !top.joker ? top.s : null;
}

export function isPlayable(st, cardId) {
  const c = getCard(cardId);
  if (!c) return false;
  if (attackVal(cardId) > 0) return true;
  if (isSeven(cardId)) return true;
  const top = getCard(topId(st));
  if (!top) return false;
  if (top.joker) return true;               // 바닥이 조커면 아무 카드나 낼 수 있음
  if (st.suitOverride) {                     // 7로 무늬를 바꿨을 때만 지정 무늬 적용
    if (c.s === st.suitOverride) return true;
    return c.r === top.r;
  }
  return c.s === top.s || c.r === top.r;     // 기본: 바닥과 같은 무늬 또는 같은 숫자
}

function drawCards(st, pid, count) {
  let drawn = 0;
  for (let k = 0; k < count; k++) {
    if (!st.deck.length) {
      if (st.discard.length <= 1) break;
      const top = st.discard[st.discard.length - 1];
      st.deck = shuffle(st.discard.slice(0, -1));   // 덱이 비면 바닥 맨 위 카드 밑의 discard 더미를 다시 섞는다
      st.discard = [top];
      st.log.push({ t: '덱이 비어서 낸 카드 더미를 다시 섞었어요.', k: 'info' });
    }
    if (!st.deck.length) break;
    st.hands[pid].push(st.deck.pop());
    drawn++;
  }
  syncOneCard(st);
  return drawn;
}

// 원카드 안전 상태: 1장이 아니면 항상 초기화(false), 1장일 때만 선언해야 safe=true가 된다
export function syncOneCard(st) {
  if (!st.oneCardSafe) st.oneCardSafe = {};
  for (const id of st.ids) {
    if ((st.hands[id] || []).length !== 1) st.oneCardSafe[id] = false;
    else if (st.oneCardSafe[id] !== true) st.oneCardSafe[id] = false;
  }
  return st.oneCardSafe;
}
// 1장 남았는데 아직 “원카드!”를 안 외친 사람들
export function oneCardUnsafeIds(st) {
  syncOneCard(st);
  return st.ids.filter((id) => (st.hands[id] || []).length === 1 && !st.oneCardSafe[id]);
}

function finish(st, winner) {
  const ranking = [winner, ...st.ids.filter((id) => id !== winner).sort((a, b) => st.hands[a].length - st.hands[b].length)];
  const deltas = {};
  st.ids.forEach((id) => { deltas[id] = id === winner ? BONUS : 0; });
  st.phase = 'done';
  st.result = {
    emoji: '🃏', title: '원카드 끝!', winners: [winner], ranking, deltas, bonus: BONUS,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — 남은 카드 ${st.hands[id].length}장`),
  };
  st.log.push({ t: `${st.names[winner]} 님이 먼저 카드를 다 냈어요! 🎉`, k: 'bonus' });
}

export default {
  id: 'onecard',
  name: '원카드',
  emoji: '🃏',
  tagline: '무늬·숫자를 맞춰 먼저 내면 승리!',
  desc: '같은 무늬나 같은 숫자를 내세요. 공격 카드(2·A·조커)와 기능 카드(7·J·Q·K)로 한방에 뒤집어요.',
  minPlayers: 2, maxPlayers: 6, solo: false, betting: false,
  options: [],
  rules: [
    '바닥의 카드와 같은 무늬 또는 같은 숫자를 내세요. (7과 공격 카드는 언제나 낼 수 있어요)',
    '2=+2장, A=+3장, 흑조커=+5장, 컬러조커=+7장 공격! 다음 사람이 공격 카드로 받아치거나 뽑아요.',
    '7=무늬 지정, J=다음 사람 건너뛰기, Q=방향 반전, K=한 번 더!',
    '카드가 1장 남으면 🚨 원카드! 버튼으로 바로 외치세요. 안 외치고 넘기면 다른 사람 누구나 🚨 원카드! 버튼으로 잡을 수 있고, 잡힌 사람은 카드 +1장 페널티!',
    '먼저 카드를 다 낸 사람이 1등! 우승 보너스 +3,000코인.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    const deck = shuffle(deck54());
    const hands = Object.fromEntries(ids.map((id) => [id, []]));
    const handSize = n >= 5 ? 6 : 7;
    for (let k = 0; k < handSize; k++) for (const id of ids) hands[id].push(deck.pop());
    const top = deck.pop();
    const st = {
      phase: 'play', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      hands, deck, discard: [top], suitOverride: null,
      pendingAttack: 0, dir: 1, curIdx: startIdx, nextIdx: (startIdx + 1) % n, suitBy: null, declarer: null,
      oneCardSafe: Object.fromEntries(ids.map((id) => [id, false])),
      starterId: ids[startIdx], starterFromWinner: hasStart,
      lastPlay: null, log: [], result: null, round: opts.round || 0, handSize,
    };
    st.log.push({ t: `${n}명 원카드 시작! 각자 ${handSize}장씩 나눴어요.`, k: 'info' });
    st.log.push({ t: `${st.names[ids[startIdx]]} 님부터 시작!${hasStart ? ' (전 판 승자)' : ''}`, k: 'info' });
    return st;
  },

  actorId(st) {
    if (st.phase === 'done') return null;
    if (st.phase === 'suit') return st.suitBy;
    if (st.phase === 'declare') return st.declarer;
    if (st.phase === 'catch') return st.ids[st.nextIdx];
    return st.ids[st.curIdx];
  },

  action(st, pid, a) {
    if (st.phase === 'done') return { ok: false };
    const n = st.ids.length;
    const ci = st.curIdx;
    const nm = st.names[pid];

    // ---- 🚨 원카드! (차례와 상관없이 누구나) ----
    // (1) 내가 1장인데 아직 안 외쳤으면 → 내가 외쳐서 보호(safe)
    // (2) 다른 사람 중 1장이고 안 외친 사람이 있으면 → 잡아서 그 사람에게 카드 +1장 페널티!
    if (a && a.type === 'onecard') {
      syncOneCard(st);
      if ((st.hands[pid] || []).length === 1 && !st.oneCardSafe[pid]) {
        st.oneCardSafe[pid] = true;
        st.log.push({ t: `${nm} 님: “원카드!” 📣`, k: 'good' });
        return { ok: true };
      }
      const unsafe = oneCardUnsafeIds(st).filter((id) => id !== pid);
      let target = a.target && unsafe.includes(a.target) ? a.target : unsafe[0];
      if (!target) return { ok: false, error: '지금 원카드를 잡을 사람이 없어요.' };
      const got = drawCards(st, target, 1);
      st.log.push({ t: `🚨 ${nm} 님이 ${st.names[target]} 님 원카드 잡았어요! (+${got}장)`, k: 'bonus' });
      return { ok: true };
    }

    if (st.phase === 'suit') {
      if (pid !== st.suitBy) return { ok: false, error: '무늬를 고르는 차례가 아니에요.' };
      if (!SUIT_LIST.includes(a.suit)) return { ok: false, error: '무늬를 골라 주세요.' };
      st.suitOverride = a.suit;
      st.log.push({ t: `${nm} 님이 7을 내고 무늬를 ${SUITS[a.suit].sym}${SUITS[a.suit].name}(으)로 바꿨어요!`, k: 'good' });
      st.suitBy = null;
      st.curIdx = st.nextIdx; st.phase = 'play';
      return { ok: true };
    }

    // phase 'play'
    if (pid !== st.ids[ci]) return { ok: false, error: '지금 차례가 아니에요.' };

    if (a.type === 'draw') {
      const count = st.pendingAttack > 0 ? st.pendingAttack : 1;
      const got = drawCards(st, pid, count);
      if (st.pendingAttack > 0) {
        st.log.push({ t: `💥 ${nm} 님이 공격을 받아 카드 ${got}장을 가져왔어요.`, k: 'bad' });
        st.pendingAttack = 0;
      } else {
        st.log.push({ t: `${nm} 님이 카드 ${got}장을 뽑았어요.`, k: 'info' });
      }
      st.curIdx = mod(ci + st.dir, n);
      return { ok: true };
    }

    if (a.type === 'play') {
      const cardId = a.card;
      const hand = st.hands[pid];
      const hi = hand.indexOf(cardId);
      if (hi < 0) return { ok: false, error: '손에 없는 카드예요.' };
      const atk = attackVal(cardId);
      if (st.pendingAttack > 0 && atk === 0) return { ok: false, error: '공격을 받아치려면 공격 카드(2·A·조커)를 내야 해요. 아니면 뽑으세요.' };
      if (!isPlayable(st, cardId)) return { ok: false, error: '지금은 낼 수 없는 카드예요.' };

      hand.splice(hi, 1);
      st.discard.push(cardId);
      st.suitOverride = null;   // 새 카드를 내면 이전 7의 지정 무늬는 끝나고 새 바닥 카드를 따라간다
      syncOneCard(st);          // 1장이 되면 oneCardSafe[pid] = false (아직 “원카드!” 안 외침) — 0장·2장 이상은 항상 초기화
      const card = getCard(cardId);
      st.lastPlay = { by: pid, card: cardId, atk };

      // 공격 누적
      if (atk > 0) {
        if (st.pendingAttack > 0) st.log.push({ t: `⚔️ ${nm} 님이 받아쳤어요! 공격 +${atk} (합계 +${st.pendingAttack + atk}장)`, k: 'good' });
        else st.log.push({ t: `⚔️ ${nm} 님이 ${cardName(cardId)} 공격! 다음 사람 +${atk}장`, k: 'good' });
        st.pendingAttack += atk;
      }

      // 다음 차례 계산
      let next;
      if (card.r === 12) { // Q
        if (n === 2) next = ci;
        else { st.dir *= -1; next = mod(ci + st.dir, n); }
        st.log.push({ t: `🔄 ${nm} 님이 Q! 방향이 바뀌었어요.`, k: 'good' });
      } else if (card.r === 11) { // J
        if (n === 2) next = ci;
        else next = mod(ci + st.dir * 2, n);
        st.log.push({ t: `⏭️ ${nm} 님이 J! ${n === 2 ? '한 번 더' : '다음 사람 건너뛰기'}`, k: 'good' });
      } else if (card.r === 13) { // K
        next = ci;
        st.log.push({ t: `➕ ${nm} 님이 K! 한 번 더 냅니다.`, k: 'good' });
      } else {
        next = mod(ci + st.dir, n);
      }
      st.nextIdx = next;

      if (hand.length === 0) { finish(st, pid); return { ok: true }; }
      if (card.r === 7) { st.phase = 'suit'; st.suitBy = pid; return { ok: true }; }
      st.curIdx = next;
      return { ok: true };
    }
    return { ok: false, error: '알 수 없는 행동이에요.' };
  },

  bot(st) {
    if (st.phase === 'done') return null;
    const cur = this.actorId(st);
    const hand = st.hands[cur] || [];
    // 봇도 원카드를 잊거나(다른 사람이 잡을 틈) 자기 차례에 늦게 외친다
    syncOneCard(st);
    if (hand.length === 1 && !st.oneCardSafe[cur]) return { type: 'onecard' };
    if (st.phase === 'play') {
      const unsafe = oneCardUnsafeIds(st).filter((id) => id !== cur);
      if (unsafe.length && Math.random() < 0.6) return { type: 'onecard', target: unsafe[0] };
    }
    if (st.phase === 'suit') {
      const cnt = { S: 0, H: 0, D: 0, C: 0 };
      for (const c of hand) { const cc = getCard(c); if (cc.s) cnt[cc.s]++; }
      const best = SUIT_LIST.slice().sort((a, b) => cnt[b] - cnt[a])[0];
      return { type: 'suit', suit: best };
    }

    if (st.pendingAttack > 0) {
      const counters = hand.filter((c) => attackVal(c) > 0);
      if (counters.length && (st.pendingAttack <= 5 || hand.length <= 3)) {
        counters.sort((a, b) => attackVal(a) - attackVal(b));
        return { type: 'play', card: counters[0] };
      }
      return { type: 'draw' };
    }
    const playable = hand.filter((c) => isPlayable(st, c));
    if (!playable.length) return { type: 'draw' };
    const plain = playable.filter((c) => attackVal(c) === 0 && !isSeven(c));
    if (plain.length) return { type: 'play', card: plain[Math.floor(Math.random() * plain.length)] };
    const sevens = playable.filter(isSeven);
    const atks = playable.filter((c) => attackVal(c) > 0);
    const n = st.ids.length;
    const nextId = st.ids[mod(st.curIdx + st.dir, n)];
    const nextCount = st.hands[nextId].length;
    if (atks.length && nextCount <= 3) {
      atks.sort((a, b) => attackVal(b) - attackVal(a));
      return { type: 'play', card: atks[0] };
    }
    if (sevens.length) return { type: 'play', card: sevens[0] };
    if (atks.length) { atks.sort((a, b) => attackVal(a) - attackVal(b)); return { type: 'play', card: atks[0] }; }
    return { type: 'draw' };
  },

  view(st, viewerId) {
    const counts = Object.fromEntries(st.ids.map((id) => [id, st.hands[id].length]));
    const top = topId(st);
    syncOneCard(st);
    const unsafe = oneCardUnsafeIds(st);
    return {
      phase: st.phase, players: st.players, me: viewerId,
      actorId: this.actorId(st), curId: st.ids[st.curIdx], nextId: st.ids[st.nextIdx],
      dir: st.dir, activeSuit: requiredSuit(st), suitOverride: st.suitOverride || null, pendingAttack: st.pendingAttack,
      topIsJoker: !!getCard(top).joker,
      top, topName: cardName(top), deckCount: st.deck.length, discardTop3: st.discard.slice(-3),
      myHand: viewerId && st.hands[viewerId] ? st.hands[viewerId].slice() : [],
      counts, declarer: st.declarer, suitBy: st.suitBy, nextIsMe: viewerId === st.ids[st.nextIdx],
      oneCardSafe: { ...st.oneCardSafe }, oneUnsafeIds: unsafe,
      canCallOneCard: !!(viewerId && st.hands[viewerId] && st.hands[viewerId].length === 1 && !st.oneCardSafe[viewerId]),
      canCatchIds: viewerId ? unsafe.filter((id) => id !== viewerId) : [],
      lastPlay: st.lastPlay, log: st.log.slice(-24), result: st.result,
      playable: viewerId && st.hands[viewerId] && st.phase === 'play' && this.actorId(st) === viewerId
        ? st.hands[viewerId].filter((c) => (st.pendingAttack > 0 ? attackVal(c) > 0 : isPlayable(st, c))) : [],
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const myTurn = view.actorId === me;
    const chips = view.players.map((p) => {
      const on = p.id === view.actorId;
      const unsafe = (view.oneUnsafeIds || []).includes(p.id);
      return `<div class="pchip ${on ? 'on' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">🎴 ${view.counts[p.id] ?? 0}</span>
        ${view.counts[p.id] === 1 ? (unsafe ? '<span class="mini-tag warn oc-unsafe-tag">🚨 원카드!</span>' : '<span class="mini-tag me">✅ 원카드</span>') : ''}
      </div>`;
    }).join('');

    const suitOverride = view.suitOverride && SUITS[view.suitOverride] ? SUITS[view.suitOverride] : null;
    const topCard = getCard(view.top);
    // fcr-v9: ⇄ 정리 — 내 화면에만 적용되는 표시용 정렬 (view.playable 판정은 원본 카드 id 기준 그대로)
    const hand = sortHandForDisplay('onecard', view.myHand || []).map((c) => {
      const ok = view.playable.includes(c);
      const dis = (!myTurn || !ok || view.phase !== 'play') ? 'disabled' : '';
      return `<button class="cardbtn ${ok && myTurn ? 'playable' : 'dim'}" ${dis} data-act='${esc(JSON.stringify({ type: 'play', card: c }))}' aria-label="${esc(cardName(c))}">${pCard(c)}</button>`;
    }).join('');

    let bar = '';
    if (view.phase === 'done') {
      bar = '<div class="turn-line">🎉 게임 끝!</div>';
    } else if (view.phase === 'suit' && myTurn) {
      bar = `<div class="action-note">7을 냈어요! 바꿀 무늬를 고르세요.</div>
        <div class="btn-row">${SUIT_LIST.map((s) => `<button class="btn btn-suit" data-act='${esc(JSON.stringify({ type: 'suit', suit: s }))}'>${SUITS[s].sym} ${SUITS[s].name}</button>`).join('')}</div>`;
    } else if (view.phase === 'suit') {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.suitBy))} 님이 무늬를 고르는 중…</div>`;
    } else if (myTurn) {
      const cnt = view.pendingAttack > 0 ? view.pendingAttack : 1;
      const canPlay = view.playable.length > 0;
      bar = `<div class="action-note">${view.pendingAttack > 0 ? `💥 공격을 받았어요! 공격 카드로 받아치거나 ${view.pendingAttack}장을 뽑으세요.` : (canPlay ? '👉 낼 카드를 고르세요!' : '낼 수 있는 카드가 없어요. 뽑으세요!')}</div>
        <div class="btn-row"><button class="btn btn-sage big" data-act='${esc(JSON.stringify({ type: 'draw' }))}'>카드 뽑기 ${view.pendingAttack > 0 ? `(+${view.pendingAttack}장)` : '(+1장)'}</button></div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례를 기다리는 중…</div>`;
    }

    // 🚨 원카드! — 1장 남기고 안 외친 사람이 있으면 누구나 누를 수 있는 펄스 버튼
    const hasOneCall = view.phase !== 'done' && (view.canCallOneCard || (view.canCatchIds && view.canCatchIds.length));
    const oneCallBar = hasOneCall ? `<div class="oc-onecard-bar">
      ${view.canCallOneCard ? `<button class="btn btn-primary big oc-onecard-btn" data-act='${esc(JSON.stringify({ type: 'onecard' }))}'>🚨 원카드! (내가 외치기)</button>` : ''}
      ${(view.canCatchIds || []).map((id) => `<button class="btn btn-peach big oc-onecard-btn catch" data-act='${esc(JSON.stringify({ type: 'onecard', target: id }))}'>🚨 ${esc(nameOf(id))} 원카드! 잡기 (+1장)</button>`).join('')}
    </div>` : '';

    root.innerHTML = `
      <div class="game-board oc-board">
        <div class="pchips">${chips}</div>
        <div class="oc-table">
          <div class="oc-pile">
            <div class="pile-label">뽑을 카드</div>
            <div class="deckpile">${cardBackSVG()}<span class="pile-count">${view.deckCount}</span></div>
          </div>
          <div class="oc-pile main">
            <div class="pile-label">바닥 카드</div>
            <div class="topcard">${pCard(view.top)}</div>
          </div>
          <div class="oc-info">
            ${suitOverride ? `<div class="suit-pill" style="color:${suitOverride.color}">지정 무늬 <b>${suitOverride.sym} ${suitOverride.name}</b></div>` : (view.topIsJoker ? '<div class="suit-pill">🃏 조커 — 아무 카드나!</div>' : '')}
            <div class="dir-pill">${view.dir === 1 ? '➡️ 시계 방향' : '⬅️ 반시계 방향'}</div>
            ${view.pendingAttack > 0 ? `<div class="attack-pill">💥 공격 +${view.pendingAttack}장</div>` : ''}
          </div>
        </div>
        ${oneCallBar}
        ${bar}
        <div class="myhand-wrap">
          <div class="hand-label">내 손패 (${(view.myHand || []).length}장) ${sortButtonHtml('onecard')}</div>
          <div class="hand-row">${hand || '<div class="empty-note">손패가 없어요</div>'}</div>
        </div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
