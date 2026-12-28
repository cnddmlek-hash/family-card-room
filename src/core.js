// core.js — 공통 유틸 (DOM/문자열/랜덤/버튼 액션 바인딩)
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');

export const fmtSigned = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n || 0));

// data-act 속성에 JSON 액션을 실어 보낸다 (이벤트 위임용)
export const act = (obj) => `data-act='${esc(JSON.stringify(obj))}'`;

export function bindActs(root, handler) {
  root.onclick = (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled || t.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    let a;
    try { a = JSON.parse(t.dataset.act); } catch (err) { return; }
    handler(a, t, e);
  };
}

// 변경 이벤트 위임 (input/select/textarea의 data-inp)
export function bindInputs(root, handler) {
  root.oninput = (e) => {
    const t = e.target.closest('[data-inp]');
    if (!t) return;
    handler(t.dataset.inp, t.value, t, e);
  };
  root.onchange = (e) => {
    const t = e.target.closest('[data-inp]');
    if (!t) return;
    handler(t.dataset.inp, t.value, t, e);
  };
}

export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const sum = (arr) => arr.reduce((a, b) => a + b, 0);

export function uid(n = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export function clone(o) { return JSON.parse(JSON.stringify(o)); }

export function timeAgo(ts) {
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 보기 좋은 로그 한 줄 렌더
export function logHtml(log, nameOf) {
  const rows = (log || []).slice(-30).map((e) => {
    const who = e.w && nameOf ? `<b>${esc(nameOf(e.w))}</b>` : '';
    return `<div class="log-row k-${esc(e.k || 'info')}">${who}${esc(e.t || '')}</div>`;
  });
  return rows.join('');
}

export function latestLog(log) {
  if (!log || !log.length) return null;
  return log[log.length - 1];
}

// fcr-v8: AI 봇 이름·이모지 풀 — 봇을 추가/다시 뽑을 때마다 겹치지 않게 랜덤으로 고른다
export const BOT_NAMES = ['콩이', '호두', '또리', '두부', '모찌', '보리', '율무', '감자', '초코', '밤이', '구름', '단비', '라떼', '몽실', '새벽', '시루', '알밤', '연두', '인절미', '자두', '체리', '쿠키', '토리', '포도', '하늘', '호빵', '달곰', '복순', '루루', '마루'];
export const BOT_EMOJIS = ['🐶', '🐱', '🐿️', '🐻', '🐰', '🦊', '🐹', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🐥', '🦉', '🐢', '🐙', '🦄', '🐝', '🐳', '🦖', '🌰', '🍀', '🍑', '🍓', '🍞', '🥟', '🍙', '⭐'];
export const BOT_PROFILES = BOT_NAMES.map((name, i) => ({ name, emoji: BOT_EMOJIS[i % BOT_EMOJIS.length] }));

// 현재 방에 없는 이름 중에서 랜덤 선택 (이모지도 매번 랜덤 조합)
export function pickBotProfile(usedNames) {
  const used = usedNames instanceof Set ? usedNames : new Set(usedNames || []);
  const free = BOT_NAMES.filter((n) => !used.has(n));
  const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const name = free.length ? rnd(free) : `봇${Math.floor(Math.random() * 900 + 100)}`;
  return { name, emoji: rnd(BOT_EMOJIS) };
}
