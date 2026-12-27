// 기억력 짝맞추기 — 같은 그림 두 장을 찾는 가족용 게임 (1~6인, 솔로 가능)
import { shuffle, bindActs, esc, logHtml } from '../core.js';

const POOL = ['🐶', '🐱', '🐰', '🐻', '🐼', '🦊', '🐸', '🐷', '🐨', '🦁', '🐮', '🐵', '🍎', '🍓', '🍌', '🍉', '🍇', '🍑', '🍒', '🍕', '🍩', '🍪', '🎂', '🍭'];
const DIMS = { easy: [4, 3], normal: [4, 4], hard: [6, 4] };
const BONUS = 3000;
export const REVEAL_MS = 1200;   // 틀린 두 장을 보여 주는 시간 (1.2초)
const st0Name = (p) => (p ? p.name : '');

function finish(st) {
  const maxP = Math.max(...st.ids.map((id) => st.pairs[id] || 0));
  const winners = st.ids.filter((id) => (st.pairs[id] || 0) === maxP);
  const deltas = {};
  st.ids.forEach((id) => { deltas[id] = winners.includes(id) ? BONUS : 0; });
  const ranking = st.ids.slice().sort((a, b) => (st.pairs[b] || 0) - (st.pairs[a] || 0));
  st.phase = 'done';
  st.result = {
    emoji: '🧠',
    title: st.ids.length === 1 ? '모든 짝을 찾았어요!' : winners.length > 1 ? '공동 우승!' : '우승!',
    winners, ranking, deltas, bonus: BONUS,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — ${st.pairs[id] || 0}쌍`),
  };
  st.log.push({ t: `모든 짝을 찾았어요! 🎉 우승 보너스 +${BONUS.toLocaleString()}코인`, k: 'bonus' });
}

export default {
  id: 'memory',
  name: '기억력 짝맞추기',
  emoji: '🧠',
  tagline: '같은 그림 두 장을 찾아요',
  desc: '카드를 뒤집어 같은 그림을 맞히면 한 번 더! 아이들과 하기 좋아요.',
  minPlayers: 1, maxPlayers: 6, solo: true, betting: false,
  options: [{
    key: 'size', label: '판 크기', def: 'normal',
    choices: [{ v: 'easy', label: '쉬움 4×3 (6쌍)' }, { v: 'normal', label: '보통 4×4 (8쌍)' }, { v: 'hard', label: '어려움 6×4 (12쌍)' }],
  }],
  rules: [
    '카드를 두 장 뒤집어 같은 그림이면 짝을 가져가고 한 번 더!',
    '틀리면 두 카드를 1.2초 동안 그대로 보여 준 뒤 완전히 뒤집고 다음 사람 차례로 넘어가요.',
    '뒤집힌 카드의 그림은 기억해서 다음에 맞혀 보세요! (안 뒤집힌 카드는 보이지 않아요)',
    '1등에게 우승 보너스 +3,000코인!',
  ],

  create(players, opts = {}) {
    const dims = DIMS[opts.size] || DIMS.normal;
    const pairs = (dims[0] * dims[1]) / 2;
    const picks = shuffle(POOL).slice(0, pairs);
    const deck = shuffle([...picks, ...picks]);
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    return {
      phase: 'play', players, ids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      cols: dims[0], rows: dims[1], cur: startIdx,
      starterId: ids[startIdx], starterFromWinner: hasStart,
      cards: deck.map((e) => ({ e, open: false, matched: false, by: null })),
      first: null, reveal: null, revealMs: REVEAL_MS,
      pairs: Object.fromEntries(ids.map((id) => [id, 0])),
      known: {}, log: [{ t: `${pairs}쌍 카드를 뒤집어 같은 그림을 찾아보세요!`, k: 'info' },
        { t: `선: ${st0Name(players[startIdx])}${hasStart ? ' (전 판 승자)' : ''}부터 시작!`, k: 'info' }],
      result: null, round: opts.round || 0,
    };
  },

  actorId(st) { return st.phase === 'play' ? st.ids[st.cur] : null; },

  action(st, pid, a) {
    // 틀린 두 장을 보여 주는 1.2초 뒤: 두 장을 완전히 뒤집고 다음 사람 차례로
    if (a.type === 'resolve') {
      if (st.phase !== 'reveal' || !st.reveal) return { ok: false, error: '지금 넘길 수 없어요.' };
      st.cards[st.reveal.a1].open = false;
      st.cards[st.reveal.a2].open = false;
      st.reveal = null; st.phase = 'play';
      st.cur = (st.cur + 1) % st.ids.length;
      return { ok: true };
    }
    if (st.phase !== 'play') return { ok: false };
    if (st.ids[st.cur] !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    if (a.type !== 'flip') return { ok: false };
    const i = Number(a.i);
    const c = st.cards[i];
    if (!c || c.matched) return { ok: false };
    if (c.open || st.first === i) return { ok: false };

    c.open = true; st.known[i] = c.e;
    if (st.first === null) { st.first = i; return { ok: true }; }

    const f = st.cards[st.first];
    if (f.e === c.e) {
      f.matched = true; c.matched = true; f.by = pid; c.by = pid;
      st.pairs[pid] = (st.pairs[pid] || 0) + 1; st.first = null;
      st.log.push({ t: `${st.names[pid]} 님이 ${c.e} 짝 맞춤! (${st.pairs[pid]}쌍)`, k: 'good' });
      if (st.cards.every((x) => x.matched)) finish(st);
      return { ok: true };
    }
    // 틀림: 두 장을 그대로 열어 둔 채 phase 'reveal'에서 1.2초 보여 준 뒤 resolve로 뒤집는다
    const a1 = st.first, a2 = i;
    st.first = null;
    st.reveal = { a1, a2, pid };
    st.phase = 'reveal';
    st.log.push({ t: `${st.names[pid]} 님 아쉽게 틀렸어요. 다음 사람!`, k: 'bad' });
    return { ok: true };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    const free = (i) => { const c = st.cards[i]; return c && !c.matched && !c.open; };
    if (st.first !== null) {
      const e = st.cards[st.first].e;
      const mate = st.cards.findIndex((c, i) => i !== st.first && free(i) && st.known[i] === e);
      if (mate >= 0) return { type: 'flip', i: mate };
      const unknown = st.cards.map((_, i) => i).filter((i) => free(i) && !st.known[i] && i !== st.first);
      if (unknown.length) return { type: 'flip', i: unknown[Math.floor(Math.random() * unknown.length)] };
      const any = st.cards.map((_, i) => i).filter((i) => free(i) && i !== st.first);
      return any.length ? { type: 'flip', i: any[0] } : null;
    }
    // 이미 본 카드 중 짝이 완성된 것이 있으면 그것부터
    const byE = {};
    st.cards.forEach((c, i) => { if (free(i) && st.known[i]) (byE[st.known[i]] = byE[st.known[i]] || []).push(i); });
    for (const e in byE) if (byE[e].length >= 2) return { type: 'flip', i: byE[e][0] };
    const unknown = st.cards.map((_, i) => i).filter((i) => free(i) && !st.known[i]);
    if (unknown.length) return { type: 'flip', i: unknown[Math.floor(Math.random() * unknown.length)] };
    const any = st.cards.map((_, i) => i).filter((i) => free(i));
    return any.length ? { type: 'flip', i: any[0] } : null;
  },

  view(st, viewerId) {
    return {
      phase: st.phase, players: st.players, me: viewerId,
      actorId: st.phase === 'play' ? st.ids[st.cur] : null,
      cur: st.ids[st.cur], cols: st.cols, rows: st.rows,
      pairs: st.pairs, first: st.first,
      reveal: st.reveal ? { a1: st.reveal.a1, a2: st.reveal.a2, pid: st.reveal.pid } : null,
      revealMs: st.revealMs || REVEAL_MS,
      // 안 뒤집힌 카드는 그림(e)을 절대 노출하지 않는다 (봤던 카드 포함 — 기억력 게임은 기억으로 맞혀야 함)
      // 단, 틀린 두 장을 보여 주는 reveal 동안에는 두 장만 열어 보여 준다
      cards: st.cards.map((c, i) => {
        const open = !!(c.open || c.matched || st.first === i);
        return { matched: c.matched, by: c.by, open, e: open ? c.e : null };
      }),
      log: st.log.slice(-20), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const chips = view.players.map((p) => {
      const on = view.phase !== 'done' && p.id === view.actorId;
      return `<div class="pchip ${on ? 'on' : ''}"><span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span><span class="ppts">${view.pairs[p.id] || 0}쌍</span></div>`;
    }).join('');
    const rev = view.reveal;
    const cards = view.cards.map((c, i) => {
      const face = !!(c.open && c.e && !c.matched);
      const cls = ['memcard', c.matched ? 'matched' : '', face ? 'face' : '', face ? 'peek' : '', rev && (rev.a1 === i || rev.a2 === i) ? 'reveal' : '', c.matched && c.by ? 'by-' + (view.players.findIndex((p) => p.id === c.by) % 4) : ''].filter(Boolean).join(' ');
      const dis = (c.matched || c.open || view.phase === 'done' || view.phase === 'reveal' || view.actorId !== me) ? 'disabled' : '';
      return `<button class="${cls}" ${dis} ${actBtn({ type: 'flip', i })} aria-label="카드 ${i + 1}">
        ${face ? `<span class="mem-emoji">${c.e}</span>` : c.matched ? `<span class="mem-emoji">${c.e}</span>` : `<span class="mem-back">?</span>`}
        ${c.matched ? `<span class="mem-by">${esc(view.players.find((p) => p.id === c.by)?.emoji || '')}</span>` : ''}
      </button>`;
    }).join('');
    const turnMsg = view.phase === 'done' ? '🎉 게임 끝!'
      : view.phase === 'reveal' ? '👀 아쉽게 틀렸어요! 두 장을 확인한 뒤 넘어가요…'
      : view.actorId === me ? '👉 내 차례예요! 카드를 두 장 고르세요.' : `⏳ ${esc(view.players.find((p) => p.id === view.actorId)?.name || '')} 님 차례를 기다리는 중…`;
    root.innerHTML = `
      <div class="game-board mem-board">
        <div class="pchips">${chips}</div>
        <div class="mem-grid" style="grid-template-columns:repeat(${view.cols}, minmax(0,1fr));">
          ${cards}
        </div>
        <div class="turn-line">${turnMsg}</div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));
  },
};

function actBtn(obj) { return `data-act='${esc(JSON.stringify(obj))}'`; }
