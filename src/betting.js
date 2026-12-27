// betting.js — 여러 베팅 게임(섯다·홀덤·인디언포커)이 함께 쓰는 베팅 라운드 도우미
// 각 게임 state가 st.ids / st.stack / st.contrib / st.folded / st.rbet / st.bet 형태를 유지하면 동작한다.

export function startRound(st, { actorIdx, cur = 0, minRaise }) {
  st.bet = { cur, actorIdx, minRaise, acted: {}, over: false };
  st.rbet = {};
  for (const id of st.ids) { st.bet.acted[id] = false; st.rbet[id] = 0; }
}

export function postBet(st, id, amount) {
  const amt = Math.min(Math.max(0, Math.round(amount)), st.stack[id] || 0);
  if (amt <= 0) return 0;
  st.stack[id] -= amt;
  st.rbet[id] = (st.rbet[id] || 0) + amt;
  st.contrib[id] = (st.contrib[id] || 0) + amt;
  if (st.rbet[id] > st.bet.cur) st.bet.cur = st.rbet[id];
  return amt;
}

export const toCall = (st, id) => Math.max(0, st.bet.cur - (st.rbet[id] || 0));
export const potOf = (st) => st.ids.reduce((a, id) => a + (st.contrib[id] || 0), 0);
export const activeIds = (st) => st.ids.filter((id) => !st.folded[id]);
export const canAct = (st, id) => !st.folded[id] && (st.stack[id] || 0) > 0;

function needsAction(st, id) {
  if (st.folded[id]) return false;
  if ((st.stack[id] || 0) <= 0) return false; // 올인
  if (!st.bet.acted[id]) return true;
  return toCall(st, id) > 0;
}

export function nextActorFrom(st, startIdx) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const idx = (startIdx + k) % n;
    if (needsAction(st, st.ids[idx])) return idx;
  }
  return -1;
}

// 베팅 라운드가 끝났는지 (아무도 더 행동할 필요가 없음)
export function isRoundOver(st) {
  if (activeIds(st).length <= 1) return true;
  return nextActorFrom(st, st.bet.actorIdx) === -1;
}

// 액션: {type:'check'|'call'|'raise'|'allin'|'fold', size?:'half'|'pot', amount?:number}
export function actBet(st, id, action) {
  const idx = st.ids.indexOf(id);
  if (idx < 0) return { error: '플레이어를 찾을 수 없어요.' };
  if (idx !== st.bet.actorIdx) return { error: '지금 차례가 아니에요.' };
  if (!canAct(st, id)) return { error: '행동할 수 없는 상태예요.' };
  const stack = st.stack[id] || 0;
  const rb = st.rbet[id] || 0;
  const need = Math.max(0, st.bet.cur - rb);
  const pot = potOf(st);
  const t = action.type;
  let paid = 0;
  let isRaise = false;

  if (t === 'check') {
    if (need > 0) return { error: '체크할 수 없어요. 콜이나 다이를 해야 해요.' };
  } else if (t === 'call') {
    paid = Math.min(need, stack);
  } else if (t === 'allin') {
    paid = stack;
  } else if (t === 'raise' || t === 'bet') {
    if (stack <= need) return { error: '콜할 돈밖에 없어요. 올인을 눌러 주세요.' };
    let raiseBy;
    if (typeof action.amount === 'number' && action.amount > 0) raiseBy = Math.round(action.amount);
    else if (action.size === 'pot') raiseBy = Math.max(st.bet.minRaise, pot);
    else raiseBy = Math.max(st.bet.minRaise, Math.ceil(pot / 2)); // half pot 기본
    const raiseTo = st.bet.cur + raiseBy;
    if (raiseTo <= rb) return { error: '이미 그 금액 이상 걸었어요.' };
    paid = Math.min(raiseTo - rb, stack);
    isRaise = true;
  } else if (t === 'fold') {
    st.folded[id] = true;
    st.bet.acted[id] = true;
    const overF = isRoundOver(st);
    st.bet.over = overF;
    if (!overF) st.bet.actorIdx = nextActorFrom(st, idx);
    return { paid: 0, folded: true, over: overF, cur: st.bet.cur };
  } else {
    return { error: '알 수 없는 행동이에요.' };
  }

  if (paid > 0) {
    st.stack[id] = stack - paid;
    st.rbet[id] = rb + paid;
    st.contrib[id] = (st.contrib[id] || 0) + paid;
    if (st.rbet[id] > st.bet.cur) {
      const inc = st.rbet[id] - st.bet.cur;
      st.bet.minRaise = Math.max(st.bet.minRaise, inc);
      st.bet.cur = st.rbet[id];
    }
    if (isRaise && st.bet.cur === rb + paid) st.bet.minRaise = Math.max(st.bet.minRaise, 1);
  }
  st.bet.acted[id] = true;

  const contenders = activeIds(st);
  let over = false;
  if (contenders.length <= 1) over = true;
  else {
    const next = nextActorFrom(st, idx);
    if (next === -1) over = true;
    else st.bet.actorIdx = next;
  }
  st.bet.over = over;
  return { paid, over, cur: st.bet.cur };
}

// 사이드 팟까지 정확히 나누는 팟 계산 (기여금 기준)
export function buildPots(ids, contrib, folded) {
  const levels = [...new Set(ids.map((p) => contrib[p] || 0).filter((v) => v > 0))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const lv of levels) {
    let amt = 0;
    for (const p of ids) {
      const c = contrib[p] || 0;
      if (c > prev) amt += Math.min(c, lv) - prev;
    }
    const elig = ids.filter((p) => !folded[p] && (contrib[p] || 0) >= lv);
    if (amt > 0) pots.push({ amount: amt, eligible: elig.length ? elig : ids.filter((p) => !folded[p]) });
    prev = lv;
  }
  return pots;
}
