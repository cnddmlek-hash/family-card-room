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

export const BOT_PROFILES = [
  { name: '또리', emoji: '🐶' },
  { name: '콩이', emoji: '🐱' },
  { name: '호두', emoji: '🐿️' },
  { name: '보리', emoji: '🐻' },
  { name: '모찌', emoji: '🐰' },
  { name: '밤이', emoji: '🦊' },
];
