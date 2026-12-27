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

// 열린 모달 스택 — 폰 뒤로가기 버튼(popstate)으로 맨 위 모달만 닫기 위해 순서를 기억한다.
const modalStack = [];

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
  const entry = { dismissible, close: () => close() };
  modalStack.push(entry);
  function close() {
    if (closed) return;
    closed = true;
    const i = modalStack.indexOf(entry);
    if (i >= 0) modalStack.splice(i, 1);
    wrap.classList.remove('show');
    setTimeout(() => wrap.remove(), EXIT_MS);
    if (onClose) onClose();
  }
  const x = wrap.querySelector('[data-close]');
  if (x) x.onclick = close;
  if (dismissible) wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  return { el: wrap, body: wrap.querySelector('.modal-body'), close };
}

export function hasOpenModal() { return modalStack.length > 0; }

// 맨 위 모달 하나만 닫는다. 닫을 수 없는 모달(온보딩 첫 화면·로딩)이면 false.
export function closeTopModal() {
  const top = modalStack[modalStack.length - 1];
  if (!top || !top.dismissible) return false;
  top.close();
  return true;
}

export function closeAllModals() {
  modalStack.length = 0;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}
