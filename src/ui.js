// ui.js — 토스트 / 모달
const EXIT_MS = 160;

export function toast(text, kind = 'info', ms = 2600) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = text;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, ms);
}

export function showModal({ title = '', emoji = '', body = '', className = '', dismissible = true, onClose = null }) {
  const root = document.getElementById('modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="modal-head">
        ${emoji ? `<span class="modal-emoji">${emoji}</span>` : ''}
        <h3 class="modal-title">${title}</h3>
        ${dismissible ? `<button class="modal-x" data-close aria-label="닫기">✕</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
    </div>`;
  root.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    wrap.classList.remove('show');
    setTimeout(() => wrap.remove(), EXIT_MS);
    if (onClose) onClose();
  }
  const x = wrap.querySelector('[data-close]');
  if (x) x.onclick = close;
  if (dismissible) wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  return { el: wrap, body: wrap.querySelector('.modal-body'), close };
}

export function closeAllModals() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}
