// server.js — 놀이방 서버(card.soocare.kr) 연결 상태 · 세션 · 지갑 동기화
//  - 앱이 켜지면 /api/health 로 2.5초 안에 서버 확인 → 🟢 서버 연결됨 / ⚪ 오프라인 모드
//  - 저장된 토큰(fcr_server_token_v1)이 있으면 /api/me + /api/accounts + /api/ledger 로 계정·코인·내역 복원
//  - 송금·리필·은행장 조정/보너스·프로필 변경은 서버 API 로 처리하고, WS wallet 방송을 받아 실시간 반영
import * as api from './api.js';
import * as wallet from './wallet.js';

export const Srv = {
  status: 'checking',   // 'checking' | 'online' | 'offline'
  base: '',
  token: '',
  accountId: null,      // 이 기기에 로그인된 서버 계정 id
  bankerId: null,
  isBanker: false,
  lastSyncAt: 0,
  error: null,
};

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() {
  for (const fn of listeners) { try { fn(Srv); } catch (e) { console.error(e); } }
}

export function isOnline() { return Srv.status === 'online'; }
export function isLoggedIn() { return Srv.status === 'online' && !!Srv.token && !!Srv.accountId; }
export function isServerBanker() { return !!(Srv.accountId && wallet.isBanker(Srv.accountId)); }
export function loggedAccountId() { return Srv.accountId; }
export function statusInfo() {
  if (Srv.status === 'online') return { cls: 'online', text: '🟢 서버 연결됨' };
  if (Srv.status === 'checking') return { cls: 'checking', text: '⏳ 서버 확인 중' };
  return { cls: 'offline', text: '⚪ 오프라인 모드' };
}

function saveToken(t) { Srv.token = api.setToken(t); }

function refreshBankerFlag() {
  Srv.bankerId = wallet.getBankerId() || Srv.bankerId || null;
  Srv.isBanker = !!(Srv.accountId && wallet.isBanker(Srv.accountId));
}

// ------------------------------------------------------------
// 시작 · 연결 확인 · 세션 복원
// ------------------------------------------------------------
export async function init() {
  Srv.base = api.getBase();
  Srv.token = api.getToken();
  if (!Srv.base) {
    Srv.status = 'offline'; Srv.error = null; emit();
    return Srv.status;
  }
  Srv.status = 'checking'; Srv.error = null; emit();
  try {
    await api.api.health();
  } catch (e) {
    Srv.status = 'offline'; Srv.error = (e && e.code) || 'NETWORK'; emit();
    return Srv.status;
  }
  Srv.status = 'online'; Srv.error = null; emit();
  if (Srv.token) {
    try { await restoreSession(); }
    catch (e) {
      if (e && (e.code === 'NETWORK' || e.code === 'TIMEOUT')) { Srv.status = 'offline'; Srv.error = e.code; }
      emit();
    }
  }
  return Srv.status;
}

export async function reconnect() {
  Srv.base = api.getBase();
  if (!Srv.base) { Srv.status = 'offline'; emit(); return Srv.status; }
  Srv.status = 'checking'; emit();
  try {
    await api.api.health();
    Srv.status = 'online'; Srv.error = null; emit();
    if (Srv.token) { try { await restoreSession(); } catch (e) { /* ignore */ } }
  } catch (e) {
    Srv.status = 'offline'; Srv.error = (e && e.code) || 'NETWORK'; emit();
  }
  return Srv.status;
}

export async function restoreSession() {
  let me;
  try {
    me = await api.api.me();
  } catch (e) {
    if (e && (e.code === 'SESSION_INVALID' || e.code === 'AUTH_REQUIRED')) {
      saveToken(''); Srv.accountId = null; Srv.isBanker = false; emit();
      return false;
    }
    throw e;
  }
  Srv.accountId = me.account.id;
  Srv.bankerId = me.bankerId || null;
  Srv.isBanker = !!me.isBanker;
  await syncAll({ activeId: me.account.id });
  emit();
  return true;
}

export async function syncAll(opts = {}) {
  if (Srv.status !== 'online' || !Srv.token) return false;
  const res = await api.api.accounts();
  wallet.replaceWithServerAccounts(res.accounts, res.bankerId, { activeId: opts.activeId || Srv.accountId });
  Srv.bankerId = res.bankerId || null;
  const me = Srv.accountId ? res.accounts.find((a) => a.id === Srv.accountId) : null;
  Srv.isBanker = !!(me && me.isBanker);
  try {
    const led = await api.api.ledger(200);
    wallet.applyServerLedger(led.ledger || []);
  } catch (e) { /* 원장 조회 실패는 무시 — 계정 동기화는 유지 */ }
  Srv.lastSyncAt = Date.now();
  emit();
  return true;
}

export async function refreshLedger() {
  if (Srv.status !== 'online' || !Srv.token) return false;
  try {
    const led = await api.api.ledger(200);
    wallet.applyServerLedger(led.ledger || []);
    return true;
  } catch (e) { return false; }
}

/** 서버 응답의 계정(들)을 지갑 미러에 합친다 */
export function mergeAccounts(list, bankerId) {
  if (Array.isArray(list) && list.length) {
    wallet.mergeServerAccounts(list, bankerId === undefined ? Srv.bankerId : bankerId);
  } else if (bankerId !== undefined && bankerId !== null) {
    wallet.mergeServerAccounts([], bankerId);
  }
  refreshBankerFlag();
  emit();
  refreshLedger();
}

/** WS wallet 방송(송금·리필·은행장 조정·보너스·프로필·가입) 처리 — 폰·태블릿 즉시 반영 */
export function applyWalletEvent(msg) {
  if (!msg || msg.type !== 'wallet') return null;
  const list = Array.isArray(msg.accounts) ? msg.accounts : [];
  if (list.length) wallet.mergeServerAccounts(list, msg.bankerId);
  if (msg.bankerId) Srv.bankerId = msg.bankerId;
  refreshBankerFlag();
  emit();
  refreshLedger();
  return msg.event || null;
}

// ------------------------------------------------------------
// 가입 / 로그인 / 로그아웃
// ------------------------------------------------------------
export async function registerOrLogin({ handle, name, emoji, pin }) {
  const id = String(handle || '').trim().replace(/^@+/, '');
  const p = String(pin || '').trim();
  const nm = String(name || '').trim() || id;
  // fcr-v7: 아이디뿐 아니라 닉네임(이름)으로도, 4자리 숫자 코드(PIN)만 맞으면 로그인된다.
  // 서버 /api/auth/login 은 아이디·처음 만든 닉네임을 모두 찾는다 → 먼저 로그인부터 시도하고, 없을 때만 새로 만든다.
  let mode = 'login';
  let res;
  try {
    res = await api.api.login({ id, pin: p });
  } catch (e) {
    if (e && e.code === 'ACCOUNT_NOT_FOUND') {
      mode = 'register';
      res = await api.api.register({ id, name: nm, avatar: emoji || '🙂', pin: p });
    } else {
      throw e;
    }
  }
  saveToken(res.token);
  Srv.accountId = res.account.id;
  Srv.bankerId = res.bankerId || null;
  Srv.isBanker = !!res.account.isBanker;
  await syncAll({ activeId: res.account.id });
  const acc = wallet.getAccount(res.account.id) || res.account;
  return { ok: true, mode, account: acc, bankerId: res.bankerId };
}

/** 닉네임·이모지 자유 변경 — 서버 계정 id·코인·내역·은행장은 절대 바뀌지 않는다 (POST /api/profile/update) */
export async function updateProfile({ name, avatar } = {}) {
  const patch = {};
  if (name !== undefined) patch.name = String(name || '').trim();
  if (avatar !== undefined) patch.avatar = avatar;
  const res = await api.api.profileUpdate(patch);
  mergeAccounts([res.account], res.bankerId);
  return res;
}

/** 이 기기에만 있던 기존 로컬 계정을 서버에 등록(또는 이미 있으면 로그인)하고 잔액을 이관한다 */
export async function migrateAccount(localAcc, { name, emoji, pin } = {}) {
  const id = localAcc.id || localAcc.handle;
  const p = String(pin || '').trim();
  const nm = String(name || localAcc.name || id).trim();
  const avatar = emoji || localAcc.emoji || '🙂';
  const localBalance = Math.max(0, Math.round(Number(localAcc.balance) || 0));
  let mode = 'register';
  let res;
  try {
    res = await api.api.register({ id, name: nm, avatar, pin: p });
  } catch (e) {
    if (e && e.code === 'HANDLE_TAKEN') {
      mode = 'login';
      res = await api.api.login({ id, pin: p });
    } else {
      throw e;
    }
  }
  saveToken(res.token);
  Srv.accountId = res.account.id;
  Srv.bankerId = res.bankerId || null;
  Srv.isBanker = !!res.account.isBanker;
  wallet.removeLocalBackup(id);
  await syncAll({ activeId: res.account.id });
  let carried = false;
  if (mode === 'register' && res.account.isBanker) {
    const accNow = wallet.getAccount(res.account.id);
    if (accNow && localBalance !== accNow.balance) {
      try {
        const adj = await api.api.bankerAdjust({ accountId: res.account.id, mode: 'set', amount: localBalance, memo: '기존 지갑 잔액 이관' });
        mergeAccounts([adj.account], adj.bankerId);
        carried = true;
      } catch (e) { /* 잔액 이관 실패해도 가입은 유지 */ }
    }
  }
  const acc = wallet.getAccount(res.account.id) || res.account;
  emit();
  return { ok: true, mode, account: acc, carried, localBalance, bankerId: res.bankerId };
}

export async function logout() {
  try { if (Srv.token) await api.api.logout(); } catch (e) { /* ignore */ }
  saveToken('');
  Srv.accountId = null;
  Srv.isBanker = false;
  emit();
}
