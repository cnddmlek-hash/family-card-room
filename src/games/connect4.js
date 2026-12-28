// 🔴 사목 (Connect 4) — 2인 대결 (초과 인원은 👀 관전), 7열 × 6행 세로판 (fcr-v9)
//  · 열을 누르면 돌이 아래로 톡 떨어져 쌓인다 · 가로·세로·대각선 4개를 먼저 이으면 승리 · 42알 가득 차면 무승부
//  · 승리 4알 하이라이트 · AI 봇(즉시 이기는 수 → 상대 승리 막기 → 가운데 선호)
import { bindActs, esc, logHtml } from '../core.js';

export const C4_ROWS = 6;
export const C4_COLS = 7;
const BONUS = 3000;
const STONE = [{ emoji: '🔴', name: '빨강' }, { emoji: '🟡', name: '노랑' }];

// 열에 돌을 떨어뜨렸을 때 떨어질 행(0=맨 위 … 5=맨 아래). 가득 찬 열이면 -1
export function c4DropRow(board, col, rows = C4_ROWS, cols = C4_COLS) {
  for (let r = rows - 1; r >= 0; r--) if (board[r * cols + col] == null) return r;
  return -1;
}

export function c4LegalCols(board, rows = C4_ROWS, cols = C4_COLS) {
  const out = [];
  for (let c = 0; c < cols; c++) if (c4DropRow(board, c, rows, cols) >= 0) out.push(c);
  return out;
}

// 방금 (row, col)에 놓은 돌을 포함해 4개 이상 이어진 줄(4칸 index[])을 찾는다. 없으면 null
export function c4WinLine(board, row, col, pid, rows = C4_ROWS, cols = C4_COLS) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (const [dr, dc] of dirs) {
    const line = [];
    // 반대 방향 끝까지
    let r = row - dr, c = col - dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === pid) { line.unshift(r * cols + c); r -= dr; c -= dc; }
    line.push(row * cols + col);
    r = row + dr; c = col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === pid) { line.push(r * cols + c); r += dr; c += dc; }
    if (line.length >= 4) {
      const at = line.indexOf(row * cols + col);
      const start = Math.max(0, Math.min(line.length - 4, at - 3));
      return line.slice(start, start + 4);
    }
  }
  return null;
}

// board에 한 수를 둔 결과 보드(복사) — 봇 탐색용
function c4WithMove(board, col, pid, rows = C4_ROWS, cols = C4_COLS) {
  const r = c4DropRow(board, col, rows, cols);
  if (r < 0) return null;
  const b = board.slice();
  b[r * cols + col] = pid;
  return { board: b, row: r };
}

function finishWin(st, pid, winLine) {
  const seat = st.ids.indexOf(pid);
  const deltas = Object.fromEntries(st.ids.map((id) => [id, id === pid ? BONUS : 0]));
  const ranking = [pid, ...st.ids.filter((id) => id !== pid)];
  st.phase = 'done';
  st.winLine = winLine;
  st.winner = pid;
  st.result = {
    emoji: '🔴', title: '우승!', winners: [pid], ranking, deltas, bonus: BONUS,
    lines: [`${STONE[seat].emoji} ${st.names[pid]} (${STONE[seat].name}) — 4개를 먼저 이었어요!`],
  };
  st.log.push({ t: `🏆 ${st.names[pid]} (${STONE[seat].emoji} ${STONE[seat].name}) 승리! 4개 연결 완성! 🎁 우승 보너스 +${BONUS.toLocaleString()}코인`, k: 'bonus' });
}

function finishDraw(st) {
  st.phase = 'done';
  st.result = {
    emoji: '🤝', title: '무승부!', winners: [], ranking: st.ids.slice(),
    deltas: Object.fromEntries(st.ids.map((id) => [id, 0])), bonus: BONUS,
    lines: ['42칸을 가득 채웠어요 — 무승부!'],
  };
  st.log.push({ t: '🤝 42칸이 가득 찼어요 — 무승부!', k: 'info' });
}

export default {
  id: 'connect4',
  name: '사목',
  emoji: '🔴',
  tagline: '7×6 판에 돌을 떨어뜨려 4개 먼저 잇기!',
  desc: '두 사람이 번갈아 열을 눌러 돌(🔴·🟡)을 떨어뜨려요. 가로·세로·대각선으로 4개를 먼저 이으면 승리! 판이 42칸으로 가득 차면 무승부예요. AI 봇과도 바로 대결할 수 있어요.',
  minPlayers: 2, maxPlayers: 2, solo: false, betting: false, badge: 'NEW', cat: '보드·퍼즐',
  options: [],
  rules: [
    '7열 × 6행 세로판이에요. 내 차례에 열(세로줄) 아무 곳이나 누르면 내 돌이 맨 아래 빈칸까지 톡 떨어져요.',
    '가로 · 세로 · 대각선(↘·↙) 중 어느 방향으로든 내 돌 4개를 먼저 이으면 승리! 승리한 4알은 반짝 하이라이트돼요.',
    '판이 42칸으로 가득 차고 아무도 4개를 잇지 못하면 무승부예요.',
    '🔴 빨강이 먼저 시작해요. (연속으로 한 판 더 하면 전 판 승자가 선!)',
    '우승 보너스 +3,000코인. 인원이 2명을 넘으면 나머지는 👀 관전해요. AI 봇은 이기는 수 → 상대 승리를 막는 수 → 가운데 열 순서로 둬요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    return {
      phase: 'play', players, ids, names, round: opts.round || 0,
      rows: C4_ROWS, cols: C4_COLS,
      board: Array(C4_ROWS * C4_COLS).fill(null),
      cur: startIdx, starterId: ids[startIdx], starterFromWinner: hasStart,
      moves: 0, lastMove: null, winLine: null, winner: null,
      log: [
        { t: `🔴 사목 시작! ${STONE[0].emoji} ${st0(players[0])} vs ${STONE[1].emoji} ${st0(players[1])}`, k: 'info' },
        { t: `선: ${st0(players[startIdx])} (${STONE[startIdx].emoji} ${STONE[startIdx].name})${hasStart ? ' — 전 판 승자!' : ''}부터 시작!`, k: 'info' },
      ],
      result: null,
    };
  },

  actorId(st) { return st.phase === 'play' ? st.ids[st.cur] : null; },

  action(st, pid, a) {
    if (st.phase !== 'play' || !a || a.type !== 'drop') return { ok: false };
    if (st.ids[st.cur] !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const col = Number(a.col);
    if (!Number.isInteger(col) || col < 0 || col >= st.cols) return { ok: false, error: '잘못된 열이에요.' };
    const row = c4DropRow(st.board, col, st.rows, st.cols);
    if (row < 0) return { ok: false, error: '이 열은 이미 가득 찼어요.' };
    st.board[row * st.cols + col] = pid;
    st.moves += 1;
    st.lastMove = { row, col, pid, seat: st.cur };
    const line = c4WinLine(st.board, row, col, pid, st.rows, st.cols);
    if (line) { finishWin(st, pid, line); return { ok: true }; }
    if (st.moves >= st.rows * st.cols) { finishDraw(st); return { ok: true }; }
    st.cur = 1 - st.cur;
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    const me = st.ids[st.cur], opp = st.ids[1 - st.cur];
    const legal = c4LegalCols(st.board, st.rows, st.cols);
    if (!legal.length) return null;
    const centerOrder = [3, 2, 4, 1, 5, 0, 6].filter((c) => legal.includes(c));
    // 1) 지금 바로 이기는 수
    for (const c of legal) {
      const mv = c4WithMove(st.board, c, me, st.rows, st.cols);
      if (c4WinLine(mv.board, mv.row, c, me, st.rows, st.cols)) return { type: 'drop', col: c };
    }
    // 2) 상대가 바로 이기는 수 막기
    for (const c of legal) {
      const mv = c4WithMove(st.board, c, opp, st.rows, st.cols);
      if (c4WinLine(mv.board, mv.row, c, opp, st.rows, st.cols)) return { type: 'drop', col: c };
    }
    // 3) 둔 뒤 상대가 바로 이길 수 있는 열은 피하고, 가운데 열부터
    for (const c of centerOrder) {
      const mv = c4WithMove(st.board, c, me, st.rows, st.cols);
      let givesWin = false;
      for (const oc of c4LegalCols(mv.board, st.rows, st.cols)) {
        const om = c4WithMove(mv.board, oc, opp, st.rows, st.cols);
        if (c4WinLine(om.board, om.row, oc, opp, st.rows, st.cols)) { givesWin = true; break; }
      }
      if (!givesWin) return { type: 'drop', col: c };
    }
    return { type: 'drop', col: centerOrder[0] ?? legal[0] };
  },

  view(st, viewerId) {
    const seatOf = (pid) => st.ids.indexOf(pid);
    return {
      phase: st.phase, players: st.players, me: viewerId || null,
      actorId: st.phase === 'play' ? st.ids[st.cur] : null,
      rows: st.rows, cols: st.cols, board: st.board.slice(),
      ids: st.ids, seatOf: Object.fromEntries(st.ids.map((id) => [id, seatOf(id)])),
      lastMove: st.lastMove, winLine: st.winLine, winner: st.winner,
      moves: st.moves, starterId: st.starterId, starterFromWinner: st.starterFromWinner,
      log: st.log.slice(-24), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const done = view.phase === 'done';
    const myTurn = !done && view.actorId === me;
    const nameOf = (id) => (view.players.find((p) => p.id === id) || {}).name || '';
    const seatOf = (pid) => view.ids.indexOf(pid);
    const winSet = new Set(view.winLine || []);
    const chips = view.players.map((p) => {
      const s = seatOf(p.id);
      const on = !done && p.id === view.actorId;
      return `<div class="pchip ${on ? 'on' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${STONE[s] ? STONE[s].emoji : esc(p.emoji)}</span>
        <span class="pname">${esc(p.name)}</span>
        <span class="ppts">${STONE[s] ? STONE[s].name : ''}</span>
      </div>`;
    }).join('');
    let colsHtml = '';
    for (let c = 0; c < view.cols; c++) {
      const full = view.board[c] != null && view.board[(view.rows - 1) * view.cols + c] != null;
      const playable = !done && !full;
      const cls = ['c4-col', playable ? 'playable' : '', full ? 'full' : '', myTurn && playable ? 'myturn' : ''].filter(Boolean).join(' ');
      let cells = '';
      for (let r = 0; r < view.rows; r++) {
        const idx = r * view.cols + c;
        const pid = view.board[idx];
        const seat = pid ? seatOf(pid) : -1;
        const isLast = view.lastMove && view.lastMove.row === r && view.lastMove.col === c;
        const isWin = winSet.has(idx);
        const ccls = ['c4-cell', pid ? 'filled' : '', isWin ? 'win' : ''].filter(Boolean).join(' ');
        cells += `<span class="${ccls}">${pid ? `<span class="c4-disc s${seat} ${isLast ? 'drop' : ''}"></span>` : ''}</span>`;
      }
      colsHtml += `<button type="button" class="${cls}" ${playable && myTurn ? '' : 'disabled'} data-act='${esc(JSON.stringify({ type: 'drop', col: c }))}' aria-label="${c + 1}번째 열에 돌 떨어뜨리기${full ? ' (가득 참)' : ''}">${cells}${playable && myTurn ? '<span class="c4-arrow" aria-hidden="true">⬇</span>' : ''}</button>`;
    }
    const turnMsg = done ? '🎉 게임 끝! 결과를 확인하세요.'
      : myTurn ? '👉 내 차례! 떨어뜨릴 열을 누르세요.'
      : `⏳ <b>${esc(nameOf(view.actorId))}</b> 님 차례를 기다리는 중…`;
    root.innerHTML = `
      <div class="game-board c4-board">
        <div class="pchips">${chips}</div>
        <div class="c4-frame">
          <div class="c4-grid" style="grid-template-columns:repeat(${view.cols}, minmax(0,1fr));">${colsHtml}</div>
        </div>
        <div class="turn-line">${turnMsg}</div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};

function st0(p) { return p ? p.name : ''; }
