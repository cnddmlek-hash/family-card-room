// 고스톱 (맞고 2인 / 3인 고스톱) — 전통 화투 48장 + 보너스 쌍피(기본 3장) = 51장
// 뻑·쪽·따닥·쓸, 홍단·청단·초단·고도리·광, 고/스톱, 박 정산
// 우리 집 규칙: 뻑 보너스(각자 자기 첫 턴의 뻑만 첫뻑 · 2뻑·3뻑 승리), 대통령(4장 즉시 승리), 보너스 패 — 금액은 모두 옵션으로 조절
import { shuffle, bindActs, esc, logHtml, fmt, fmtSigned } from '../core.js';
import { MONTH_META, getHwatu, isBonusCard, hwatuSVG, hwatuBackSVG, goStopDeck } from '../hwatu.js';
import { sortHandForDisplay, sortButtonHtml } from '../cardsort.js';

// ---------- 우리 집 규칙 기본값 (엔진은 이 값이 없을 때만 쓴다) ----------
export const GOSTOP_DEFAULTS = {
  unit: 100,          // 점당 (기본 100코인)
  bonusCount: 3,      // 보너스 쌍피 개수 (0~3)
  ppeok1: 1000,       // 첫뻑(각자 자기 첫 번째 턴의 뻑): 상대 1인당
  ppeok2: 2000,       // 2뻑: 상대 1인당
  ppeok3: 3000,       // 3뻑: 상대 1인당 (게임 끝)
  president: 10000,   // 대통령(4장): 상대 1인당 (게임 끝)
  spectatorFee: 1000, // 광팔기(4인 이상 관전자) 구경료: 관전자 → 승자
  gwangSellMode: 'select', // 4인 이상 광팔기: 'select' 직접 선택(기본) / 'auto' 자동 지정
  speed: 'normal',    // 진행 속도: 'slow' 아주 느리게(부모님 모드) / 'normal' 여유 있게(기본) / 'fast' 빠르게
};
export const GWANGSELL_MODES = ['select', 'auto'];
export const GOSTOP_SPEEDS = ['slow', 'normal', 'fast'];
const GWANGSELL_PREVIEW = 3;   // 광팔기 선택 전 각자 미리 받아 보는 3장 (본인만)

function intOpt(v, def, min = 0, max = 100000000) {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}

// ---------- 족보 점수 계산 (테스트용 export) ----------
export function scoreHwatu(cardIds, gukjinMode = 'yeol') {
  const cards = cardIds.map(getHwatu);
  const gukjinPi = gukjinMode === 'ssangpi';
  let gwang = 0, gwangBi = false, yeol = 0, godori = { 2: false, 4: false, 8: false };
  let ttiCount = 0, hong = 0, cheong = 0, cho = 0, pi = 0, piCards = 0, ssangpi = 0, bonus = 0;
  for (const c of cards) {
    if (!c) continue;
    if (c.id === '9-0' && gukjinPi) { pi += 2; piCards++; ssangpi++; continue; } // 9월 국진 → 쌍피(2피)로 계산
    if (c.kind === 'gwang') { gwang++; if (c.m === 12) gwangBi = true; }
    else if (c.kind === 'yeol') { yeol++; if ([2, 4, 8].includes(c.m)) godori[c.m] = true; }
    else if (c.kind === 'tti') { ttiCount++; if (c.sub === 'hong') hong++; else if (c.sub === 'cheong') cheong++; else if (c.sub === 'cho') cho++; }
    else if (c.kind === 'pi') { pi += 1; piCards++; }
    else if (c.kind === 'ssangpi') { pi += 2; piCards++; ssangpi++; }
    else if (c.kind === 'bonus') { pi += 2; piCards++; bonus++; }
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
    ttiCount, ttiPts, hong, cheong, cho, pi, piCards, ssangpi, bonus, piPts,
    gukjinMode: gukjinPi ? 'ssangpi' : 'yeol', gukjinAsPi: gukjinPi,
  };
}

function addTaken(st, pid, cards) { for (const c of cards) st.taken[pid].push(c); }
function removeTaken(st, pid, cards) {
  const set = new Set(cards);
  st.taken[pid] = st.taken[pid].filter((c) => !set.has(c));
}

// ---------- 효과음 이벤트 기록 (app.js가 view.sfx를 읽어 합성음·진동을 재생) ----------
function sfxReset(st) {
  const seq = ((st.sfx && st.sfx.seq) || 0) + 1;
  st.sfx = { seq, ev: [] };
  return st.sfx;
}
function sfxPush(st, name, delay = 0, param) {
  if (!st.sfx) st.sfx = { seq: 0, ev: [] };
  st.sfx.ev.push(param === undefined ? [name, delay] : [name, delay, param]);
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

// ---------- 비상 알림: 먹은 패 + 상대가 먹어 '죽은' 패를 보고 동적으로 계산 ----------
const DANDANG = {
  cheong: { label: '청단비상', cards: ['6-1', '9-1', '10-1'] },   // 6월·9월·10월 청단
  hong: { label: '홍단비상', cards: ['1-1', '2-1', '3-1'] },      // 1월·2월·3월 홍단
  cho: { label: '초단비상', cards: ['4-1', '5-1', '7-1'] },       // 4월·5월·7월 초단
  godori: { label: '고도리비상', cards: ['2-0', '4-0', '8-1'] },  // 2월 꾀꼬리·4월 두견새·8월 기러기
};
const GWANG_IDS = ['1-0', '3-0', '8-0', '11-0', '12-0'];

export function bisangOf(capturedIds, deadIds = []) {
  const own = new Set(capturedIds || []);
  const dead = new Set(deadIds || []);
  const out = [];
  for (const k in DANDANG) {
    const need = DANDANG[k].cards;
    const got = need.filter((c) => own.has(c));
    if (got.length === 2) {
      const third = need.find((c) => !own.has(c));
      if (third && !dead.has(third)) out.push(DANDANG[k].label);
    }
  }
  const g = GWANG_IDS.filter((c) => own.has(c)).length;
  if (g >= 2 && g < 5) {
    const aliveG = GWANG_IDS.filter((c) => !own.has(c) && !dead.has(c)).length;
    if (aliveG >= 1) out.push('광비상');
  }
  return out;
}

function computeBisang(st) {
  const res = {};
  for (const id of st.ids) {
    const dead = [];
    for (const o of st.ids) if (o !== id) dead.push(...st.taken[o]);
    res[id] = bisangOf(st.taken[id], dead);
  }
  return res;
}

// 비상 상태를 갱신하고, 새로 생긴 비상만 flash + 사이렌/외침 + 큰 배너로 알린다
const BISANG_SHOUT = { '청단비상': '청단 비상!', '홍단비상': '홍단 비상!', '초단비상': '초단 비상!', '고도리비상': '고도리 비상!', '광비상': '광 비상!' };
function updateBisang(st) {
  const now = computeBisang(st);
  st.bisang = now;
  if (!st.bisangSeen) st.bisangSeen = {};
  const fresh = [];
  for (const id of st.ids) {
    const seen = st.bisangSeen[id] || (st.bisangSeen[id] = {});
    for (const label of now[id] || []) if (!seen[label]) { seen[label] = true; fresh.push({ pid: id, label }); }
  }
  st.bisangFlash = fresh;
  if (fresh.length) {
    sfxPush(st, 'bisang', 320);
    fresh.forEach((f, i) => sfxPush(st, 'say', 420 + i * 780, BISANG_SHOUT[f.label] || `${f.label}!`));
    const f0 = fresh[0];
    st.banner = { kind: 'bisang', pid: f0.pid, label: f0.label, text: `🚨 ${st.names[f0.pid]}님 ${f0.label}!!` };
  }
  return fresh;
}

// 보너스 패(쌍피) 획득 → 다른 모든 참가자에게서 피 1장씩 뺏어오기
// (일반 피 1장 먼저, 없으면 non-bonus 쌍피 1장, 그것도 없으면 건너뛴다. 보너스 패는 뺏지 않는다)
export function stealPiFromAll(st, pid, events, label, quietEmpty = false) {
  const stolen = [];
  for (const o of st.ids) {
    if (o === pid) continue;
    const tk = st.taken[o];
    let idx = tk.findIndex((c) => getHwatu(c).kind === 'pi');
    if (idx < 0) idx = tk.findIndex((c) => getHwatu(c).kind === 'ssangpi');
    if (idx < 0) continue;
    const c = tk.splice(idx, 1)[0];
    st.taken[pid].push(c);
    stolen.push({ from: o, card: c });
  }
  if (stolen.length) {
    events.push(`${label} 다른 참가자(${stolen.map((x) => st.names[x.from]).join('·')})에게서 피 ${stolen.length}장 뺏어오기!`);
  } else if (!quietEmpty) events.push(`${label} (뺏어올 피가 없어요)`);
  return stolen;
}

function zeroDeltas(st) {
  const d = {};
  for (const id of st.allIds || st.ids) d[id] = st.instantDeltas[id] || 0;
  return d;
}

// 4인 이상 광팔기 관전자: 라운드가 승자로 끝나면 구경료(spectatorFee)를 승자에게 낸다 (제로섬)
function spectatorFees(st, winnerPid, deltas) {
  const fee = st.opts.spectatorFee || 0;
  const sp = st.spectatorIds || [];
  let gain = 0; const lines = [];
  if (fee > 0 && sp.length) {
    for (const sid of sp) {
      const cap = Math.max(0, (st.startBalances[sid] ?? 0) + (st.instantDeltas[sid] || 0));
      const paid = Math.min(fee, cap);
      deltas[sid] = (st.instantDeltas[sid] || 0) - paid;
      gain += paid;
      if (paid > 0) lines.push(`👀 ${st.names[sid]}(광팔기 관전) → 승자 ${st.names[winnerPid]}에게 ${fmt(paid)}코인`);
    }
    if (gain > 0) lines.push(`🃏 광팔기 구경료 합계 +${fmt(gain)}코인 → 승자 획득`);
  }
  return { gain, lines };
}

// 즉시 보너스 지급 (뻑·대통령): 상대 1인당 perOpponent 코인, 제로섬. 남은 잔액을 넘지 않게 한다.
function payInstant(st, winnerPid, perOpponent) {
  const amt = Math.max(0, Math.round(Number(perOpponent) || 0));
  let gain = 0;
  const paidBy = {};
  for (const lid of st.ids) {
    if (lid === winnerPid) continue;
    const avail = Math.max(0, (st.startBalances[lid] ?? 0) + (st.instantDeltas[lid] || 0));
    const paid = Math.min(amt, avail);
    paidBy[lid] = paid;
    if (paid > 0) {
      st.instantDeltas[lid] = (st.instantDeltas[lid] || 0) - paid;
      gain += paid;
    }
  }
  st.instantDeltas[winnerPid] = (st.instantDeltas[winnerPid] || 0) + gain;
  return { gain, paidBy, perOpponent: amt };
}

function instantLines(st) {
  const lines = st.instantEvents.map((ev) => ev.text);
  if (st.ids.some((id) => (st.instantDeltas[id] || 0) !== 0)) {
    lines.push('보너스 정산: ' + st.ids.map((id) => `${st.names[id]} ${fmtSigned(st.instantDeltas[id] || 0)}코인`).join(' · '));
  }
  return lines;
}

function settle(st, winnerPid) {
  const n = st.ids.length;
  const wScore = scoreHwatu(st.taken[winnerPid], st.gukjinMode[winnerPid]);
  const gosCount = st.gos[winnerPid] || 0;
  const goMult = Math.pow(2, Math.max(0, gosCount - 2));
  const mengTta = wScore.yeol >= 7 ? 2 : 1;
  const totals = {};
  const breakdown = {};
  for (const id of st.ids) breakdown[id] = scoreHwatu(st.taken[id], st.gukjinMode[id]);
  const deltas = zeroDeltas(st);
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
    const cap = Math.max(0, (st.startBalances[lid] || 0) + (st.instantDeltas[lid] || 0));
    const paid = Math.min(rawCoins, cap);
    deltas[lid] = (st.instantDeltas[lid] || 0) - paid;
    winnerGain += paid;
    totals[lid] = { points, mult, notes, rawCoins, paid, base: l.total };
    lines.push(`${st.names[lid]}: ${points}점 × ${st.unit.toLocaleString()}코인 = ${rawCoins.toLocaleString()}코인${notes.length ? ` (${notes.join('·')} ×${mult})` : ''}${paid < rawCoins ? ` → 잔액 한도 ${paid.toLocaleString()}코인` : ''}`);
    rows.push({ pid: lid, score: l.total, points, notes, paid });
  }
  const fee = spectatorFees(st, winnerPid, deltas);
  winnerGain += fee.gain;
  lines.push(...fee.lines);
  deltas[winnerPid] = (st.instantDeltas[winnerPid] || 0) + winnerGain;
  lines.push(...instantLines(st));
  st.phase = 'done';
  st.result = {
    emoji: '🌸', title: '스톱! 승리!', reason: '스톱 승리',
    winners: [winnerPid], ranking: [winnerPid, ...losers.slice().sort((a, b) => totals[b].points - totals[a].points), ...(st.spectatorIds || [])],
    deltas, lines, winPoints: wScore.total + gosCount, gosCount, goMult, winnerGain,
    instantDeltas: { ...st.instantDeltas }, ppeokCount: { ...st.ppeokCount },
  };
  st.log.push({ t: `🏆 ${st.names[winnerPid]} 님 스톱! ${wScore.total}점${gosCount ? ` · ${gosCount}고` : ''} → ${winnerGain.toLocaleString()}코인 획득!`, k: 'bonus' });
  sfxPush(st, 'win', 120);
}

function nagari(st) {
  st.phase = 'done';
  const deltas = zeroDeltas(st);
  const lines = ['아무도 기준 점수를 넘겨 스톱하지 못해 무승부로 끝났어요. (점수 정산 없음)',
    ...st.ids.map((id) => `${st.names[id]} — ${scoreHwatu(st.taken[id], st.gukjinMode[id]).total}점`),
    ...instantLines(st)];
  st.result = {
    emoji: '🌫️', title: '나가리! 아무도 스톱하지 못했어요', reason: '나가리',
    winners: [], ranking: st.ids.slice(), deltas, lines,
    instantDeltas: { ...st.instantDeltas }, ppeokCount: { ...st.ppeokCount },
  };
  st.log.push({ t: '🌫️ 나가리! 점수 정산 없이 판이 끝났어요.', k: 'info' });
  sfxPush(st, 'naga', 60);
}

// 3뻑 승리: 즉시 라운드 종료 — 지금까지의 뻑 보너스 누적으로 정산
function settlePpeokWin(st, pid) {
  const deltas = zeroDeltas(st);
  const fee = spectatorFees(st, pid, deltas);
  deltas[pid] += fee.gain;
  const lines = [...instantLines(st), ...fee.lines];
  lines.push('누적 정산: ' + (st.allIds || st.ids).map((id) => `${st.names[id]} ${fmtSigned(deltas[id])}코인${(st.ppeokCount[id] || 0) ? ` (${(st.ppeokCount[id] || 0)}뻑)` : ''}`).join(' · '));
  const losers = (st.allIds || st.ids).filter((id) => id !== pid);
  st.phase = 'done';
  st.result = {
    emoji: '👑', title: `${st.names[pid]} 3뻑 승리!`, customTitle: true, reason: '3뻑 승리',
    winners: [pid], ranking: [pid, ...losers],
    deltas, lines, winPoints: 0, gosCount: 0, goMult: 1, winnerGain: deltas[pid] || 0,
    instantDeltas: { ...st.instantDeltas }, ppeokCount: { ...st.ppeokCount },
  };
  st.log.push({ t: `👑 ${st.names[pid]} 님 3뻑 승리! 게임 끝`, k: 'bonus' });
  sfxPush(st, 'win', 80);
}

// 대통령(총통): 시작 손패에 같은 월 4장 → 즉시 승리, 상대 1인당 대통령 금액(기본 10,000코인)
function settlePresident(st, pid, month) {
  const per = st.opts.president;
  const pay = payInstant(st, pid, per);
  const deltas = zeroDeltas(st);
  const fee = spectatorFees(st, pid, deltas);
  deltas[pid] += fee.gain;
  const monthName = (MONTH_META[month] || {}).name || `${month}월`;
  const cards = st.hands[pid].filter((c) => getHwatu(c).m === month); // 같은 월 4장만 공개
  const text = `👑 ${st.names[pid]}님 대통령! (${month}월 ${monthName} 4장 · 각 ${fmt(per)}코인 · 게임 끝)`;
  st.instantEvents.push({ pid, kind: 'president', perOpponent: per, gain: pay.gain, paidBy: pay.paidBy, text });
  const lines = [text, ...fee.lines, ...instantLines(st)];
  st.phase = 'done';
  st.result = {
    emoji: '👑', title: `${st.names[pid]} 대통령! (${month}월 ${monthName} 4장)`, customTitle: true, reason: '대통령 승리',
    winners: [pid], ranking: [pid, ...(st.allIds || st.ids).filter((id) => id !== pid)],
    deltas, lines, winPoints: 0, gosCount: 0, goMult: 1, winnerGain: pay.gain + fee.gain,
    president: { pid, month, monthName, cards, perOpponent: per },
    instantDeltas: { ...st.instantDeltas }, ppeokCount: { ...st.ppeokCount },
  };
  st.lastAction = {
    pid, handCard: null, drawCard: null, took: [], handTook: [], drawTook: [], events: [], bonusDraw: [],
    celebrate: { kind: 'president', text, pid },
  };
  st.log.push({ t: text, k: 'bonus' });
  sfxPush(st, 'win', 0);
  st.banner = { kind: 'president', pid, text: `👑 ${st.names[pid]}님 대통령! (${month}월 ${monthName} 4장)` };
  sfxPush(st, 'say', 480, '대통령!');
}

// 뻑 발생 처리
// - 첫뻑(ppeok1)은 '각자 자기 첫 번째 턴(일반 카드 턴)'에서 낸 뻑일 때만! 도중 뻑(turnsPlayed ≥ 1)은 보너스 없음.
// - 2뻑(ppeok2)·3뻑(ppeok3, 게임 끝)은 턴과 무관하게 뻑 횟수로 지급.
// - 보너스 패만 낸 턴은 turnsPlayed를 올리지 않으므로, 보너스 패 → 첫 일반 턴 뻑은 여전히 첫뻑.
function handlePpeok(st, pid, month, events, la) {
  const count = (st.ppeokCount[pid] || 0) + 1;
  st.ppeokCount[pid] = count;
  const firstTurn = (st.turnsPlayed[pid] || 0) === 0;
  const n = st.ids.length;
  let amt = 0;
  let kind;
  if (count >= 3) { amt = st.opts.ppeok3; kind = 'ppeok3'; }
  else if (count === 2) { amt = st.opts.ppeok2; kind = 'ppeok2'; }
  else if (firstTurn) { amt = st.opts.ppeok1; kind = 'ppeok1'; }
  else { amt = 0; kind = 'ppeokNone'; }
  const pay = amt > 0 ? payInstant(st, pid, amt) : { gain: 0, paidBy: {}, perOpponent: 0 };
  const extra = amt > 0 && n > 2 ? ` · 상대 각 ${fmt(amt)}코인` : '';
  let text;
  if (count >= 3) text = `👑 ${st.names[pid]}님 3뻑 승리! (+${fmt(pay.gain)}코인${extra} · 게임 끝)`;
  else if (count === 2) text = `🔥 ${st.names[pid]}님 2뻑! (+${fmt(pay.gain)}코인${extra})`;
  else if (kind === 'ppeok1') text = `🎉 ${st.names[pid]}님 첫뻑! (+${fmt(pay.gain)}코인${extra})`;
  else text = `💥 ${st.names[pid]}님 뻑! (첫 턴이 아니라 보너스 없음)`;
  events.push(`💥 뻑! ${month}월 3장이 바닥에 쌓였어요`);
  events.push(text);
  st.instantEvents.push({ pid, kind: 'ppeok', count, perOpponent: amt, gain: pay.gain, paidBy: pay.paidBy, text });
  st.log.push({ t: `${st.names[pid]} — ${text}`, k: 'bonus' });
  sfxPush(st, 'ppeok', 160);
  const shout = count >= 3 ? '쓰리뻑!' : count === 2 ? '투뻑!' : kind === 'ppeok1' ? '첫뻑!' : '뻑!';
  const bIcon = count >= 3 ? '💥💥💥' : count === 2 ? '🔥🔥' : kind === 'ppeok1' ? '🔥' : '💥';
  const bTail = count >= 3 ? ' · 게임 끝!' : pay.gain > 0 ? ` (+${fmt(pay.gain)}코인)` : '';
  st.banner = { kind, pid, text: `${bIcon} ${st.names[pid]}님 ${shout}${bTail}` };
  sfxPush(st, 'say', 620, shout);
  if (la) la.celebrate = { kind, text, pid };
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
  const sc = scoreHwatu(st.taken[pid], st.gukjinMode[pid]).total;
  const thr = st.threshold;
  const handLeft = (st.hands[pid] || []).length;
  const nextPid = st.ids[(st.turnIdx + 1) % st.ids.length];
  const nextNoHand = !st.hands[nextPid] || st.hands[nextPid].length === 0;
  const isLastChance = st.deck.length === 0 || nextNoHand;
  const canOffer = sc >= thr && sc > (st.lastOffer[pid] || 0);

  // 1) 손패가 남아 있고 기준 점수에 올랐다(지난 고 이후 더 먹었다) → 그 턴을 마치자마자 바로 고/스톱!
  if (canOffer && handLeft > 0) {
    st.phase = 'goStop';
    st.goStop = { pid, score: sc, isLast: isLastChance };
    sfxPush(st, 'prompt', 220);
    st.log.push({ t: `🎯 ${st.names[pid]} 님이 ${sc}점! 고 또는 스톱을 고를 차례!`, k: 'bonus' });
    return;
  }
  // 2) 마지막 손패까지 냈는데 기준 점수 이상이면 — 더 낼 패가 없으니 묻지 않고 스톱 승리로 정산
  if (handLeft === 0 && sc >= thr) {
    st.log.push({ t: `🎯 ${st.names[pid]} 님이 ${sc}점! 마지막 패까지 냈으니 스톱 승리로 정산!`, k: 'bonus' });
    settle(st, pid);
    return;
  }
  // 3) 더 이상 이어갈 차례가 없으면 나가리
  if (isLastChance) { nagari(st); return; }
  advanceTurn(st);
}

// ---------- 덱 뒤집기 단계: 손패 처리 후 호출 ----------
// tookWithHand: 이번 턴 손패로 먹은 장수 (0 = 못 먹음, 2 = 짝(또는 바닥 두 장 중 고른 한 장), 4 = 폭탄)
// 바닥에 같은 월 두 장이 있을 때(손패 매칭·뒤집은 패 매칭 모두)는 자동으로 도려내지 않고
// phase 'pick'으로 멈춰 플레이어(또는 봇)가 둘 중 한 장을 고른 뒤 이어 간다.
function resolveDraw(st, pid, card, la, tookWithHand, cm, events) {
  let d = null;
  let isLastCard = false;
  let ppeokThisTurn = false;
  if (st.deck.length) {
    let bonusN = 0;
    let bonusStealN = 0;
    // 덱에서 한 장씩 뒤집다가 보너스 패가 나오면 +2피 + 다른 참가자 피 1장씩 뺏어오기 후 다음 장을 계속 뒤집는다
    while (st.deck.length) {
      const cand = st.deck.pop();
      if (isBonusCard(cand)) {
        addTaken(st, pid, [cand]);
        la.bonusDraw.push(cand);
        events.push('✨ 뒤집은 보너스 쌍피! +2피');
        const stolen = stealPiFromAll(st, pid, events, '🎁 보너스 효과');
        la.piSteals = [...(la.piSteals || []), ...stolen];
        bonusStealN += stolen.length;
        bonusN++;
        continue;
      }
      d = cand;
      la.drawCard = d;
      isLastCard = st.deck.length === 0;
      break;
    }
    if (bonusN) sfxPush(st, 'bonus', 100);
    if (bonusStealN) sfxPush(st, 'steal', 150);
    if (!d) isLastCard = st.deck.length === 0;
    if (d) {
      sfxPush(st, 'flip', 120);
      const dm = getHwatu(d).m;
      const sameD = st.floor.filter((c) => getHwatu(c).m === dm);
      // 뻑: 손으로 2장(짝)을 먹었는데 뒤집은 카드가 같은 월이고 바닥에 그 월이 없다 → 3장 바닥에
      // (바닥 두 장 중 하나를 고른 경우엔 같은 월 한 장이 바닥에 남아 있으므로 뻑이 아니라 그 한 장과 짝!)
      if (tookWithHand === 2 && dm === cm && sameD.length === 0) {
        removeTaken(st, pid, la.handTook);
        st.floor.push(...la.handTook, d);
        la.handTook = [];
        ppeokThisTurn = true;
        handlePpeok(st, pid, cm, events, la);
      } else if (sameD.length === 2) {
        // 바닥에 같은 월 두 장 → 뒤집은 패도 둘 중 한 장만 고르게 멈춘다
        st.phase = 'pick';
        st.pick = {
          pid, source: 'draw', month: dm, options: sameD.slice(), handCard: card, drawCard: d,
          la, events, isLastCard,
        };
        sfxPush(st, 'prompt', 190);
        st.log.push({ t: `❓ ${st.names[pid]} — 뒤집은 ${dm}월 패로 바닥의 두 장 중 먹을 패 고르기`, k: 'info' });
        return { ok: true };
      } else if (sameD.length >= 1) {
        st.floor = st.floor.filter((c) => getHwatu(c).m !== dm);
        const tookD = [...sameD, d];
        addTaken(st, pid, tookD);
        la.drawTook = tookD;
        sfxPush(st, 'match', 180);
        if (tookWithHand === 0 && sameD.length === 1 && sameD[0] === card) {
          sfxPush(st, 'special', 230);
          sfxPush(st, 'say', 560, '쪽!');
          if (!isLastCard) stealPi(st, pid, 1, events, '쪽! 낸 패를 그대로 먹고'); else events.push('쪽!');
        } else if (sameD.length >= 3) {
          sfxPush(st, 'special', 230);
          sfxPush(st, 'say', 560, '쓸!');
          if (!isLastCard) stealPi(st, pid, 1, events, '쓸! 여러 장 한꺼번에'); else events.push('쓸!');
        }
      } else {
        st.floor.push(d);
      }
    }
  } else {
    isLastCard = true;
  }
  return finishTurn(st, pid, la, ppeokThisTurn, isLastCard, events);
}

function finishTurn(st, pid, la, ppeokThisTurn, isLastCard, events) {
  la.took = [...(la.handTook || []), ...(la.drawTook || [])];
  updateBisang(st);
  const tookAny = la.took.length > 0;
  // 일반 카드 턴 완료 카운트 (보너스 패만 낸 턴은 세지 않음)
  st.turnsPlayed[pid] = (st.turnsPlayed[pid] || 0) + 1;
  // 3뻑이면 그 자리에서 게임 끝
  if (ppeokThisTurn && (st.ppeokCount[pid] || 0) >= 3) {
    settlePpeokWin(st, pid);
    return { ok: true };
  }
  afterTurn(st, pid, tookAny, isLastCard, events);
  return { ok: true };
}

function botPlayCard(st, pid) {
  const hand = st.hands[pid];
  if (!hand || !hand.length) return null;
  // 보너스 패는 손에 있으면 바로 낸다 (+2피 · 덱 보충 · 계속 내 차례)
  const bonus = hand.find((c) => isBonusCard(c));
  if (bonus) return bonus;
  const valOf = (cid) => {
    const c = getHwatu(cid);
    if (c.kind === 'gwang') return 20;
    if (c.kind === 'yeol') return [2, 4, 8].includes(c.m) ? 12 : 8;
    if (c.kind === 'tti') return c.sub === 'bi' ? 3 : 6;
    if (c.kind === 'ssangpi') return 7;
    if (c.kind === 'bonus') return 8;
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

// 봇이 바닥의 두 장 중 고를 때: 광 > 열끗(고도리 조금 더) > 띠 > 쌍피/보너스 > 일반 피
function pickValue(cid) {
  const c = getHwatu(cid);
  if (!c) return 0;
  if (c.kind === 'gwang') return 100;
  if (c.kind === 'yeol') return [2, 4, 8].includes(c.m) ? 80 : 70;
  if (c.kind === 'tti') return 60;
  if (c.kind === 'ssangpi') return 45;
  if (c.kind === 'bonus') return 40;
  return 10;
}

// ---------- 먹은 패 정리 렌더 도우미: 왼쪽 광 | 가운데 열끗·띠 | 오른쪽 피(껍데기) ----------
function sortTakenGroups(ids, gukjinMode = 'yeol') {
  const g = { gwang: [], yeol: [], tti: [], pi: [] };
  for (const c of ids || []) {
    const h = getHwatu(c);
    if (!h) continue;
    if (h.id === '9-0' && gukjinMode === 'ssangpi') g.pi.push(c);      // 국진 → 쌍피로 변경한 경우 피(껍데기) 칸으로
    else if (h.kind === 'gwang') g.gwang.push(c);
    else if (h.kind === 'yeol') g.yeol.push(c);
    else if (h.kind === 'tti') g.tti.push(c);
    else g.pi.push(c); // 피·쌍피·보너스(껍데기)
  }
  const byMonth = (a, b) => { const ha = getHwatu(a), hb = getHwatu(b); return (ha.m * 10 + ha.idx) - (hb.m * 10 + hb.idx); };
  g.gwang.sort(byMonth);
  g.yeol.sort(byMonth);
  g.tti.sort(byMonth);
  const piKey = (c) => { const h = getHwatu(c); const k = h.kind === 'pi' ? 0 : h.kind === 'ssangpi' ? 1 : 2; return k * 1000 + (h.m || 0) * 10 + h.idx; };
  g.pi.sort((a, b) => piKey(a) - piKey(b));
  return g;
}

function tgCardsHtml(cards) {
  return cards.map((c) => `<span class="hcard">${hwatuSVG(getHwatu(c))}</span>`).join('');
}

// --n / --inv 는 겹침 폭 계산용: margin-left = min(한계, (컬럼폭 - 카드폭) * 1/(n-1)) - 카드폭
function tgCol(cls, cards, labelHtml) {
  const inv = cards.length > 1 ? (1 / (cards.length - 1)).toFixed(4) : '0';
  return `<div class="gs-tg ${cls}" style="flex-grow:${2 + cards.length};--n:${Math.max(cards.length, 1)};--inv:${inv}">
    <div class="gs-tg-label">${labelHtml}</div>
    <div class="gs-tg-cards">${tgCardsHtml(cards)}</div>
  </div>`;
}

function tgSubCol(cls, cards, labelHtml) {
  const inv = cards.length > 1 ? (1 / (cards.length - 1)).toFixed(4) : '0';
  return `<div class="gs-tg-sub ${cls}" style="flex-grow:${2 + cards.length};--n:${Math.max(cards.length, 1)};--inv:${inv}">
    <div class="gs-tg-label">${labelHtml}</div>
    <div class="gs-tg-cards">${tgCardsHtml(cards)}</div>
  </div>`;
}

function takenPileHtml(ids, piVal, compact = false, opts = {}) {
  const list = ids || [];
  if (!list.length) return '<div class="gs-taken-empty">아직 먹은 패가 없어요</div>';
  const g = sortTakenGroups(list, opts.gukjinMode || 'yeol');
  const piSum = piVal != null ? piVal : g.pi.reduce((a, c) => a + (getHwatu(c).kind === 'pi' ? 1 : 2), 0);
  const yeolShown = opts.yeolCount != null ? opts.yeolCount : g.yeol.length;
  return `<div class="gs-taken-sorted ${compact ? 'compact' : ''}">
    ${tgCol('gs-tg-gwang', g.gwang, `광 <b>${g.gwang.length}</b>`)}
    <div class="gs-tg gs-tg-mid" style="flex-grow:${4 + g.yeol.length + g.tti.length}">
      <div class="gs-tg-pair">
        ${tgSubCol('gs-tg-yeol', g.yeol, `열 <b>${yeolShown}</b>`)}
        ${tgSubCol('gs-tg-tti', g.tti, `띠 <b>${g.tti.length}</b>`)}
      </div>
    </div>
    ${tgCol('gs-tg-pi', g.pi, `피 <b>${piSum}</b>`)}
  </div>`;
}

// ---------- 딜 · 라운드 시작 (2·3인 / 자동 광팔기 / 광팔기 선택 완료 후 공용) ----------
// pre = { hands: {pid: [미리보기 3장]}, pool: [관전자 미리보기가 돌아온 나머지 덱] } — 광팔기 선택 뒤 51장 채우기
function dealRound(st, ids, spectatorIds, starterFromWinner, pre = null) {
  const n = ids.length;
  st.ids = ids; st.spectatorIds = spectatorIds;
  st.threshold = n === 2 ? 7 : 3;
  st.starterId = ids[0]; st.starterFromWinner = !!starterFromWinner;
  const dealN = n === 2 ? 10 : 7;
  const floorN = n === 2 ? 8 : 6;
  const deckIds = goStopDeck(st.opts.bonusCount);

  // 딜: 바닥에 보너스 패가 깔리면 선(ids[0])이 가져가고 덱에서 보충한다.
  // (희귀하게) 바닥에 같은 월 4장이 깔리면 다시 딜한다.
  let deck, hands, floor, starterBonus;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (pre) {
      const rest = shuffle(pre.pool);
      hands = {}; for (const id of ids) hands[id] = pre.hands[id].slice();
      for (const id of ids) for (let k = hands[id].length; k < dealN; k++) hands[id].push(rest.pop());
      floor = []; for (let k = 0; k < floorN; k++) floor.push(rest.pop());
      starterBonus = [];
      while (true) {
        const bi = floor.findIndex((c) => isBonusCard(c));
        if (bi < 0) break;
        starterBonus.push(floor.splice(bi, 1)[0]);
        let filled = false;
        while (rest.length) {
          const d = rest.pop();
          if (isBonusCard(d)) { starterBonus.push(d); continue; }
          floor.push(d); filled = true; break;
        }
        if (!filled) break;
      }
      const fc = {};
      for (const c of floor) { const m = getHwatu(c).m; fc[m] = (fc[m] || 0) + 1; }
      if (Object.values(fc).some((v) => v >= 4)) continue; // 바닥 4장 같은 월 → 다시 딜
      deck = rest;
      break;
    }
    deck = shuffle(deckIds);
    hands = {}; ids.forEach((id) => { hands[id] = []; });
    for (let k = 0; k < dealN; k++) for (const id of ids) hands[id].push(deck.pop());
    floor = [];
    for (let k = 0; k < floorN; k++) floor.push(deck.pop());
    starterBonus = [];
    while (true) {
      const bi = floor.findIndex((c) => isBonusCard(c));
      if (bi < 0) break;
      starterBonus.push(floor.splice(bi, 1)[0]);
      let filled = false;
      while (deck.length) {
        const d = deck.pop();
        if (isBonusCard(d)) { starterBonus.push(d); continue; }
        floor.push(d); filled = true; break;
      }
      if (!filled) break;
    }
    const fc = {};
    for (const c of floor) { const m = getHwatu(c).m; fc[m] = (fc[m] || 0) + 1; }
    if (Object.values(fc).some((v) => v >= 4)) continue; // 바닥 4장 같은 월 → 다시 딜
    break;
  }

  st.phase = 'play';
  st.hands = hands; st.floor = floor; st.deck = deck;
  st.taken = Object.fromEntries(ids.map((id) => [id, []]));
  st.gos = Object.fromEntries(ids.map((id) => [id, 0]));
  st.lastOffer = Object.fromEntries(ids.map((id) => [id, 0]));
  st.turnIdx = 0; st.goStop = null; st.pick = null; st.lastAction = null;
  st.ppeokCount = Object.fromEntries(ids.map((id) => [id, 0]));
  st.turnsPlayed = Object.fromEntries(ids.map((id) => [id, 0]));
  st.gukjinMode = Object.fromEntries(ids.map((id) => [id, 'yeol']));
  st.gukjinSwitched = Object.fromEntries(ids.map((id) => [id, false]));
  addTaken(st, ids[0], starterBonus);
  const specTxt = spectatorIds.length ? ` · 👀 광팔기 관전: ${spectatorIds.map((id) => st.names[id]).join(', ')} (구경료 ${fmt(st.opts.spectatorFee)}코인 → 승자)` : '';
  st.log.push({ t: `🌸 ${n === 2 ? '맞고' : '3인 고스톱'} 시작! 화투 ${deckIds.length}장(보너스 ${st.opts.bonusCount}장) · ${n === 2 ? '7점' : '3점'} 이상이면 고/스톱 · 점당 ${fmt(st.unit)}코인${specTxt}`, k: 'info' });
  if (starterBonus.length) {
    const stEvents = [];
    const stolen = stealPiFromAll(st, ids[0], stEvents, '🎁 바닥 보너스 효과', true);
    st.log.push({ t: `🃏 바닥 보너스 ${starterBonus.length}장 → ${st.names[ids[0]]}님이 가져갔어요 (+${starterBonus.length * 2}피)${stolen.length ? ' · ' + stEvents[0] : ''}`, k: 'good' });
  }
  st.bisang = computeBisang(st);
  for (const id of st.ids) st.bisangSeen[id] = {};
  st.bisangFlash = [];

  // 대통령(총통): 시작 손패에 같은 월 4장 → 즉시 승리 (상대 1인당 대통령 금액, 기본 10,000코인)
  for (const id of ids) {
    const cnt = {};
    for (const c of st.hands[id]) { const m = getHwatu(c).m; cnt[m] = (cnt[m] || 0) + 1; }
    const hit = Object.keys(cnt).find((m) => Number(m) >= 1 && Number(m) <= 12 && cnt[m] >= 4);
    if (hit) { settlePresident(st, id, Number(hit)); return; }
  }
  st.log.push({ t: `🎯 선: ${st.names[ids[0]]}${starterFromWinner ? ' (전 판 승자)' : ''} 님이 먼저 시작!`, k: 'info' });
}

// ---------- 광팔기 선택 (4인 이상 · gwangSellMode 'select') ----------
function gsPlayCount(gs) { let c = 0; for (const id in gs.decided) if (gs.decided[id] === 'play') c++; return c; }
function gsSellCount(gs) { let c = 0; for (const id in gs.decided) if (gs.decided[id] === 'sell') c++; return c; }
const GS_VALUE = (cid) => {
  const h = getHwatu(cid);
  if (!h) return 0;
  if (h.kind === 'gwang') return 20;
  if (h.kind === 'yeol') return [2, 4, 8].includes(h.m) ? 12 : 8;
  if (h.kind === 'tti') return h.sub === 'bi' ? 3 : 6;
  if (h.kind === 'ssangpi') return 7;
  if (h.kind === 'bonus') return 8;
  return 1;
};

// 봇의 광팔기 선택: 광이 있거나 손패가 좋으면 '치기', 아니면 일정 확률로 '광팔기'
function botGwangSellChoice(st, pid) {
  const gs = st.gwangSell;
  const N = st.allIds.length;
  const p = gsPlayCount(gs), s = gsSellCount(gs), u = gs.pending.length;
  if (p >= 3 || u === 3 - p || (N - 3) - s <= 0) return 'play';   // 남은 자리가 모두 치기여야 할 때
  let score = 0, gwangN = 0;
  for (const c of (gs.preview[pid] || [])) {
    const h = getHwatu(c);
    if (h && h.kind === 'gwang') gwangN++;
    score += GS_VALUE(c);
  }
  const strong = (gwangN >= 1 && score >= 30) || score >= 34;
  if (strong) return 'play';
  return Math.random() < 0.5 ? 'sell' : 'play';
}

// 광팔기 선택 완료 → 3명 확정 · 51장 딜 · 본 게임 시작 (미리보기 3장은 그대로 손패로 이어 받는다)
function finalizeGwangSell(st) {
  const gs = st.gwangSell;
  if (!gs) return;
  const ids = gs.order.filter((id) => gs.decided[id] === 'play');
  const spectatorIds = gs.order.filter((id) => gs.decided[id] === 'sell');
  const preHands = {};
  for (const id of ids) preHands[id] = gs.preview[id].slice();
  // 관전자 미리보기 3장은 덱으로 돌려보내 51장을 그대로 채운다 (관전자는 안 쓰니 정보 손실 없음)
  const pool = [...gs.deck, ...spectatorIds.flatMap((id) => gs.preview[id])];
  st.gwangSell = null;
  sfxReset(st); sfxPush(st, 'shuffle', 0);
  st.log.push({ t: `🃏 이번 판 진행: ${ids.map((id) => st.names[id]).join(' · ')} / 👀 광팔기: ${spectatorIds.length ? spectatorIds.map((id) => st.names[id]).join(' · ') : '없음'}`, k: 'good' });
  dealRound(st, ids, spectatorIds, st.starterFromWinner, { hands: preHands, pool });
}

function renderGwangSell(view, ctx) {
  const { root } = ctx;
  const me = view.me;
  const gs = view.gwangSell;
  const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
  const pOf = (id) => view.players.find((p) => p.id === id) || null;
  const rows = gs.order.map((id) => {
    const p = pOf(id);
    const ch = gs.decided[id];
    const status = ch === 'play' ? `<span class="gs-gs-chip play">✋ 치기${gs.auto[id] ? ' (자동)' : ''}</span>`
      : ch === 'sell' ? `<span class="gs-gs-chip sell">🃏 광팔기${gs.auto[id] ? ' (자동)' : ''}</span>`
      : `<span class="gs-gs-chip wait">⏳ 고르는 중</span>`;
    const isMe = id === me;
    const cards = isMe && gs.myPreview && gs.myPreview.length
      ? gs.myPreview.map((c) => `<span class="hcard gs-gs-card">${hwatuSVG(getHwatu(c))}</span>`).join('')
      : [0, 1, 2].map(() => `<span class="hcard gs-gs-card gs-gs-back">${hwatuBackSVG()}</span>`).join('');
    return `<div class="gs-gs-row ${isMe ? 'me' : ''} ${ch ? 'done' : ''} ${id === view.actorId ? 'on' : ''}">
      <div class="gs-gs-who"><span class="pav">${esc(p ? p.emoji : '🙂')}</span><b>${esc(nameOf(id))}</b>${isMe ? '<span class="mini-tag me">나</span>' : ''}${status}</div>
      <div class="gs-gs-prev ${isMe ? 'mine' : 'backs'}">${cards}</div>
    </div>`;
  }).join('');

  const myPreviewBig = me && gs.myPreview && gs.myPreview.length
    ? `<div class="gs-gs-mine">
        <div class="gs-gs-mine-title">🖐 ${esc(nameOf(me))}님 미리보기 3장 <small>나만 볼 수 있어요 🙈</small></div>
        <div class="gs-gs-mine-cards">${gs.myPreview.map((c) => {
          const h = getHwatu(c);
          return `<span class="gs-gs-bigcard"><span class="hcard">${hwatuSVG(h)}</span><small>${h.m}월 ${esc(h.label || h.name || '')}</small></span>`;
        }).join('')}</div>
      </div>` : '';

  let bar = '';
  if (gs.canChoose) {
    const sellDis = gs.sellLeft <= 0 ? 'disabled' : '';
    bar = `<div class="gs-gs-choose" role="status">
      <div class="gs-gs-ask">👉 ${esc(nameOf(me))}님, 이번 판 어떻게 할까요?</div>
      <div class="btn-row gs-gs-btns">
        <button type="button" class="btn btn-peach big gs-gs-play" data-act='${esc(JSON.stringify({ type: 'gwangsel', choice: 'play' }))}'>✋ 치기 (이번 판 참여)</button>
        <button type="button" class="btn btn-primary big gs-gs-sell" ${sellDis} data-act='${esc(JSON.stringify({ type: 'gwangsel', choice: 'sell' }))}'>🃏 광팔기 (이번 판 관전)</button>
      </div>
      <div class="gs-gs-note">${gs.sellLeft <= 0 ? '관전 자리가 다 찼어요 — 이번 판은 ✋ 치기로 참여해요!' : `치기 3명이 정해지면 바로 시작! · 남은 관전 자리 ${gs.sellLeft}개`}</div>
    </div>`;
  } else if (me && gs.myChoice === 'play') {
    bar = `<div class="turn-line">✋ 내 선택: <b>치기</b> — 남은 사람을 기다리는 중…</div>`;
  } else if (me && gs.myChoice === 'sell') {
    bar = `<div class="turn-line">🃏 내 선택: <b>광팔기(관전)</b> — 남은 사람을 기다리는 중…</div>`;
  } else {
    bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님이 고르는 중…</div>`;
  }

  const banner = view.banner
    ? `<div class="gs-banner gs-banner-${esc(view.banner.kind || 'info')}" role="status" aria-live="assertive"><span>${esc(view.banner.text || '')}</span></div>` : '';

  root.innerHTML = `
    <div class="game-board gs-board felt gs-gs-board">
      <div class="gs-gs-head">
        <div class="gs-gs-title">🃏 광팔기 선택</div>
        <div class="gs-gs-sub">${gs.total}명 중 <b>3명</b>이 이번 판을 하고 나머지는 👀 광팔기(관전)!<br>내 3장 미리보기를 보고 직접 골라요.</div>
        <div class="gs-gs-count">✋ 치기 <b>${gs.playCount}/3</b> · 🃏 광팔기 <b>${gs.sellCount}/${gs.sellMax}</b></div>
      </div>
      <div class="gs-gs-list">${rows}</div>
      ${myPreviewBig}
      ${bar}
      <div class="gamelog">${logHtml(view.log)}</div>
    </div>
    ${banner}`;
  bindActs(root, (a) => ctx.send(a));
}

export default {
  id: 'gostop',
  name: '고스톱',
  emoji: '🌸',
  tagline: '맞고(2인) · 3인 고스톱 · 4인+ 광팔기 관전',
  desc: '전통 화투 48장(+보너스 쌍피 3장)으로 같은 월을 맞춰 족보를 모아요. 7점(3인은 3점) 이상이면 고! 아니면 스톱! 비상 알림·보너스 패 피 뺏기·9월 국진 1회 변경·4인 이상 광팔기 관전까지!',
  minPlayers: 2, maxPlayers: 6, solo: false, betting: true,
  options: [
    {
      key: 'unit', label: '점당', def: GOSTOP_DEFAULTS.unit,
      choices: [{ v: 50, label: '50코인' }, { v: 100, label: '100코인' }, { v: 200, label: '200코인' }, { v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }],
    },
    {
      key: 'bonusCount', label: '보너스 패', def: GOSTOP_DEFAULTS.bonusCount,
      choices: [{ v: 0, label: '없음' }, { v: 1, label: '1장' }, { v: 2, label: '2장' }, { v: 3, label: '3장' }],
    },
    { key: 'ppeok1', label: '첫뻑 (상대 1인당)', def: GOSTOP_DEFAULTS.ppeok1, house: true, min: 0, max: 1000000, step: 100, unit: '코인' },
    { key: 'ppeok2', label: '2뻑 (상대 1인당)', def: GOSTOP_DEFAULTS.ppeok2, house: true, min: 0, max: 1000000, step: 100, unit: '코인' },
    { key: 'ppeok3', label: '3뻑 (상대 1인당 · 게임 끝)', def: GOSTOP_DEFAULTS.ppeok3, house: true, min: 0, max: 1000000, step: 100, unit: '코인' },
    { key: 'president', label: '대통령 4장 (상대 1인당 · 게임 끝)', def: GOSTOP_DEFAULTS.president, house: true, min: 0, max: 10000000, step: 1000, unit: '코인' },
    { key: 'spectatorFee', label: '광팔기 구경료 (4인 이상 관전자 → 승자)', def: GOSTOP_DEFAULTS.spectatorFee, house: true, min: 0, max: 100000, step: 100, unit: '코인' },
    {
      key: 'gwangSellMode', label: '광팔기 방식 (4인 이상)', def: GOSTOP_DEFAULTS.gwangSellMode, hideSummary: true,
      choices: [{ v: 'select', label: '🙋 직접 선택' }, { v: 'auto', label: '🔁 자동 지정' }],
    },
    {
      key: 'speed', label: '진행 속도', def: GOSTOP_DEFAULTS.speed, hideSummary: true,
      choices: [{ v: 'slow', label: '🐢 아주 느리게 (부모님 모드)' }, { v: 'normal', label: '🌸 여유 있게 (기본)' }, { v: 'fast', label: '⚡ 빠르게' }],
    },
  ],
  rules: [
    '2명이면 맞고(손패 10장, 바닥 8장, 7점 나기), 3명이면 고스톱(손패 7장, 바닥 6장, 3점 나기)!',
    '전통 화투 48장 + 보너스 쌍피(기본 3장, 설정 0~3장) = 51장. 손패 한 장을 내서 바닥의 같은 월과 맞추고, 덱에서 한 장을 뒤집어 맞춰요.',
    '바닥에 같은 월 패가 두 장 있으면 둘 중 원하는 한 장만 먹어요(고르는 화면이 뜸). 뒤집은 패로도 두 장 중 하나를 골라요. 단, 뻑으로 세 장이 쌓인 월을 싹쓸이하면 폭탄!',
    '보너스 패: 손에서 내면 +2피 후 덱에서 1장 보충·계속 내 차례 / 뒤집히면 +2피 후 다음 장 계속 / 바닥에 깔리면 선이 가져가요.',
    '보너스 패를 얻으면(바닥·손패·뒤집기 모두) 다른 모든 참가자에게서 피 1장씩 뺏어와요 (일반 피 우선, 없으면 쌍피 1장, 없으면 건너뜀).',
    '비상 알림: 청단·홍단·초단·고도리 2장을 먹었는데 3번째가 아직 상대에게 안 죽었거나, 광을 2장 이상 먹고 남은 광이 살아 있다면 🚨비상 배지 + 사이렌!',
    '9월 국진(9-0): 먹으면 자기 차례에 한 번 열끗 ⇄ 쌍피(2피)로 변경할 수 있어요. 바꾸면 점수·열끗/멍따 계산이 바로 반영되고 그 판에선 고정!',
    '4인 이상이면 이번 판 진행자 3명(51장)만 플레이하고 나머지는 👀 광팔기·관전! (기본) 직접 선택이면 각자 3장 미리보기를 보고 ✋ 치기 / 🃏 광팔기를 고르고, 3명이 정해지면 바로 시작! (⚙️ 설정에서 자동 지정으로 바꿀 수 있어요) 관전자는 라운드가 승자로 끝나면 구경료를 승자에게 내요.',
    '진행 속도는 ⚙️ 설정에서 🐢 아주 느리게(부모님 모드) / 🌸 여유 있게(기본 — 뒤집은 패 확인 4.2초) / ⚡ 빠르게 중에 고를 수 있어요.',
    '연속으로 한 판 더 하면 전 판 승자가 선(먼저 시작)으로 시작해요! (나가리면 기존 순서 유지/순환)',
    '족보: 광(삼광 3·비삼광 2·사광 4·오광 15), 열끗 5장부터·고도리 5점, 띠 5장부터·홍단/청단/초단 3점, 피 10장부터(쌍피·보너스=2피)',
    '뻑 보너스: 첫뻑은 각자 자기 첫 번째 턴에 낸 뻑만! (도중 뻑은 보너스 없음) · 2뻑 2,000 · 3뻑 3,000 + 게임 끝 (기본값 · 설정에서 변경)',
    '대통령: 시작 손패에 같은 월 4장이면 상대 1인당 10,000코인, 즉시 게임 끝 (기본값 · 설정에서 변경)',
    '점수를 먹어 기준 점수(맞고 7점·3인 3점)에 오르면 그 턴에 바로 고(계속, 1고 +1점·3고부터 2배씩) 또는 스톱(이기기)을 물어요. 마지막 손패까지 냈는데 기준 이상이면 묻지 않고 스톱 승리! 박: 피박·광박·멍따/멍박·고박은 점수를 2배로!',
    '뻑(세 장 바닥), 쪽, 쓸(바닥 싹쓸이)에서 상대 피를 뺏어와요.',
  ],

  create(players, opts = {}) {
    const allIds = players.map((p) => p.id);
    const totalN = allIds.length;
    const round = opts.round || 0;
    const hasStartSeat = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < totalN;
    const balances = opts.balances || {};
    const cfg = {
      unit: intOpt(opts.unit, GOSTOP_DEFAULTS.unit, 1, 1000000),
      bonusCount: intOpt(opts.bonusCount, GOSTOP_DEFAULTS.bonusCount, 0, 3),
      ppeok1: intOpt(opts.ppeok1, GOSTOP_DEFAULTS.ppeok1, 0, 10000000),
      ppeok2: intOpt(opts.ppeok2, GOSTOP_DEFAULTS.ppeok2, 0, 10000000),
      ppeok3: intOpt(opts.ppeok3, GOSTOP_DEFAULTS.ppeok3, 0, 10000000),
      president: intOpt(opts.president, GOSTOP_DEFAULTS.president, 0, 100000000),
      spectatorFee: intOpt(opts.spectatorFee, GOSTOP_DEFAULTS.spectatorFee, 0, 10000000),
      gwangSellMode: GWANGSELL_MODES.includes(opts.gwangSellMode) ? opts.gwangSellMode : GOSTOP_DEFAULTS.gwangSellMode,
      speed: GOSTOP_SPEEDS.includes(opts.speed) ? opts.speed : GOSTOP_DEFAULTS.speed,
    };
    const st = {
      phase: 'play', players, allIds, ids: [], spectatorIds: [], names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      unit: cfg.unit, threshold: totalN === 2 ? 7 : 3, opts: cfg,
      starterId: allIds[0], starterFromWinner: hasStartSeat,
      startBalances: Object.fromEntries(allIds.map((id) => [id, balances[id] ?? 0])),
      hands: {}, floor: [], deck: {}, taken: {},
      gos: {}, lastOffer: {},
      turnIdx: 0, goStop: null, pick: null, lastAction: null, log: [], result: null, round,
      ppeokCount: {}, turnsPlayed: {},
      instantDeltas: Object.fromEntries(allIds.map((id) => [id, 0])),
      instantEvents: [],
      gukjinMode: {}, gukjinSwitched: {},
      bisang: {}, bisangSeen: {}, bisangFlash: [], banner: null,
      sfx: { seq: 0, ev: [] }, gwangSell: null,
    };
    // 4인 이상 + 직접 선택(기본): 바로 3명을 정하지 않고 '광팔기 선택' 단계부터!
    // 각자 3장 미리보기를 받아 본인 화면에서만 보고 ✋ 치기 / 🃏 광팔기를 고른다.
    if (totalN >= 4 && cfg.gwangSellMode === 'select') {
      const shift = hasStartSeat ? opts.startSeat : 0;
      const order = allIds.map((_, k) => allIds[(shift + k) % totalN]);
      let deck = shuffle(goStopDeck(cfg.bonusCount));
      const preview = {};
      for (const id of order) preview[id] = [deck.pop(), deck.pop(), deck.pop()];
      st.phase = 'gwangSell';
      st.ids = order.slice();
      st.starterId = order[0];
      st.threshold = 3;
      st.gwangSell = { order, pending: order.slice(), decided: {}, auto: {}, preview, deck };
      st.log.push({ t: `🃏 광팔기 선택! ${totalN}명 중 이번 판에 3명이 고스톱을 해요. 내 3장 미리보기를 보고 ✋ 치기 / 🃏 광팔기를 골라 주세요!`, k: 'info' });
      return st;
    }
    // 2·3인 또는 자동 지정(4인 이상): 이번 판 진행자 3명만 실제 고스톱(51장)을 하고 나머지는 광팔기(관전)
    // 연속 게임: 전 판 승자(선)가 먼저 시작 (나가리·무승부면 그대로/순환)
    const shift = hasStartSeat ? opts.startSeat : (totalN <= 3 ? 0 : round % totalN);
    const ids = totalN <= 3
      ? allIds.map((_, k) => allIds[(shift + k) % totalN])
      : [0, 1, 2].map((k) => allIds[(shift + k) % totalN]);
    const spectatorIds = allIds.filter((id) => !ids.includes(id));
    dealRound(st, ids, spectatorIds, hasStartSeat);
    return st;
  },

  actorId(st) {
    if (st.phase === 'done') return null;
    if (st.phase === 'gwangSell') return (st.gwangSell && st.gwangSell.pending && st.gwangSell.pending[0]) || null;
    if (st.phase === 'goStop') return st.goStop.pid;
    if (st.phase === 'pick') return st.pick.pid;
    return st.ids[st.turnIdx];
  },

  action(st, pid, a) {
    if (st.phase === 'done') return { ok: false };
    st.banner = null; // 새 행동이 들어오면 지난 배너는 지운다 (행동 중 새 이벤트가 또 띄움)
    const n = st.ids.length;

    // ---- 9월 국진(열끗 ⇄ 쌍피) 1회 변경: 자기 차례(play)에만, 9-0을 먹은 사람만, 한 판에 1번 ----
    if (a && a.type === 'gukjin') {
      if (st.phase !== 'play' || pid !== st.ids[st.turnIdx]) return { ok: false, error: '내 차례에만 국진을 바꿀 수 있어요.' };
      if (!st.taken[pid] || !st.taken[pid].includes('9-0')) return { ok: false, error: '9월 국진(열끗)을 먹은 사람만 바꿀 수 있어요.' };
      if (st.gukjinSwitched[pid]) return { ok: false, error: '국진은 한 판에 한 번만 바꿀 수 있어요.' };
      const next = st.gukjinMode[pid] === 'ssangpi' ? 'yeol' : 'ssangpi';
      sfxReset(st); sfxPush(st, 'prompt', 0);
      st.gukjinMode[pid] = next;
      st.gukjinSwitched[pid] = true;
      const nsc = scoreHwatu(st.taken[pid], next).total;
      st.log.push({ t: `🃏 ${st.names[pid]} 님 9월 국진을 ${next === 'ssangpi' ? '쌍피(2피)' : '열끗'}로 변경! (1회 변경 완료 · 현재 ${nsc}점)`, k: 'good' });
      if (st.lastAction) st.lastAction.events = [...(st.lastAction.events || []), `🃏 국진 → ${next === 'ssangpi' ? '쌍피' : '열끗'} (1회 변경)`];
      updateBisang(st);
      return { ok: true };
    }

    if (st.phase === 'gwangSell') {
      const gs = st.gwangSell;
      if (!gs) return { ok: false };
      if (!a || a.type !== 'gwangsel') return { ok: false, error: '✋ 치기 또는 🃏 광팔기를 골라 주세요.' };
      if (gs.decided[pid]) return { ok: false, error: '이미 선택했어요.' };
      if (!gs.pending.includes(pid)) return { ok: false, error: '참가자가 아니에요.' };
      const choice = a.choice === 'play' || a.choice === 'sell' ? a.choice : null;
      if (!choice) return { ok: false, error: '✋ 치기 또는 🃏 광팔기를 골라 주세요.' };
      const N = st.allIds.length;
      if (choice === 'sell' && (N - 3) - gsSellCount(gs) <= 0) return { ok: false, error: '관전 자리가 다 찼어요. ✋ 치기로 참여해 주세요.' };
      sfxReset(st);
      gs.decided[pid] = choice; gs.auto[pid] = false;
      gs.pending = gs.pending.filter((x) => x !== pid);
      if (choice === 'sell') {
        st.banner = { kind: 'gwangSell', pid, text: `🃏 ${st.names[pid]}님 광팔기! (이번 판 관전)` };
        sfxPush(st, 'prompt', 0);
        sfxPush(st, 'say', 160, '광팔기!');
        st.log.push({ t: `🃏 ${st.names[pid]} 님 광팔기 선택 — 이번 판은 👀 관전!`, k: 'info' });
      } else {
        st.banner = { kind: 'gwangPlay', pid, text: `✋ ${st.names[pid]}님 치기! (이번 판 참여)` };
        sfxPush(st, 'match', 0);
        sfxPush(st, 'say', 160, '치기!');
        st.log.push({ t: `✋ ${st.names[pid]} 님 치기 선택 — 이번 판 참여!`, k: 'good' });
      }
      // 인원 제약 자동 처리: 3명이 '치기' 확정 → 남은 사람 전원 광팔기 / 남은 사람 = 남은 자리 → 전원 치기 확정
      const pN = gsPlayCount(gs), u = gs.pending.length;
      if (pN >= 3 || u === 3 - pN) {
        const fill = pN >= 3 ? 'sell' : 'play';
        for (const id of gs.pending.slice()) {
          gs.decided[id] = fill; gs.auto[id] = true;
          if (fill === 'sell') {
            st.log.push({ t: `🃏 ${st.names[id]} 님은 남은 자리 자동 광팔기 — 👀 관전!`, k: 'info' });
            sfxPush(st, 'say', 520, '광팔기!');
          } else {
            st.log.push({ t: `✋ ${st.names[id]} 님은 남은 자리 자동 치기 확정!`, k: 'good' });
          }
        }
        gs.pending = [];
      }
      if (gs.pending.length === 0) finalizeGwangSell(st);
      return { ok: true };
    }

    if (st.phase === 'goStop') {
      if (pid !== st.goStop.pid) return { ok: false, error: '차례가 아니에요.' };
      if (a.type === 'stop') {
        sfxReset(st); sfxPush(st, 'stop', 0);
        st.banner = { kind: 'stop', pid, text: `🛑 ${st.names[pid]}님 스톱!` };
        sfxPush(st, 'say', 140, '스톱!');
        settle(st, pid);
        return { ok: true };
      }
      if (a.type === 'go') {
        if (st.goStop.isLast) return { ok: false, error: '더 뽑을 카드가 없어요. 스톱만 가능해요.' };
        sfxReset(st); sfxPush(st, 'go', 0);
        st.gos[pid] = (st.gos[pid] || 0) + 1;
        const gosN = st.gos[pid];
        const goWord = gosN === 1 ? '원고!' : gosN === 2 ? '투고!' : gosN === 3 ? '쓰리고!' : `${gosN}고!`;
        const goIcon = gosN === 1 ? '🔥' : gosN === 2 ? '🔥🔥' : '💥💥💥';
        const goMultTxt = gosN >= 3 ? ` · ×${Math.pow(2, gosN - 2)}배` : '';
        st.banner = { kind: 'go', pid, text: `${goIcon} ${st.names[pid]}님 ${goWord} (${gosN}고${goMultTxt})` };
        sfxPush(st, 'say', 140, goWord);
        st.lastOffer[pid] = Math.max(st.lastOffer[pid] || 0, st.goStop.score);
        st.log.push({ t: `🔥 ${st.names[pid]} 님 고! (${st.gos[pid]}고) 계속 갑니다!`, k: 'bonus' });
        st.goStop = null;
        advanceTurn(st);
        return { ok: true };
      }
      return { ok: false };
    }

    // ---- 바닥의 같은 월 두 장 중 먹을 패 고르기 ----
    if (st.phase === 'pick') {
      const pk = st.pick;
      if (pid !== pk.pid) return { ok: false, error: '차례가 아니에요.' };
      if (a.type !== 'pick') return { ok: false, error: '바닥의 두 패 중 먹을 패를 골라 주세요.' };
      if (!pk.options.includes(a.card)) return { ok: false, error: '바닥에 있는 두 패 중 하나를 골라 주세요.' };
      sfxReset(st);
      sfxPush(st, 'match', 0);
      st.phase = 'play';
      st.pick = null;
      const chosen = a.card;
      const left = pk.options.find((c) => c !== chosen);
      const la = pk.la;
      st.floor = st.floor.filter((c) => c !== chosen);
      if (pk.source === 'hand') {
        const took = [pk.handCard, chosen];
        addTaken(st, pid, took);
        la.handTook = took;
        la.pick = { source: 'hand', month: pk.month, chosen, left };
        la.events.push(`🎯 ${pk.month}월 두 장 중 ${getHwatu(chosen).name} 선택`);
        st.log.push({ t: `${st.names[pid]} — ${pk.month}월 두 장 중 ${getHwatu(chosen).name} 선택`, k: 'info' });
        return resolveDraw(st, pid, pk.handCard, la, 2, pk.month, pk.events);
      }
      // 뒤집은 패로 두 장 중 하나 고른 경우
      const tookD = [pk.drawCard, chosen];
      addTaken(st, pid, tookD);
      la.drawTook = tookD;
      la.pick2 = { source: 'draw', month: pk.month, chosen, left };
      la.events.push(`🎯 뒤집은 ${pk.month}월 두 장 중 ${getHwatu(chosen).name} 선택`);
      st.log.push({ t: `${st.names[pid]} — 뒤집은 ${pk.month}월 두 장 중 ${getHwatu(chosen).name} 선택`, k: 'info' });
      return finishTurn(st, pid, la, false, pk.isLastCard, pk.events);
    }

    if (pid !== st.ids[st.turnIdx]) return { ok: false, error: '지금 차례가 아니에요.' };
    if (a.type !== 'play') return { ok: false };
    const hand = st.hands[pid];
    const ci = hand.indexOf(a.card);
    if (ci < 0) return { ok: false, error: '손에 없는 카드예요.' };
    const card = hand.splice(ci, 1)[0];
    const cObj = getHwatu(card);

    // ---- 손에서 보너스 패(쌍피)를 냄: +2피 + 다른 모든 참가자에게서 피 1장씩 뺏어오기 → 덱에서 1장 보충 → 계속 내 차례 ----
    if (isBonusCard(cObj)) {
      sfxReset(st); sfxPush(st, 'bonus', 0);
      const events = [];
      const la = { pid, handCard: card, drawCard: null, bonusPlay: true, took: [card], handTook: [card], drawTook: [], events, bonusDraw: [], piSteals: [] };
      st.lastAction = la;
      addTaken(st, pid, [card]);
      events.push('✨ 보너스 쌍피! +2피');
      const stolen = stealPiFromAll(st, pid, events, '🎁 보너스 효과');
      la.piSteals = stolen;
      if (stolen.length) sfxPush(st, 'steal', 90);
      let replaced = false;
      if (st.deck.length) {
        const r = st.deck.pop();
        st.hands[pid].push(r); // 보충 카드는 손으로 (비공개 — lastAction에 넣지 않는다)
        replaced = true;
      }
      if (replaced) events.push('덱에서 1장 보충 → 계속 내 차례');
      st.log.push({ t: `${st.names[pid]} — ${events.join(' / ')}${replaced ? ' · 덱에서 1장 보충' : ''}`, k: 'good' });
      updateBisang(st);
      // 턴 유지. (보충 카드도 보너스면 같은 차례에 또 낼 수 있다)
      // 남은 손패가 없고 덱도 비었으면 판을 마무리.
      if (st.hands[pid].length === 0 && st.deck.length === 0) {
        afterTurn(st, pid, false, true, events);
      }
      return { ok: true };
    }

    sfxReset(st); sfxPush(st, 'slap', 0);
    const cm = cObj.m;
    const events = [];
    const la = { pid, handCard: card, drawCard: null, took: [], handTook: [], drawTook: [], events, bonusDraw: [] };
    st.lastAction = la;

    let tookWithHand = 0;
    const sameFloor = st.floor.filter((c) => getHwatu(c).m === cm);
    if (sameFloor.length === 2) {
      // 바닥에 같은 월 두 장 → 둘 중 한 장만 고르게 하고 멈춘다 (손패는 이미 냈다)
      st.phase = 'pick';
      st.pick = {
        pid, source: 'hand', month: cm, options: sameFloor.slice(), handCard: card, drawCard: null,
        la, events, isLastCard: false,
      };
      sfxPush(st, 'prompt', 130);
      st.log.push({ t: `❓ ${st.names[pid]} — 바닥의 ${cm}월 두 장 중 먹을 패 고르기`, k: 'info' });
      return { ok: true };
    }
    if (sameFloor.length >= 1) {
      st.floor = st.floor.filter((c) => getHwatu(c).m !== cm);
      const took = [...sameFloor, card];
      addTaken(st, pid, took);
      la.handTook = took;
      tookWithHand = took.length;
      sfxPush(st, 'match', 70);
      if (took.length >= 3) {
        // 뻑으로 세 장 쌓인 월을 4장째로 싹쓸이 → 폭탄
        stealPi(st, pid, 1, events, '폭탄! 4장 싹쓸이');
        sfxPush(st, 'special', 190);
      }
    } else {
      st.floor.push(card);
    }
    return resolveDraw(st, pid, card, la, tookWithHand, cm, events);
  },

  bot(st) {
    if (st.phase === 'done') return null;
    if (st.phase === 'gwangSell') {
      const gs = st.gwangSell;
      if (!gs || !gs.pending.length) return null;
      try { return { type: 'gwangsel', choice: botGwangSellChoice(st, gs.pending[0]) }; }
      catch (e) { return { type: 'gwangsel', choice: 'play' }; }
    }
    if (st.phase === 'pick') {
      const pk = st.pick;
      if (!pk || !pk.options.length) return null;
      const opt = pk.options.slice().sort((a, b) => pickValue(b) - pickValue(a));
      return { type: 'pick', card: opt[0] };
    }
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
    // 9월 국진을 먹었고 아직 변경 전이면: 쌍피로 바꿔 점수가 더 높아질 때 자동 변경
    if (st.phase === 'play' && (st.taken[pid] || []).includes('9-0') && !st.gukjinSwitched[pid]) {
      const curMode = st.gukjinMode[pid] || 'yeol';
      const altMode = curMode === 'ssangpi' ? 'yeol' : 'ssangpi';
      const curSc = scoreHwatu(st.taken[pid], curMode).total;
      const altSc = scoreHwatu(st.taken[pid], altMode).total;
      if (altSc > curSc) return { type: 'gukjin' };
    }
    const card = botPlayCard(st, pid);
    if (!card) return null;
    return { type: 'play', card };
  },

  view(st, viewerId) {
    if (st.phase === 'gwangSell' && st.gwangSell) {
      const gs = st.gwangSell;
      const decided = { ...gs.decided };
      const p = gsPlayCount(gs), s = gsSellCount(gs);
      const myPreview = viewerId && gs.preview[viewerId] ? gs.preview[viewerId].slice() : [];
      return {
        phase: 'gwangSell', players: st.players, me: viewerId, actorId: this.actorId(st),
        activeIds: st.allIds.slice(), spectatorIds: [], allCount: st.allIds.length,
        turnId: this.actorId(st), threshold: 3, unit: st.unit, starterId: st.starterId || st.allIds[0], starterFromWinner: !!st.starterFromWinner,
        myHand: [], handCounts: {}, floor: [], deckCount: 0, taken: {}, scores: {},
        gos: {}, lastOffer: {}, lastAction: null, goStop: null, pick: null,
        log: st.log.slice(-22), result: null, ppeokCount: {}, instantDeltas: { ...st.instantDeltas },
        bonusCount: st.opts.bonusCount, turnsPlayed: {}, gukjinMode: {}, gukjinSwitched: {}, canSwitchGukjin: false,
        bisang: {}, bisangFlash: [], banner: st.banner || null,
        seq: st.sfx ? st.sfx.seq : 0, sfx: st.sfx ? { seq: st.sfx.seq, ev: st.sfx.ev } : null,
        isSpectator: false, spectatorFee: st.opts.spectatorFee || 0, speed: st.opts.speed, gwangSellMode: st.opts.gwangSellMode,
        // 상대 미리보기 카드는 절대 넣지 않는다 — myPreview 는 보는 사람 본인 것만!
        gwangSell: {
          order: gs.order.slice(), pending: gs.pending.slice(), decided, auto: { ...gs.auto },
          myChoice: viewerId ? (decided[viewerId] || null) : null, myPreview, previewCount: GWANGSELL_PREVIEW,
          playCount: p, sellCount: s, needPlay: Math.max(0, 3 - p), sellMax: st.allIds.length - 3,
          sellLeft: Math.max(0, (st.allIds.length - 3) - s), canChoose: !!(viewerId && gs.pending.includes(viewerId)),
          total: st.allIds.length,
        },
      };
    }
    const scores = {};
    for (const id of st.ids) {
      const s = scoreHwatu(st.taken[id], st.gukjinMode[id]);
      scores[id] = { total: s.total, gwang: s.gwang, yeol: s.yeol, ttiCount: s.ttiCount, pi: s.pi, piCards: s.piCards, bonus: s.bonus, parts: s.parts.map((p) => `${p.label} ${p.pts}`) };
    }
    // 고를 수 있는 두 장은 해당 차례의 플레이어에게만 고르는 UI로 보여 준다 (다른 사람은 구경만)
    const pickView = (st.phase === 'pick' && st.pick && viewerId === st.pick.pid)
      ? { pid: st.pick.pid, month: st.pick.month, source: st.pick.source, options: st.pick.options.slice(), handCard: st.pick.handCard, drawCard: st.pick.drawCard }
      : null;
    const isSpectator = !!viewerId && (st.spectatorIds || []).includes(viewerId);
    const viewerActive = !!viewerId && st.ids.includes(viewerId);
    const canSwitchGukjin = !!(viewerActive && st.phase === 'play' && this.actorId(st) === viewerId
      && st.taken[viewerId].includes('9-0') && !st.gukjinSwitched[viewerId]);
    const bisang = computeBisang(st);   // 매 뷰마다 현재 먹은 패 기준으로 신선하게 계산 (배지·모달·관전 모두 최신)
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId: this.actorId(st),
      activeIds: st.ids.slice(), spectatorIds: (st.spectatorIds || []).slice(), isSpectator, allCount: (st.allIds || st.ids).length,
      spectatorFee: st.opts.spectatorFee || 0,
      turnId: st.ids[st.turnIdx], threshold: st.threshold, unit: st.unit,
      starterId: st.starterId || st.ids[0], starterFromWinner: !!st.starterFromWinner,
      myHand: viewerId && st.hands[viewerId] ? st.hands[viewerId].slice() : [],
      handCounts: Object.fromEntries(st.ids.map((id) => [id, st.hands[id].length])),
      floor: st.floor.slice(), deckCount: st.deck.length,
      taken: Object.fromEntries(st.ids.map((id) => [id, st.taken[id].slice()])),
      scores, gos: st.gos, lastOffer: st.lastOffer, lastAction: st.lastAction, goStop: st.goStop, pick: pickView,
      log: st.log.slice(-22), result: st.result,
      ppeokCount: { ...st.ppeokCount }, instantDeltas: { ...st.instantDeltas },
      bonusCount: st.opts.bonusCount,
      turnsPlayed: { ...st.turnsPlayed },
      gukjinMode: { ...st.gukjinMode }, gukjinSwitched: { ...st.gukjinSwitched }, canSwitchGukjin,
      bisang, bisangFlash: st.bisangFlash || [], banner: st.banner || null,
      seq: st.sfx ? st.sfx.seq : 0,
      sfx: st.sfx ? { seq: st.sfx.seq, ev: st.sfx.ev } : null,
    };
  },

  render(view, ctx) {
    if (view.phase === 'gwangSell' && view.gwangSell) { renderGwangSell(view, ctx); return; }
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const myTurn = view.actorId === me && view.phase === 'play';
    const hcard = (id, cls = '') => `<span class="hcard ${cls}">${hwatuSVG(getHwatu(id))}</span>`;
    const pkView = view.phase === 'pick' && view.pick && view.pick.pid === me ? view.pick : null;
    const isOn = (id) => id === view.actorId || (view.phase === 'play' && id === view.turnId);

    const headOf = (p) => {
      const s = view.scores[p.id];
      const gos = view.gos[p.id] || 0;
      const pkN = (view.ppeokCount && view.ppeokCount[p.id]) || 0;
      const bs = (view.bisang && view.bisang[p.id]) || [];
      const gukjinSw = view.gukjinSwitched && view.gukjinSwitched[p.id];
      return `<div class="gs-player-head"><span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        ${view.starterId === p.id ? '<span class="mini-tag me gs-starter-tag">선</span>' : ''}
        <span class="gs-score">${s.total}점</span>${gos ? `<span class="mini-tag warn">${gos}고</span>` : ''}${pkN ? `<span class="mini-tag warn">💥 ${pkN}뻑</span>` : ''}
        ${gukjinSw ? `<span class="mini-tag">국진→${(view.gukjinMode || {})[p.id] === 'ssangpi' ? '쌍피' : '열끗'}</span>` : ''}
        ${bs.map((l) => `<span class="gs-bisang-badge">🚨 ${esc(l)}</span>`).join('')}
        <span class="gs-cnts">광${s.gwang} 열${s.yeol} 띠${s.ttiCount} 피${s.pi}</span>
        ${p.id !== me ? `<span class="gs-handcnt">손패 ${view.handCounts[p.id]}장</span>` : ''}
      </div>`;
    };

    // 1. 상대(들)의 먹은 패 — 맨 위, 작고 촘촘하게 (관전자는 진행자 전원을 상대로 본다)
    const activeIds = view.activeIds || view.players.map((p) => p.id);
    const activePlayers = view.players.filter((p) => activeIds.includes(p.id));
    const meActive = !!me && activePlayers.some((p) => p.id === me);
    const oppPlayers = activePlayers.filter((p) => (meActive ? p.id !== me : true));
    const mePlayer = meActive ? activePlayers.find((p) => p.id === me) : null;
    const bisangStrip = (view.spectatorIds && view.spectatorIds.length)
      ? `<div class="gs-spectators">👀 광팔기 · 관전 중: ${view.spectatorIds.map((id) => { const p = view.players.find((x) => x.id === id); return p ? `${esc(p.emoji)} ${esc(p.name)}` : ''; }).join(', ')} <small>구경료 ${fmt(view.spectatorFee || 0)}코인 → 승자</small></div>` : '';
    const oppsBox = oppPlayers.map((p) => `<div class="gs-player gs-opp ${isOn(p.id) ? 'on' : ''}">
      ${headOf(p)}
      <button type="button" class="gs-pile-btn" data-gsinspect="${esc(p.id)}" aria-label="${esc(p.name)} 님 먹은 패 크게 보기" title="눌러서 먹은 패 크게 보기">
        ${takenPileHtml(view.taken[p.id], view.scores[p.id].pi, true, { gukjinMode: (view.gukjinMode || {})[p.id], yeolCount: view.scores[p.id].yeol })}
        <span class="gs-inspect-hint">🔍 보기</span>
      </button>
    </div>`).join('');

    const la = view.lastAction;
    const floorCards = view.floor.map((c) => {
      const hi = la && [la.handCard, la.drawCard].includes(c) ? ' just' : '';
      if (pkView && pkView.options.includes(c)) {
        return `<button class="cardbtn gs-pickcard pickable" data-act='${esc(JSON.stringify({ type: 'pick', card: c }))}' aria-label="${esc(getHwatu(c).name)} 먹기">${hcard(c, 'gs-floor-card')}</button>`;
      }
      return `<span class="hcard gs-floor-card${hi}">${hwatuSVG(getHwatu(c))}</span>`;
    }).join('');

    const lastLine = la ? `<div class="gs-lastact">
        <span class="gs-la-label">${la.pid ? `${esc(nameOf(la.pid))} 방금` : '방금'}</span>
        ${la.handCard ? `<span class="gs-la-item">${hcard(la.handCard, 'hcard-mini')}<small>${la.bonusPlay ? '보너스 패' : '낸 패'}</small></span>` : ''}
        ${la.bonusDraw && la.bonusDraw.length ? `<span class="gs-la-item">${la.bonusDraw.map((c) => hcard(c, 'hcard-mini')).join('')}<small>뒤집은 보너스</small></span>` : ''}
        ${la.drawCard ? `<span class="gs-la-arrow">→</span><span class="gs-la-item">${hcard(la.drawCard, 'hcard-mini')}<small>뒤집은 패</small></span>` : ''}
        ${la.events && la.events.length ? `<span class="gs-la-events">${la.events.map((e) => `<span class="gs-ev">${esc(e)}</span>`).join('')}</span>` : ''}
      </div>` : '';
    const celebrate = la && la.celebrate
      ? `<div class="gs-celebrate ${esc(la.celebrate.kind)}" role="status">${esc(la.celebrate.text)}</div>` : '';
    const banner = view.banner
      ? `<div class="gs-banner gs-banner-${esc(view.banner.kind || 'info')}" role="status" aria-live="assertive"><span>${esc(view.banner.text || '')}</span></div>` : '';
    const bisangBanner = (view.bisangFlash && view.bisangFlash.length)
      ? `<div class="gs-bisang-banner" role="status">${view.bisangFlash.map((f) => `<span>🚨 ${esc(nameOf(f.pid))} ${esc(f.label)}!!</span>`).join('')}</div>` : '';

    let bar = '';
    if (view.isSpectator) {
      bar = view.phase === 'done' ? '<div class="turn-line">🎉 판이 끝났어요! 결과를 확인하세요.</div>'
        : `<div class="turn-line">👀 광팔기 · 관전 중… ${esc(nameOf(view.actorId))} 님이 플레이해요</div>`;
    } else if (view.phase === 'done') {
      bar = '<div class="turn-line">🎉 판이 끝났어요! 결과를 확인하세요.</div>';
    } else if (view.phase === 'goStop') {
      const gs = view.goStop;
      if (gs.pid === me) {
        const s = view.scores[me];
        const gosN = view.gos[me] || 0;
        bar = `<div class="gs-gostop" role="status">
          <div class="gs-gs-title">🎯 <b>${s.total}점</b> 달성!${gosN ? ` <span class="gs-gs-gos">${gosN}고</span>` : ''}</div>
          ${s.parts.length ? `<div class="gs-parts">${esc(s.parts.join(' + '))}</div>` : ''}
          <div class="gs-gs-sub">${gs.isLast ? '남은 패가 마지막이에요 — 스톱하면 이겨요!' : '더 모으려면 🔥 고 · 지금 이기려면 🛑 스톱'}</div>
          <div class="btn-row">
            ${gs.isLast ? '' : `<button class="btn btn-peach big" data-act='${esc(JSON.stringify({ type: 'go' }))}'>🔥 고 (계속)</button>`}
            <button class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'stop' }))}'>🛑 스톱 (승리)</button>
          </div>
        </div>`;
      } else {
        bar = `<div class="turn-line">⏳ ${esc(nameOf(gs.pid))} 님이 고/스톱을 고민 중…</div>`;
      }
    } else if (view.phase === 'pick') {
      if (pkView) {
        bar = `<div class="gs-pickbar" role="status">
          <div class="gs-pick-title">👉 먹을 패를 고르세요!<small>바닥의 ${pkView.month}월 두 장 중 한 장만 가져가요</small></div>
          <div class="gs-pick-row">${pkView.options.map((c) => {
            const h = getHwatu(c);
            return `<button class="cardbtn pickable" data-act='${esc(JSON.stringify({ type: 'pick', card: c }))}' aria-label="${esc(h.name)} 선택">
              <span class="hcard hcard-mini">${hwatuSVG(h)}</span><small>${h.m}월 ${esc(h.label)}</small>
            </button>`;
          }).join('')}</div>
        </div>`;
      } else {
        bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님이 먹을 패를 고르는 중…</div>`;
      }
    } else if (myTurn) {
      const sc = me ? view.scores[me] : null;
      const hint = sc && sc.total >= view.threshold ? `(${sc.total}점 · 스톱 가능)` : `(${view.threshold}점 이상이면 스톱 가능)`;
      bar = `<div class="action-note">👉 낼 카드를 고르세요! ${hint}</div>`;
    } else {
      bar = `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    }

    // 3. 내 먹은 패 — 내 손패 바로 위(내 앞!)
    const myGukjinHtml = (() => {
      if (!meActive || !view.taken[me] || !view.taken[me].includes('9-0')) return '';
      const mode = (view.gukjinMode || {})[me] || 'yeol';
      if ((view.gukjinSwitched || {})[me]) return `<div class="gs-gukjin-row"><span class="gs-gukjin-done">🃏 9월 국진: ${mode === 'ssangpi' ? '쌍피(2피)' : '열끗'} · 변경 완료</span></div>`;
      if (!view.canSwitchGukjin) return `<div class="gs-gukjin-row"><span class="gs-gukjin-hint">🃏 9월 국진 보유 — 내 차례에 열끗 ⇄ 쌍피 1회 변경 가능</span></div>`;
      return `<div class="gs-gukjin-row"><button class="btn btn-peach sm gs-gukjin-btn" data-act='${esc(JSON.stringify({ type: 'gukjin' }))}'>🃏 국진: ${mode === 'ssangpi' ? '쌍피 → 열끗' : '열끗 → 쌍피'} (1회 변경)</button></div>`;
    })();
    const mineBox = mePlayer ? `<div class="gs-player gs-mine ${isOn(mePlayer.id) ? 'on' : ''}">
      <div class="gs-mine-title">🖐 내 먹은 패 <small>${esc(mePlayer.name)}</small></div>
      ${headOf(mePlayer)}
      ${myGukjinHtml}
      <button type="button" class="gs-pile-btn" data-gsinspect="${esc(mePlayer.id)}" aria-label="내가 먹은 패 크게 보기" title="눌러서 먹은 패 크게 보기">
        ${takenPileHtml(view.taken[mePlayer.id], view.scores[mePlayer.id].pi, false, { gukjinMode: (view.gukjinMode || {})[mePlayer.id], yeolCount: view.scores[mePlayer.id].yeol })}
        <span class="gs-inspect-hint">🔍 보기</span>
      </button>
    </div>` : (view.isSpectator ? `<div class="gs-player gs-spectator-box">👀 광팔기 · 관전 중 <small>${esc(nameOf(me))} 님은 이번 판을 구경해요 · 구경료 ${fmt(view.spectatorFee || 0)}코인 → 승자</small></div>` : '');

    // fcr-v9: ⇄ 정리 — 내 화면에만 적용되는 표시용 정렬 (엔진의 손패 순서·카드 유효성은 그대로)
    const hand = sortHandForDisplay('gostop', view.myHand || []).map((c) => {
      const dis = !myTurn ? 'disabled' : '';
      return `<button class="cardbtn ${myTurn ? 'playable' : 'dim'}" ${dis} data-act='${esc(JSON.stringify({ type: 'play', card: c }))}' aria-label="${esc(getHwatu(c).name)}">${hcard(c)}</button>`;
    }).join('');

    root.innerHTML = `
      <div class="game-board gs-board felt">
        ${bisangStrip}
        <div class="gs-opps">${oppsBox || '<div class="gs-taken-empty">상대가 없어요</div>'}</div>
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
        ${celebrate}
        ${bisangBanner}
        ${lastLine}
        ${bar}
        ${mineBox}
        ${view.isSpectator ? '' : `<div class="myhand-wrap">
          <div class="hand-label">내 손패 (${(view.myHand || []).length}장) ${sortButtonHtml('gostop')}</div>
          <div class="hand-row gs-hand">${hand || '<div class="empty-note">손패가 없어요</div>'}</div>
        </div>`}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>
      ${banner}`;
    bindActs(root, (a) => ctx.send(a));
  },
};
