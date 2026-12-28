// 🕵️ 라이어 게임 (fcr-v9) — 3~20인, 봇 포함
//  · 주제 6종(음식·동물·직업·장소·사물·스포츠) × 24단어 = 144단어 사전 내장
//  · 단계: 역할 확인(한 사람씩) → 힌트 2~3바퀴 → 라이어 투표 → 지목되면 라이어 역전 기회(제시어 맞히기) → 결과/코인 정산
//  · 보안: 라이어에게는 제시어(myWord)를 절대 주지 않고, 시민에게는 라이어가 누구인지(liarId)를 지목되기 전까지 절대 노출하지 않는다.
import { bindActs, esc, logHtml } from '../core.js';

export const LIAR_WORDS = {
  음식: ['김치', '비빔밥', '불고기', '떡볶이', '라면', '삼겹살', '김밥', '치킨', '피자', '햄버거', '사과', '바나나', '수박', '딸기', '초콜릿', '아이스크림', '떡국', '냉면', '갈비탕', '삼계탕', '만두', '식혜', '팝콘', '옥수수'],
  동물: ['강아지', '고양이', '사자', '호랑이', '코끼리', '기린', '토끼', '다람쥐', '펭귄', '돌고래', '고래', '상어', '거북이', '앵무새', '부엉이', '여우', '늑대', '곰', '판다', '캥거루', '원숭이', '얼룩말', '하마', '악어'],
  직업: ['의사', '간호사', '선생님', '경찰관', '소방관', '요리사', '가수', '배우', '화가', '작가', '기자', '운동선수', '우주인', '비행사', '기관사', '농부', '어부', '목수', '미용사', '약사', '변호사', '건축가', '사진작가', '과학자'],
  장소: ['학교', '병원', '도서관', '공원', '놀이공원', '동물원', '바다', '산', '박물관', '영화관', '백화점', '시장', '공항', '기차역', '지하철역', '미용실', '식당', '카페', '해수욕장', '캠핑장', '방', '부엌', '마당', '우체국'],
  사물: ['우산', '지갑', '열쇠', '안경', '시계', '거울', '칫솔', '수건', '베개', '이불', '책상', '의자', '냉장고', '텔레비전', '컴퓨터', '휴대폰', '가위', '연필', '지우개', '풍선', '인형', '자전거', '운동화', '모자'],
  스포츠: ['축구', '야구', '농구', '배구', '수영', '달리기', '태권도', '유도', '스케이트', '스키', '골프', '테니스', '배드민턴', '탁구', '볼링', '양궁', '펜싱', '복싱', '씨름', '줄넘기', '서핑', '등산', '사이클', '핸드볼'],
};
export const LIAR_TOPICS = Object.keys(LIAR_WORDS);

// 주제별 무난한 한 줄 힌트 풀 (봇·안전한 힌트용 — 제시어를 직접 말하지 않는다)
export const LIAR_HINTS = {
  음식: ['배고플 때 생각나요', '냠냠 먹는 거예요', '맛있는 거!', '입으로 먹어요', '배달도 돼요', '요리하면 나와요', '냉장고에 있어요', '식탁에 올라와요', '한입 베어 물면 돼요', '간식으로도 먹어요', '장 보러 가면 사요', '먹으면 기분이 좋아져요'],
  동물: ['살아서 움직여요', '귀엽기도 해요', '동물원에서 볼 수 있어요', '먹이를 먹어요', '집에서 키우기도 해요', '털이 있어요', '울음소리가 있어요', '책에서 많이 봤어요', '크기가 제각각이에요', '사람을 좋아하기도 해요', 'TV에 자주 나와요', '다리가 있어요'],
  직업: ['일을 해요', '돈을 벌어요', '옷차림이 따로 있어요', '사람을 도와요', '어릴 때 꿈으로 많이 말해요', '하루 종일 바빠요', '출근을 해요', '이름 뒤에 붙여 불러요', '자격증이 필요하기도 해요', 'TV에 나오기도 해요', '사람들을 만나요', '도구를 써요'],
  장소: ['가고 싶은 곳이에요', '지도에 나와요', '주말에 자주 가요', '사람이 많아요', '문이 있어요', '표를 사야 할 때도 있어요', '친구랑 같이 가요', '오래 머물 수 있어요', '멀리 있기도 해요', '거기서 무언가를 해요', '사진을 찍어요', '집에서 나가야 해요'],
  사물: ['집 안에 있어요', '만질 수 있어요', '쓰는 물건이에요', '값을 주고 사요', '손으로 잡아요', '매일 쓰기도 해요', '색깔이 여러 가지예요', '선물로도 줘요', '제자리에 있어요', '크기가 다양해요', '깨질 수도 있어요', '아이들도 알아요'],
  스포츠: ['몸을 움직여요', '공을 쓰기도 해요', '땀이 나요', '경기예요', '관중이 있어요', '규칙이 있어요', '팀이 있을 때도 있어요', '점수가 있어요', '운동장에서 해요', '체력이 필요해요', 'TV로 중계해요', '연습을 많이 해요'],
};

export const LIAR_BONUS = { liar: 4000, citizen: 1500 };

export function liarWordCount() {
  return LIAR_TOPICS.reduce((a, t) => a + LIAR_WORDS[t].length, 0);
}

// 정답 비교용 정규화 (공백·문장부호 제거)
export function normLiarText(raw) {
  return String(raw ?? '').replace(/\s+/g, '').replace(/[.,!?~·'"()\[\]{}]/g, '').toLowerCase();
}

// 투표 집계 — { counts: {pid:n}, max, top: [pid], caught(라이어 지목 여부) }
export function liarTally(votes, ids, liarId) {
  const counts = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const id of ids) if (votes[id] && counts[votes[id]] != null) counts[votes[id]] += 1;
  const max = Math.max(0, ...ids.map((id) => counts[id]));
  const top = ids.filter((id) => counts[id] === max && max > 0);
  const caught = top.length === 1 && top[0] === liarId;
  return { counts, max, top, caught };
}

const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function liarActorId(st) {
  if (st.phase === 'role') return st.order[st.checkIdx] ?? null;
  if (st.phase === 'hint') return st.order[st.hintIdx] ?? null;
  if (st.phase === 'vote') return st.order[st.voteIdx] ?? null;
  if (st.phase === 'liarGuess') return st.liarId;
  return null;
}

function cleanText(raw, max = 40) {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function finishLiar(st, liarWon, reason) {
  st.phase = 'done';
  const ids = st.ids;
  const citizens = ids.filter((id) => id !== st.liarId);
  const winners = liarWon ? [st.liarId] : citizens;
  const deltas = {};
  for (const id of ids) deltas[id] = liarWon ? (id === st.liarId ? LIAR_BONUS.liar : 0) : (id === st.liarId ? 0 : LIAR_BONUS.citizen);
  const ranking = [...winners, ...ids.filter((id) => !winners.includes(id))];
  st.result = {
    emoji: '🕵️',
    title: liarWon ? '라이어 승리!' : '시민 승리!',
    customTitle: true,
    winners, ranking, deltas, bonus: liarWon ? LIAR_BONUS.liar : LIAR_BONUS.citizen,
    lines: [
      `제시어: ${st.word}  (주제: ${st.topicName})`,
      `라이어: ${st.names[st.liarId]}`,
      reason,
      ...ranking.slice(0, 8).map((id, i) => `${i + 1}위 · ${st.names[id]} — ${id === st.liarId ? '🕵️ 라이어' : '🔑 시민'}`),
    ],
  };
  st.log.push({ t: `🏆 ${liarWon ? '라이어 ' + st.names[st.liarId] + ' 승리!' : '시민 승리!'} — ${reason} 제시어는 '${st.word}'였어요!`, k: 'bonus' });
  st.log.push({ t: liarWon ? `🕵️ 라이어 +${LIAR_BONUS.liar.toLocaleString()}코인` : `🔑 시민 ${citizens.length}명 각 +${LIAR_BONUS.citizen.toLocaleString()}코인`, k: 'bonus' });
}

export default {
  id: 'liar',
  name: '라이어 게임',
  emoji: '🕵️',
  tagline: '제시어를 모르는 라이어를 찾아라!',
  desc: '한 명만 모르는 제시어! 시민들은 제시어를 보고 두세 바퀴 돌아가며 힌트를 말하고, 라이어는 눈치로 힌트를 지어요. 투표로 라이어를 잡으면 시민 승리 — 하지만 지목된 라이어가 제시어를 맞히면 역전 승리!',
  minPlayers: 3, maxPlayers: 20, solo: false, betting: false, badge: 'NEW', cat: '파티·퀴즈',
  options: [{
    key: 'hintRounds', label: '힌트 바퀴 수', def: 3,
    choices: [{ v: 2, label: '2바퀴' }, { v: 3, label: '3바퀴' }],
  }, {
    key: 'topic', label: '주제', def: 'random',
    choices: [
      { v: 'random', label: '🎲 랜덤' },
      ...LIAR_TOPICS.map((t) => ({ v: t, label: t })),
    ],
  }],
  rules: [
    '한 명만 제시어를 모르는 🕵️ 라이어예요. 나머지 시민은 모두 같은 제시어를 알아요. (주제는 모두에게 공개!)',
    '① 역할 확인: 한 사람씩 자기 차례에 자기 역할(시민=제시어 / 라이어="당신은 라이어!")을 확인해요. 다른 사람 화면에는 절대 보이지 않아요.',
    '② 힌트: 같은 제시어로 2~3바퀴 돌아요. 한 바퀴마다 모두 한 줄씩, 마지막 바퀴를 마친 뒤 투표해요. 라이어는 힌트를 보고 눈치껏 따라 해요.',
    '③ 투표: 모두가 라이어라고 생각하는 한 명에게 투표! 가장 많은 표를 받은 사람이 라이어면 지목 성공! (동점이면 라이어가 살아남아요)',
    '④ 역전 기회: 지목된 라이어는 제시어를 한 번 맞혀 볼 수 있어요. 맞히면 라이어 역전 승리! 못 맞히면 시민 승리!',
    '정산: 시민 승리 → 시민 각 +1,500코인 · 라이어 승리(도망 또는 역전) → 라이어 +4,000코인. AI 봇은 주제에 맞는 무난한 힌트를 말하고 랜덤으로 투표해요.',
  ],

  create(players, opts = {}) {
    const ids = players.map((p) => p.id);
    const n = ids.length;
    const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    const topicName = opts.topic && LIAR_WORDS[opts.topic] ? opts.topic : rnd(LIAR_TOPICS);
    const word = rnd(LIAR_WORDS[topicName]);
    const liarIdx = Math.floor(Math.random() * n);
    const liarId = ids[liarIdx];
    const hasStart = Number.isInteger(opts.startSeat) && opts.startSeat >= 0 && opts.startSeat < n;
    const startIdx = hasStart ? opts.startSeat : 0;
    const order = ids.slice(startIdx).concat(ids.slice(0, startIdx));
    return {
      phase: 'role', players, ids, names, round: opts.round || 0,
      topicName, word, liarId, order,
      checkIdx: 0, confirmed: {},
      hintIdx: 0, hints: [], hintLap: 1, hintRounds: Number(opts.hintRounds) === 2 ? 2 : 3,
      voteIdx: 0, votes: {}, voteCounts: null,
      liarGuess: null, starterId: order[0], starterFromWinner: hasStart,
      log: [
        { t: `🕵️ 라이어 게임 시작! 주제는 '${topicName}' — 제시어는 시민만 알아요. 라이어는 1명!`, k: 'info' },
        { t: `선: ${st0(players, order[0])}${hasStart ? ' (전 판 승자)' : ''}부터 역할을 확인해요.`, k: 'info' },
      ],
      result: null,
    };
  },

  actorId(st) { return liarActorId(st); },

  action(st, pid, a) {
    if (!a || st.phase === 'done') return { ok: false };
    if (!st.ids.includes(pid)) return { ok: false };

    if (st.phase === 'role') {
      if (a.type !== 'confirm') return { ok: false };
      if (liarActorId(st) !== pid) return { ok: false, error: '지금 역할을 확인할 차례가 아니에요.' };
      st.confirmed[pid] = true;
      st.checkIdx += 1;
      if (st.checkIdx >= st.order.length) {
        st.phase = 'hint'; st.hintIdx = 0;
        st.log.push({ t: '💬 역할 확인 완료! 이제 순서대로 제시어를 직접 말하지 않고 한 줄씩 힌트를 주세요.', k: 'info' });
      }
      return { ok: true };
    }

    if (st.phase === 'hint') {
      if (a.type !== 'hint') return { ok: false };
      if (liarActorId(st) !== pid) return { ok: false, error: '지금 힌트를 말할 차례가 아니에요.' };
      const text = cleanText(a.text, 40);
      if (!text) return { ok: false, error: '힌트를 한 줄 입력해 주세요.' };
      st.hints.push({ pid, text, lap: st.hintLap });
      st.hintIdx += 1;
      st.log.push({ t: `💬 ${st.names[pid]}: ${text}`, k: 'info' });
      if (st.hintIdx >= st.order.length) {
        if (st.hintLap < st.hintRounds) {
          st.hintLap++;
          st.hintIdx = 0;
          st.log.push({ t: '💬 '+st.hintLap+'바퀴 시작! 다른 단서를 말해 주세요.', k: 'info' });
          return { ok: true };
        }
        st.phase = 'vote'; st.voteIdx = 0;
        st.log.push({ t: '🗳️ 힌트가 모두 끝났어요! 라이어라고 생각하는 사람에게 투표하세요.', k: 'info' });
      }
      return { ok: true };
    }

    if (st.phase === 'vote') {
      if (a.type !== 'vote') return { ok: false };
      if (liarActorId(st) !== pid) return { ok: false, error: '지금 투표할 차례가 아니에요.' };
      const target = a.target;
      if (!st.ids.includes(target) || target === pid) return { ok: false, error: '다른 사람에게 투표해 주세요.' };
      st.votes[pid] = target;
      st.voteIdx += 1;
      st.log.push({ t: `🗳️ ${st.names[pid]} 님이 투표했어요.`, k: 'info' });
      if (st.voteIdx >= st.order.length) {
        const tally = liarTally(st.votes, st.ids, st.liarId);
        st.voteCounts = tally.counts;
        st.log.push({ t: `📊 투표 결과: ${st.ids.map((id) => `${st.names[id]} ${tally.counts[id]}표`).join(' · ')}`, k: 'info' });
        if (tally.caught) {
          st.phase = 'liarGuess';
          st.log.push({ t: `🕵️ ${st.names[st.liarId]} 님이 라이어로 지목됐어요! 제시어를 맞히면 역전 승리!`, k: 'bonus' });
        } else {
          finishLiar(st, true, tally.top.length > 1 ? '투표가 동점이라 라이어가 살아남았어요!' : `라이어가 아닌 ${st.names[tally.top[0]]} 님이 지목됐어요!`);
        }
      }
      return { ok: true };
    }

    if (st.phase === 'liarGuess') {
      if (a.type !== 'guess') return { ok: false };
      if (pid !== st.liarId) return { ok: false, error: '지목된 라이어만 제시어를 맞힐 수 있어요.' };
      const text = cleanText(a.text, 20);
      if (!text) return { ok: false, error: '제시어를 입력해 주세요.' };
      const correct = normLiarText(text) === normLiarText(st.word);
      st.liarGuess = { text, correct };
      st.log.push({ t: `🕵️ 라이어 ${st.names[st.liarId]} 님의 추측: '${text}' → ${correct ? '정답! 역전 성공! 🎉' : '아쉽게 빗나갔어요!'}`, k: correct ? 'bonus' : 'bad' });
      finishLiar(st, correct, correct ? '라이어가 제시어를 맞혀 역전 승리!' : '라이어가 제시어를 맞히지 못했어요!');
      return { ok: true };
    }
    return { ok: false };
  },

  bot(st) {
    if (st.phase === 'done') return null;
    const me = liarActorId(st);
    if (st.phase === 'role') return { type: 'confirm' };
    if (st.phase === 'hint') {
      const used = new Set(st.hints.map((h) => h.text));
      const pool = (LIAR_HINTS[st.topicName] || []).filter((t) => !used.has(t));
      const mine = new Set(st.hints.filter(h=>h.pid===me).map(h=>h.text));
      const fresh = LIAR_HINTS[st.topicName].filter(t=>!mine.has(t));
      const text = rnd(pool.length ? pool : fresh);
      return { type: 'hint', text };
    }
    if (st.phase === 'vote') {
      const others = st.ids.filter((id) => id !== me);
      return { type: 'vote', target: rnd(others) };
    }
    if (st.phase === 'liarGuess') {
      // 봇 라이어: 25% 확률로 정답을 맞히고, 아니면 같은 주제의 다른 단어를 말한다
      if (Math.random() < 0.25) return { type: 'guess', text: st.word };
      const others = (LIAR_WORDS[st.topicName] || []).filter((w) => w !== st.word);
      return { type: 'guess', text: others.length ? rnd(others) : '모르겠어요' };
    }
    return null;
  },

  view(st, viewerId) {
    const isLiar = !!viewerId && viewerId === st.liarId;
    const revealRole = st.phase === 'liarGuess' || st.phase === 'done';
    const counts = st.voteCounts || null;
    const voteList = Object.entries(st.votes).map(([voter, target]) => ({ voter, target }));
    return {
      phase: st.phase, players: st.players, me: viewerId || null,
      actorId: liarActorId(st),
      order: st.order, topicName: st.topicName, round: st.round,
      checkIdx: st.checkIdx, confirmedCount: Object.keys(st.confirmed).length,
      hints: st.hints.map((h) => ({ pid: h.pid, text: h.text, lap: h.lap })),
      hintLap: st.hintLap, hintRounds: st.hintRounds, hintIdx: st.hintIdx, voteIdx: st.voteIdx, voteList, voteCounts: counts,
      // ↓ 내 화면에만 보이는 내 역할 정보 (다른 사람/라이어에게 제시어가 새지 않게!)
      myIsLiar: viewerId ? isLiar : null,
      myWord: viewerId && !isLiar ? st.word : null,
      // ↓ 라이어·정답 공개는 지목된 뒤(liarGuess)부터. 제시어는 결과(done)에서만 모두에게 공개
      liarId: revealRole ? st.liarId : null,
      liarName: revealRole ? st.names[st.liarId] : null,
      revealWord: st.phase === 'done' ? st.word : null,
      liarGuess: st.liarGuess,
      starterId: st.starterId, starterFromWinner: st.starterFromWinner,
      log: st.log.slice(-26), result: st.result,
    };
  },

  render(view, ctx) {
    const { root } = ctx;
    const me = view.me;
    const nameOf = (id) => (view.players.find((p) => p.id === id) || {}).name || '';
    const emojiOf = (id) => (view.players.find((p) => p.id === id) || {}).emoji || '🙂';
    const done = view.phase === 'done';
    const actorId = view.actorId;
    const chips = view.players.slice(0, 20).map((p) => {
      const on = !done && p.id === actorId;
      const roleTag = done && p.id === view.liarId ? ' <span class="mini-tag warn">🕵️</span>' : '';
      return `<div class="pchip ${on ? 'on' : ''} ${p.id === me ? 'me' : ''}">
        <span class="pav">${esc(p.emoji)}</span><span class="pname">${esc(p.name)}${roleTag}</span>
      </div>`;
    }).join('');

    const topicPill = `<div class="liar-topic">주제 <b>${esc(view.topicName)}</b></div>`;
    const hintList = view.hints.length
      ? `<div class="liar-hints">${view.hints.map((h, i) => `${i%view.order.length===0?'<b class="lap-divider">'+h.lap+'바퀴</b>':''}<div class="liar-hint-row"><span class="lh-num">${i + 1}</span><span class="lh-who">${esc(emojiOf(h.pid))} ${esc(nameOf(h.pid))}</span><span class="lh-text">${esc(h.text)}</span></div>`).join('')}</div>`
      : '<div class="empty-note">아직 힌트가 없어요</div>';

    let body = '';
    if (view.phase === 'role') {
      if (me && actorId === me) {
        body = view.myIsLiar
          ? `<div class="liar-role-card is-liar">
              <div class="lrc-emoji">🕵️</div>
              <div class="lrc-title">당신은 라이어!</div>
              <div class="lrc-sub">주제는 <b>${esc(view.topicName)}</b> — 제시어는 시민들만 알아요.<br>들키지 않게 힌트를 잘 지어 보세요!</div>
            </div>
            <div class="btn-row"><button type="button" class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'confirm' }))}'>확인했어요! 다음 사람에게 넘기기 👉</button></div>`
          : `<div class="liar-role-card is-citizen">
              <div class="lrc-emoji">🔑</div>
              <div class="lrc-title">제시어는 <span class="lrc-word">${esc(view.myWord)}</span></div>
              <div class="lrc-sub">주제는 <b>${esc(view.topicName)}</b> — 이 화면은 나만 봐요!<br>라이어가 누구일까요? 제시어를 직접 말하지 말고 힌트로 설명해 주세요.</div>
            </div>
            <div class="btn-row"><button type="button" class="btn btn-primary big" data-act='${esc(JSON.stringify({ type: 'confirm' }))}'>확인했어요! 다음 사람에게 넘기기 👉</button></div>`;
      } else {
        body = `<div class="turn-line">⏳ <b>${esc(nameOf(actorId))}</b> 님이 역할을 확인하는 중… <small>(${view.confirmedCount}/${view.players.length})</small></div>
          ${me ? `<div class="liar-mystery">🤫 다른 사람 몰래 내 차례가 오면 역할이 보여요.</div>` : '<div class="liar-mystery">🤖 AI 봇이 역할을 확인하는 중…</div>'}`;
      }
    } else if (view.phase === 'hint') {
      const myRole = me ? (view.myIsLiar
        ? `<div class="liar-role-mini is-liar">🕵️ 나는 라이어 — 제시어는 몰라요! 힌트를 보고 눈치껏 말해요.</div>`
        : `<div class="liar-role-mini is-citizen">🔑 내 제시어: <b>${esc(view.myWord)}</b></div>`) : '';
      const prompt = view.hintLap===1 ? '첫인상을 가볍게 말해 주세요.' : view.hintLap===view.hintRounds ? '마지막 단서! 다음은 투표예요.' : '앞에서 나온 단서와 다른 특징을 말해 주세요.';
      body = `${myRole}
        <div class="lap-meter"><b>${view.hintLap} / ${view.hintRounds} 바퀴</b><span>${view.hintIdx+1}번째 / ${view.order.length}명</span>
        <progress value="${view.hints.length}" max="${view.order.length*view.hintRounds}"></progress>
        <small>${prompt}</small></div>
        ${hintList}
        ${me && actorId === me
          ? `<form class="liar-form" id="liar-hint-form" autocomplete="off">
              <input id="liar-hint-input" class="liar-input" type="text" maxlength="40" placeholder="한 줄 힌트를 적어 주세요" aria-label="힌트 한 줄 입력">
              <button type="submit" class="btn btn-primary sm" id="liar-hint-send">힌트 제출</button>
            </form>`
          : `<div class="turn-line">⏳ <b>${esc(nameOf(actorId))}</b> 님이 힌트를 생각 중… <small>(${view.hintIdx}/${view.order.length})</small></div>`}`;
    } else if (view.phase === 'vote') {
      const myRole = me ? (view.myIsLiar
        ? `<div class="liar-role-mini is-liar">🕵️ 나는 라이어 — 들키지 마세요!</div>`
        : `<div class="liar-role-mini is-citizen">🔑 내 제시어: <b>${esc(view.myWord)}</b></div>`) : '';
      const voteRows = view.voteList.length
        ? `<div class="liar-votes">${view.voteList.map((v) => `<span class="liar-vote-chip">${esc(emojiOf(v.voter))} ${esc(nameOf(v.voter))} → ${esc(nameOf(v.target))}</span>`).join('')}</div>`
        : '';
      const cands = me && actorId === me
        ? `<div class="liar-vote-grid">${view.players.filter((p) => p.id !== me).map((p) => `<button type="button" class="btn btn-peach liar-vote-btn" data-act='${esc(JSON.stringify({ type: 'vote', target: p.id }))}'>${esc(p.emoji)} ${esc(p.name)}</button>`).join('')}</div>
           <div class="action-note">👉 라이어라고 생각하는 사람에게 투표하세요! (${view.voteIdx + 1}/${view.order.length})</div>`
        : `<div class="turn-line">⏳ <b>${esc(nameOf(actorId))}</b> 님이 투표하는 중… <small>(${view.voteIdx}/${view.order.length})</small></div>`;
      body = `${myRole}${hintList}${voteRows}${cands}`;
    } else if (view.phase === 'liarGuess') {
      const tallyRows = view.players.map((p) => `<span class="liar-tally-chip ${p.id === view.liarId ? 'is-liar' : ''}">${esc(p.emoji)} ${esc(p.name)} <b>${view.voteCounts ? (view.voteCounts[p.id] || 0) : 0}표</b></span>`).join('');
      const guessUi = me === view.liarId
        ? `<div class="liar-guess-card">
            <div class="lgc-title">🕵️ 들켰다! 라이어 역전 기회</div>
            <div class="lgc-sub">주제는 <b>${esc(view.topicName)}</b>. 제시어를 맞히면 역전 승리! (한 번만!)</div>
            <form class="liar-form" id="liar-guess-form" autocomplete="off">
              <input id="liar-guess-input" class="liar-input" type="text" maxlength="20" placeholder="제시어를 입력하세요" aria-label="라이어 제시어 추측">
              <button type="submit" class="btn btn-primary sm" id="liar-guess-send">정답 제출</button>
            </form>
          </div>`
        : `<div class="turn-line">⏳ 라이어 <b>${esc(view.liarName || nameOf(view.liarId))}</b> 님이 제시어를 맞히는 중…</div>`;
      body = `${hintList}<div class="liar-tally">${tallyRows}</div>${guessUi}`;
    } else if (done) {
      body = `<div class="turn-line">🎉 게임 끝! 결과를 확인하세요.</div>
        <div class="liar-final">
          <div>제시어: <b>${esc(view.revealWord || '')}</b> · 주제: ${esc(view.topicName)}</div>
          <div>🕵️ 라이어: <b>${esc(view.liarName || '')}</b>${view.liarGuess ? ` · 추측: '${esc(view.liarGuess.text)}' (${view.liarGuess.correct ? '정답!' : '빗나감'})` : ''}</div>
        </div>`;
    }

    root.innerHTML = `
      <div class="game-board liar-board">
        <div class="pchips">${chips}</div>
        ${topicPill}
        <div class="liar-stage">${body}</div>
        <div class="gamelog">${logHtml(view.log)}</div>
      </div>`;
    bindActs(root, (a) => ctx.send(a));

    // 입력 폼(힌트·라이어 추측) — 제출하면 게임 액션으로 보낸다
    const history = root.querySelector('.liar-hints');
    if (history) history.scrollTop = history.scrollHeight;
    const hintForm = root.querySelector('#liar-hint-form');
    if (hintForm) {
      hintForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = root.querySelector('#liar-hint-input');
        const v = (inp && inp.value || '').trim();
        if (!v) { if (inp) inp.focus(); return; }
        ctx.send({ type: 'hint', text: v });
      });
    }
    const guessForm = root.querySelector('#liar-guess-form');
    if (guessForm) {
      guessForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = root.querySelector('#liar-guess-input');
        const v = (inp && inp.value || '').trim();
        if (!v) { if (inp) inp.focus(); return; }
        ctx.send({ type: 'guess', text: v });
      });
    }
  },
};

function st0(players, id) {
  const p = (players || []).find((x) => x.id === id);
  return p ? p.name : '';
}
