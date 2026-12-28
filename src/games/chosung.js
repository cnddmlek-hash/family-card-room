// 🔤 초성 퀴즈 (fcr-v9) — 1~20인, 봇 포함
//  · 주제 6종(동물·음식·사물·장소·자연·스포츠) × 22단어 = 132단어 사전 내장 + 자동 초성 추출(ㄱㄴㄷ…)
//  · 차례대로 정답 입력(먼저 맞힌 사람 +1점 · +500코인) → 다음 문제 / 틀리거나 패스하면 다음 사람에게
//  · 힌트 버튼(첫 글자 공개) · 패스 버튼 · 라운드 5판/10판 설정 · AI 봇은 가끔 정답을 맞힌다
//  · 보안: 현재 문제의 정답 단어는 맞히거나 공개되기 전까지 view에 절대 넣지 않는다.
import { bindActs, esc, logHtml } from '../core.js';

export const CHOSUNG_LIST = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export const CHOSUNG_WORDS = {
  동물: ['사자', '호랑이', '고양이', '강아지', '코끼리', '기린', '토끼', '펭귄', '돌고래', '거북이', '앵무새', '다람쥐', '여우', '늑대', '판다', '낙타', '얼룩말', '캥거루', '하마', '악어', '부엉이', '두꺼비'],
  음식: ['사과', '바나나', '수박', '딸기', '포도', '복숭아', '김치', '비빔밥', '불고기', '떡볶이', '라면', '김밥', '치킨', '피자', '햄버거', '만두', '떡국', '냉면', '삼계탕', '팝콘', '옥수수', '아이스크림'],
  사물: ['우산', '지갑', '열쇠', '안경', '시계', '거울', '칫솔', '수건', '베개', '이불', '책상', '의자', '냉장고', '텔레비전', '컴퓨터', '휴대폰', '가위', '연필', '지우개', '풍선', '인형', '자전거'],
  장소: ['학교', '병원', '도서관', '공원', '놀이공원', '동물원', '박물관', '영화관', '백화점', '시장', '공항', '기차역', '지하철역', '미용실', '식당', '카페', '해수욕장', '캠핑장', '우체국', '소방서', '경찰서', '마트'],
  자연: ['바다', '계곡', '구름', '무지개', '번개', '눈사람', '단풍잎', '해바라기', '소나무', '은하수', '일출', '일몰', '폭포', '사막', '빙하', '화산', '별자리', '달빛', '태양', '무궁화', '벚꽃', '파도'],
  스포츠: ['축구', '야구', '농구', '배구', '수영', '달리기', '태권도', '유도', '스키', '골프', '테니스', '배드민턴', '탁구', '볼링', '양궁', '펜싱', '복싱', '씨름', '줄넘기', '서핑', '등산', '핸드볼'],
};
export const CHOSUNG_TOPICS = Object.keys(CHOSUNG_WORDS);

export const CHO_BONUS_PER_HIT = 500;   // 정답 1개당 코인 보너스
const BONUS = 3000;                     // 최종 우승 보너스

// 한글 단어 → 초성 문자열 (예: '사과' → 'ㅅㄱ', '아이스크림' → 'ㅇㅇㅅㅋㄹ')
// 한글이 아닌 글자는 그대로 둔다.
export function chosungOf(word) {
  let out = '';
  for (const ch of String(word ?? '')) {
    const code = ch.codePointAt(0);
    if (code >= 0xAC00 && code <= 0xD7A3) out += CHOSUNG_LIST[Math.floor((code - 0xAC00) / 588)];
    else out += ch;
  }
  return out;
}

export function normChosungAnswer(raw) {
  return String(raw ?? '').replace(/\s+/g, '').replace(/[.,!?~·'"()\[\]{}]/g, '').toLowerCase();
}

export function isCorrectChosung(word, guess) {
  const a = normChosungAnswer(word), b = normChosungAnswer(guess);
  return !!a && a === b;
}

export function chosungWordCount() {
  return CHOSUNG_TOPICS.reduce((a, t) => a + CHOSUNG_WORDS[t].length, 0);
}

function cleanText(raw, max = 20) {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function pickQuestion(st) {
  const topics = st.topicOpt === 'random' ? CHOSUNG_TOPICS : [st.topicOpt];
  let pool = [];
  for (const t of topics) for (const w of CHOSUNG_WORDS[t]) if (!st.used.includes(w)) pool.push({ topic: t, w });
  if (!pool.length) { st.used = []; return pickQuestion(st); }
  const pick = pool[Math.floor(Math.random() * pool.length)];
  st.topic = pick.topic;
  st.word = pick.w;
  st.chosung = chosungOf(pick.w);
  st.used.push(pick.w);
  st.hintUsed = false;
  st.tried = {};
  return pick;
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
    emoji: '🔤',
    title: winners.length === 0 ? '아무도 못 맞혔어요!' : winners.length > 1 ? '공동 우승!' : '우승!',
    winners, ranking, deltas, bonus: BONUS,
    lines: ranking.map((id, i) => `${i + 1}위 · ${st.names[id]} — ${st.scores[id] || 0}점 · +${(st.coins[id] || 0).toLocaleString()}코인${winners.includes(id) && max > 0 ? ' 🏆' : ''}`),
  };
  st.log.push({ t: `🏆 ${winners.length ? winners.map((id) => st.names[id]).join(', ') + ` 우승! 🎁 우승 보너스 +${BONUS.toLocaleString()}코인` : '승자 없음'}`, k: 'bonus' });
}

function nextQuestion(st, fromIdx) {
  st.round += 1;
  if (st.round >= st.totalRounds) { finish(st); return; }
  pickQuestion(st);
  st.actorIdx = (fromIdx + 1) % st.ids.length;
  st.log.push({ t: `🔤 ${st.round + 1}/${st.totalRounds}번째 문제 — 초성 '${st.chosung}' (${st.topic})`, k: 'info' });
}

function advanceOrReveal(st) {
  const n = st.ids.length;
  for (let k = 1; k <= n; k++) {
    const j = (st.actorIdx + k) % n;
    if (!st.tried[st.ids[j]]) { st.actorIdx = j; return; }
  }
  st.log.push({ t: `😅 아쉽게 못 맞혔어요! 정답은 '${st.word}'였어요.`, k: 'bad' });
  nextQuestion(st, st.actorIdx);
}

function hintDisplay(st) {
  if (!st.hintUsed) return st.chosung;
  const chars = [...st.word];
  return chars[0] + st.chosung.slice(1);
}

export default {
  id: 'chosung',
  name: '초성 퀴즈',
  emoji: '🔤',
  tagline: '초성을 보고 단어를 맞혀요!',
  desc: '화면에 나온 초성(ㄱㄴㄷ…)을 보고 정답 단어를 입력해요. 맞히면 +1점과 코인 보너스! 틀리거나 패스하면 다음 사람 차례로 넘어가요. 막히면 첫 글자 힌트를 열어 보세요.',
  minPlayers: 1, maxPlayers: 20, solo: true, betting: false, badge: 'NEW', cat: '파티·퀴즈',
  options: [
    {
      key: 'rounds', label: '라운드', def: '5',
      choices: [{ v: '5', label: '5판' }, { v: '10', label: '10판' }],
    },
    {
      key: 'topic', label: '주제', def: 'random',
      choices: [
        { v: 'random', label: '🎲 랜덤' },
        ...CHOSUNG_TOPICS.map((t) => ({ v: t, label: t })),
      ],
    },
  ],
  rules: [
    '화면에 초성(예: ㅅㄱ)이 나와요. 그 초성에 맞는 한국어 단어를 입력하면 정답!',
    '차례대로 한 번씩 도전해요. 맞히면 +1점 & +500코인 보너스, 바로 다음 문제로 넘어가요!',
    '틀리거나 패스하면 그 문제에서는 다시 답할 수 없고, 다음 사람에게 차례가 넘어가요. 모두 틀리면 정답을 공개하고 다음 문제로!',
    '💡 힌트 버튼: 그 문제의 첫 글자를 공개해요 (문제당 1번).',
    '정해진 라운드(5판/10판)가 끝나면 가장 많은 점수를 모은 사람이 우승! 우승 보너스 +3,000코인 (+ 정답마다 모은 코인).',
    'AI 봇은 가끔 정답을 맞히고 가끔 패스해요. 혼자서도 봇과 재미있게 놀 수 있어요! 문제 사전은 6개 주제 132단어예요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    const roundsNum = Number(opts.rounds);
    const totalRounds = roundsNum === 5 || roundsNum === 10 ? roundsNum : 5;
    const topicOpt = opts.topic && CHOSUNG_WORDS[opts.topic] ? opts.topic : 'random';
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    const st = {
      phase: 'play', players, ids, names, round: 0, totalRounds, topicOpt,
      used: [], word: '', topic: '', chosung: '', hintUsed: false, tried: {},
      scores: Object.fromEntries(ids.map((id) => [id, 0])),
      coins: Object.fromEntries(ids.map((id) => [id, 0])),
      actorIdx: startIdx, starterId: ids[startIdx], starterFromWinner: hasStart,
      log: [], result: null,
    };
    pickQuestion(st);
    st.log.push({ t: `🔤 초성 퀴즈 시작! 전 ${totalRounds}문제 — 초성 '${st.chosung}' (${st.topic})`, k: 'info' });
    st.log.push({ t: `선: ${st0(players, ids[startIdx])}${hasStart ? ' (전 판 승자)' : ''}부터 시작! 정답 +1점 · +${CHO_BONUS_PER_HIT}코인`, k: 'info' });
    return st;
  },

  actorId(st) { return st.phase === 'play' ? st.ids[st.actorIdx] : null; },

  action(st, pid, a) {
    if (st.phase !== 'play' || !a) return { ok: false };
    if (!st.ids.includes(pid)) return { ok: false };
    if (st.ids[st.actorIdx] !== pid) return { ok: false, error: '지금 차례가 아니에요.' };
    if (a.type === 'hint') {
      if (st.hintUsed) return { ok: false, error: '이미 이번 문제의 힌트를 썼어요.' };
      st.hintUsed = true;
      st.log.push({ t: `💡 ${st.names[pid]} 님이 첫 글자 힌트를 열었어요!`, k: 'info' });
      return { ok: true };
    }
    if (a.type === 'answer') {
      const raw = cleanText(a.text, 20);
      if (!raw) return { ok: false, error: '정답을 입력해 주세요.' };
      if (isCorrectChosung(st.word, raw)) {
        st.scores[pid] = (st.scores[pid] || 0) + 1;
        st.coins[pid] = (st.coins[pid] || 0) + CHO_BONUS_PER_HIT;
        st.log.push({ t: `⭕ ${st.names[pid]} 님 정답! '${st.word}' (+1점 · +${CHO_BONUS_PER_HIT}코인)`, k: 'good' });
        nextQuestion(st, st.actorIdx);
        return { ok: true };
      }
      st.log.push({ t: `❌ ${st.names[pid]} 님 '${raw}' — 땡!`, k: 'bad' });
      st.tried[pid] = true;
      advanceOrReveal(st);
      return { ok: true };
    }
    if (a.type === 'pass') {
      st.log.push({ t: `⏭️ ${st.names[pid]} 님 패스`, k: 'info' });
      st.tried[pid] = true;
      advanceOrReveal(st);
      return { ok: true };
    }
    return { ok: false };
  },

  bot(st) {
    if (st.phase !== 'play') return null;
    // 가끔 힌트를 열고, 힌트가 열려 있으면 더 자주 맞힌다
    if (!st.hintUsed && Math.random() < 0.22) return { type: 'hint' };
    const p = st.hintUsed ? 0.55 : 0.35;
    if (Math.random() < p) return { type: 'answer', text: st.word };
    return { type: 'pass' };
  },

  view(st, viewerId) {
    const actorId = st.phase === 'play' ? st.ids[st.actorIdx] : null;
    return {
      phase: st.phase, players: st.players, me: viewerId || null, actorId,
      qNo: Math.min(st.round + 1, st.totalRounds), totalRounds: st.totalRounds,
      topic: st.topic, chosung: st.chosung, wordLen: [...st.word].length,
      display: hintDisplay(st), hintUsed: st.hintUsed,
      tried: { ...st.tried }, scores: { ...st.scores }, coins: { ...st.coins },
      canAct: !!(viewerId && viewerId === actorId && st.phase === 'play'),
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
      return `<div class="pchip ${on ? 'on' : ''} ${tried ? 'out' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}</span>
        <span class="ppts">${view.scores[p.id] || 0}점${tried ? ' · ✗' : ''}</span>
      </div>`;
    }).join('');
    const letters = [...view.display].map((ch, i) => {
      const isCho = CHOSUNG_LIST.includes(ch);
      const isHinted = view.hintUsed && i === 0;
      return `<span class="cho-letter ${isCho ? 'is-cho' : 'is-open'} ${isHinted ? 'hinted' : ''}">${esc(ch)}</span>`;
    }).join('<span class="cho-gap">·</span>');
    const blanks = view.wordLen <= 0 ? '' : `<span class="cho-len">${'○'.repeat(Math.min(10, view.wordLen))} (${view.wordLen}글자)</span>`;

    let bar = '';
    if (done) {
      bar = '<div class="turn-line">🎉 게임 끝! 결과를 확인하세요.</div>';
    } else if (view.canAct) {
      bar = `<form class="cho-form" id="cho-answer-form" autocomplete="off">
          <input id="cho-answer-input" class="cho-input" type="text" maxlength="20" placeholder="정답을 입력하세요!" aria-label="초성 퀴즈 정답 입력">
          <button type="submit" class="btn btn-primary sm" id="cho-answer-send">정답 제출</button>
        </form>
        <div class="btn-row cho-btns">
          <button type="button" class="btn btn-sage sm" ${view.hintUsed ? 'disabled' : ''} data-act='${esc(JSON.stringify({ type: 'hint' }))}'>💡 힌트${view.hintUsed ? ' (사용함)' : ' · 첫 글자 공개'}</button>
          <button type="button" class="btn btn-ghost sm" data-act='${esc(JSON.stringify({ type: 'pass' }))}'>⏭️ 패스</button>
        </div>`;
    } else {
      bar = `<div class="turn-line">⏳ <b>${esc(nameOf(view.actorId))}</b> 님이 정답을 생각 중…</div>`;
    }

    root.innerHTML = `
      <div class="game-board cho-board">
        <div class="pchips">${chips}</div>
        <div class="cho-head">
          <span class="cho-qno">문제 ${view.qNo} / ${view.totalRounds}</span>
          <span class="cho-topic">주제 · ${esc(view.topic)}</span>
        </div>
        <div class="cho-stage">
          <div class="cho-chosung">${letters}</div>
          ${blanks}
          ${view.hintUsed ? '<div class="cho-hint-note">💡 첫 글자 힌트가 열렸어요!</div>' : ''}
        </div>
        <div class="cho-turn">${me && view.actorId === me && !done ? '👉 내 차례! 정답을 입력해 보세요.' : ''}</div>
        ${bar}
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));

    const form = root.querySelector('#cho-answer-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = root.querySelector('#cho-answer-input');
        const v = (inp && inp.value || '').trim();
        if (!v) { if (inp) inp.focus(); return; }
        ctx.send({ type: 'answer', text: v });
      });
    }
  },
};

function st0(players, id) {
  const p = (players || []).find((x) => x.id === id);
  return p ? p.name : '';
}
