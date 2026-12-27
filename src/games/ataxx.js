// 세균전 (Ataxx) — 2~4인, 7×7. 인접 1칸 복제(clone) 또는 2칸 점프(jump) 후, 목적지 주변 8칸의 상대 말을 모두 내 색으로 감염!
// 가장 많은 칸을 차지한 사람이 우승 (+3,000코인 보너스)
import { bindActs, esc, logHtml } from '../core.js';

export const AX_N = 7;
export const AX_SEATS = [
  { key: 'pink', color: '#FF7A6B', emoji: '🍓', name: '딸기균' },
  { key: 'blue', color: '#4F8FD9', emoji: '🫐', name: '블루균' },
  { key: 'yellow', color: '#F0B429', emoji: '🍋', name: '레몬균' },
  { key: 'green', color: '#5FBF8A', emoji: '🥝', name: '키위균' },
];
const BONUS = 3000;

// 거리 dist(체비셰프) 안의 이웃 칸 목록
export function axNeighbors(idx, N = AX_N, dist = 1) {
  const r0 = Math.floor(idx / N), c0 = idx % N;
  const out = [];
  for (let dr = -dist; dr <= dist; dr++) for (let dc = -dist; dc <= dist; dc++) {
    if (!dr && !dc) continue;
    const r = r0 + dr, c = c0 + dc;
    if (r < 0 || r >= N || c < 0 || c >= N) continue;
    out.push(r * N + c);
  }
  return out;
}

function cheb(a, b, N) {
  return Math.max(Math.abs(Math.floor(a / N) - Math.floor(b / N)), Math.abs((a % N) - (b % N)));
}

export function axLegalMoves(board, pid, N = AX_N) {
  const moves = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== pid) continue;
    for (const to of axNeighbors(i, N, 2)) {
      if (board[to] !== null) continue;
      moves.push({ from: i, to, jump: cheb(i, to, N) === 2 });
    }
  }
  return moves;
}

// 목적지(to) 기준 발원지 자동 선택: 1칸 옆에 내 말이 있으면 복제(clone), 없으면 2칸 안의 내 말에서 점프(jump)
export function axPickOrigin(board, pid, to, N = AX_N) {
  const near = axNeighbors(to, N, 1).find((i) => board[i] === pid);
  if (near != null) return { from: near, jump: false };
  const far = axNeighbors(to, N, 2).find((i) => board[i] === pid && cheb(i, to, N) === 2);
  if (far != null) return { from: far, jump: true };
  return null;
}

// 이동 적용: 2칸 점프면 출발칸이 비고(이동), 1칸 복제면 출발칸 유지. 목적지 주변 8칸의 상대 말 모두 감염.
export function axApplyMove(board, from, to, pid, N = AX_N) {
  const b = board.slice();
  const jump = cheb(from, to, N) === 2;
  if (jump) b[from] = null;
  b[to] = pid;
  let converted = 0;
  for (const n of axNeighbors(to, N, 1)) {
    if (b[n] !== null && b[n] !== pid) { b[n] = pid; converted++; }
  }
  return { board: b, jump, converted };
}

function countOf(board, pid) { return board.filter((c) => c === pid).length; }

function finish(st) {
  const cnt = Object.fromEntries(st.ids.map((id) => [id, countOf(st.board, id)]));
  const max = Math.max(...st.ids.map((id) => cnt[id]));
  const winners = max > 0 ? st.ids.filter((id) => cnt[id] === max) : [];
  const deltas = Object.fromEntries(st.ids.map((id) => [id, winners.includes(id) ? BONUS : 0]));
  const ranking = st.ids.slice().sort((a, b) => cnt[b] - cnt[a]);
  st.phase = 'done';
  st.result = {
    emoji: '🦠', title: winners.length === 0 ? '무승부!' : winners.length > 1 ? '공동 우승!' : '우승!',
    winners, ranking, deltas, bonus: BONUS,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — ${cnt[id]}칸 (${st.seatOf[id].name})`),
  };
  st.log.push({ t: `🏆 ${winners.map((id) => st.names[id]).join(', ') || '무승부'} — 가장 많은 칸 차지! 🎁 우승 보너스 +${BONUS.toLocaleString()}코인`, k: 'bonus' });
}

function advance(st) {
  const n = st.ids.length;
  if (st.board.every((c) => c !== null)) return finish(st);
  const alive = st.ids.filter((id) => countOf(st.board, id) > 0);
  if (alive.length <= 1) return finish(st);
  for (let k = 1; k <= n; k++) {
    const j = (st.turnIdx + k) % n;
    const id = st.ids[j];
    if (countOf(st.board, id) === 0) continue;
    if (axLegalMoves(st.board, id).length) { st.turnIdx = j; return; }
    if (!st.passed[id]) { st.passed[id] = true; st.log.push({ t: `⏸ ${st.names[id]} 님은 둘 곳이 없어 건너뛰어요.`, k: 'info' }); }
  }
  finish(st);
}

export default {
  id: 'ataxx',
  name: '세균전',
  emoji: '🦠',
  tagline: '7×7 판에서 주변을 감염시키며 점령!',
  desc: '내 말 옆 1칸에 복제하거나 2칸 안으로 점프한 뒤, 도착한 자리 주변 8칸의 상대 말을 싹 내 색으로 감염시켜요. 판이 가득 차거나 더 둘 곳이 없으면 가장 많은 칸을 차지한 사람이 우승! (최대 4명)',
  minPlayers: 2, maxPlayers: 4, solo: false, betting: false, badge: 'NEW',
  options: [],
  rules: [
    '7×7 판 모서리에서 시작해요. 2명은 대각 모서리 2곳씩, 3·4명은 모서리 한 곳씩!',
    '내 말에서 1칸 옆 빈칸에 복제(원래 말 유지)하거나, 2칸 안 빈칸으로 점프(원래 말 이동)해요.',
    '말을 놓은 자리 주변 8칸의 상대 말은 모두 내 색(내 균)으로 감염돼요!',
    '빛나는 칸을 누르면 자동으로 복제(가능하면) 또는 점프해요. 둘 곳이 없으면 자동으로 건너뛰어요.',
    '판이 가득 차거나 더 둘 수 없게 되면 가장 많은 칸을 차지한 사람이 우승! 우승 보너스 +3,000코인.',
    'AI 봇은 한 수 앞 감염 수와 상대의 반격까지 살펴 최선의 칸을 노려요.',
    '연속으로 한 판 더 하면 전 판 승자가 선으로 먼저 시작해요!',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const round = opts.round || 0;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : (n > 2 ? round % n : 0);
    const board = Array(AX_N * AX_N).fill(null);
    const corners = [0, AX_N * AX_N - 1, AX_N - 1, AX_N * (AX_N - 1)]; // (0,0) (6,6) (0,6) (6,0)
    if (n === 2) { board[corners[0]] = ids[0]; board[corners[1]] = ids[0]; board[corners[2]] = ids[1]; board[corners[3]] = ids[1]; }
    else corners.forEach((c, k) => { if (ids[k]) board[c] = ids[k]; });
    const st = {
      phase: 'play', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      board, turnIdx: startIdx, passed: {},
      seatOf: Object.fromEntries(ids.map((id, i) => [id, AX_SEATS[i % AX_SEATS.length]])),
      starterId: ids[startIdx], starterFromWinner: hasStart,
      lastMove: null, moves: 0, log: [], result: null, round,
    };
    st.log.push({ t: `🦠 세균전 시작! ${n}명 · 선: ${st.names[ids[startIdx]]}${hasStart ? ' (전 판 승자)' : ''} — 빛나는 칸을 눌러 감염시키세요!`, k: 'info' });
    return st;
  },

  actorId(st) { return st.phase === 'done' ? null : st.ids[st.turnIdx]; },

  action(st, pid, a) {
    if (st.phase !== 'play') return { ok: false };
    if (pid !== st.ids[st.turnIdx]) return { ok: false, error: '지금 차례가 아니에요.' };
    if (a.type !== 'move') return { ok: false, error: '알 수 없는 행동이에요.' };
    const board = st.board;
    const to = Number(a.to);
    if (!Number.isInteger(to) || to < 0 || to >= board.length) return { ok: false, error: '보드 밖이에요.' };
    if (board[to] !== null) return { ok: false, error: '이미 말이 있는 칸이에요.' };
    let from, jump;
    if (a.from != null && board[a.from] === pid) {
      const dist = cheb(a.from, to, AX_N);
      if (dist < 1 || dist > 2) return { ok: false, error: '1칸 옆이나 2칸 안에 있는 내 말에서만 옮길 수 있어요.' };
      from = a.from; jump = dist === 2;
    } else {
      const pick = axPickOrigin(board, pid, to);
      if (!pick) return { ok: false, error: '이 칸으로 옮길 수 있는 내 말이 없어요.' };
      from = pick.from; jump = pick.jump;
    }
    const res = axApplyMove(board, from, to, pid);
    st.board = res.board;
    st.passed = {};
    st.lastMove = { from, to, jump: res.jump, converted: res.converted, pid };
    st.moves = (st.moves || 0) + 1;
    st.log.push({ t: res.jump
      ? `🧬 ${st.names[pid]} 점프!${res.converted ? ` 주변 ${res.converted}칸 감염 🦠` : ''}`
      : `🦠 ${st.names[pid]} 복제${res.converted ? ` → 주변 ${res.converted}칸 감염!` : ''}`, k: res.converted >= 2 ? 'good' : 'info' });
    advance(st);
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    const pid = st.ids[st.turnIdx];
    const moves = axLegalMoves(st.board, pid);
    if (!moves.length) return null;
    const scored = moves.map((mv) => ({ ...mv, res: axApplyMove(st.board, mv.from, mv.to, pid) }));
    scored.sort((a, b) => b.res.converted - a.res.converted);
    const top = scored.slice(0, 28);
    let best = top[0], bestV = -Infinity;
    for (const mv of top) {
      const b = mv.res.board;
      let oppBest = 0;
      for (const o of st.ids) {
        if (o === pid || countOf(b, o) === 0) continue;
        for (const om of axLegalMoves(b, o)) {
          let c = 0;
          for (const nb of axNeighbors(om.to, AX_N, 1)) if (b[nb] !== null && b[nb] !== o) c++;
          if (c > oppBest) oppBest = c;
        }
      }
      const myCnt = countOf(b, pid);
      const v = mv.res.converted * 14 + (mv.res.jump ? -1.5 : 1.5) + myCnt * 0.5 - oppBest * 10 + Math.random() * 0.8;
      if (v > bestV) { bestV = v; best = mv; }
    }
    return { type: 'move', to: best.to };
  },

  view(st, viewerId) {
    const legal = st.phase === 'done' ? [] : axLegalMoves(st.board, st.ids[st.turnIdx]);
    return {
      phase: st.phase, players: st.players, me: viewerId, actorId: this.actorId(st),
      turnId: st.ids[st.turnIdx], size: AX_N, board: st.board.slice(),
      legal: [...new Set(legal.map((m) => m.to))],
      lastMove: st.lastMove, moves: st.moves, seatOf: st.seatOf,
      counts: Object.fromEntries(st.ids.map((id) => [id, countOf(st.board, id)])),
      starterId: st.starterId, starterFromWinner: !!st.starterFromWinner,
      log: st.log.slice(-18), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const myTurn = view.phase === 'play' && view.actorId === me;
    const nameOf = (id) => view.players.find((p) => p.id === id)?.name || '';
    const legalSet = new Set(view.legal || []);
    const chips = view.players.map((p) => {
      const seat = view.seatOf[p.id];
      return `<div class="pchip ax-chip ${p.id === view.actorId && view.phase === 'play' ? 'on' : ''} ${p.id === me ? 'me' : ''}" style="--ax:${seat.color}">
        <span class="ax-dot">${seat.emoji}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">${view.counts[p.id] || 0}칸</span>${p.id === view.starterId ? '<span class="mini-tag me">선</span>' : ''}
      </div>`;
    }).join('');
    const cells = view.board.map((c, i) => {
      const isLegal = legalSet.has(i);
      const isLast = view.lastMove && view.lastMove.to === i;
      let inner = '';
      if (c !== null) {
        const seat = view.seatOf[c];
        inner = `<span class="ax-token" style="--ax:${seat.color}">${seat.emoji}</span>`;
      } else if (isLegal) {
        inner = '<span class="ax-dest-dot"></span>';
      }
      const cls = `ax-cell${isLegal ? ' dest' : ''}${isLast ? ' last' : ''}${c !== null ? ' filled' : ''}`;
      if (myTurn && isLegal) {
        return `<button class="${cls}" data-act='${esc(JSON.stringify({ type: 'move', to: i }))}' aria-label="감염시킬 칸">${inner}</button>`;
      }
      return `<span class="${cls}">${inner}</span>`;
    }).join('');
    const bar = view.phase === 'done'
      ? '<div class="turn-line">🎉 판이 끝났어요! 결과를 확인하세요.</div>'
      : myTurn ? `<div class="action-note">👉 ${esc(nameOf(me))} 님 차례 — 빛나는 칸을 눌러 복제/점프 후 감염!</div>`
      : `<div class="turn-line">⏳ ${esc(nameOf(view.actorId))} 님 차례…</div>`;
    root.innerHTML = `
      <div class="game-board ax-board-wrap felt">
        <div class="pchips ax-chips">${chips}</div>
        <div class="ax-board" role="grid" aria-label="세균전 판 ${view.size}×${view.size}">${cells}</div>
        ${bar}
        <div class="ok-foot"><span class="ok-meta">${view.moves}수 · 가장 많은 칸을 차지하면 우승!</span></div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
