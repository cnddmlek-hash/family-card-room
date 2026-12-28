// 🪵 전통 윷놀이 (29칸 윷판) — 2~4인 · 2:2 팀전 선택 · 도개걸윷모·빽도 · 지름길 · 업기 · 잡기 · 완주 (fcr-v10 · 19번째 게임)
//  · 윷판: 바깥 20칸(참먹이 O0 → 시계 반대 방향 → 모 O5 → 뒷모 O10 → 찌모 O15 → 참먹이) + 대각선 2줄(가운데 방 C 공유) = 29칸
//  · 윷가락 4개: 배(평평한 면)가 위로 나온 개수 = 도1 · 개2 · 걸3 · 윷4 · 모5, 표시된 가락 하나만 배면 빽도(-1) · 윷·모는 한 번 더!
//  · 모(5)·뒷모(10)에 정확히 멈추면 다음 이동은 대각선 지름길, 방(가운데)에 멈추면 참먹이 쪽 최단 방향으로
//  · 같은 칸에 내 말이 오면 업기(한 덩어리로 함께 이동), 상대 말이 있는 칸에 오면 잡기 + 한 번 더
import { act, bindActs, esc, logHtml } from '../core.js';

const BONUS = 3000;

// 윷가락 결과 — 도·개·걸·윷·모 + 빽도
export const YUT_RESULTS = {
  do:     { key: 'do',     label: '도',   steps: 1,  bonus: false, emoji: '🐷' },
  gae:    { key: 'gae',    label: '개',   steps: 2,  bonus: false, emoji: '🐶' },
  geol:   { key: 'geol',   label: '걸',   steps: 3,  bonus: false, emoji: '🐑' },
  yut:    { key: 'yut',    label: '윷',   steps: 4,  bonus: true,  emoji: '🐮' },
  mo:     { key: 'mo',     label: '모',   steps: 5,  bonus: true,  emoji: '🐴' },
  backdo: { key: 'backdo', label: '빽도', steps: -1, bonus: false, emoji: '↩️' },
};

// 29칸 좌표 (격자 단위 0..5, 화면 기준 y 아래쪽) — 참먹이(5,5)에서 시작해 시계 반대 방향(오른쪽 변 위로 → 모)
//   O0 참먹이(출발·도착)  O1..O4  O5 모  O6..O9  O10 뒷모  O11..O14  O15 찌모  O16..O19
//   대각선 A: 모(5,0) → A1 → A2 → 방 C(2.5,2.5) → A3 → A4 → 찌모(0,5)
//   대각선 B: 뒷모(0,0) → B1 → B2 → 방 C → B3 → B4 → 참먹이(5,5)
export const YUT_NODE_POS = {
  O0: [5, 5], O1: [5, 4], O2: [5, 3], O3: [5, 2], O4: [5, 1], O5: [5, 0],
  O6: [4, 0], O7: [3, 0], O8: [2, 0], O9: [1, 0], O10: [0, 0],
  O11: [0, 1], O12: [0, 2], O13: [0, 3], O14: [0, 4], O15: [0, 5],
  O16: [1, 5], O17: [2, 5], O18: [3, 5], O19: [4, 5],
  A1: [25 / 6, 5 / 6], A2: [20 / 6, 10 / 6], C: [2.5, 2.5], A3: [10 / 6, 20 / 6], A4: [5 / 6, 25 / 6],
  B1: [5 / 6, 5 / 6], B2: [10 / 6, 10 / 6], B3: [20 / 6, 20 / 6], B4: [25 / 6, 25 / 6],
};
export const YUT_NODES = Object.keys(YUT_NODE_POS);           // 29칸
export const YUT_CORNERS = ['O0', 'O5', 'O10', 'O15', 'C'];   // 크게 그리는 다섯 자리
export const YUT_NODE_LABEL = { O0: '출발·도착', O5: '모(5)', O10: '뒷모(10)', O15: '찌모(15)', C: '방' };

// 이동 길(트랙) — 각 배열의 인덱스가 그 길에서의 칸 위치(0부터). 배열 끝을 넘어가면 완주(OUT)!
//   outer: O1..O19 (19칸) → 20번째 걸음이면 완주
//   A: 모(O5)에서 대각선 — A1 A2 방 A3 A4 찌모 O16 O17 O18 O19 → 11걸음이면 완주
//   B: 뒷모(O10)에서 대각선 — B1 B2 방 B3 B4 → 6걸음이면 완주(참먹이 통과)
//   C: 방에 멈춘 말이 참먹이 쪽으로 — B3 B4 → 3걸음이면 완주
export const YUT_TRACKS = {
  outer: ['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'O9', 'O10', 'O11', 'O12', 'O13', 'O14', 'O15', 'O16', 'O17', 'O18', 'O19'],
  A: ['A1', 'A2', 'C', 'A3', 'A4', 'O15', 'O16', 'O17', 'O18', 'O19'],
  B: ['B1', 'B2', 'C', 'B3', 'B4'],
  C: ['B3', 'B4'],
};
const OWNER_COLORS = ['#E5484D', '#3B82F6', '#16A34A', '#D97706'];

// ---------- 순수 규칙 도우미 (로직 테스트에서 직접 사용) ----------
export function yutNodeLabel(node) {
  if (!node) return '';
  if (YUT_NODE_LABEL[node]) return YUT_NODE_LABEL[node];
  const m = /^O(\d+)$/.exec(node);
  if (m) return `${m[1]}번 칸`;
  return '지름길';
}

export function nodeOf(piece) {
  if (!piece || piece.state !== 'board') return null;
  const tr = YUT_TRACKS[piece.track];
  return tr ? tr[piece.idx] : null;
}

// 트랙 위 pos 인덱스가 배열 끝을 넘으면 완주
export function adv(track, pos) {
  if (pos >= YUT_TRACKS[track].length) return { out: true };
  if (pos < 0) return { wait: true, out: false };
  return { track, idx: pos, out: false };
}

// 앞으로 steps 칸 — 모서리(모·뒷모)와 방에서 지름길 분기
export function forward(track, idx, steps) {
  const node = YUT_TRACKS[track][idx];
  if (track === 'outer') {
    if (node === 'O5') return adv('A', steps - 1);      // 모에서 대각선(방 → 찌모 쪽)
    if (node === 'O10') return adv('B', steps - 1);     // 뒷모에서 대각선(방 → 참먹이)
    return adv('outer', idx + steps);
  }
  if (node === 'C') return adv('C', steps - 1);          // 방에 멈춘 말은 참먹이 쪽 최단 방향으로
  return adv(track, idx + steps);
}

// 빽도 — 한 칸 뒤로 (첫 칸이면 대기열로 / 대각선 첫 칸이면 모서리로 / 방이면 들어왔던 대각선으로)
export function backDest(track, idx) {
  const node = YUT_TRACKS[track][idx];
  if (node === 'C') {
    if (track === 'A') return { track: 'A', idx: 1 };
    if (track === 'B') return { track: 'B', idx: 1 };
  }
  if (idx === 0) {
    if (track === 'outer') return { wait: true };
    if (track === 'A') return { track: 'outer', idx: 4 };  // A1 → 모(O5)
    if (track === 'B') return { track: 'outer', idx: 9 };  // B1 → 뒷모(O10)
    if (track === 'C') return { track: 'B', idx: 2 };      // B3 → 방
  }
  return { track, idx: idx - 1 };
}

// 완주까지 남은 칸 수 (지름길 분기를 따라가며 계산)
export function distToFinish(track, idx) {
  let t = track, i = idx, d = 0;
  while (d < 40) {
    const r = forward(t, i, 1);
    d += 1;
    if (r.out) return d;
    t = r.track; i = r.idx;
  }
  return d;
}

// 윷가락 4개 던지기 — rnd() < 0.5 이면 배(평평한 면)가 위. sticks[0]이 빽도 표시 가락.
//   배 0개=윷 · 1개=도(표시 가락 하나만 배면 빽도) · 2개=개 · 3개=걸 · 4개=모
export function rollYut(rnd = Math.random, backdo = true) {
  const sticks = [rnd() < 0.5, rnd() < 0.5, rnd() < 0.5, rnd() < 0.5];
  const flat = sticks.filter(Boolean).length;
  let r;
  if (flat === 0) r = 'yut';
  else if (flat === 1) r = (sticks[0] && backdo) ? 'backdo' : 'do';
  else if (flat === 2) r = 'gae';
  else if (flat === 3) r = 'geol';
  else r = 'mo';
  return { r, sticks };
}

// 말 하나가 결과 r 로 움직였을 때의 도착지. fromWait=대기열에서 꺼내는 경우
function destFor(piece, r, fromWait) {
  const def = YUT_RESULTS[r];
  if (!def) return null;
  if (fromWait) {
    const steps = def.steps > 0 ? def.steps : 1;   // 빽도는 말판이 비었을 때만 도처럼
    return adv('outer', steps - 1);
  }
  if (def.steps > 0) return forward(piece.track, piece.idx, def.steps);
  return backDest(piece.track, piece.idx);
}

function ownerPieces(st, ownerKey) { return st.pieces.filter((p) => p.owner === ownerKey); }

// 결과 r 로 지금 옮길 수 있는 수 목록 (같은 자리의 내 말은 업힌 한 덩어리)
export function moveOptionsFor(st, ownerKey, r) {
  const def = YUT_RESULTS[r];
  if (!def) return [];
  const mine = ownerPieces(st, ownerKey);
  const waiting = mine.filter((p) => p.state === 'wait');
  const board = mine.filter((p) => p.state === 'board');
  const backdoAsDo = r === 'backdo' && board.length === 0 && waiting.length > 0;
  const opts = [];
  // 1) 말판 위 말 — 같은 칸끼리 한 덩어리
  const groups = new Map();
  for (const p of board) {
    const n = nodeOf(p);
    if (!groups.has(n)) groups.set(n, []);
    groups.get(n).push(p);
  }
  for (const [node, group] of groups) {
    const d = destFor(group[0], r, false);
    if (!d) continue;
    if (d.wait) {
      opts.push({ target: node, dest: null, out: false, toWait: true, pieces: group.map((p) => p.id), capture: 0, stack: 0 });
      continue;
    }
    const out = !!d.out;
    const dnode = out ? null : YUT_TRACKS[d.track][d.idx];
    const enemies = out ? [] : st.pieces.filter((p) => p.state === 'board' && p.owner !== ownerKey && nodeOf(p) === dnode);
    const ownThere = out ? [] : st.pieces.filter((p) => p.state === 'board' && p.owner === ownerKey && nodeOf(p) === dnode && !group.includes(p));
    opts.push({ target: node, dest: dnode, out, track: d.track, idx: d.idx, pieces: group.map((p) => p.id), capture: enemies.length, stack: ownThere.length });
  }
  // 2) 대기열에서 새 말 내기 (앞으로 가는 결과 · 빽도는 말판이 비었을 때만 도처럼)
  if (waiting.length && (def.steps > 0 || backdoAsDo)) {
    const d = destFor(waiting[0], r, true);
    if (d && !d.out && !d.wait) {
      const dnode = YUT_TRACKS[d.track][d.idx];
      const enemies = st.pieces.filter((p) => p.state === 'board' && p.owner !== ownerKey && nodeOf(p) === dnode);
      const ownThere = st.pieces.filter((p) => p.state === 'board' && p.owner === ownerKey && nodeOf(p) === dnode);
      opts.push({ target: 'wait', dest: dnode, out: false, track: d.track, idx: d.idx, pieces: [waiting[0].id], capture: enemies.length, stack: ownThere.length, asDo: backdoAsDo });
    }
  }
  return opts;
}

export function canRoll(st) {
  return st.phase === 'play' && (st.pending.length === 0 || st.again);
}

// ---------- 게임 진행 ----------
function doRoll(st, pid, power=50) {
  if(!Number.isInteger(power)||power<1||power>100)return {ok:false,error:'힘을 1~100 사이로 조절해 주세요.'};
  if (!canRoll(st)) return { ok: false, error: '남은 결과를 먼저 쓰거나, 지금은 던질 수 없어요.' };
  const { r, sticks } = rollYut(()=>(Math.random()+(power-50)/600+1)%1, st.backdo);
  st.again = false;
  st.pending.push(r);
  const def = YUT_RESULTS[r];
  if (def.bonus) st.again = true;
  st.rollSeq += 1;
  st.lastRoll = { seq: st.rollSeq, power, sticks, result: r, pid };
  const ownerKey = st.ownerOf[pid];
  const hasBoard = ownerPieces(st, ownerKey).some((p) => p.state === 'board');
  if (r === 'backdo' && !hasBoard) {
    st.log.push({ t: ' 🎲 빽도! 말판 위에 말이 없어 도처럼 새 말을 첫 칸에 냅니다', k: 'info', w: pid });
  } else if (def.bonus) {
    st.log.push({ t: ` 🎲 ${def.emoji} ${def.label}! 한 번 더!`, k: 'bonus', w: pid });
  } else if (r === 'backdo') {
    st.log.push({ t: ` 🎲 ${def.emoji} 빽도! (한 칸 뒤로)`, k: 'info', w: pid });
  } else {
    st.log.push({ t: ` 🎲 ${def.emoji} ${def.label}!`, k: 'info', w: pid });
  }
  return { ok: true };
}

function applyMoveOption(st, pid, ownerKey, r, opt) {
  const def = YUT_RESULTS[r];
  const moving = st.pieces.filter((p) => opt.pieces.includes(p.id));
  const nos = moving.map((p) => p.no).sort((a, b) => a - b);
  const stackTxt = moving.length > 1 ? `말${nos[0]}·${nos[1]}${moving.length > 2 ? '…' : ''}(${moving.length}동)` : `말${nos[0]}`;
  const fromWait = opt.target === 'wait';
  for (const p of moving) {
    if (opt.toWait) { p.state = 'wait'; p.track = null; p.idx = -1; }
    else if (opt.out) { p.state = 'done'; p.track = null; p.idx = -1; }
    else { p.state = 'board'; p.track = opt.track; p.idx = opt.idx; }
  }
  if (opt.asDo) {
    st.log.push({ t: ` ${def.emoji} 빽도! 말판 위에 말이 없어 도처럼 ${stackTxt}을 첫 칸에 냅니다`, k: 'info', w: pid });
  } else if (opt.toWait) {
    st.log.push({ t: ` ${def.emoji} 빽도! ${stackTxt}이 첫 칸에서 대기열로 돌아갔어요`, k: 'info', w: pid });
  } else if (opt.out) {
    st.log.push({ t: ` ${def.emoji} ${def.label} → ${fromWait ? '새 말' : stackTxt} 완주! 🏁`, k: 'info', w: pid });
  } else {
    st.log.push({ t: ` ${def.emoji} ${def.label} → ${fromWait ? '새 ' : ''}${stackTxt} → ${yutNodeLabel(opt.dest)}`, k: 'info', w: pid });
  }
  // 잡기 — 상대 말(업힌 말 포함) 모두 대기열로 + 한 번 더!
  if (!opt.out && !opt.toWait) {
    const victims = st.pieces.filter((p) => p.state === 'board' && p.owner !== ownerKey && nodeOf(p) === opt.dest);
    if (victims.length) {
      const vKeys = [...new Set(victims.map((p) => p.owner))];
      for (const v of victims) { v.state = 'wait'; v.track = null; v.idx = -1; }
      st.again = true;
      const vName = vKeys.map((k) => (st.owners.find((o) => o.key === k) || {}).name || k).join('·');
      st.log.push({ t: ` 💥 잡았다! ${vName} 말 ${victims.length}개를 대기열로! 한 번 더!`, k: 'bonus', w: pid });
    }
    // 업기 — 도착한 칸에 내 말이 있으면 자동으로 한 덩어리
    const stackN = moving.length + (opt.stack || 0);
    if (opt.stack) {
      st.log.push({ t: ` 🤝 업기! 말 ${stackN}개가 한 덩어리로 업혔어요 (${stackN}동)`, k: 'info', w: pid });
    }
  }
  // 완주한 말이 모두 나왔으면 승리
  const left = st.pieces.filter((p) => p.owner === ownerKey && p.state !== 'done').length;
  if (left === 0) finishGame(st, ownerKey);
}

function afterMove(st, ownerKey) {
  if (st.phase !== 'play') return;
  // 남은 결과 중 어떤 말로도 쓸 수 없는 것은 사라진다
  for (let i = st.pending.length - 1; i >= 0; i--) {
    if (!moveOptionsFor(st, ownerKey, st.pending[i]).length) st.pending.splice(i, 1);
  }
  if (st.pending.length > 0) return;
  if (st.again) return;   // 윷·모·잡기로 한 번 더 던진다 (같은 사람 차례 유지)
  st.cur = (st.cur + 1) % st.ids.length;
}

function doMove(st, pid, ownerKey, a) {
  if (!st.pending.length) return { ok: false, error: '먼저 윷을 던져 주세요.' };
  const ri = Number.isInteger(a.ri) ? a.ri : 0;
  if (ri < 0 || ri >= st.pending.length) return { ok: false, error: '그 결과는 없어요.' };
  const r = st.pending[ri];
  const opts = moveOptionsFor(st, ownerKey, r);
  const opt = opts.find((o) => o.target === a.target);
  if (!opt) return { ok: false, error: '그 결과로는 그 말을 옮길 수 없어요.' };
  st.pending.splice(ri, 1);
  applyMoveOption(st, pid, ownerKey, r, opt);
  afterMove(st, ownerKey);
  return { ok: true };
}

function doSkip(st, pid, ownerKey) {
  if (!st.pending.length) return { ok: false, error: '버릴 결과가 없어요.' };
  st.pending = [];
  st.log.push({ t: ' 🗑 남은 결과를 버렸어요', k: 'info', w: pid });
  if (st.phase === 'play' && !st.again) st.cur = (st.cur + 1) % st.ids.length;
  return { ok: true };
}

function finishGame(st, ownerKey) {
  const owner = st.owners.find((o) => o.key === ownerKey);
  const winners = (owner.members || []).slice();
  const deltas = {};
  for (const id of st.ids) deltas[id] = winners.includes(id) ? BONUS : 0;
  const ranking = [...winners, ...st.ids.filter((id) => !winners.includes(id))];
  st.phase = 'done';
  st.result = {
    emoji: '🪵', title: '승리!', winners, ranking, deltas, bonus: BONUS,
    lines: st.teamMode
      ? [`${owner.name} (${winners.map((id) => st.names[id]).join(' · ')}) — 팀 말 ${st.pieceCount}개를 모두 먼저 완주! 팀원 각자 +${BONUS.toLocaleString()}코인`]
      : [`${st.names[winners[0]]} — 말 ${st.pieceCount}개를 모두 먼저 완주! 🎁 우승 보너스 +${BONUS.toLocaleString()}코인`],
  };
  if (st.teamMode) { st.result.customTitle = true; st.result.title = `${owner.name} 승리!`; }
  st.log.push({ t: st.teamMode ? ` 🏆 ${owner.name} 승리! 모든 말 완주! 🎁 팀원 각자 +${BONUS.toLocaleString()}코인` : ` 🏆 ${st.names[winners[0]]} 승리! 모든 말 완주! 🎁 우승 보너스 +${BONUS.toLocaleString()}코인`, k: 'bonus' });
}

// 봇 평가: 잡기 > 완주 > 업기 > 지름길(모서리·방에 멈춤) > 전진
function scoreOption(st, ownerKey, r, opt) {
  const def = YUT_RESULTS[r];
  const moving = st.pieces.filter((p) => opt.pieces.includes(p.id));
  let sc = 0;
  if (opt.capture) sc += 600 * opt.capture + 300;
  if (opt.toWait) sc -= 60;
  if (opt.out) sc += 500 * moving.length;
  if (opt.stack) sc += 150 * Math.max(1, moving.length);
  // 전진량: 완주까지 남은 거리(가까울수록 높음)
  if (!opt.toWait) {
    const before = moving.reduce((s, p) => s + (p.state === 'wait' ? 20 : distToFinish(p.track, p.idx)), 0) / moving.length;
    const after = opt.out ? 0 : distToFinish(opt.track, opt.idx);
    sc += (before - after) * 12;
    // 모서리·방에 정확히 멈춰 다음에 지름길을 탈 수 있으면 보너스
    if (!opt.out && (opt.dest === 'O5' || opt.dest === 'O10' || opt.dest === 'C')) sc += 60;
    // 대각선 위에서 뒤로 가는 빽도는 손해
    if (def.steps < 0 && after > before) sc -= 40;
  }
  return sc;
}

function makeOwnerKeys(players, opts) {
  const ids = players.map((p) => p.id);
  const n = ids.length;
  const teamMode = opts.team === 'team' && n === 4;
  if (teamMode) {
    return {
      teamMode: true,
      owners: [
        { key: 't0', name: '팀 A', emoji: '🔵', members: [ids[0], ids[2]] },
        { key: 't1', name: '팀 B', emoji: '🔴', members: [ids[1], ids[3]] },
      ],
      ownerOf: { [ids[0]]: 't0', [ids[2]]: 't0', [ids[1]]: 't1', [ids[3]]: 't1' },
    };
  }
  return {
    teamMode: false,
    owners: ids.map((id) => ({ key: id, name: players.find((p) => p.id === id).name, emoji: players.find((p) => p.id === id).emoji || '🙂', members: [id] })),
    ownerOf: Object.fromEntries(ids.map((id) => [id, id])),
  };
}

let selResult = 0;   // 지금 고른 결과(뷰의 pending 인덱스) — 화면 표시 전용
let animSeq = -1;    // 윷가락 굴림 애니메이션을 한 번만 보여 주기 위한 기록

export default {
  id: 'yutnori',
  name: '윷놀이',
  emoji: '🪵',
  tagline: '윷가락 4개로 전통 윷판 29칸을 달려요!',
  desc: '전통 29칸 윷판에서 도·개·걸·윷·모와 빽도로 말을 옮겨요. 윷이나 모가 나오면 한 번 더 던지고, 던진 결과를 모아 두었다가 원하는 말에 원하는 결과를 골라 써요. 모(5)·뒷모(10)에 정확히 멈추면 대각선 지름길, 방에 멈추면 참먹이 쪽 최단 길! 상대 말을 잡으면 한 번 더, 내 말과 만나면 업어서 함께 달려요. 말을 모두 먼저 완주시키면 승리!',
  minPlayers: 2, maxPlayers: 4, solo: false, betting: false, badge: 'NEW', cat: '보드·퍼즐',
  options: [
    { key: 'pieces', label: '말 개수', def: '4', choices: [{ v: '2', label: '2개' }, { v: '3', label: '3개' }, { v: '4', label: '4개' }] },
    { key: 'team', label: '편 나누기', def: 'solo', choices: [{ v: 'solo', label: '개인전' }, { v: 'team', label: '2:2 팀전(4명)' }] },
    { key: 'backdo', label: '빽도', def: 'on', choices: [{ v: 'on', label: '빽도 포함' }, { v: 'off', label: '빽도 없음' }] },
  ],
  rules: [
    '버튼을 누르고 있다가 놓으면 던져요. 짧게 탭하면 약하게, 길게 누르면 강하게 던져요. 힘은 높이와 회전, 튀는 거리를 바꾸고 각 면의 확률은 같아요.',
    '윷가락 4개를 던져 배(평평한 면)가 위로 나온 개수만큼 말을 옮겨요 — 도 1 · 개 2 · 걸 3 · 윷 4 · 모 5칸, 빽도는 한 칸 뒤로!',
    '윷이나 모가 나오면 한 번 더 던져요. 던진 결과는 쌓아 두었다가 원하는 말에 원하는 결과를 골라 차례로 쓸 수 있어요.',
    '모(5)나 뒷모(10)에 정확히 멈추면 다음 이동 때 대각선 지름길로! 방(가운데)에 멈추면 참먹이(출발·도착) 쪽으로 곧장 내려가요. 모서리를 그냥 지나치면 바깥 길로 계속 가요.',
    '상대 말이 있는 칸에 도착하면 상대 말(업힌 말 포함)을 모두 대기열로 보내고 한 번 더 던져요(잡기!). 내 말과 같은 칸에 도착하면 자동으로 업혀 함께 움직여요(업기!).',
    '빽도는 한 칸 뒤로 가요 — 첫 칸에서 빽도면 대기열로 돌아가고, 말판 위에 내 말이 없으면 빽도도 도처럼 새 말을 첫 칸에 내요.',
    '말(기본 4개 · 설정에서 2/3/4개)을 모두 먼저 완주(참먹이를 지나치기)한 사람이 승리! 우승 보너스 +3,000코인. 4명일 때는 2:2 팀전도 고를 수 있어요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    const emojis = Object.fromEntries(players.map((p) => [p.id, p.emoji || '🙂']));
    const pieceCount = [2, 3, 4].includes(Number(opts.pieces)) ? Number(opts.pieces) : 4;
    const backdo = opts.backdo !== 'off';
    const og = makeOwnerKeys(players, opts);
    const owners = og.owners.map((o, i) => ({ ...o, seat: i }));
    const pieces = [];
    for (const o of owners) {
      for (let i = 0; i < pieceCount; i++) pieces.push({ id: `${o.key}#${i + 1}`, owner: o.key, no: i + 1, state: 'wait', track: null, idx: -1 });
    }
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    const teamNote = opts.team === 'team' && !og.teamMode ? ' ⚠️ 팀전은 4명일 때만 돼요 — 개인전으로 진행!' : '';
    return {
      phase: 'play', players, ids, names, emojis, round: opts.round || 0,
      teamMode: og.teamMode, owners, ownerOf: og.ownerOf,
      pieces, pieceCount, backdo,
      cur: startIdx, starterId: ids[startIdx], starterFromWinner: hasStart,
      pending: [], again: false, lastRoll: null, rollSeq: 0,
      log: [
        { t: `🪵 윷놀이 시작! ${og.teamMode ? '2:2 팀전 · ' : ''}${owners.map((o) => `${o.emoji} ${o.name}(${pieceCount}말)`).join(' vs ')}${teamNote}`, k: 'info' },
        { t: `선: ${names[ids[startIdx]]}${hasStart ? ' — 전 판 승자!' : ''}부터 윷을 던져요!`, k: 'info' },
      ],
      result: null,
    };
  },

  actorId(st) { return st.phase === 'play' ? st.ids[st.cur] : null; },

  action(st, pid, a) {
    if (st.phase !== 'play' || !a) return { ok: false, error: '지금은 움직일 수 없어요.' };
    if (st.ids[st.cur] !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const ownerKey = st.ownerOf[pid];
    if (a.type === 'roll') return doRoll(st, pid, a.power);
    if (a.type === 'move') return doMove(st, pid, ownerKey, a);
    if (a.type === 'skip') return doSkip(st, pid, ownerKey);
    return { ok: false, error: '알 수 없는 행동이에요.' };
  },

  // AI 봇 — 던질 수 있으면 던지고(윷·모는 한 번 더 모아서), 남은 결과마다 잡기 > 완주 > 업기 > 지름길 > 전진 순 점수로 고른다
  bot(st) {
    if (st.phase !== 'play') return null;
    const pid = st.ids[st.cur];
    const ownerKey = st.ownerOf[pid];
    if (st.pending.length === 0) return { type: 'roll', power: 25+Math.floor(Math.random()*76) };
    if (st.again && st.pending.length < 10) return { type: 'roll', power: 25+Math.floor(Math.random()*76) };
    let best = null;
    for (let ri = 0; ri < st.pending.length; ri++) {
      const r = st.pending[ri];
      for (const opt of moveOptionsFor(st, ownerKey, r)) {
        const sc = scoreOption(st, ownerKey, r, opt);
        if (!best || sc > best.sc) best = { sc, action: { type: 'move', ri, target: opt.target } };
      }
    }
    if (best) return best.action;
    if (st.again) return { type: 'roll', power: 25+Math.floor(Math.random()*76) };
    return { type: 'skip' };
  },

  view(st, viewerId) {
    const me = viewerId || null;
    const actorId = st.phase === 'play' ? st.ids[st.cur] : null;
    const moves = [];
    if (st.phase === 'play' && st.pending.length) {
      const ownerKey = st.ownerOf[actorId];
      for (let ri = 0; ri < st.pending.length; ri++) {
        for (const o of moveOptionsFor(st, ownerKey, st.pending[ri])) {
          moves.push({ ri, target: o.target, dest: o.dest, out: !!o.out, toWait: !!o.toWait, capture: o.capture || 0, stack: o.stack || 0, asDo: !!o.asDo });
        }
      }
    }
    return {
      phase: st.phase, players: st.players, me, actorId, cur: st.cur, ids: st.ids, names: st.names, emojis: st.emojis,
      teamMode: st.teamMode, owners: st.owners.map((o) => ({ key: o.key, name: o.name, emoji: o.emoji, members: o.members, seat: o.seat })),
      ownerOf: st.ownerOf, pieceCount: st.pieceCount, backdo: st.backdo,
      pieces: st.pieces.map((p) => ({ id: p.id, owner: p.owner, no: p.no, state: p.state, track: p.track, idx: p.idx, node: nodeOf(p) })),
      pending: st.pending.slice(), again: st.again, canRoll: canRoll(st),
      lastRoll: st.lastRoll, rollSeq: st.rollSeq, moves,
      starterId: st.starterId, starterFromWinner: st.starterFromWinner, round: st.round,
      log: st.log.slice(-30), result: st.result,
    };
  },

  render(view, ctx) {
    renderYut(view, ctx);
  },
};

// ============================================================
// 화면 (SVG 윷판 29칸 + 윷가락 + 결과 칩 + 이동 선택)
// ============================================================
function renderYut(view, ctx) {
  const { root } = ctx;
  const me = view.me;
  const done = view.phase === 'done';
  const actorId = view.actorId;
  const myTurn = !done && !!me && actorId === me;
  const pend = view.pending || [];
  let sel = myTurn && pend.length ? Math.min(Math.max(0, selResult), pend.length - 1) : 0;
  if (myTurn && pend.length && sel !== selResult) selResult = sel;

  const seatOf = (key) => {
    const o = view.owners.find((x) => x.key === key);
    return o ? o.seat : 0;
  };
  const colorOf = (key) => OWNER_COLORS[seatOf(key) % OWNER_COLORS.length];
  const nameOf = (id) => view.names[id] || '';
  const ownerName = (key) => (view.owners.find((o) => o.key === key) || {}).name || key;

  // 말을 칸별로 모은다
  const byNode = {};
  for (const p of view.pieces) if (p.state === 'board' && p.node) (byNode[p.node] = byNode[p.node] || []).push(p);
  const stats = view.owners.map((o) => {
    const ps = view.pieces.filter((p) => p.owner === o.key);
    return { ...o, wait: ps.filter((p) => p.state === 'wait').length, done: ps.filter((p) => p.state === 'done').length, total: ps.length };
  });

  // 선택한 결과(sel)로 지금 옮길 수 있는 수
  const selMoves = myTurn && pend.length ? view.moves.filter((m) => m.ri === sel) : [];
  const srcNode = {};   // node → move (여기서 출발)
  const destNode = {};  // node → move (여기로 도착)
  let waitMove = null;
  for (const m of selMoves) {
    if (m.target === 'wait') waitMove = m;
    else srcNode[m.target] = m;
    if (m.out) destNode.O0 = m;
    else if (m.dest) destNode[m.dest] = m;
  }

  // ---- 윷가락 표시 ----
  const lr = view.lastRoll;
  let animate = false;
  if (!lr) animSeq=-1;
  if (lr && lr.seq !== animSeq) { animSeq = lr.seq; animate = true; }
  const sticks = lr ? lr.sticks : [null, null, null, null];
  const sticksHtml = sticks.map((flat, i) => `<span class="yut-stick ${flat === null ? 'idle' : flat ? 'flat' : 'round'} ${i === 0 ? 'marked' : ''}">${i === 0 && flat ? '<i class="yut-mark">×</i>' : ''}</span>`).join('');
  const rollLabel = lr && YUT_RESULTS[lr.result]
    ? `${YUT_RESULTS[lr.result].emoji} ${YUT_RESULTS[lr.result].label}!${YUT_RESULTS[lr.result].bonus ? ' 한 번 더' : ''}`
    : '윷가락을 던져 보세요!';

  // ---- 결과 칩 (쌓아 둔 던지기 결과) ----
  const pendingHtml = pend.map((r, i) => {
    const d = YUT_RESULTS[r];
    const txt = `${d.emoji} ${d.label} <small>${d.steps > 0 ? d.steps + '칸' : '뒤로'}</small>`;
    if (myTurn) return `<button type="button" class="yut-res ${i === sel ? 'sel' : ''}" ${act({ type: 'select', ri: i })}>${txt}</button>`;
    return `<span class="yut-res chip ${i === sel ? 'sel' : ''}">${txt}</span>`;
  }).join('');

  // ---- 이동 선택 버튼 (모든 수를 확실히 고를 수 있게) ----
  const optHtml = selMoves.length ? `<div class="yut-opts">${selMoves.map((m) => {
    const d = YUT_RESULTS[pend[m.ri]];
    let from = '새 말';
    if (m.target === 'wait') from = '대기 중인 말';
    else { const g = byNode[m.target] || []; from = g.length > 1 ? `말 ${g.length}동` : `말${g.length ? g[0].no : ''}`; }
    const to = m.out ? '완주 🏁' : m.toWait ? '대기열로 ↩️' : yutNodeLabel(m.dest);
    const tag = m.capture ? ` 💥잡기×${m.capture}` : m.stack ? ` 🤝업기` : '';
    const cls = `yut-opt ${m.capture ? 'cap' : ''} ${m.out ? 'fin' : ''}`;
    return `<button type="button" class="${cls}" ${act({ type: 'move', ri: m.ri, target: m.target })}>${d.emoji} ${d.label} · ${esc(from)} → ${esc(to)}${tag}</button>`;
  }).join('')}</div>` : '';

  // ---- 턴 안내 ----
  let turnMsg;
  if (done) turnMsg = '🎉 게임 끝! 결과를 확인하세요.';
  else if (!myTurn) turnMsg = `⏳ <b>${esc(nameOf(actorId))}</b> 님 차례를 기다리는 중…`;
  else if (!pend.length) turnMsg = `👉 <b>${esc(nameOf(actorId))}</b> 차례! 윷을 던져 주세요.`;
  else turnMsg = `👉 <b>${esc(YUT_RESULTS[pend[sel]] ? YUT_RESULTS[pend[sel]].label : '')}</b> 결과로 옮길 말을 고르세요!${view.again ? ' <small>(한 번 더 던질 수도 있어요)</small>' : ''}`;

  // ---- 윷판 SVG ----
  const U = 64, P = 40;
  const px = (x) => P + x * U;
  const hitNodes = new Set([...Object.keys(srcNode), ...Object.keys(destNode)]);
  const nodeEl = (n) => {
    const [gx, gy] = YUT_NODE_POS[n];
    const cx = px(gx), cy = px(gy);
    const corner = YUT_CORNERS.includes(n);
    const r = corner ? 18 : 12.5;
    const isSrc = !!srcNode[n];
    const isDest = !!destNode[n];
    let action = null;
    if (isSrc) action = srcNode[n];
    else if (isDest) action = destNode[n];
    const seat = isSrc ? seatOf(view.ownerOf[actorId]) : -1;
    const cls = ['yn', corner ? 'corner' : '', n === 'C' ? 'room' : '', isSrc ? 'src' : '', isDest ? 'dest' : ''].filter(Boolean).join(' ');
    let inner = '';
    if (hitNodes.has(n) && action) {
      inner += `<circle class="yn-hit" cx="${cx}" cy="${cy}" r="${isDest ? r + 10 : r + 6}"/>`;
    }
    inner += `<circle class="yn-c" cx="${cx}" cy="${cy}" r="${r}"/>`;
    if (n === 'C') inner += `<text class="yn-t room" x="${cx}" y="${cy}">방</text>`;
    else if (!corner) inner += `<text class="yn-t" x="${cx}" y="${cy}">${YUT_NODE_POS[n] && /^O(\d+)$/.test(n) ? n.slice(1) : ''}</text>`;
    if (isSrc) inner += `<circle class="yn-ring src" cx="${cx}" cy="${cy}" r="${r + 5}" style="stroke:${seat >= 0 ? OWNER_COLORS[seat % OWNER_COLORS.length] : '#2F9E44'}"/>`;
    if (isDest) inner += `<circle class="yn-ring dest" cx="${cx}" cy="${cy}" r="${r + 7}"/>`;
    // 말 토큰 (업힌 말은 한 덩어리 + 개수 배지)
    const list = byNode[n] || [];
    if (list.length) {
      const col = colorOf(list[0].owner);
      if (list.length === 1) {
        inner += `<g class="yp"><circle cx="${cx}" cy="${cy}" r="11" fill="${col}" stroke="#fff" stroke-width="2.2"/><text class="yp-t" x="${cx}" y="${cy}">${list[0].no}</text></g>`;
      } else {
        inner += `<g class="yp"><circle cx="${cx}" cy="${cy}" r="14" fill="${col}" stroke="#fff" stroke-width="2.4"/><text class="yp-t sm" x="${cx}" y="${cy}">${list.length}동</text></g>`;
      }
    }
    const attrs = action ? ` ${act({ type: 'move', ri: action.ri, target: action.target })}` : '';
    return `<g class="${cls}" data-node="${n}"${attrs}>${inner}</g>`;
  };
  const order = ['O0', 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'O9', 'O10', 'O11', 'O12', 'O13', 'O14', 'O15', 'O16', 'O17', 'O18', 'O19',
    'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C'];
  const labels = [
    ['O5', px(5) - 4, px(0) - 22, '모(5)'],
    ['O10', px(0) + 4, px(0) - 22, '뒷모(10)'],
    ['O15', px(0) + 4, px(5) + 30, '찌모(15)'],
    ['O0', px(5) - 4, px(5) + 30, '출발·도착'],
  ].map(([, x, y, t]) => `<text class="yn-lbl" x="${x}" y="${y}">${t}</text>`).join('');

  const svg = `
    <svg class="yut-svg" viewBox="0 0 400 400" role="img" aria-label="윷판 29칸">
      <rect class="yut-frame" x="40" y="40" width="320" height="320" rx="24"/>
      <line class="yut-diag" x1="360" y1="40" x2="40" y2="360"/>
      <line class="yut-diag" x1="40" y1="40" x2="360" y2="360"/>
      ${order.map(nodeEl).join('')}
      ${labels}
    </svg>`;

  // ---- 참가자 칩 + 대기 중인 말 ----
  const chips = stats.map((o) => {
    const on = !done && view.ownerOf[actorId] === o.key;
    return `<div class="pchip yut-pchip ${on ? 'on' : ''} ${o.key === view.ownerOf[me] ? 'me' : ''}" style="--yc:${OWNER_COLORS[o.seat % OWNER_COLORS.length]}">
      <span class="pav">${esc(o.emoji)}</span>
      <span class="pname">${esc(o.name)}</span>
      <span class="ppts">대기 ${o.wait} · 완주 ${o.done}/${o.total}</span>
    </div>`;
  }).join('');

  const waitRow = stats.map((o) => `<span class="yut-waitchip" style="--yc:${OWNER_COLORS[o.seat % OWNER_COLORS.length]}">${esc(o.emoji)} ${esc(o.name)} 대기 ${o.wait}</span>`).join('');

  root.innerHTML = `
    <div class="game-board yut-board">
      <div class="pchips yut-owners">${chips}</div>
      <div class="yut-top">
        <div class="yut-sticks">${sticksHtml}</div>
        <div class="yut-rollinfo">
          <div class="yut-roll-label">${rollLabel}${lr ? ' · 힘 '+lr.power+'%' : ''}</div>
          ${myTurn && view.canRoll ? `<button type="button" class="btn btn-primary yut-roll-btn" aria-label="누르고 있다 놓아 윷 던지기">${pend.length ? '한 번 더 던지기' : '윷 던지기'}</button><div class="yut-meter"><i></i></div><small class="yut-help">꾹 누르고 놓으세요</small>` : ''}
          ${myTurn && pend.length && !view.again ? `<button type="button" class="btn btn-ghost sm yut-skip-btn" ${act({ type: 'skip' })}>결과 버리기</button>` : ''}
        </div>
      </div>
      <div class="yut-pending">${pendingHtml || (done ? '' : '<span class="yut-pending-empty">아직 던진 결과가 없어요</span>')}</div>
      <div class="yut-board-wrap">${svg}</div>
      ${optHtml}
      <div class="yut-waitinfo">${waitRow}</div>
      <div class="turn-line">${turnMsg}</div>
      <div class="gamelog">${logHtml(view.log)}</div>
    </div>`;

  const button=root.querySelector('.yut-roll-btn');
  if(button)wireThrow(button,ctx);
  if(animate)showThrow(root,lr);
  bindActs(root, (a) => {
    if (a.type === 'select') {
      selResult = a.ri | 0;
      renderYut(view, ctx);
      return;
    }
    if (!myTurn) return;
    ctx.send(a);
  });
}

function wireThrow(button,ctx){
  const meter=button.nextElementSibling.firstElementChild, help=button.parentNode.querySelector('small');
  let held=null,start=0,raf,submitted=false;
  const value=()=>Math.min(100,Math.round(12+(performance.now()-start)*.078));
  function display(){
    if(!button.isConnected||held===null)return;
    const power=value();
    meter.style.width=power+'%';
    help.textContent='힘 '+power+'% · 놓기';
    if(power<100)raf=requestAnimationFrame(display);
  }
  function begin(id){
    if(held!==null||submitted)return;
    held=id;start=performance.now();display();
  }
  function release(id,cancel=false){
    if(held!==id||submitted)return;
    held=null;cancelAnimationFrame(raf);
    if(cancel){meter.style.width='0%';help.textContent='꾹 누르고 놓으세요';return}
    submitted=true;
    ctx.send({type:'roll',power:id==='assist'?50:value()});
    setTimeout(()=>{submitted=false},1500);
  }
  button.oncontextmenu=e=>e.preventDefault();
  button.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    button.setPointerCapture(e.pointerId);begin(e.pointerId);
  };
  button.onpointerup=e=>release(e.pointerId);
  button.onpointercancel=button.onlostpointercapture=e=>release(e.pointerId,true);
  button.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)begin('key')}};
  button.onkeyup=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();release('key')}};
  button.onblur=()=>release('key',true);
  button.onclick=e=>{if(e.detail===0&&!submitted){begin('assist');release('assist')}};
}

function showThrow(root,roll){
  const board=root.querySelector('.yut-board'), force=roll.power/100;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const duration=720+force*580;
  board.classList.add('tossing');
  board.inert=true;
  const label=board.querySelector('.yut-roll-label'),result=label.textContent;
  label.textContent='던지는 중 · '+roll.power+'%';
  board.querySelectorAll('.yut-stick').forEach((el,i)=>{
    const frames=[],dir=i-1.5;
    const angle=(1+Math.floor(force*3+i*.38))*360+(roll.sticks[i]?0:180);
    for(let j=0;j<=60;j++){
      const t=j/60,u=Math.min(1,t/.72),bounce=Math.max(0,(t-.72)/.28);
      const lift=4*u*(1-u)*(20+force*32+i*2)+4*bounce*(1-bounce)*(3+force*8);
      const x=dir*(-13*(1-u)+4*force*Math.sin(t*Math.PI));
      const y=12*(1-u)-lift;
      const twist=dir*(4+force*6)*Math.sin(t*Math.PI);
      frames.push({transform:'translate3d('+x+'px,'+y+'px,'+lift+'px) rotateZ('+twist+'deg) rotateY('+((1-u)*angle+Math.sin(bounce*Math.PI)*force*42)+'deg)'});
    }
    el.animate(frames,{duration:duration-45+i*15});
  });
  setTimeout(()=>{
    if(!board.isConnected)return;
    board.classList.remove('tossing');board.inert=false;label.textContent=result;
  },duration);
}
