// 오목 (Omok) — 2인, 15×15. 5목 승리 · 3-3 금지 토글 · 무르기 · AI 봇 · 판돈 코인
import { bindActs, esc, logHtml, fmt, fmtSigned } from '../core.js';

export const OMOK_SIZE = 15;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

// idx에 pid 돌이 있을 때 5목(이상) 완성 라인의 셀 목록 반환, 아니면 null
export function omokWinLine(board, idx, pid, N = OMOK_SIZE) {
  const r0 = Math.floor(idx / N), c0 = idx % N;
  for (const [dr, dc] of DIRS) {
    const cells = [idx];
    for (const sgn of [1, -1]) {
      let r = r0 + dr * sgn, c = c0 + dc * sgn;
      while (r >= 0 && r < N && c >= 0 && c < N && board[r * N + c] === pid) {
        cells.push(r * N + c); r += dr * sgn; c += dc * sgn;
      }
    }
    if (cells.length >= 5) { cells.sort((a, b) => a - b); return cells; }
  }
  return null;
}

function openThreeInDir(board, idx, pid, dr, dc, N) {
  const r0 = Math.floor(idx / N), c0 = idx % N;
  let len = 1, open1 = false, open2 = false;
  let r = r0 + dr, c = c0 + dc;
  while (r >= 0 && r < N && c >= 0 && c < N && board[r * N + c] === pid) { len++; r += dr; c += dc; }
  if (r >= 0 && r < N && c >= 0 && c < N && board[r * N + c] === null) open1 = true;
  r = r0 - dr; c = c0 - dc;
  while (r >= 0 && r < N && c >= 0 && c < N && board[r * N + c] === pid) { len++; r -= dr; c -= dc; }
  if (r >= 0 && r < N && c >= 0 && c < N && board[r * N + c] === null) open2 = true;
  // 간단 3-3 규칙: 이번 한 수로 '연속 3 + 양 끝 모두 빈칸'이 두 방향 이상 생기면 3-3 금지
  return len === 3 && open1 && open2;
}

export function wouldFoul33(board, idx, pid, N = OMOK_SIZE) {
  if (board[idx] !== null) return false;
  const b = board.slice();
  b[idx] = pid;
  if (omokWinLine(b, idx, pid, N)) return false; // 5목 완성은 허용
  let cnt = 0;
  for (const [dr, dc] of DIRS) if (openThreeInDir(b, idx, pid, dr, dc, N)) cnt++;
  return cnt >= 2;
}

// 한 자리에 놓았을 때의 위협 점수 (5목/열린 4/4/열린 3/3/2…)
function placeScore(board, idx, pid, N) {
  const b = board.slice(); b[idx] = pid;
  if (omokWinLine(b, idx, pid, N)) return 1e7;
  const r0 = Math.floor(idx / N), c0 = idx % N;
  let total = 0, openThrees = 0;
  for (const [dr, dc] of DIRS) {
    let len = 1, ends = 0;
    for (const sgn of [1, -1]) {
      let r = r0 + dr * sgn, c = c0 + dc * sgn;
      while (r >= 0 && r < N && c >= 0 && c < N && b[r * N + c] === pid) { len++; r += dr * sgn; c += dc * sgn; }
      if (r >= 0 && r < N && c >= 0 && c < N && b[r * N + c] === null) ends++;
    }
    let v = 0;
    if (len >= 5) v = 1e7;
    else if (len === 4) v = ends === 2 ? 1e5 : ends === 1 ? 1e4 : 0;
    else if (len === 3) { if (ends === 2) { v = 5000; openThrees++; } else if (ends === 1) v = 400; }
    else if (len === 2) v = ends === 2 ? 180 : ends === 1 ? 40 : 0;
    else v = ends === 2 ? 8 : 1;
    total += v;
  }
  if (openThrees >= 2) total += 20000;
  return total;
}

export function coordName(idx, N = OMOK_SIZE) {
  return `${Math.floor(idx / N) + 1}행 ${(idx % N) + 1}열`;
}

function finishDraw(st) {
  st.phase = 'done';
  st.result = {
    emoji: '🌫️', title: '무승부! 보드가 가득 찼어요', reason: '무승부',
    winners: [], ranking: st.ids.slice(), deltas: Object.fromEntries(st.ids.map((id) => [id, 0])),
    lines: [`${OMOK_SIZE}×${OMOK_SIZE} 보드를 모두 채웠어요 — 판돈 정산 없음 (${st.moves.length}수)`],
  };
  st.log.push({ t: '🌫️ 보드가 가득 찼어요 — 무승부!', k: 'info' });
}

function settleWin(st, winnerPid) {
  const stake = st.stake;
  const loser = st.ids.find((id) => id !== winnerPid);
  const cap = Math.max(0, st.startBalances[loser] ?? 0);
  const paid = Math.min(stake, cap);
  const deltas = Object.fromEntries(st.ids.map((id) => [id, 0]));
  deltas[winnerPid] += paid; deltas[loser] -= paid;
  st.phase = 'done';
  st.result = {
    emoji: '⚫', customTitle: true, reason: '5목', title: `${st.names[winnerPid]} 승리! (오목!)`,
    winners: [winnerPid], ranking: [winnerPid, loser], deltas,
    lines: [`${st.names[winnerPid]} 님이 5목을 완성했어요! (총 ${st.moves.length}수)`, `판돈 ${fmt(stake)}코인 → ${fmtSigned(paid)}코인${paid < stake ? ' (상대 잔액 한도)' : ''}`],
  };
  st.log.push({ t: `🏆 ${st.names[winnerPid]} 님 5목 승리! ${fmtSigned(paid)}코인`, k: 'bonus' });
}

export default {
  id: 'omok',
  name: '오목',
  emoji: '⚫',
  tagline: '15×15 판에서 먼저 5목! AI 봇 대결',
  desc: '15×15 바둑판에 번갈아 돌을 놓아 가로·세로·대각선으로 먼저 5개를 이으면 승리! 3-3 금지 규칙 토글, 무르기, 똑똑한 AI 봇과 판돈 코인 대결까지.',
  minPlayers: 2, maxPlayers: 2, solo: false, betting: true, badge: 'NEW',
  options: [
    { key: 'stake', label: '판돈', def: 1000, choices: [{ v: 500, label: '500코인' }, { v: 1000, label: '1,000코인' }, { v: 2000, label: '2,000코인' }, { v: 5000, label: '5,000코인' }] },
    { key: 'foul33', label: '3-3 금지 (흑)', def: 0, choices: [{ v: 0, label: '끄기 (자유)' }, { v: 1, label: '켜기 (3-3 금지)' }] },
  ],
  rules: [
    '15×15 바둑판에 흑(선공)·백이 번갈아 한 수씩 돌을 놓아요. 먼저 가로·세로·대각선 5개를 이으면 승리!',
    '3-3 금지(켜기): 흑은 한 수로 열린 3을 두 방향 이상 만들 수 없어요 (5목 완성은 허용).',
    '↩️ 무르기: 다음 차례인 사람이 직전 수를 되돌릴 수 있어요 (상대가 두기 전에만).',
    '승자는 판돈(기본 1,000코인 · 설정 변경)을 상대에게서 받아요. 보드가 가득 차면 무승부.',
    'AI 봇: 내 5목/4/열린 3을 만들고, 상대의 4·열린 3을 막아요.',
    '연속으로 한 판 더 하면 전 판 승자가 흑(선공)으로 먼저 시작해요!',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const stake = [500, 1000, 2000, 5000].includes(Number(opts.stake)) ? Number(opts.stake) : 1000;
    const foul33 = Number(opts.foul33) === 1 || opts.foul33 === true;
    const round = opts.round || 0;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const firstIdx = hasStart ? opts.startSeat : 0;
    const balances = opts.balances || {};
    const st = {
      phase: 'play', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      stake, foul33,
      startBalances: Object.fromEntries(ids.map((id) => [id, balances[id] ?? 0])),
      board: Array(OMOK_SIZE * OMOK_SIZE).fill(null),
      firstIdx, blackId: ids[firstIdx], turnIdx: firstIdx, moves: [], lastMove: null, winLine: null,
      starterId: ids[firstIdx], starterFromWinner: hasStart,
      log: [], result: null, round,
    };
    st.log.push({ t: `⚫ 오목 시작! 판돈 ${fmt(stake)}코인 · ${st.names[ids[firstIdx]]} 님(흑)${hasStart ? ' (전 판 승자)' : ''}부터${foul33 ? ' · 3-3 금지 켜짐' : ''}`, k: 'info' });
    return st;
  },

  actorId(st) { return st.phase === 'done' ? null : st.ids[st.turnIdx]; },

  action(st, pid, a) {
    if (st.phase === 'done') return { ok: false };
    if (a.type === 'undo') {
      if (pid !== st.ids[st.turnIdx]) return { ok: false, error: '지금 차례인 사람만 무르기를 할 수 있어요.' };
      if (!st.moves.length) return { ok: false, error: '무를 수가 없어요.' };
      const last = st.moves.pop();
      st.board[last.idx] = null;
      st.turnIdx = st.ids.indexOf(last.pid);
      st.lastMove = st.moves.length ? { ...st.moves[st.moves.length - 1] } : null;
      st.winLine = null;
      st.log.push({ t: `↩️ 무르기 — ${st.names[last.pid]} 님의 마지막 수(${coordName(last.idx)})를 되돌렸어요.`, k: 'info' });
      return { ok: true };
    }
    if (a.type !== 'place') return { ok: false, error: '알 수 없는 행동이에요.' };
    if (pid !== st.ids[st.turnIdx]) return { ok: false, error: '지금 차례가 아니에요.' };
    const idx = Number(a.idx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= st.board.length) return { ok: false, error: '보드 밖이에요.' };
    if (st.board[idx] !== null) return { ok: false, error: '이미 돌이 있는 자리예요.' };
    const isFirst = pid === st.ids[st.firstIdx];
    if (st.foul33 && isFirst && wouldFoul33(st.board, idx, pid)) return { ok: false, error: '3-3 금지! 한 수로 열린 3을 두 방향 만들 수 없어요.' };
    st.board[idx] = pid;
    const mv = { pid, idx, n: st.moves.length + 1 };
    st.moves.push(mv); st.lastMove = mv;
    const line = omokWinLine(st.board, idx, pid);
    if (line) { st.winLine = line; settleWin(st, pid); return { ok: true }; }
    if (st.board.every((c) => c !== null)) { finishDraw(st); return { ok: true }; }
    st.turnIdx = 1 - st.turnIdx;
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    const pid = st.ids[st.turnIdx];
    const opp = st.ids[1 - st.turnIdx];
    const isFirst = pid === st.ids[st.firstIdx];
    const N = OMOK_SIZE;
    const board = st.board;
    let best = -1, bestV = -Infinity;
    let fallback = -1;
    const hasStone = board.some((c) => c !== null);
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== null) continue;
      if (fallback < 0) fallback = i;
      const foul = st.foul33 && isFirst && wouldFoul33(board, i, pid, N);
      if (foul) continue;
      // 첫 수(빈 판)면 중앙
      if (!hasStone) return { type: 'place', idx: Math.floor(N / 2) * N + Math.floor(N / 2) };
      const own = placeScore(board, i, pid, N);
      const blk = placeScore(board, i, opp, N);
      const r = Math.floor(i / N), c = i % N;
      const center = 14 - Math.abs(r - 7) - Math.abs(c - 7);
      const v = own + blk * 0.85 + center * 2 + Math.random() * 3;
      if (v > bestV) { bestV = v; best = i; }
    }
    if (best < 0) best = fallback; // 3-3 금지로 모두 막히면 어쩔 수 없이 아무 곳 (사실상 없음)
    return best < 0 ? null : { type: 'place', idx: best };
  },

  view(st, viewerId) {
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId: this.actorId(st),
      turnId: st.ids[st.turnIdx], turnIdx: st.turnIdx,
      size: OMOK_SIZE, board: st.board.slice(), moves: st.moves.length,
      lastMove: st.lastMove, winLine: st.winLine,
      blackId: st.ids[st.firstIdx], stake: st.stake, foul33: st.foul33,
      starterId: st.starterId, starterFromWinner: !!st.starterFromWinner,
      canUndo: st.phase === 'play' && st.moves.length > 0 && this.actorId(st) === viewerId,
      log: st.log.slice(-18), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const myTurn = view.phase === 'play' && view.actorId === me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const N = view.size;
    const STAR = new Set([3 * N + 3, 3 * N + 11, 11 * N + 3, 11 * N + 11, 7 * N + 7]);
    const chips = view.players.map((p) => {
      const isBlack = p.id === view.blackId;
      return `<div class="pchip ${p.id === view.actorId && view.phase === 'play' ? 'on' : ''} ${p.id === me ? 'me' : ''}">
        <span class="ok-mini ${isBlack ? 'black' : 'white'}"></span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">${isBlack ? '흑 · 선' : '백'}</span>${p.id === view.starterId ? '<span class="mini-tag me">선</span>' : ''}
      </div>`;
    }).join('');
    const cells = view.board.map((c, i) => {
      const isLast = view.lastMove && view.lastMove.idx === i;
      const isWin = view.winLine && view.winLine.includes(i);
      const color = c === null ? '' : (c === view.blackId ? 'black' : 'white');
      const dis = (view.phase === 'done' || !myTurn || c !== null) ? 'disabled' : '';
      return `<button class="ok-cell${STAR.has(i) ? ' star' : ''}${isLast ? ' last' : ''}${isWin ? ' win' : ''}" ${dis} data-act='${esc(JSON.stringify({ type: 'place', idx: i }))}' aria-label="${coordName(i, N)}">
        ${STAR.has(i) ? '<i class="ok-star"></i>' : ''}${c !== null ? `<span class="ok-stone ${color}">${isLast && !isWin ? '<i class="ok-lastdot"></i>' : ''}</span>` : ''}
      </button>`;
    }).join('');
    const bar = view.phase === 'done'
      ? '<div class="turn-line">🎉 판이 끝났어요! 결과를 확인하세요.</div>'
      : myTurn ? `<div class="action-note">👉 ${esc(nameOf(me))} 님(${me === view.blackId ? '흑' : '백'}) 차례 — 놓을 자리를 누르세요! ${view.foul33 && me === view.blackId ? '(3-3 금지)' : ''}</div>`
      : `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    root.innerHTML = `
      <div class="game-board ok-board-wrap felt">
        <div class="pchips">${chips}</div>
        <div class="ok-zoom"><div class="ok-board" role="grid" aria-label="오목판 ${N}×${N}">${cells}</div></div>
        ${bar}
        <div class="ok-foot">
          <span class="ok-meta">판돈 ${fmt(view.stake)}코인 · ${view.moves}수</span>
          ${view.canUndo ? `<button class="btn btn-ghost sm" data-act='${esc(JSON.stringify({ type: 'undo' }))}'>↩️ 무르기</button>` : ''}
        </div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
