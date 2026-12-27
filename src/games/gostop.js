// 고스톱 (맞고 2인 / 3인 고스톱) — 화투 48장, 뻑·쪽·따닥·쓸, 홍단·청단·초단·고도리·광, 고/스톱, 박(광박·피박·멍박·고박) 정산
import { shuffle, bindActs, esc, logHtml } from '../core.js';
import { HWATU, getHwatu, hwatuSVG, hwatuBackSVG, fullDeck48 } from '../hwatu.js';

// ---------- 족보 점수 계산 (테스트용 export) ----------
export function scoreHwatu(cardIds) {
  const cards = cardIds.map(getHwatu);
  let gwang = 0, gwangBi = false, yeol = 0, godori = { 2: false, 4: false, 8: false };
  let ttiCount = 0, hong = 0, cheong = 0, cho = 0, pi = 0, piCards = 0, ssangpi = 0;
  for (const c of cards) {
    if (c.kind === 'gwang') { gwang++; if (c.m === 12) gwangBi = true; }
    else if (c.kind === 'yeol') { yeol++; if ([2, 4, 8].includes(c.m)) godori[c.m] = true; }
    else if (c.kind === 'tti') { ttiCount++; if (c.sub === 'hong') hong++; else if (c.sub === 'cheong') cheong++; else if (c.sub === 'cho') cho++; }
    else if (c.kind === 'pi') { pi += 1; piCards++; }
    else if (c.kind === 'ssangpi') { pi += 2; piCards++; ssangpi++; }
  }
  const parts = [];
  let gwangPts = 0;
  if (gwang === 5) { gwangPts = 15; parts.push({ label: '오광', pts: 15 }); }
  else if (gwang === 4) { gwangPts = 4; parts.push({ label: '사광', pts: 4 }); }
  else if (gwang === 3) { gwangPts = gwangBi ? 2 : 3; parts.push({ label: gwangBi ? '비삼광' : '삼광', pts: gwangPts }); }

  const hasGodori = godori[2] && godori[4] && godori[8];
  const yeolPts = (yeol >= 5 ? yeol - 4 : 0) + (hasGodori ? 5 : 0);
  if (hasGodori) parts.push({ label: '고도리', pts: 5 });
  if (yeol >= 5) parts.push({ label: `열끗 ${yeol}장`, pts: yeol - 4 });

  let ttiPts = 0;
  if (hong === 3) { ttiPts += 3; parts.push({ label: '홍단', pts: 3 }); }
  if (cheong === 3) { ttiPts += 3; parts.push({ label: '청단', pts: 3 }); }
  if (cho === 3) { ttiPts += 3; parts.push({ label: '초단', pts: 3 }); }
  if (ttiCount >= 5) { ttiPts += ttiCount - 4; parts.push({ label: `띠 ${ttiCount}장`, pts: ttiCount - 4 }); }

  const piPts = pi >= 10 ? pi - 9 : 0;
  if (pi >= 10) parts.push({ label: `피 ${pi}장`, pts: piPts });

  const total = gwangPts + yeolPts + ttiPts + piPts;
  return {
    total, parts, gwang, gwangBi, gwangPts, yeol, yeolPts, godori: hasGodori,
    ttiCount, ttiPts, hong, cheong, cho, pi, piCards, ssangpi, piPts,
  };
}

const HEART = ['광', '열', '띠', '피'];

function addTaken(st, pid, cards) { for (const c of cards) st.taken[pid].push(c); }
function removeTaken(st, pid, cards) {
  const set = new Set(cards);
  st.taken[pid] = st.taken[pid].filter((c) => !set.has(c));
}

// 상대에게서 일반 피 1장씩 뺏어오기
function stealPi(st, pid, count, events, label) {
  const n = st.ids.length;
  let got = 0;
  for (let k = 1; k < n && got < count; k++) {
    const o = st.ids[(st.turnIdx + k) % n];
    for (let q = 0; q < count - got; q++) {
      const idx = st.taken[o].findIndex((c) => getHwatu(c).kind === 'pi');
      if (idx < 0) break;
      const c = st.taken[o].splice(idx, 1)[0];
      st.taken[pid].push(c);
      got++;
    }
  }
  if (got > 0) events.push(`${label} 상대 피 ${got}장 뺏어오기!`);
  else events.push(`${label} (뺏어올 피가 없어요)`);
  return got;
}

function finalScoreFor(st, pid, isWinner, loserPid) {
  const w = scoreHwatu(st.taken[pid]);
  return w;
}

function settle(st, winnerPid) {
  const n = st.ids.length;
  const wScore = scoreHwatu(st.taken[winnerPid]);
  const gosCount = st.gos[winnerPid] || 0;
  const goMult = Math.pow(2, Math.max(0, gosCount - 2));
  const mengTta = wScore.yeol >= 7 ? 2 : 1;
  const totals = {};
  const breakdown = {};
  for (const id of st.ids) breakdown[id] = scoreHwatu(st.taken[id]);
  const deltas = {};
  st.ids.forEach((id) => { deltas[id] = 0; });
  const lines = [];
  const rows = [];
  lines.push(`족보 ${wScore.total}점${wScore.parts.length ? ' (' + wScore.parts.map((p) => `${p.label} ${p.pts}`).join(' + ') + ')' : ''}`);
  if (gosCount > 0) lines.push(`고 ${gosCount}번 → +${gosCount}점${goMult > 1 ? `, ×${goMult}배` : ''}`);
  if (mengTta > 1) lines.push(`멍따 (열끗 ${wScore.yeol}장) ×2`);
  let winnerGain = 0;
  const losers = st.ids.filter((id) => id !== winnerPid);
  for (const lid of losers) {
    const l = breakdown[lid];
    let mult = mengTta;
    const notes = [];
    if (wScore.piPts > 0 && l.pi >= 1 && l.pi <= (n === 2 ? 7 : 5)) { mult *= 2; notes.push('피박'); }
    if (wScore.gwangPts > 0 && l.gwang === 0) { mult *= 2; notes.push('광박'); }
    if ((st.gos[lid] || 0) >= 1) { mult *= 2; notes.push('고박'); }
    if (wScore.yeol >= 7 && l.yeol === 0) { mult *= 2; notes.push('멍박'); }
    const points = (wScore.total + gosCount) * goMult * mult;
    const rawCoins = points * st.unit;
    const cap = Math.max(0, st.startBalances[lid] || 0);
    const paid = Math.min(rawCoins, cap);
    deltas[lid] = -paid;
    winnerGain += paid;
    totals[lid] = { points, mult, notes, rawCoins, paid, base: l.total };
    lines.push(`${st.names[lid]}: ${points}점 × ${st.unit.toLocaleString()}코인 = ${rawCoins.toLocaleString()}코인${notes.length ? ` (${notes.join('·')} ×${mult})` : ''}${paid < rawCoins ? ` → 잔액 한도 ${paid.toLocaleString()}코인` : ''}`);
    rows.push({ pid: lid, score: l.total, points, notes, paid });
  }
  deltas[winnerPid] = winnerGain;
  st.phase = 'done';
  st.result = {
    emoji: '🌸', title: '스톱! 승리!',
    winners: [winnerPid], ranking: [winnerPid, ...losers.slice().sort((a, b) => totals[b].points - totals[a].points)],
    deltas, lines, winPoints: wScore.total + gosCount, gosCount, goMult, winnerGain,
  };
  st.log.push({ t: `🏆 ${st.names[winnerPid]} 님 스톱! ${wScore.total}점${gosCount ? ` · ${gosCount}고` : ''} → ${winnerGain.toLocaleString()}코인 획득!`, k: 'bonus' });
}

function nagari(st) {
  st.phase = 'done';
  const deltas = {};
  st.ids.forEach((id) => { deltas[id] = 0; });
  st.result = {
    emoji: '🌫️', title: '나가리! 아무도 스톱하지 못했어요',
    winners: [], ranking: st.ids.slice(), deltas,
    lines: ['아무도 기준 점수를 넘겨 스톱하지 못해 무승부로 끝났어요. (코인 변동 없음)',
      ...st.ids.map((id) => `${st.names[id]} — ${scoreHwatu(st.taken[id]).total}점`)],
  };
  st.log.push({ t: '🌫️ 나가리! 코인 변동 없이 판이 끝났어요.', k: 'info' });
}

function advanceTurn(st) {
  const n = st.ids.length;
  st.turnIdx = (st.turnIdx + 1) % n;
  st.phase = 'play';
}

function afterTurn(st, pid, tookAny, isLastCard, events) {
  // 바닥이 비면 쓸
  if (tookAny && st.floor.length === 0 && !isLastCard) {
    stealPi(st, pid, 1, events, '쓸!');
  }
  st.lastAction.events = events;
  if (events.length) st.log.push({ t: `${st.names[pid]} — ${events.join(' / ')}`, k: events.some((e) => e.includes('뻑')) ? 'bonus' : 'good' });
  const sc = scoreHwatu(st.taken[pid]).total;
  const thr = st.threshold;
  const canOffer = sc >= thr && sc > (st.lastOffer[pid] || 0);
  if (canOffer) {
    st.phase = 'goStop';
    st.goStop = { pid, score: sc, isLast: st.deck.length === 0 };
    st.log.push({ t: `🎯 ${st.names[pid]} 님이 ${sc}점! 고 또는 스톱을 고를 차례!`, k: 'bonus' });
    return;
  }
  if (st.deck.length === 0) { nagari(st); return; }
  advanceTurn(st);
}

const BOT_PI = (c) => getHwatu(c);

function botPlayCard(st, pid) {
  const hand = st.hands[pid];
  const valOf = (cid) => {
    const c = getHwatu(cid);
    if (c.kind === 'gwang') return 20;
    if (c.kind === 'yeol') return [2, 4, 8].includes(c.m) ? 12 : 8;
    if (c.kind === 'tti') return c.sub === 'bi' ? 3 : 6;
    if (c.kind === 'ssangpi') return 7;
    return 1;
  };
  let best = hand[0], bestScore = -1e9;
  for (const c of hand) {
    const m = getHwatu(c).m;
    const sameFloor = st.floor.filter((f) => getHwatu(f).m === m);
    let sc;
    if (sameFloor.length >= 1) sc = valOf(c) + sameFloor.reduce((a, f) => a + valOf(f), 0) + 4 + sameFloor.length;
    else sc = -valOf(c) * 0.6 + Math.random() * 0.3; // 매칭 없으면 낮은 패 버리기
    sc += Math.random() * 2.5;
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  return best;
}

export default {
  id: 'gostop',
  name: '고스톱',
  emoji: '🌸',
  tagline: '맞고(2인) · 3인 고스톱',
  desc: '화투 48장으로 같은 월을 맞춰 족보를 모아요. 7점(3인은 3점) 이상이면 고! 아니면 스톱! 피박·광박까지 짜릿해요.',
  minPlayers: 2, maxPlayers: 3, solo: false, betting: true,
  options: [{
    key: 'unit', label: '점당', def: 100,
    choices: [{ v: 100, label: '100코인' }, { v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }],
  }],
  rules: [
    '2명이면 맞고(손패 10장, 바닥 8장, 7점 나기), 3명이면 고스톱(손패 7장, 바닥 6장, 3점 나기)!',
    '손패 한 장을 내서 바닥의 같은 월과 맞추고, 덱에서 한 장을 뒤집어 맞춰요.',
    '족보: 광(삼광 3·비삼광 2·사광 4·오광 15), 열끗 5장부터·고도리 5점, 띠 5장부터·홍단/청단/초단 3점, 피 10장부터(쌍피=2장)',
    '기준 점수에 이르면 고(계속, 1고 +1점·3고부터 2배씩) 또는 스톱(이기기)!',
    '박: 피박·광박·멍따/멍박·고박은 점수를 2배로!',
    '뻑(세 장 바닥), 쪽, 따닥, 쓸(바닥 싹쓸이)에서 상대 피를 뺏어와요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const balances = opts.balances || {};
    const deck = shuffle(fullDeck48());
    const hands = {}; ids.forEach((id) => { hands[id] = []; });
    const dealN = n === 2 ? 10 : 7;
    const floorN = n === 2 ? 8 : 6;
    for (let k = 0; k < dealN; k++) for (const id of ids) hands[id].push(deck.pop());
    const floor = [];
    for (let k = 0; k < floorN; k++) floor.push(deck.pop());
    const st = {
      phase: 'play', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit: Number(opts.unit) || 100, threshold: n === 2 ? 7 : 3,
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      hands, floor, deck, taken: Object.fromEntries(ids.map((id) => [id, []])),
      gos: Object.fromEntries(ids.map((id) => [id, 0])), lastOffer: Object.fromEntries(ids.map((id) => [id, 0])),
      turnIdx: 0, goStop: null, lastAction: null, log: [], result: null, round: opts.round || 0,
    };
    st.log.push({ t: `🌸 ${n === 2 ? '맞고' : '3인 고스톱'} 시작! ${n === 2 ? '7점' : '3점'} 이상이면 고/스톱 · 점당 ${st.unit.toLocaleString()}코인`, k: 'info' });
    st.log.push({ t: `${st.names[ids[0]]} 님이 먼저 시작!`, k: 'info' });
    return st;
  },

  actorId(st) {
    if (st.phase === 'done') return null;
    if (st.phase === 'goStop') return st.goStop.pid;
    return st.ids[st.turnIdx];
  },

  action(st, pid, a) {
    if (st.phase === 'done') return { ok: false };
    const n = st.ids.length;

    if (st.phase === 'goStop') {
      if (pid !== st.goStop.pid) return { ok: false, error: '차례가 아니에요.' };
      if (a.type === 'stop') { settle(st, pid); return { ok: true }; }
      if (a.type === 'go') {
        if (st.goStop.isLast) return { ok: false, error: '더 뽑을 카드가 없어요. 스톱만 가능해요.' };
        st.gos[pid] = (st.gos[pid] || 0) + 1;
        st.lastOffer[pid] = Math.max(st.lastOffer[pid] || 0, st.goStop.score);
        st.log.push({ t: `🔥 ${st.names[pid]} 님 고! (${st.gos[pid]}고) 계속 갑니다!`, k: 'bonus' });
        st.goStop = null;
        advanceTurn(st);
        return { ok: true };
      }
      return { ok: false };
    }

    if (pid !== st.ids[st.turnIdx]) return { ok: false, error: '지금 차례가 아니에요.' };
    if (a.type !== 'play') return { ok: false };
    const hand = st.hands[pid];
    const ci = hand.indexOf(a.card);
    if (ci < 0) return { ok: false, error: '손에 없는 카드예요.' };
    const card = hand.splice(ci, 1)[0];
    const cm = getHwatu(card).m;
    const events = [];
    const la = { pid, handCard: card, drawCard: null, took: [], handTook: [], drawTook: [], events };
    st.lastAction = la;

    let tookWithHand = 0;
    const sameFloor = st.floor.filter((c) => getHwatu(c).m === cm);
    if (sameFloor.length >= 1) {
      st.floor = st.floor.filter((c) => getHwatu(c).m !== cm);
      const took = [...sameFloor, card];
      addTaken(st, pid, took);
      la.handTook = took;
      tookWithHand = took.length;
      if (took.length >= 3) {
        const label = sameFloor.length === 2 ? '쓸! 3장 한꺼번에' : '폭탄! 4장 싹쓸이';
        stealPi(st, pid, 1, events, label);
      }
    } else {
      st.floor.push(card);
    }

    let isLastCard = false;
    if (st.deck.length) {
      const d = st.deck.pop();
      la.drawCard = d;
      isLastCard = st.deck.length === 0;
      const dm = getHwatu(d).m;
      // 뻑: 손으로 2장(짝)을 먹었는데 뒤집은 카드가 같은 월 → 3장 바닥에
      if (tookWithHand === 2 && dm === cm) {
        removeTaken(st, pid, la.handTook);
        st.floor.push(...la.handTook, d);
        la.handTook = [];
        events.push(`💥 뻑! ${cm}월 ${sameFloor.length ? '3장' : '3장'}이 바닥에 쌓였어요`);
      } else if (tookWithHand === 3 && dm === cm) {
        // 따닥: 손으로 3장(바닥 2 + 손 1) 먹고 뒤집은 카드도 같은 월
        addTaken(st, pid, [d]);
        la.drawTook = [d];
        if (!isLastCard) stealPi(st, pid, 1, events, '따닥! 4장 모두 먹고'); else events.push('따닥! 4장 모두 먹음');
      } else {
        const sameD = st.floor.filter((c) => getHwatu(c).m === dm);
        if (sameD.length >= 1) {
          st.floor = st.floor.filter((c) => getHwatu(c).m !== dm);
          const tookD = [...sameD, d];
          addTaken(st, pid, tookD);
          la.drawTook = tookD;
          if (tookWithHand === 0 && sameD.length === 1 && sameD[0] === card) {
            if (!isLastCard) stealPi(st, pid, 1, events, '쪽! 낸 패를 그대로 먹고'); else events.push('쪽!');
          } else if (sameD.length >= 2) {
            if (!isLastCard) stealPi(st, pid, 1, events, '쓸! 여러 장 한꺼번에'); else events.push('쓸!');
          }
        } else {
          st.floor.push(d);
        }
      }
    } else {
      isLastCard = true;
    }

    // 방금 먹은 카드 목록 합치기
    la.took = [...(la.handTook || []), ...(la.drawTook || [])];
    const tookAny = la.took.length > 0;
    afterTurn(st, pid, tookAny, isLastCard, events);
    return { ok: true };
  },

  bot(st) {
    if (st.phase === 'done') return null;
    if (st.phase === 'goStop') {
      const { score, isLast } = st.goStop;
      const pid = st.goStop.pid;
      const gos = st.gos[pid] || 0;
      if (isLast) return { type: 'stop' };
      if (gos >= 2) return { type: 'stop' };
      if (score >= st.threshold + 4) return { type: 'stop' };
      if (gos === 1 && score >= st.threshold + 2) return { type: 'stop' };
      return { type: 'go' };
    }
    const pid = st.ids[st.turnIdx];
    const card = botPlayCard(st, pid);
    return { type: 'play', card };
  },

  view(st, viewerId) {
    const scores = {};
    for (const id of st.ids) {
      const s = scoreHwatu(st.taken[id]);
      scores[id] = { total: s.total, gwang: s.gwang, yeol: s.yeol, ttiCount: s.ttiCount, pi: s.pi, piCards: s.piCards, parts: s.parts.map((p) => `${p.label} ${p.pts}`) };
    }
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId: this.actorId(st),
      turnId: st.ids[st.turnIdx], threshold: st.threshold, unit: st.unit,
      myHand: viewerId && st.hands[viewerId] ? st.hands[viewerId].slice() : [],
      handCounts: Object.fromEntries(st.ids.map((id) => [id, st.hands[id].length])),
      floor: st.floor.slice(), deckCount: st.deck.length,
      taken: Object.fromEntries(st.ids.map((id) => [id, st.taken[id].slice()])),
      scores, gos: st.gos, lastAction: st.lastAction, goStop: st.goStop,
      log: st.log.slice(-22), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const myTurn = view.actorId === me && view.phase === 'play';
    const hcard = (id, cls = '') => `<span class="hcard ${cls}">${hwatuSVG(getHwatu(id))}</span>`;

    const playersBox = view.players.map((p) => {
      const on = p.id === view.actorId || (view.phase === 'play' && p.id === view.turnId);
      const s = view.scores[p.id];
      const gos = view.gos[p.id] || 0;
      return `<div class="gs-player ${on ? 'on' : ''} ${p.id === me ? 'me' : ''}">
        <div class="gs-player-head"><span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
          <span class="gs-score">${s.total}점</span>${gos ? `<span class="mini-tag warn">${gos}고</span>` : ''}
          <span class="gs-cnts">광${s.gwang} 열${s.yeol} 띠${s.ttiCount} 피${s.pi}</span>
          ${p.id !== me ? `<span class="gs-handcnt">손패 ${view.handCounts[p.id]}장</span>` : ''}
        </div>
        <div class="gs-taken">${view.taken[p.id].map((c) => hcard(c, 'hcard-tiny')).join('') || '<span class="empty-note">아직 먹은 카드가 없어요</span>'}</div>
      </div>`;
    }).join('');

    const la = view.lastAction;
    const highlight = new Set(la && la.pid === view.turnId || la ? [...(la.handTook || []), ...(la.drawTook || []), la.handCard, la.drawCard] : []);
    const floorCards = view.floor.map((c) => {
      const hi = la && [la.handCard, la.drawCard].includes(c) ? ' just' : '';
      return `<span class="hcard gs-floor-card${hi}">${hwatuSVG(getHwatu(c))}</span>`;
    }).join('');

    const lastLine = la ? `<div class="gs-lastact">
        <span class="gs-la-label">방금</span>
        ${la.handCard ? `<span class="gs-la-item">${hcard(la.handCard, 'hcard-tiny')}<small>낸 패</small></span>` : ''}
        ${la.drawCard ? `<span class="gs-la-arrow">→</span><span class="gs-la-item">${hcard(la.drawCard, 'hcard-tiny')}<small>뒤집은 패</small></span>` : ''}
        ${la.events && la.events.length ? `<span class="gs-la-events">${la.events.map((e) => `<span class="gs-ev">${esc(e)}</span>`).join('')}</span>` : ''}
      </div>` : '';

    let bar = '';
    if (view.phase === 'done') {
      bar = '<div class="turn-line">🎉 판이 끝났어요! 결과를 확인하세요.</div>';
    } else if (view.phase === 'goStop') {
      const gs = view.goStop;
      if (gs.pid === me) {
        const s = view.scores[me];
        bar = `<div class="gs-gostop">
          <div class="gs-gs-title">🎯 <b>${s.total}점</b> 달성! ${s.parts.length ? `<span class="gs-parts">${esc(s.parts.join(' + '))}</span>` : ''}</div>
          <div class="btn-row">
            <button class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'stop' }))}'>🛑 스톱 (이기기)</button>
            ${gs.isLast ? '' : `<button class="btn btn-peach big" data-act='${esc(JSON.stringify({ type: 'go' }))}'>🔥 고! (계속)</button>`}
          </div>
          ${gs.isLast ? '<div class="action-note">마지막 카드예요. 스톱하면 이겨요!</div>' : ''}
        </div>`;
      } else {
        bar = `<div class="turn-line">⏳ ${esc(nameOf(gs.pid))} 님이 고/스톱을 고민 중…</div>`;
      }
    } else if (myTurn) {
      bar = `<div class="action-note">👉 낼 카드를 고르세요! (${view.threshold}점 이상이면 스톱 가능)</div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    }

    const hand = (view.myHand || []).map((c) => {
      const dis = !myTurn ? 'disabled' : '';
      return `<button class="cardbtn ${myTurn ? 'playable' : 'dim'}" ${dis} data-act='${esc(JSON.stringify({ type: 'play', card: c }))}' aria-label="${esc(getHwatu(c).name)}">${hcard(c)}</button>`;
    }).join('');

    root.innerHTML = `
      <div class="game-board gs-board felt">
        <div class="gs-players">${playersBox}</div>
        <div class="gs-table">
          <div class="gs-floor-wrap">
            <div class="pile-label">바닥 (${view.floor.length}장)</div>
            <div class="gs-floor">${floorCards || '<span class="empty-note">바닥이 비었어요</span>'}</div>
          </div>
          <div class="gs-deck">
            <div class="pile-label">뽑을 카드</div>
            <div class="deckpile">${hwatuBackSVG()}<span class="pile-count">${view.deckCount}</span></div>
          </div>
        </div>
        ${lastLine}
        ${bar}
        <div class="myhand-wrap">
          <div class="hand-label">내 손패 (${(view.myHand || []).length}장)</div>
          <div class="hand-row gs-hand">${hand || '<div class="empty-note">손패가 없어요</div>'}</div>
        </div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
