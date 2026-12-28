// 💣 지뢰찾기 배틀 (fcr-v9) — 1~4인, 번갈아 한 칸씩 누르며 점수 대결!
//  · 안전 칸 +1점 · 빈칸(주변 지뢰 0)은 연쇄 오픈 +2점 보너스(총 +3점)
//  · 지뢰를 밟으면 -2점 & 탈락 💥 (남은 사람이 1명뿐이거나 안전 칸을 모두 열면 끝)
//  · 첫 클릭 칸은 절대 안전 (첫 클릭 때 지뢰를 배치하며 그 칸만 제외)
//  · 🚩 깃발 모드 토글로 칸에 깃발을 꽂을 수 있음 (차례는 넘어가지 않음)
import { bindActs, esc, logHtml } from '../core.js';

const BONUS = 3000;
const st0Name = (p) => (p ? p.name : '');

export const MS_SIZES = {
  easy: { rows: 6, cols: 6, mines: 5 },
  normal: { rows: 7, cols: 7, mines: 8 },
  hard: { rows: 9, cols: 9, mines: 14 },
};

// 주변 8칸 index 목록
export function msNeighbors(i, rows, cols) {
  const r = Math.floor(i / cols), c = i % cols;
  const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
    out.push(nr * cols + nc);
  }
  return out;
}

// 첫 클릭 칸(safeIndex)을 빼고 지뢰를 무작위 배치한다 → 첫 클릭 절대 안전
export function msPlaceMines(rows, cols, mineCount, safeIndex = -1, rnd = Math.random) {
  const total = rows * cols;
  const pool = [];
  for (let i = 0; i < total; i++) if (i !== safeIndex) pool.push(i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const mines = Array(total).fill(false);
  const pick = Math.min(mineCount, pool.length);
  for (let k = 0; k < pick; k++) mines[pool[k]] = true;
  return mines;
}

// 칸마다 주변 지뢰 수(adj) 계산 (지뢰 칸은 0)
export function msCountAdj(mines, rows, cols) {
  const total = rows * cols;
  const adj = Array(total).fill(0);
  for (let i = 0; i < total; i++) {
    if (mines[i]) continue;
    adj[i] = msNeighbors(i, rows, cols).filter((n) => mines[n]).length;
  }
  return adj;
}

// 칸 열기 — 빈칸(0)이면 주변으로 연쇄 오픈. 새로 열린 칸 index[] 반환
export function msOpenCascade(st, start) {
  const opened = [];
  const stack = [start];
  while (stack.length) {
    const i = stack.pop();
    if (st.revealed[i] || st.mines[i]) continue;
    st.revealed[i] = true; opened.push(i);
    if (st.adj[i] === 0) {
      for (const n of msNeighbors(i, st.rows, st.cols)) if (!st.revealed[n] && !st.mines[n]) stack.push(n);
    }
  }
  return opened;
}

function allSafeRevealed(st) {
  for (let i = 0; i < st.revealed.length; i++) if (!st.mines[i] && !st.revealed[i]) return false;
  return true;
}

function advanceTurn(st) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const j = (st.turnIdx + k) % n;
    if (st.alive[st.ids[j]] !== false) { st.turnIdx = j; return; }
  }
}

function finish(st) {
  if (st.phase === 'done') return;
  st.phase = 'done';
  const ids = st.ids;
  const max = Math.max(...ids.map((id) => st.scores[id] || 0));
  const winners = max > 0 ? ids.filter((id) => (st.scores[id] || 0) === max) : [];
  const deltas = Object.fromEntries(ids.map((id) => [id, winners.includes(id) ? BONUS : 0]));
  const ranking = ids.slice().sort((a, b) => (st.scores[b] || 0) - (st.scores[a] || 0));
  st.result = {
    emoji: '💣',
    title: winners.length === 0 ? '모두 지뢰를 밟았어요 💥' : winners.length > 1 ? '공동 우승!' : '우승!',
    winners, ranking, deltas, bonus: BONUS,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — ${st.scores[id] || 0}점${st.alive[id] === false ? ' · 💥 탈락' : ''}`),
  };
  st.log.push({ t: `🏆 ${winners.length ? winners.map((id) => st.names[id]).join(', ') + ' 우승!' : '승자 없음'} 🎁 우승 보너스 +${BONUS.toLocaleString()}코인`, k: 'bonus' });
}

export default {
  id: 'minesweeper',
  name: '지뢰찾기 배틀',
  emoji: '💣',
  tagline: '번갈아 누르며 지뢰를 피해 점수 대결!',
  desc: '번갈아 가며 칸을 하나씩 열어요. 안전 칸은 +1점, 빈칸은 연쇄로 열리며 +2점 보너스! 지뢰를 밟으면 -2점에 탈락! 마지막까지 가장 많은 점수를 모은 사람이 우승이에요. 🚩 깃발 모드로 지뢰를 표시할 수 있어요.',
  minPlayers: 1, maxPlayers: 4, solo: true, betting: false, badge: 'NEW', cat: '보드·퍼즐',
  options: [{
    key: 'size', label: '판 크기', def: 'normal',
    choices: [
      { v: 'easy', label: '쉬움 6×6 (지뢰 5)' },
      { v: 'normal', label: '보통 7×7 (지뢰 8)' },
      { v: 'hard', label: '어려움 9×9 (지뢰 14)' },
    ],
  }],
  rules: [
    '차례대로 원하는 칸을 하나씩 눌러 열어요. 첫 클릭 칸은 절대 안전! (7×7 · 지뢰 8개 기본)',
    '안전 칸을 열면 +1점! 빈칸(주변 8칸에 지뢰가 0개)을 열면 주변으로 연쇄 오픈되며 +2점 보너스 (총 +3점).',
    '지뢰를 밟으면 💥 펑! -2점(0점 미만 없음) & 그 자리에서 탈락. 남은 사람이 1명뿐이거나 안전 칸을 모두 열면 게임 끝!',
    '🚩 깃발 모드 버튼을 켜면 누르는 칸에 깃발을 꽂고/거둘 수 있어요 (차례는 넘어가지 않아요). 남은 지뢰 수를 세며 추리해 보세요!',
    '가장 많은 점수를 모은 사람이 우승! 우승 보너스 +3,000코인 (동점이면 공동 우승).',
    'AI 봇은 열린 숫자와 깃발을 보고 안전한 칸을 추리해요. 연속으로 한 판 더 하면 전 판 승자가 선으로 먼저 시작해요!',
  ],

  create(players, opts = {}) {
    const sizeKey = MS_SIZES[opts.size] ? opts.size : 'normal';
    const { rows, cols, mines } = MS_SIZES[sizeKey];
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const total = rows * cols;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    return {
      phase: 'play', players, ids, names, round: opts.round || 0,
      sizeKey, rows, cols, mineCount: mines,
      mines: Array(total).fill(false), minesPlaced: false, adj: Array(total).fill(0),
      revealed: Array(total).fill(false), flags: Array(total).fill(false), exploded: -1,
      flagMode: Object.fromEntries(ids.map((id) => [id, false])),
      alive: Object.fromEntries(ids.map((id) => [id, true])),
      scores: Object.fromEntries(ids.map((id) => [id, 0])),
      turnIdx: startIdx, starterId: ids[startIdx], starterFromWinner: hasStart,
      log: [
        { t: `${rows}×${cols} 판 · 지뢰 ${mines}개! 첫 칸은 항상 안전해요.`, k: 'info' },
        { t: `선: ${st0Name(players[startIdx])}${hasStart ? ' (전 판 승자)' : ''}부터 시작! 안전 칸 +1점 · 빈칸 연쇄 +2점 · 지뢰 -2점💥 탈락`, k: 'info' },
      ],
      result: null,
    };
  },

  actorId(st) { return st.phase === 'play' ? st.ids[st.turnIdx] : null; },

  action(st, pid, a) {
    if (st.phase !== 'play' || !a) return { ok: false };
    if (!st.ids.includes(pid)) return { ok: false };

    // 🚩 깃발 모드 토글 (차례와 무관, 내 화면 설정)
    if (a.type === 'flagmode') {
      st.flagMode[pid] = !st.flagMode[pid];
      return { ok: true };
    }
    // 🚩 깃발 꽂기/거두기 (차례와 무관)
    if (a.type === 'flag') {
      const i = Number(a.i);
      if (!Number.isInteger(i) || i < 0 || i >= st.revealed.length) return { ok: false, error: '잘못된 칸이에요.' };
      if (st.revealed[i]) return { ok: false, error: '이미 열린 칸이에요.' };
      st.flags[i] = !st.flags[i];
      st.log.push({ t: st.flags[i] ? `🚩 ${st.names[pid]} 님이 깃발을 꽂았어요.` : `🏳️ ${st.names[pid]} 님이 깃발을 거뒀어요.`, k: 'info' });
      return { ok: true };
    }
    if (a.type !== 'reveal') return { ok: false };
    if (st.ids[st.turnIdx] !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    const i = Number(a.i);
    if (!Number.isInteger(i) || i < 0 || i >= st.revealed.length) return { ok: false, error: '잘못된 칸이에요.' };
    if (st.revealed[i]) return { ok: false, error: '이미 열린 칸이에요.' };

    // 첫 클릭: 지뢰를 지금 배치하되 누른 칸은 절대 안전
    if (!st.minesPlaced) {
      st.mines = msPlaceMines(st.rows, st.cols, st.mineCount, i);
      st.adj = msCountAdj(st.mines, st.rows, st.cols);
      st.minesPlaced = true;
    }
    if (st.flags[i]) st.flags[i] = false;

    if (st.mines[i]) {
      st.revealed[i] = true; st.exploded = i;
      st.alive[pid] = false;
      const before = st.scores[pid] || 0;
      st.scores[pid] = Math.max(0, before - 2);
      st.log.push({ t: `💥 펑! ${st.names[pid]} 님이 지뢰를 밟았어요! (-${Math.min(2, before)}점 · 탈락)`, k: 'bad' });
      const aliveIds = st.ids.filter((id) => st.alive[id] !== false);
      if (aliveIds.length <= 1) { finish(st); return { ok: true }; }
      advanceTurn(st);
      return { ok: true };
    }

    const opened = msOpenCascade(st, i);
    const blank = st.adj[i] === 0;
    const gain = 1 + (blank ? 2 : 0);
    st.scores[pid] = (st.scores[pid] || 0) + gain;
    st.log.push({
      t: blank ? `⛏️ ${st.names[pid]} 님이 빈칸을 열어 ${opened.length}칸 연쇄 오픈! (+${gain}점)`
        : `⛏️ ${st.names[pid]} 님이 안전 칸을 열었어요! (+${gain}점)`, k: 'good',
    });
    if (allSafeRevealed(st)) { finish(st); return { ok: true }; }
    advanceTurn(st);
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    const n = st.rows * st.cols;
    if (!st.minesPlaced) {
      // 첫 수: 모서리 중 하나 (빈칸이 나올 확률이 높아 연쇄 오픈을 노린다)
      const corners = [0, st.cols - 1, (st.rows - 1) * st.cols, n - 1];
      return { type: 'reveal', i: corners[Math.floor(Math.random() * corners.length)] || 0 };
    }
    // 간단 추론: 열린 숫자 칸 주변의 깃발 수를 세어 안전/위험 칸을 표시
    const safe = new Set(); const danger = new Set();
    for (let i = 0; i < n; i++) {
      if (!st.revealed[i] || st.mines[i]) continue;
      const nb = msNeighbors(i, st.rows, st.cols);
      const hidden = nb.filter((j) => !st.revealed[j] && !st.flags[j]);
      const flags = nb.filter((j) => st.flags[j] && !st.revealed[j]).length;
      const left = st.adj[i] - flags;
      if (left <= 0) hidden.forEach((j) => safe.add(j));
      else if (left >= hidden.length) hidden.forEach((j) => danger.add(j));
    }
    const cand = [];
    for (let i = 0; i < n; i++) if (!st.revealed[i] && !st.flags[i]) cand.push(i);
    const sure = cand.filter((i) => safe.has(i) && !danger.has(i));
    if (sure.length) return { type: 'reveal', i: sure[Math.floor(Math.random() * sure.length)] };
    const ok = cand.filter((i) => !danger.has(i));
    if (ok.length) return { type: 'reveal', i: ok[Math.floor(Math.random() * ok.length)] };
    if (cand.length) return { type: 'reveal', i: cand[Math.floor(Math.random() * cand.length)] };
    // 깃발만 남았다면 깃발 칸이라도 하나 연다 (교착 방지)
    for (let i = 0; i < n; i++) if (!st.revealed[i]) return { type: 'reveal', i };
    return null;
  },

  view(st, viewerId) {
    const done = st.phase === 'done';
    const cells = [];
    for (let i = 0; i < st.revealed.length; i++) {
      const rev = st.revealed[i];
      const mine = done ? !!st.mines[i] : (rev && !!st.mines[i]);
      cells.push({
        r: rev, flag: !!st.flags[i],
        adj: rev && !st.mines[i] ? st.adj[i] : null,
        mine, boom: rev && !!st.mines[i],
      });
    }
    const flagsTotal = st.flags.filter(Boolean).length;
    return {
      phase: st.phase, players: st.players, me: viewerId || null,
      actorId: st.phase === 'play' ? st.ids[st.turnIdx] : null,
      rows: st.rows, cols: st.cols, mineCount: st.mineCount,
      cells, scores: { ...st.scores }, alive: { ...st.alive },
      flagsLeft: st.mineCount - flagsTotal, flagsTotal,
      flagMode: viewerId ? !!st.flagMode[viewerId] : false,
      starterId: st.starterId, starterFromWinner: st.starterFromWinner,
      revealedCount: st.revealed.filter(Boolean).length,
      log: st.log.slice(-24), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const done = view.phase === 'done';
    const nameOf = (id) => (view.players.find((p) => p.id === id) || {}).name || '';
    const myTurn = !done && view.actorId === me && view.alive[me] !== false;
    const chips = view.players.map((p) => {
      const on = p.id === view.actorId && !done;
      const dead = view.alive[p.id] === false;
      return `<div class="pchip ${on ? 'on' : ''} ${dead ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">${dead ? '💥 탈락' : `💎 ${view.scores[p.id] || 0}점`}</span>
      </div>`;
    }).join('');
    const cells = view.cells.map((c, i) => {
      const cls = ['ms-cell', c.r ? 'open' : 'closed', c.flag ? 'flagged' : '', c.mine ? 'mine' : '', c.boom ? 'boom' : '',
        (c.r && c.adj != null) ? 'n' + c.adj : ''].filter(Boolean).join(' ');
      const dis = c.r || done || (!view.flagMode && !myTurn) ? 'disabled' : '';
      const label = !c.r ? (c.flag ? '깃발' : '닫힌 칸') : c.mine ? '지뢰' : c.adj === 0 ? '빈칸' : `${c.adj}`;
      let inner = '';
      if (c.r && c.boom) inner = '<span class="ms-ico">💥</span>';
      else if (c.r && c.mine) inner = '<span class="ms-ico">💣</span>';
      else if (c.r && c.adj > 0) inner = `<span class="ms-num">${c.adj}</span>`;
      else if (!c.r && c.flag) inner = '<span class="ms-ico">🚩</span>';
      const action = view.flagMode ? { type: 'flag', i, anyAct: true } : { type: 'reveal', i };
      return `<button type="button" class="${cls}" ${dis} data-act='${esc(JSON.stringify(action))}' aria-label="${esc(label)}">${inner}</button>`;
    }).join('');
    const turnMsg = done ? '🎉 게임 끝! 결과를 확인하세요.'
      : myTurn ? (view.flagMode ? '🚩 깃발 모드 — 지뢰라고 생각하는 칸에 깃발을 꽂아 보세요.' : '👉 내 차례! 안전한 칸을 눌러 열어 보세요.')
      : `⏳ <b>${esc(nameOf(view.actorId))}</b> 님 차례를 기다리는 중…`;
    root.innerHTML = `
      <div class="game-board ms-board">
        <div class="pchips">${chips}</div>
        <div class="ms-info">
          <span class="ms-info-pill">💣 남은 지뢰 <b>${view.flagsLeft}</b> <small>(전체 ${view.mineCount})</small></span>
          ${me ? `<button type="button" class="btn sm ${view.flagMode ? 'btn-peach' : 'btn-ghost'} ms-flagmode" data-act='${esc(JSON.stringify({ type: 'flagmode', anyAct: true }))}'>🚩 깃발 모드 ${view.flagMode ? 'ON' : 'OFF'}</button>` : ''}
        </div>
        <div class="ms-grid" style="grid-template-columns:repeat(${view.cols}, minmax(0,1fr)); max-width:${Math.min(380, view.cols * 46 + (view.cols - 1) * 4)}px;">${cells}</div>
        <div class="turn-line">${turnMsg}</div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};
