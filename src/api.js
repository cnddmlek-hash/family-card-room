// api.js — 놀이방 중앙 서버(card.soocare.kr) HTTP 클라이언트 + 서버 주소·세션 토큰 관리
// 서버 계약: projects/card-room-server/README.md §5 (HTTP API) · §6 (WebSocket)
const PROD_BASE = 'https://card.soocare.kr';
const TOKEN_KEY = 'fcr_server_token_v1';
const URL_KEY = 'fcr_server_url_v1';

function isLocalHost() {
  try {
    const h = location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
  } catch (e) { return true; }
}

function normalizeBase(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/\/+$/, '');
  if (!s || s === 'off' || s === 'none' || s === 'offline' || s === '0') return '';
  return s;
}

let _base = null;

// 서버 주소 우선순위: ?server= / localStorage(fcr_server_url_v1) → 로컬(localhost)은 오프라인 → 그 외는 운영 서버
export function getBase() {
  if (_base !== null) return _base;
  let override = null;
  try { override = localStorage.getItem(URL_KEY); } catch (e) { /* ignore */ }
  try {
    const q = new URLSearchParams(location.search).get('server');
    if (q !== null) {
      override = normalizeBase(q);
      try {
        if (override) localStorage.setItem(URL_KEY, override);
        else localStorage.removeItem(URL_KEY);
      } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
  if (override !== null && override !== undefined) _base = normalizeBase(override);
  else _base = isLocalHost() ? '' : PROD_BASE;
  return _base;
}

export function wsUrl() {
  const b = getBase();
  if (!b) return '';
  return b.replace(/^http/i, 'ws') + '/ws';
}

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
}
export function setToken(token) {
  const t = String(token || '');
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  return t;
}

export class ApiError extends Error {
  constructor(code, message, status = 0, data = null) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code || 'UNKNOWN';
    this.status = status || 0;
    this.data = data;
  }
}

async function request(method, path, body, opts = {}) {
  const base = getBase();
  if (!base) throw new ApiError('OFFLINE', '서버 주소가 없어 오프라인 모드예요.', 0);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => { try { ctrl && ctrl.abort(); } catch (e) { /* ignore */ } }, Math.max(500, opts.timeout || 9000));
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = opts.token !== undefined ? opts.token : getToken();
  if (token && !opts.noAuth) headers['Authorization'] = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(base + path, {
      method, headers, cache: 'no-store',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    });
  } catch (e) {
    clearTimeout(timer);
    const aborted = e && (e.name === 'AbortError' || e.name === 'TimeoutError');
    throw new ApiError(aborted ? 'TIMEOUT' : 'NETWORK', aborted ? '서버 응답이 느려요. 잠시 후 다시 시도해 주세요.' : '서버에 연결하지 못했어요.', 0);
  }
  clearTimeout(timer);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) {
    const code = (data && data.code) || ('HTTP_' + res.status);
    const message = (data && data.error) || `서버 오류가 났어요 (${res.status})`;
    throw new ApiError(code, message, res.status, data);
  }
  return data;
}

export const api = {
  health: () => request('GET', '/api/health', undefined, { timeout: 2500, noAuth: true }),
  register: (p) => request('POST', '/api/auth/register', p, { noAuth: true, timeout: 12000 }),
  login: (p) => request('POST', '/api/auth/login', p, { noAuth: true }),
  logout: () => request('POST', '/api/auth/logout', {}),
  me: () => request('GET', '/api/me'),
  accounts: () => request('GET', '/api/accounts'),
  ledger: (limit = 200, accountId) => request('GET', `/api/ledger?limit=${Math.max(1, Math.min(200, Number(limit) || 50))}${accountId ? '&accountId=' + encodeURIComponent(accountId) : ''}`),
  profileUpdate: (p) => request('POST', '/api/profile/update', p),
  transfer: (p) => request('POST', '/api/wallet/transfer', p),
  refill: () => request('POST', '/api/wallet/refill', {}),
  bankerAdjust: (p) => request('POST', '/api/banker/adjust', p),
  bankerBonus: (p) => request('POST', '/api/banker/bonus', p),
  roomInfo: (code) => request('GET', '/api/rooms/' + encodeURIComponent(code)),
  createRoom: () => request('POST', '/api/rooms', {}),
};

// 서버 오류 코드 → 사람이 읽는 한국어 안내
export function describeApiError(err) {
  const code = String((err && err.code) || 'UNKNOWN');
  const msg = (err && err.message) || '';
  if (code === 'OFFLINE') return '오프라인 모드예요. 서버에 연결되면 폰·태블릿이 같은 계정으로 이어져요.';
  if (code === 'NETWORK' || code === 'TIMEOUT') return msg || '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
  if (code === 'RATE_LIMITED') return msg || '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (code === 'PIN_MISMATCH') return 'PIN 4자리가 맞지 않아요. 다시 확인해 주세요.';
  if (code === 'SESSION_INVALID' || code === 'AUTH_REQUIRED') return '로그인이 만료됐어요. 아이디와 PIN으로 다시 로그인해 주세요.';
  if (code === 'NOT_BANKER') return '서버 은행장만 할 수 있어요.';
  if (code === 'INSUFFICIENT_FUNDS') return '잔액이 부족해요.';
  if (code === 'REFILL_NOT_ELIGIBLE') return '잔액이 10,000코인 미만일 때만 무료 리필을 받을 수 있어요.';
  if (code === 'HANDLE_TAKEN') return '이미 서버에 있는 아이디예요. PIN 4자리를 넣으면 로그인돼요.';
  return msg || '서버 요청에 실패했어요. 잠시 후 다시 시도해 주세요.';
}
