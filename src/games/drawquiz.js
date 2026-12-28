// 🎨 그림 퀴즈 (캐치마인드 스타일, fcr-v9) — 2~20인, 봇 포함
//  · <canvas> 터치/마우스 그림판: 검정·빨강·파랑·초록·노랑 5색 · 굵기 2종 · 지우개 · 되돌리기 · 전체 지우기
//  · 출제자는 제시어를 보고 그리고, 다른 참가자는 채팅 입력창에 정답을 입력! 맞히면 출제자 +200 · 정답자 +300코인 & 다음 출제자 교대
//  · 온라인: 획(stroke 좌표 배열)을 방 WS relay(액션 → 방장 → 뷰 방송)로 실시간 전송해 다른 기기에서도 그림이 그대로 보인다
//  · 한 기기(패스앤플레이): 출제자가 그린 뒤 [그리기 완료 → 맞히러 가기] 로 전환하면 가림막 없이 다 같이 보며 맞힌다
//  · AI 봇 출제자: 캔버스 도형(해·구름·집·나무·무지개…) 폴백 그림 + 초성 힌트를 보여 준다
//  · 보안: 제시어(word)는 출제자 화면에만! (봇 출제자는 어느 인간 화면에도 노출하지 않는다)
import { bindActs, esc, logHtml } from '../core.js';
import { chosungOf } from './chosung.js';

export const DRAW_WORDS = [
  '사과', '바나나', '수박', '딸기', '포도', '사자', '호랑이', '고양이', '강아지', '토끼',
  '코끼리', '기린', '펭귄', '물고기', '나비', '벌', '거미', '자동차', '버스', '기차',
  '비행기', '배', '자전거', '오토바이', '트럭', '집', '아파트', '학교', '병원', '다리',
  '나무', '꽃', '해바라기', '장미', '소나무', '구름', '해', '달', '별', '무지개',
  '비', '눈사람', '우산', '안경', '모자', '운동화', '시계', '지갑', '열쇠', '휴대폰',
  '컴퓨터', '텔레비전', '냉장고', '의자', '책상', '침대', '전화기', '컵', '숟가락', '포크',
  '가위', '연필', '책', '공', '풍선', '인형', '로봇', '공룡', '로켓', '우주인',
  '소방차', '경찰차', '구급차', '헬리콥터', '기타', '피아노', '북', '드럼', '종', '촛불',
  '케이크', '아이스크림', '피자', '햄버거', '사탕', '초콜릿', '김밥', '라면', '바다', '수영장',
  '등대', '성', '화산', '섬', '텐트', '캠핑카', '해변', '파도', '소방관', '의사',
  '요리사', '화가', '가수', '축구공', '농구공', '야구방망이', '피라미드', '고래', '돌고래', '문어',
  '게', '새', '오리', '닭', '돼지', '소', '양', '말', '곰', '여우',
  '사슴', '얼룩말', '눈꽃', '왕관', '열기구', '잠수함', '기중기', '트램폴린', '빙수', '도넛',
];

export const DRAW_COLORS = [
  { v: 0, name: '검정', css: '#3A322B' },
  { v: 1, name: '빨강', css: '#E5484D' },
  { v: 2, name: '파랑', css: '#3B82F6' },
  { v: 3, name: '초록', css: '#22A06B' },
  { v: 4, name: '노랑', css: '#F0B429' },
];
export const DRAW_WIDTHS = [8, 18];        // 논리 좌표(1000×750) 기준
export const DRAW_ERASER_W = 44;
export const DRAW_PAPER = '#FFFDF7';
export const DRAW_W = 1000, DRAW_H = 750;
export const DRAW_LIMITS = { strokes: 80, points: 2400, strokePts: 400 };
export const DRAW_BONUS = { drawer: 200, guesser: 300 };
const BONUS = 3000;

// 그리기 도구 상태(이 기기 UI 전용 — 게임 상태/다른 사람에게 영향 없음)
const dqTool = { c: 0, w: 0, erase: false };

export function normDrawAnswer(raw) {
  return String(raw ?? '').replace(/\s+/g, '').replace(/[.,!?~·'"()\[\]{}]/g, '').toLowerCase();
}
export function isCorrectDraw(word, guess) {
  const a = normDrawAnswer(word), b = normDrawAnswer(guess);
  return !!a && a === b;
}

export function dqActorId(st) {
  if (st.phase === 'draw') return st.drawerId;
  if (st.phase === 'guess') return st.ids[st.guessIdx];
  return null;
}

function cleanText(raw, max = 20) {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function pickWord(st) {
  let pool = DRAW_WORDS.filter((w) => !st.used.includes(w));
  if (!pool.length) { st.used = []; pool = DRAW_WORDS.slice(); }
  const w = pool[Math.floor(Math.random() * pool.length)];
  st.word = w; st.wordLen = [...w].length; st.chosung = chosungOf(w);
  st.used.push(w);
  return w;
}

function finish(st) {
  st.phase = 'done';
  const ids = st.ids;
  const max = Math.max(0, ...ids.map((id) => st.scores[id] || 0));
  const winners = max > 0 ? ids.filter((id) => (st.scores[id] || 0) === max) : [];
  const deltas = {};
  for (const id of ids) deltas[id] = (st.coins[id] || 0) + (winners.includes(id) ? BONUS : 0);
  const ranking = ids.slice().sort((a, b) => (st.scores[b] || 0) - (st.scores[a] || 0) || (st.coins[b] || 0) - (st.coins[a] || 0));
  st.result = {
    emoji: '🎨',
    title: winners.length === 0 ? '아무도 못 맞혔어요!' : winners.length > 1 ? '공동 우승!' : '우승!',
    winners, ranking, deltas, bonus: BONUS,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — 정답 ${st.scores[id] || 0}번 · +${(st.coins[id] || 0).toLocaleString()}코인${winners.includes(id) && max > 0 ? ' 🏆' : ''}`),
  };
  st.log.push({ t: `🏆 ${winners.length ? winners.map((id) => st.names[id]).join(', ') + ` 우승! 🎁 우승 보너스 +${BONUS.toLocaleString()}코인` : '승자 없음'}`, k: 'bonus' });
}

function nextRound(st) {
  st.round += 1;
  if (st.round >= st.totalRounds) { finish(st); return; }
  st.drawerIdx = (st.drawerIdx + 1) % st.ids.length;
  st.drawerId = st.ids[st.drawerIdx];
  st.phase = 'draw';
  pickWord(st);
  st.strokes = []; st.tried = {}; st.wrongCount = {}; st.botDrawn = false; st.lastCorrect = null;
  st.guessIdx = (st.drawerIdx + 1) % st.ids.length;
  st.log.push({ t: `🖌️ ${st.round + 1}/${st.totalRounds}번째 그림 — ${st.names[st.drawerId]} 님이 출제자예요!`, k: 'info' });
}

// 현재 guessIdx 기준으로 아직 시도하지 않은 다음 추측자로 넘어간다. 없으면 false
function advanceGuesser(st) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const j = (st.guessIdx + k) % n;
    if (st.ids[j] === st.drawerId) continue;
    if (!st.tried[st.ids[j]]) { st.guessIdx = j; return true; }
  }
  return false;
}

function revealAndNext(st) {
  st.log.push({ t: `😅 아쉽게 못 맞혔어요! 정답은 '${st.word}'였어요.`, k: 'bad' });
  nextRound(st);
}

function addStroke(st, s) {
  if (!s || typeof s !== 'object') return { ok: false };
  const c = Number(s.c), w = Number(s.w);
  if (!Number.isInteger(c) || c < 0 || c >= DRAW_COLORS.length) return { ok: false, error: '색이 잘못됐어요.' };
  if (w !== 0 && w !== 1) return { ok: false, error: '굵기가 잘못됐어요.' };
  const e = !!s.e;
  let pts = Array.isArray(s.p) ? s.p : [];
  if (!pts.length) return { ok: false };
  if (pts.length > DRAW_LIMITS.strokePts) pts = pts.slice(0, DRAW_LIMITS.strokePts);
  const clean = [];
  for (const p of pts) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Math.round(Number(p[0])), y = Math.round(Number(p[1]));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    clean.push([Math.max(0, Math.min(DRAW_W, x)), Math.max(0, Math.min(DRAW_H, y))]);
  }
  if (!clean.length) return { ok: false };
  if (st.strokes.length >= DRAW_LIMITS.strokes) return { ok: false, error: '그림이 가득 찼어요. 🗑 전체 지우기로 새로 그려 주세요.' };
  const totalPts = st.strokes.reduce((n, x) => n + x.p.length, 0);
  if (totalPts + clean.length > DRAW_LIMITS.points) return { ok: false, error: '그림이 가득 찼어요. 🗑 전체 지우기로 새로 그려 주세요.' };
  st.strokes.push({ c, w, e, p: clean });
  return { ok: true };
}

export default {
  id: 'drawquiz',
  name: '그림 퀴즈',
  emoji: '🎨',
  tagline: '그리고 맞히는 캐치마인드!',
  desc: '출제자는 제시어를 보고 캔버스에 그림을 그려요. 다른 사람들은 그림을 보고 채팅창에 정답을 입력! 맞히면 출제자와 정답자 모두 코인을 받고 다음 출제자로 넘어가요. 5색 크레파스와 지우개로 신나게 그려 보세요!',
  minPlayers: 2, maxPlayers: 20, solo: false, betting: false, badge: 'NEW', cat: '파티·퀴즈',
  options: [{
    key: 'roundsPerPlayer', label: '출제 횟수', def: '1',
    choices: [{ v: '1', label: '1바퀴 (각 1번)' }, { v: '2', label: '2바퀴 (각 2번)' }],
  }],
  rules: [
    '한 사람씩 출제자가 돼요. 출제자는 제시어를 보고 캔버스에 그림을 그려요 (검정·빨강·파랑·초록·노랑 5색 · 굵기 2종 · 지우개 · 되돌리기 · 전체 지우기).',
    '출제자가 [그리기 완료 → 맞히러 가기]를 누르면 다른 사람들이 맞힐 차례! 각자 채팅 입력창(정답 입력칸)에 정답을 한 번씩 입력해요.',
    '정답을 맞히면 🎉 출제자 +200코인 · 정답자 +300코인! 그리고 다음 출제자로 넘어가요.',
    '아무도 못 맞히면 정답을 공개하고 다음 사람이 출제자! (출제자는 [⏭ 정답 공개]로 건너뛸 수 있어요)',
    '모든 바퀴가 끝나면 정답을 가장 많이 맞힌 사람이 우승! 우승 보너스 +3,000코인 (+ 그동안 모은 코인).',
    '온라인 방에서는 그림 획이 실시간으로 모든 폰에 그대로 보여요. AI 봇이 출제자일 때는 도형 그림과 초성 힌트를 보여 줘요!',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    const rpp = Number(opts.roundsPerPlayer) === 2 ? 2 : 1;
    const totalRounds = n * rpp;
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const drawerIdx = hasStart ? opts.startSeat : 0;
    const botIds = players.filter((p) => p.isBot).map((p) => p.id);
    const st = {
      phase: 'draw', players, ids, names, round: 0, totalRounds, roundsPerPlayer: rpp,
      used: [], word: '', wordLen: 0, chosung: '', lastCorrect: null,
      drawerIdx, drawerId: ids[drawerIdx], starterId: ids[drawerIdx], starterFromWinner: hasStart,
      guessIdx: (drawerIdx + 1) % n, tried: {}, wrongCount: {},
      strokes: [], botIds, botDrawn: false,
      scores: Object.fromEntries(ids.map((id) => [id, 0])),
      coins: Object.fromEntries(ids.map((id) => [id, 0])),
      log: [], result: null,
    };
    pickWord(st);
    st.log.push({ t: `🎨 그림 퀴즈 시작! 전 ${totalRounds}판 — ${st.names[st.drawerId]} 님이 첫 출제자예요!`, k: 'info' });
    st.log.push({ t: `출제자는 제시어를 보고 그리고, 다른 사람들은 채팅창에 정답을 입력해요! 정답 → 출제자 +${DRAW_BONUS.drawer} · 정답자 +${DRAW_BONUS.guesser}코인`, k: 'info' });
    return st;
  },

  actorId(st) { return dqActorId(st); },

  action(st, pid, a) {
    if (!a || st.phase === 'done' || !st.ids.includes(pid)) return { ok: false };

    if (st.phase === 'draw') {
      if (pid !== st.drawerId) return { ok: false, error: '출제자만 그릴 수 있어요.' };
      if (a.type === 'stroke') return addStroke(st, a.stroke);
      if (a.type === 'undo') {
        if (!st.strokes.length) return { ok: false, error: '되돌릴 그림이 없어요.' };
        st.strokes.pop();
        return { ok: true };
      }
      if (a.type === 'clear') { st.strokes = []; return { ok: true }; }
      if (a.type === 'botDraw') {
        if (!st.botDrawn) {
          st.botDrawn = true;
          st.log.push({ t: `🤖 ${st.names[pid]} 님이 그림을 그리기 시작했어요!`, k: 'info' });
        }
        return { ok: true };
      }
      if (a.type === 'done') {
        st.phase = 'guess';
        st.guessIdx = (st.drawerIdx + 1) % st.ids.length;
        st.tried = {};
        st.log.push({ t: `🎨 ${st.names[st.drawerId]} 님 그림 완성! 이제 정답을 맞혀 보세요 (${st.wordLen}글자)`, k: 'info' });
        return { ok: true };
      }
      return { ok: false };
    }

    if (st.phase === 'guess') {
      if (a.type === 'guess') {
        if (pid === st.drawerId) return { ok: false, error: '출제자는 정답을 입력할 수 없어요.' };
        if (st.tried[pid]) return { ok: false, error: '이번 그림에서는 이미 한 번 시도했어요.' };
        const raw = cleanText(a.text, 20);
        if (!raw) return { ok: false, error: '정답을 입력해 주세요.' };
        if (isCorrectDraw(st.word, raw)) {
          st.scores[pid] = (st.scores[pid] || 0) + 1;
          st.coins[st.drawerId] = (st.coins[st.drawerId] || 0) + DRAW_BONUS.drawer;
          st.coins[pid] = (st.coins[pid] || 0) + DRAW_BONUS.guesser;
          st.lastCorrect = { pid, word: st.word };
          st.log.push({ t: `🎉 ${st.names[pid]} 님 정답! '${st.word}' — 출제자 +${DRAW_BONUS.drawer} · 정답자 +${DRAW_BONUS.guesser}코인`, k: 'good' });
          nextRound(st);
          return { ok: true };
        }
        st.tried[pid] = true;
        st.wrongCount[pid] = (st.wrongCount[pid] || 0) + 1;
        st.log.push({ t: `❌ ${st.names[pid]} 님 '${raw}' — 땡!`, k: 'bad' });
        if (!advanceGuesser(st)) revealAndNext(st);
        return { ok: true };
      }
      if (a.type === 'pass') {
        if (pid === st.drawerId) return { ok: false, error: '출제자는 패스할 수 없어요.' };
        if (st.tried[pid]) return { ok: false, error: '이미 패스했어요.' };
        st.tried[pid] = true;
        st.log.push({ t: `⏭️ ${st.names[pid]} 님 패스`, k: 'info' });
        if (!advanceGuesser(st)) revealAndNext(st);
        return { ok: true };
      }
      if (a.type === 'skip') {
        if (pid !== st.drawerId) return { ok: false, error: '출제자만 정답을 공개할 수 있어요.' };
        revealAndNext(st);
        return { ok: true };
      }
      return { ok: false };
    }
    return { ok: false };
  },

  bot(st) {
    if (st.phase === 'done') return null;
    if (st.phase === 'draw') {
      if (!st.botDrawn) return { type: 'botDraw' };
      return { type: 'done' };
    }
    if (st.phase === 'guess') {
      // 추측하는 봇: 가끔 정답을 맞히고 보통은 패스
      if (Math.random() < 0.32) return { type: 'guess', text: st.word };
      return { type: 'pass' };
    }
    return null;
  },

  view(st, viewerId) {
    const done = st.phase === 'done';
    const isDrawer = !!viewerId && viewerId === st.drawerId;
    const drawerIsBot = st.botIds.includes(st.drawerId);
    const meTried = !!viewerId && !!st.tried[viewerId];
    const canDraw = isDrawer && st.phase === 'draw';
    const canGuess = !done && st.phase === 'guess' && !!viewerId && viewerId !== st.drawerId && !meTried;
    return {
      phase: st.phase, players: st.players, me: viewerId || null,
      actorId: dqActorId(st),
      roundNo: Math.min(st.round + 1, st.totalRounds), totalRounds: st.totalRounds,
      drawerId: st.drawerId, drawerName: st.names[st.drawerId], drawerIsBot,
      isDrawer: !!viewerId && viewerId === st.drawerId,
      canDraw, canGuess,
      word: isDrawer ? st.word : null,        // 출제자 화면에만 제시어!
      wordLen: st.wordLen,
      chosungHint: drawerIsBot ? st.chosung : null, // AI 봇 출제자 폴백용 초성 힌트
      strokes: st.strokes,
      tried: { ...st.tried }, guessIdx: st.guessIdx,
      scores: { ...st.scores }, coins: { ...st.coins },
      lastCorrect: st.lastCorrect,
      starterId: st.starterId, starterFromWinner: st.starterFromWinner,
      log: st.log.slice(-24), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const done = view.phase === 'done';
    const nameOf = (id) => (view.players.find((p) => p.id === id) || {}).name || '';
    const emojiOf = (id) => (view.players.find((p) => p.id === id) || {}).emoji || '🙂';
    const chips = view.players.slice(0, 20).map((p) => {
      const on = !done && p.id === view.actorId;
      const tried = !!view.tried[p.id];
      const isDr = p.id === view.drawerId && (view.phase === 'draw' || view.phase === 'guess');
      return `<div class="pchip ${on ? 'on' : ''} ${tried ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}${isDr ? ' 🖌️' : ''}</span>
        <span class="ppts">${view.scores[p.id] || 0}점</span>
      </div>`;
    }).join('');

    const head = `<div class="dq-head">
        <span class="dq-round">그림 ${view.roundNo} / ${view.totalRounds}</span>
        <span class="dq-drawer">🖌️ 출제자 ${esc(emojiOf(view.drawerId))} <b>${esc(view.drawerName)}</b></span>
      </div>`;

    let hintBar = '';
    let controls = '';
    if (view.phase === 'draw') {
      if (view.drawerIsBot) {
        hintBar = `<div class="dq-hint dq-bot-hint">🤖 AI 출제자 ${esc(view.drawerName)} 님이 그림을 그리고 있어요 — 초성 힌트: <b class="dq-cho">${esc(view.chosungHint || '')}</b> <small>(${view.wordLen}글자)</small></div>`;
        controls = `<div class="turn-line">⏳ AI 출제자가 그림을 완성할 때까지 잠깐 기다려 주세요…</div>`;
      } else if (view.canDraw) {
        hintBar = `<div class="dq-wordcard">🔑 <small>제시어 (나만 봐요)</small> <b class="dq-word">${esc(view.word || '')}</b> <small>${view.wordLen}글자</small></div>`;
        controls = `
          <div class="dq-tools" id="dq-tools">
            <div class="dq-colors">
              ${DRAW_COLORS.map((c) => `<button type="button" class="dq-color ${!dqTool.erase && dqTool.c === c.v ? 'sel' : ''}" data-dq-color="${c.v}" style="--dc:${c.css}" aria-label="${c.name} 색">●</button>`).join('')}
            </div>
            <div class="dq-misc">
              <button type="button" class="dq-tool ${dqTool.w === 0 ? 'sel' : ''}" data-dq-width="0">얇게</button>
              <button type="button" class="dq-tool ${dqTool.w === 1 ? 'sel' : ''}" data-dq-width="1">굵게</button>
              <button type="button" class="dq-tool ${dqTool.erase ? 'sel' : ''}" data-dq-eraser="1">🧽 지우개</button>
              <button type="button" class="dq-tool" data-act='${esc(JSON.stringify({ type: 'undo' }))}'>↩ 되돌리기</button>
              <button type="button" class="dq-tool danger" data-act='${esc(JSON.stringify({ type: 'clear' }))}'>🗑 전체 지우기</button>
            </div>
          </div>
          <div class="btn-row dq-done-row"><button type="button" class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'done' }))}'>그리기 완료 → 맞히러 가기 ➡️</button></div>`;
      } else {
        controls = `<div class="turn-line">⏳ <b>${esc(view.drawerName)}</b> 님이 그림을 그리는 중…</div>`;
      }
    } else if (view.phase === 'guess') {
      const blanks = '○'.repeat(Math.min(10, view.wordLen));
      hintBar = `<div class="dq-hint">정답은 <b>${blanks}</b> (${view.wordLen}글자)${view.chosungHint ? ` · 초성 힌트 <b class="dq-cho">${esc(view.chosungHint)}</b>` : ''}</div>`;
      if (view.canGuess) {
        controls = `<div class="dq-guess-bar">
            <div class="action-note">💬 아래 <b>채팅 입력창</b>에 정답을 입력하세요! (한 번만 시도할 수 있어요)</div>
            <div class="btn-row"><button type="button" class="btn btn-ghost sm" data-act='${esc(JSON.stringify({ type: 'pass', anyAct: true }))}'>⏭️ 모르겠어요 (패스)</button></div>
          </div>`;
      } else if (view.isDrawer) {
        controls = `<div class="dq-guess-bar">
            <div class="dq-wordcard">🔑 <small>내가 낸 제시어</small> <b class="dq-word">${esc(view.word || '')}</b></div>
            <div class="action-note">다른 사람들이 채팅창에 정답을 입력하는 중…</div>
            <div class="btn-row"><button type="button" class="btn btn-ghost sm" data-act='${esc(JSON.stringify({ type: 'skip', anyAct: true }))}'>⏭️ 정답 공개하고 넘어가기</button></div>
          </div>`;
      } else {
        controls = `<div class="turn-line">⏳ <b>${esc(nameOf(view.actorId))}</b> 님이 정답을 생각 중…</div>`;
      }
    } else if (done) {
      controls = '<div class="turn-line">🎉 게임 끝! 결과를 확인하세요.</div>';
    }

    const readOnlyNote = view.canDraw ? 'dq-canvas draw' : 'dq-canvas';
    root.innerHTML = `
      <div class="game-board dq-board">
        <div class="pchips">${chips}</div>
        ${head}
        ${hintBar}
        <div class="dq-canvas-wrap">
          <canvas id="dq-canvas" class="${readOnlyNote}" width="${DRAW_W}" height="${DRAW_H}" aria-label="그림판"></canvas>
        </div>
        ${controls}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));

    // ---- 캔버스 그리기 (획은 상태 → 뷰로 전달된 것만 그린다) ----
    const canvas = root.querySelector('#dq-canvas');
    const g = canvas.getContext('2d');
    paintCanvas(g, view);

    // ---- 출제자 도구 UI (이 기기 전용) ----
    const tools = root.querySelector('#dq-tools');
    if (tools) {
      const refresh = () => {
        tools.querySelectorAll('[data-dq-color]').forEach((b) => b.classList.toggle('sel', !dqTool.erase && Number(b.dataset.dqColor) === dqTool.c));
        tools.querySelectorAll('[data-dq-width]').forEach((b) => b.classList.toggle('sel', Number(b.dataset.dqWidth) === dqTool.w));
        const eb = tools.querySelector('[data-dq-eraser]');
        if (eb) eb.classList.toggle('sel', dqTool.erase);
      };
      tools.addEventListener('click', (e) => {
        const col = e.target.closest('[data-dq-color]');
        if (col) { dqTool.c = Number(col.dataset.dqColor); dqTool.erase = false; refresh(); return; }
        const wb = e.target.closest('[data-dq-width]');
        if (wb) { dqTool.w = Number(wb.dataset.dqWidth); refresh(); return; }
        const eb = e.target.closest('[data-dq-eraser]');
        if (eb) { dqTool.erase = !dqTool.erase; refresh(); }
      });
    }

    // ---- 출제자 포인터 그리기: 손을 떼면 획 하나를 게임 액션(stroke)으로 보낸다 ----
    if (view.canDraw) {
      let cur = null;
      let lastColor = null;
      const pos = (ev) => {
        const r = canvas.getBoundingClientRect();
        const x = Math.round(((ev.clientX - r.left) / Math.max(1, r.width)) * DRAW_W);
        const y = Math.round(((ev.clientY - r.top) / Math.max(1, r.height)) * DRAW_H);
        return [Math.max(0, Math.min(DRAW_W, x)), Math.max(0, Math.min(DRAW_H, y))];
      };
      const strokeStyleOf = (s) => (s.e ? DRAW_PAPER : (DRAW_COLORS[s.c] || DRAW_COLORS[0]).css);
      const widthOf = (s) => (s.e ? DRAW_ERASER_W : (DRAW_WIDTHS[s.w] || DRAW_WIDTHS[0]));
      canvas.addEventListener('pointerdown', (ev) => {
        if (!view.canDraw) return;
        ev.preventDefault();
        try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        cur = { c: dqTool.c, w: dqTool.w, e: dqTool.erase, p: [pos(ev)] };
        lastColor = strokeStyleOf(cur);
        // 점 찍기 미리보기
        g.save();
        g.fillStyle = lastColor;
        g.beginPath();
        g.arc(cur.p[0][0], cur.p[0][1], widthOf(cur) / 2, 0, Math.PI * 2);
        g.fill();
        g.restore();
      });
      canvas.addEventListener('pointermove', (ev) => {
        if (!cur) return;
        ev.preventDefault();
        const pt = pos(ev);
        const prev = cur.p[cur.p.length - 1];
        if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 3) return;
        if (cur.p.length >= DRAW_LIMITS.strokePts) return;
        cur.p.push(pt);
        g.save();
        g.lineCap = 'round'; g.lineJoin = 'round';
        g.strokeStyle = lastColor; g.lineWidth = widthOf(cur);
        g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(pt[0], pt[1]); g.stroke();
        g.restore();
      });
      const finishStroke = (ev) => {
        if (!cur) return;
        if (ev && ev.preventDefault) ev.preventDefault();
        const s = cur; cur = null;
        if (!s.p.length) return;
        ctx.send({ type: 'stroke', stroke: { c: s.c, w: s.w, e: s.e, p: s.p } });
      };
      canvas.addEventListener('pointerup', finishStroke);
      canvas.addEventListener('pointercancel', finishStroke);
      canvas.addEventListener('pointerleave', (ev) => { if (cur && ev.buttons === 0) finishStroke(ev); });
    }
  },
};

// ---------- 캔버스 그리기 도우미 ----------
function drawStrokeOn(g, s) {
  if (!s || !Array.isArray(s.p) || !s.p.length) return;
  const color = s.e ? DRAW_PAPER : (DRAW_COLORS[s.c] || DRAW_COLORS[0]).css;
  const width = s.e ? DRAW_ERASER_W : (DRAW_WIDTHS[s.w] || DRAW_WIDTHS[0]);
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = width;
  if (s.p.length === 1) {
    g.beginPath(); g.arc(s.p[0][0], s.p[0][1], width / 2, 0, Math.PI * 2); g.fill();
  } else {
    g.beginPath();
    g.moveTo(s.p[0][0], s.p[0][1]);
    for (let i = 1; i < s.p.length; i++) g.lineTo(s.p[i][0], s.p[i][1]);
    g.stroke();
  }
  g.restore();
}

function paintCanvas(g, view) {
  g.fillStyle = DRAW_PAPER;
  g.fillRect(0, 0, DRAW_W, DRAW_H);
  if (view.drawerIsBot) drawBotDoodle(g, view);
  for (const s of view.strokes || []) drawStrokeOn(g, s);
}

// AI 봇 출제자 폴백: 초성에서 뽑은 시드로 귀여운 도형 그림(해·구름·집·나무·무지개…)을 그려 준다
function drawBotDoodle(g, view) {
  const seedStr = String(view.chosungHint || view.drawerId || '') + (view.roundNo || 1);
  let seed = 0;
  for (const ch of seedStr) seed = (seed * 31 + ch.codePointAt(0)) % 9973;
  const pick = (k, mod) => ((seed >> k) & 255) % mod;
  g.save();
  // 하늘 살짝
  g.fillStyle = '#EAF6FF';
  g.fillRect(0, 0, DRAW_W, 460);
  // 해 (노랑)
  g.fillStyle = '#FFD54A';
  g.beginPath(); g.arc(840, 130, 62, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#FFD54A'; g.lineWidth = 9; g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8;
    g.beginPath(); g.moveTo(840 + Math.cos(a) * 80, 130 + Math.sin(a) * 80); g.lineTo(840 + Math.cos(a) * 110, 130 + Math.sin(a) * 110); g.stroke();
  }
  // 구름 (파랑 테두리 흰 구름)
  const cx = 150 + pick(1, 120);
  g.fillStyle = '#FFFFFF'; g.strokeStyle = '#9CC8E8'; g.lineWidth = 6;
  const cloud = (x, y, r) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.arc(x + r * 0.9, y - r * 0.25, r * 0.8, 0, Math.PI * 2);
    g.arc(x + r * 1.7, y, r * 0.9, 0, Math.PI * 2);
    g.fill();
  };
  cloud(cx, 150, 44);
  // 잔디(초록)
  g.fillStyle = '#9ED9A4';
  g.fillRect(0, 560, DRAW_W, 190);
  g.fillStyle = '#7BC98A';
  g.beginPath(); g.moveTo(0, 590); g.quadraticCurveTo(250, 545, 500, 590); g.quadraticCurveTo(750, 630, 1000, 580); g.lineTo(1000, 750); g.lineTo(0, 750); g.closePath(); g.fill();
  // 무지개 or 집 or 나무 or 성 중 2가지
  const variants = ['rainbow', 'house', 'tree', 'castle', 'flower', 'boat'];
  if (pick(2, 3) === 0) variants.push('rainbow');
  const a = variants[pick(3, variants.length)];
  const b = variants[(pick(4, variants.length) + 1 + variants.indexOf(a)) % variants.length];
  const draw = (kind, tx) => {
    if (kind === 'rainbow') {
      const cols = ['#E5484D', '#F0B429', '#22A06B', '#3B82F6', '#8B5CF6'];
      cols.forEach((cl, i) => { g.strokeStyle = cl; g.lineWidth = 16; g.beginPath(); g.arc(tx + 220, 560, 190 - i * 18, Math.PI, 0); g.stroke(); });
    } else if (kind === 'house') {
      g.fillStyle = '#FFF3D6'; g.fillRect(tx, 400, 180, 160);
      g.fillStyle = '#E5484D'; g.beginPath(); g.moveTo(tx - 20, 405); g.lineTo(tx + 90, 310); g.lineTo(tx + 200, 405); g.closePath(); g.fill();
      g.fillStyle = '#8B5E3C'; g.fillRect(tx + 70, 470, 44, 90);
      g.fillStyle = '#7FC8F8'; g.fillRect(tx + 20, 430, 36, 36);
      g.strokeStyle = '#3A322B'; g.lineWidth = 5; g.strokeRect(tx, 400, 180, 160); g.strokeRect(tx + 20, 430, 36, 36);
    } else if (kind === 'tree') {
      g.fillStyle = '#8B5E3C'; g.fillRect(tx + 80, 470, 32, 110);
      g.fillStyle = '#4CAF6D'; g.beginPath(); g.arc(tx + 96, 410, 70, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6BCB82'; g.beginPath(); g.arc(tx + 60, 430, 46, 0, Math.PI * 2); g.arc(tx + 136, 434, 44, 0, Math.PI * 2); g.fill();
    } else if (kind === 'castle') {
      g.fillStyle = '#C9B8F0'; g.fillRect(tx + 10, 390, 180, 170);
      g.fillRect(tx, 360, 40, 200); g.fillRect(tx + 160, 360, 40, 200);
      g.fillStyle = '#E5484D'; g.beginPath(); g.moveTo(tx - 6, 362); g.lineTo(tx + 20, 310); g.lineTo(tx + 46, 362); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(tx + 154, 362); g.lineTo(tx + 180, 310); g.lineTo(tx + 206, 362); g.closePath(); g.fill();
      g.fillStyle = '#8B5E3C'; g.beginPath(); g.arc(tx + 100, 560, 34, Math.PI, 0); g.fill();
    } else if (kind === 'flower') {
      g.strokeStyle = '#22A06B'; g.lineWidth = 10; g.beginPath(); g.moveTo(tx + 90, 560); g.lineTo(tx + 90, 450); g.stroke();
      g.fillStyle = '#FF8FB3';
      for (let i = 0; i < 6; i++) { const an = (Math.PI * 2 * i) / 6; g.beginPath(); g.arc(tx + 90 + Math.cos(an) * 34, 430 + Math.sin(an) * 34, 24, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#FFD54A'; g.beginPath(); g.arc(tx + 90, 430, 22, 0, Math.PI * 2); g.fill();
    } else if (kind === 'boat') {
      g.fillStyle = '#7FC8F8'; g.fillRect(tx, 520, 200, 40);
      g.fillStyle = '#E5484D'; g.beginPath(); g.moveTo(tx + 10, 510); g.lineTo(tx + 190, 510); g.lineTo(tx + 160, 560); g.lineTo(tx + 40, 560); g.closePath(); g.fill();
      g.strokeStyle = '#8B5E3C'; g.lineWidth = 7; g.beginPath(); g.moveTo(tx + 100, 510); g.lineTo(tx + 100, 380); g.stroke();
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(tx + 106, 390); g.lineTo(tx + 170, 490); g.lineTo(tx + 106, 490); g.closePath(); g.fill();
    }
  };
  const tx1 = 120 + pick(5, 200);
  draw(a, tx1);
  draw(b, 560 + pick(6, 140));
  // 반짝 별
  g.fillStyle = '#FFD54A';
  for (let i = 0; i < 3; i++) {
    const sx = 520 + pick(7 + i, 380), sy = 70 + pick(10 + i, 140);
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 ? 8 : 18; const an = (Math.PI * k) / 5 - Math.PI / 2;
      g.lineTo(sx + Math.cos(an) * rr, sy + Math.sin(an) * rr);
    }
    g.closePath(); g.fill();
  }
  g.restore();
}
