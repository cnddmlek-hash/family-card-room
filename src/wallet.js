// wallet.js — 가족 아이디(계정) + 가상 게임 머니(코인) 지갑 (기기 localStorage 저장, 서버 없음)
const KEY = 'fcr_wallet_v1';
const ACTIVE_KEY = 'fcr_active_account';

export const START_BALANCE = 100000;
export const REFILL_THRESHOLD = 10000;
export const REFILL_AMOUNT = 50000;
export const WIN_BONUS = 3000;
export const AVATARS = ['👨', '👩', '👧', '👦', '👵', '👴', '👶', '🦊', '🐻', '🐼', '🐯', '🐶', '🐱', '🐰', '🌟', '🍓', '🍑', '🍀', '🎈', '🚀'];

let state = null;
const listeners = new Set();

function load(force = false) {
  if (state && !force) return state;
  try { state = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { state = null; }
  if (!state || !Array.isArray(state.accounts)) state = { version: 1, accounts: [], activeId: null, bankerId: null };
  if (state.bankerId === undefined) state.bankerId = null;
  return state;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패(사생활 모드 등)는 조용히 무시 */ }
  emit();
}
function emit() { listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function reload() { state = null; load(true); emit(); }

export function accounts() { return load().accounts; }
export function getAccount(id) { if (!id) return null; return accounts().find((a) => a.id === id) || null; }
export function findByHandle(handle) {
  const h = String(handle || '').trim().replace(/^@/, '').toLowerCase();
  if (!h) return null;
  return accounts().find((a) => String(a.handle || '').toLowerCase() === h || String(a.id || '').toLowerCase() === h) || null;
}
// 닉네임/아이디 + 4자리 숫자 코드(PIN)로 기존 계정에 그대로 들어간다 (#15). 계정을 새로 만들지 않는다.
// fcr-v7: 아이디뿐 아니라 지금 닉네임(이름)으로도, 4자리 숫자 코드만 맞으면 로그인된다.
export function loginAccount(handle, pin = '') {
  const h = String(handle || '').trim().replace(/^@/, '');
  if (!h) return { ok: false, error: '닉네임/아이디를 입력해 주세요.' };
  let acc = findByHandle(h);
  if (!acc) {
    const byName = accounts().filter((a) => String(a.name || '').toLowerCase() === h.toLowerCase());
    if (byName.length === 1) acc = byName[0];
    else if (byName.length > 1) return { ok: false, error: '같은 이름이 여러 개예요. 처음 만든 아이디를 넣어 주세요.' };
  }
  if (!acc) return { ok: false, error: '그 아이디는 아직 없어요. 새 아이디로 만들어 주세요.' };
  const p = String(pin || '').trim();
  if (acc.pin) {
    if (!p) return { ok: false, error: `이미 있는 아이디예요. @${acc.handle} 계정의 4자리 숫자 코드(PIN)를 입력하면 코인·기록 그대로 이어서 쓸 수 있어요.` };
    if (p !== acc.pin) return { ok: false, error: '4자리 숫자 코드(PIN)가 맞지 않아요. 다시 확인해 주세요.' };
  }
  return { ok: true, account: acc };
}
export function getActiveId() {
  let sid = null;
  try { sid = sessionStorage.getItem(ACTIVE_KEY); } catch (e) { /* ignore */ }
  const st = load();
  if (sid && st.accounts.some((a) => a.id === sid)) return sid;
  if (st.activeId && st.accounts.some((a) => a.id === st.activeId)) return st.activeId;
  return st.accounts[0] ? st.accounts[0].id : null;
}
export function getActive() { return getAccount(getActiveId()); }
export function setActive(id) {
  const st = load();
  if (!st.accounts.some((a) => a.id === id)) return false;
  st.activeId = id;
  try { sessionStorage.setItem(ACTIVE_KEY, id); } catch (e) { /* ignore */ }
  save();
  return true;
}

export function validateHandle(handle) {
  const h = String(handle || '').trim().replace(/^@/, '');
  if (!h) return '아이디를 입력해 주세요.';
  if (!/^[가-힣A-Za-z0-9_]{2,12}$/.test(h)) return '아이디는 한글·영문·숫자 2~12자로 만들어 주세요.';
  if (findByHandle(h)) return '이미 있는 아이디예요. 그 계정의 PIN 4자리를 입력하면 같은 계정으로 이어서 쓸 수 있어요.';
  return null;
}

function pushTx(acc, tx) {
  acc.tx.unshift(tx);
  if (acc.tx.length > 80) acc.tx.length = 80;
}

export function createAccount({ handle, name, emoji, pin = '' }) {
  const h = String(handle || '').trim().replace(/^@/, '');
  const err = validateHandle(h);
  if (err) return { ok: false, error: err };
  const nm = String(name || '').trim().slice(0, 16) || h;
  const p = String(pin || '').trim();
  if (p && !/^\d{4}$/.test(p)) return { ok: false, error: '접속 코드(PIN)는 숫자 4자리로 입력하거나 비워 두세요.' };
  const st = load();
  const acc = {
    id: h, handle: h, name: nm, emoji: emoji || '🙂', pin: p,
    balance: START_BALANCE, createdAt: Date.now(), tx: [],
  };
  pushTx(acc, { ts: Date.now(), delta: START_BALANCE, type: 'initial', memo: '가입 축하! 기본 코인', peer: null, bal: START_BALANCE });
  st.accounts.push(acc);
  if (!st.activeId) st.activeId = h;
  // 첫 계정(또는 은행장이 비어 있을 때)은 자동으로 은행장이 된다.
  if (!st.bankerId || !st.accounts.some((a) => a.id === st.bankerId)) st.bankerId = h;
  save();
  return { ok: true, account: acc };
}

export function updateAccount(id, patch = {}) {
  const acc = getAccount(id);
  if (!acc) return { ok: false, error: '계정을 찾을 수 없어요.' };
  // 닉네임(이름)은 언제든 자유롭게 바꾼다 — 내부 id·handle·코인·내역·은행장은 그대로
  if (patch.name !== undefined) acc.name = String(patch.name).trim().slice(0, 16) || acc.handle;
  if (patch.emoji !== undefined) acc.emoji = patch.emoji || acc.emoji;
  if (patch.pin !== undefined) {
    const p = String(patch.pin || '').trim();
    if (p && !/^\d{4}$/.test(p)) return { ok: false, error: '접속 코드(PIN)는 숫자 4자리로 입력해 주세요.' };
    acc.pin = p;
  }
  if (patch.handle !== undefined) {
    const h = String(patch.handle).trim().replace(/^@/, '');
    if (!/^[가-힣A-Za-z0-9_]{2,12}$/.test(h)) return { ok: false, error: '아이디는 한글·영문·숫자 2~12자로 만들어 주세요.' };
    if (h.toLowerCase() !== String(acc.handle || '').toLowerCase()) {
      const dup = findByHandle(h);
      if (dup && dup.id !== acc.id) return { ok: false, error: '이미 있는 아이디예요.' };
      // 핸들만 바꿀 뿐 내부 id·코인·내역·은행장·자리 연결은 그대로 둔다 (#15)
      acc.handle = h;
    }
  }
  save();
  return { ok: true, account: acc };
}

export function deleteAccount(id) {
  const st = load();
  const i = st.accounts.findIndex((a) => a.id === id);
  if (i < 0) return false;
  st.accounts.splice(i, 1);
  if (st.activeId === id) st.activeId = st.accounts[0] ? st.accounts[0].id : null;
  if (st.bankerId === id) st.bankerId = st.accounts[0] ? st.accounts[0].id : null;
  try { if (sessionStorage.getItem(ACTIVE_KEY) === id) sessionStorage.removeItem(ACTIVE_KEY); } catch (e) { /* ignore */ }
  save();
  return true;
}

export function balanceOf(id) { const a = getAccount(id); return a ? a.balance : 0; }

export function verifyPin(id, pin) {
  const a = getAccount(id);
  if (!a) return false;
  if (!a.pin) return true;
  return String(pin || '') === a.pin;
}

export function applyDelta(id, delta, memo = '', type = 'game', peer = null) {
  const acc = getAccount(id);
  if (!acc) return { ok: false, error: '계정 없음', delta: 0, balance: 0 };
  let d = Math.round(Number(delta) || 0);
  if (d < 0 && -d > acc.balance) d = -acc.balance;
  acc.balance += d;
  pushTx(acc, { ts: Date.now(), delta: d, type, memo, peer, bal: acc.balance });
  save();
  return { ok: true, delta: d, balance: acc.balance };
}

export function grant(id, amount, memo = '', type = 'bonus', peer = null) {
  const amt = Math.round(Number(amount) || 0);
  if (amt <= 0) return { ok: false, error: '금액을 확인해 주세요.' };
  return applyDelta(id, amt, memo, type, peer);
}

export function transfer({ from, to, amount, memo = '' }) {
  const amt = Math.round(Number(amount) || 0);
  const a = getAccount(from), b = getAccount(to);
  if (!a || !b) return { ok: false, error: '보내는 사람이나 받는 사람을 찾을 수 없어요.' };
  if (a.id === b.id) return { ok: false, error: '자기 자신에게는 보낼 수 없어요.' };
  if (!Number.isFinite(amt) || amt < 1) return { ok: false, error: '보낼 금액을 1코인 이상 입력해 주세요.' };
  if (amt > a.balance) return { ok: false, error: '잔액이 부족해요.' };
  a.balance -= amt;
  b.balance += amt;
  const m = String(memo || '').slice(0, 24);
  pushTx(a, { ts: Date.now(), delta: -amt, type: 'send', memo: m, peer: b.name, bal: a.balance });
  pushTx(b, { ts: Date.now(), delta: amt, type: 'receive', memo: m, peer: a.name, bal: b.balance });
  save();
  return { ok: true, amount: amt, balance: a.balance, fromName: a.name, toName: b.name };
}

// 온라인 방에서 다른 기기로 보낸 코인 반영 (보냄/받음)
export function applyExternalSend(id, amount, toName, memo = '') {
  const a = getAccount(id);
  const amt = Math.round(Number(amount) || 0);
  if (!a) return { ok: false, error: '계정 없음' };
  if (amt < 1) return { ok: false, error: '금액 오류' };
  if (amt > a.balance) return { ok: false, error: '잔액이 부족해요.' };
  a.balance -= amt;
  pushTx(a, { ts: Date.now(), delta: -amt, type: 'send', memo, peer: toName, bal: a.balance });
  save();
  return { ok: true, balance: a.balance };
}

export function applyExternalReceive(id, amount, fromName, memo = '', type = 'receive') {
  const a = getAccount(id);
  const amt = Math.round(Number(amount) || 0);
  if (!a || amt < 1) return { ok: false, error: '계정 없음' };
  a.balance += amt;
  pushTx(a, { ts: Date.now(), delta: amt, type, memo, peer: fromName, bal: a.balance });
  save();
  return { ok: true, balance: a.balance };
}

export function canRefill(id) { const a = getAccount(id); return !!a && a.balance < REFILL_THRESHOLD; }

export function claimRefill(id) {
  const a = getAccount(id);
  if (!a) return { ok: false, error: '계정 없음' };
  if (a.balance >= REFILL_THRESHOLD) return { ok: false, error: `잔액이 ${REFILL_THRESHOLD.toLocaleString()}코인 미만일 때만 받을 수 있어요.` };
  a.balance += REFILL_AMOUNT;
  pushTx(a, { ts: Date.now(), delta: REFILL_AMOUNT, type: 'refill', memo: '무료 파산 리필', peer: null, bal: a.balance });
  save();
  return { ok: true, amount: REFILL_AMOUNT, balance: a.balance };
}

export function txList(id) { const a = getAccount(id); return a ? a.tx : []; }

// --- 백업 / 복원 코드 ---
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function exportBackup(ids = null) {
  const list = (ids ? ids.map(getAccount).filter(Boolean) : accounts()).map((a) => ({
    handle: a.handle, name: a.name, emoji: a.emoji, pin: a.pin || '', balance: a.balance,
  }));
  const payload = { app: 'family-card-room', v: 1, exportedAt: new Date().toISOString(), accounts: list };
  return 'FCRW1-' + b64encode(JSON.stringify(payload));
}

export function importBackup(code) {
  let raw = String(code || '').trim();
  if (raw.startsWith('FCRW1-')) raw = raw.slice(6);
  let payload;
  try { payload = JSON.parse(b64decode(raw)); } catch (e) { return { ok: false, error: '백업 코드를 읽을 수 없어요. 코드를 다시 확인해 주세요.' }; }
  if (!payload || payload.app !== 'family-card-room' || !Array.isArray(payload.accounts)) {
    return { ok: false, error: '놀이방 백업 코드가 아니에요.' };
  }
  const st = load();
  const added = [], updated = [];
  for (const item of payload.accounts) {
    const h = String(item.handle || '').trim().replace(/^@/, '');
    if (!/^[가-힣A-Za-z0-9_]{2,12}$/.test(h)) continue;
    const bal = Math.max(0, Math.round(Number(item.balance) || 0));
    const ex = st.accounts.find((a) => String(a.handle || '').toLowerCase() === h.toLowerCase() || a.id.toLowerCase() === h.toLowerCase());
    if (ex) {
      const diff = bal - ex.balance;
      ex.balance = bal;
      if (item.name) ex.name = String(item.name).slice(0, 16);
      if (item.emoji) ex.emoji = item.emoji;
      if (item.pin) ex.pin = String(item.pin);
      pushTx(ex, { ts: Date.now(), delta: diff, type: 'backup', memo: '백업 코드로 복원', peer: null, bal: ex.balance });
      updated.push(ex.name);
    } else {
      const acc = {
        id: h, handle: h, name: String(item.name || h).slice(0, 16), emoji: item.emoji || '🙂',
        pin: /^\d{4}$/.test(String(item.pin || '')) ? String(item.pin) : '', balance: bal, createdAt: Date.now(), tx: [],
      };
      pushTx(acc, { ts: Date.now(), delta: bal, type: 'backup', memo: '백업 코드에서 복원', peer: null, bal });
      st.accounts.push(acc);
      if (!st.activeId) st.activeId = acc.id;
      added.push(acc.name);
    }
  }
  save();
  return { ok: true, added, updated };
}

export function resetAll() {
  state = { version: 1, accounts: [], activeId: null, bankerId: null };
  try { localStorage.removeItem(KEY); sessionStorage.removeItem(ACTIVE_KEY); } catch (e) { /* ignore */ }
  emit();
}

// ============================================================
// 🏦 은행장 (Banker / Treasurer)
// ============================================================
export const BANK_TX_TYPES = ['bank_mint', 'bank_reclaim', 'bank_adjust', 'bank_reset'];

/** 현재 은행장 계정 id (없거나 계정이 사라졌으면 null) */
export function getBankerId() {
  const st = load();
  if (st.bankerId && st.accounts.some((a) => a.id === st.bankerId)) return st.bankerId;
  return null;
}
export function getBanker() { const id = getBankerId(); return id ? getAccount(id) : null; }
export function isBanker(id) { return !!id && getBankerId() === id; }

/** 은행장 지정 (null 이면 해제). 계정이 있으면 그 계정이 은행장이 된다. */
export function setBanker(id) {
  const st = load();
  if (id === null || id === undefined || id === '') { st.bankerId = null; save(); return { ok: true, bankerId: null }; }
  if (!st.accounts.some((a) => a.id === id)) return { ok: false, error: '계정을 찾을 수 없어요.' };
  st.bankerId = id;
  save();
  return { ok: true, bankerId: id };
}

/** 은행장이 비어 있으면 첫 계정을 자동 지정 */
export function ensureBanker() {
  const st = load();
  if (!st.bankerId || !st.accounts.some((a) => a.id === st.bankerId)) {
    st.bankerId = st.accounts[0] ? st.accounts[0].id : null;
    save();
  }
  return st.bankerId;
}

/** 코인 지급(발행): 은행에서 새 코인을 찍어 준다 */
export function bankMint(targetId, amount, memo = '') {
  const amt = Math.round(Number(amount));
  if (!Number.isFinite(amt) || amt < 1) return { ok: false, error: '지급할 금액을 1코인 이상 입력해 주세요.' };
  const acc = getAccount(targetId);
  if (!acc) return { ok: false, error: '계정을 찾을 수 없어요.' };
  acc.balance += amt;
  pushTx(acc, { ts: Date.now(), delta: amt, type: 'bank_mint', memo: memo || '은행장 지급', peer: '은행', bal: acc.balance });
  save();
  return { ok: true, delta: amt, balance: acc.balance, name: acc.name };
}

/** 코인 회수(차감): 잔액 한도 안에서 뺏는다 (0 미만으로 내려가지 않음) */
export function bankReclaim(targetId, amount, memo = '') {
  const amt = Math.round(Number(amount));
  if (!Number.isFinite(amt) || amt < 1) return { ok: false, error: '회수할 금액을 1코인 이상 입력해 주세요.' };
  const acc = getAccount(targetId);
  if (!acc) return { ok: false, error: '계정을 찾을 수 없어요.' };
  const d = -Math.min(amt, acc.balance);
  acc.balance += d;
  pushTx(acc, { ts: Date.now(), delta: d, type: 'bank_reclaim', memo: memo || '은행장 회수', peer: '은행', bal: acc.balance });
  save();
  return { ok: true, delta: d, balance: acc.balance, name: acc.name };
}

/** 잔액 직접 맞추기: 실제 정산에 맞춰 잔액을 정확히 그 값으로 바꾼다 */
export function bankAdjust(targetId, newBalance, memo = '') {
  const nb = Math.round(Number(newBalance));
  if (!Number.isFinite(nb) || nb < 0) return { ok: false, error: '잔액은 0 이상의 숫자로 입력해 주세요.' };
  const acc = getAccount(targetId);
  if (!acc) return { ok: false, error: '계정을 찾을 수 없어요.' };
  const delta = nb - acc.balance;
  acc.balance = nb;
  pushTx(acc, { ts: Date.now(), delta, type: 'bank_adjust', memo: memo || '은행장 조정', peer: '은행', bal: acc.balance });
  save();
  return { ok: true, delta, balance: acc.balance, name: acc.name };
}

/** 새 판 초기화: 모든 가족의 잔액을 시작 금액으로 되돌린다 (기본 100,000) */
export function bankReset(startAmount = START_BALANCE, memo = '새 판 초기화') {
  const amt = Math.round(Number(startAmount));
  if (!Number.isFinite(amt) || amt < 0) return { ok: false, error: '시작 금액은 0 이상의 숫자로 입력해 주세요.' };
  const st = load();
  const changed = [];
  for (const acc of st.accounts) {
    const delta = amt - acc.balance;
    if (delta !== 0) {
      acc.balance = amt;
      pushTx(acc, { ts: Date.now(), delta, type: 'bank_reset', memo, peer: '은행', bal: acc.balance });
      changed.push({ id: acc.id, name: acc.name, delta });
    }
  }
  save();
  return { ok: true, amount: amt, count: changed.length, changed };
}

/** 전체 은행 장부: 모든 가족 계정의 은행/송금/보너스 기록을 최신순으로 */
export function bankLedger(limit = 60) {
  const types = new Set([...BANK_TX_TYPES, 'send', 'receive', 'bonus', 'refill']);
  const rows = [];
  accounts().forEach((acc) => {
    (acc.tx || []).forEach((t) => {
      if (types.has(t.type)) rows.push({ ...t, accountId: acc.id, name: acc.name, emoji: acc.emoji });
    });
  });
  rows.sort((a, b) => b.ts - a.ts);
  return rows.slice(0, Math.max(1, limit));
}

/** 가족별 손익 정산표: 현재 잔액과 기본 100,000 대비 손익 */
export function settlementSummary(baseline = START_BALANCE) {
  const raw = Number(baseline);
  const base = Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : START_BALANCE;
  const rows = accounts().map((a) => ({
    id: a.id, name: a.name, emoji: a.emoji, balance: a.balance, base,
    net: a.balance - base,
  }));
  const total = rows.reduce((s, r) => s + r.balance, 0);
  const netTotal = rows.reduce((s, r) => s + r.net, 0);
  return { baseline: base, rows, total, netTotal };
}

// ============================================================
// 🛰️ 서버(card.soocare.kr) 계정 미러 — 폰·태블릿이 같은 계정·코인·내역을 쓴다
// ============================================================
const LOCALBAK_KEY = 'fcr_wallet_local_v1';

function readLocalBackup() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCALBAK_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (e) { return []; }
}
function writeLocalBackup(list) {
  try { localStorage.setItem(LOCALBAK_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
}

/** 이 기기에만 있던(서버에 없는) 로컬 계정 목록 — 마이그레이션 후보 */
export function localBackupList() { return readLocalBackup(); }
export function removeLocalBackup(id) {
  writeLocalBackup(readLocalBackup().filter((x) => x.id !== id));
}

function fromServerAccount(sa) {
  return {
    id: sa.id,
    handle: sa.handle || sa.id,
    name: sa.name || sa.id,
    emoji: sa.avatar || sa.emoji || '🙂',
    pin: '',
    balance: Number.isFinite(Number(sa.balance)) ? Number(sa.balance) : 0,
    createdAt: sa.createdAt || Date.now(),
    updatedAt: sa.updatedAt || Date.now(),
    srv: true,
    tx: [],
  };
}

/** 서버 계정 목록으로 지갑을 교체한다. 이 기기에만 있던 로컬 계정은 백업해 둔다(코인 보존). */
export function replaceWithServerAccounts(serverAccounts, bankerId, opts = {}) {
  const st = load();
  const list = Array.isArray(serverAccounts) ? serverAccounts : [];
  const serverIds = new Set(list.map((a) => a.id));
  // 1) 서버에 없는 로컬 계정은 백업 목록으로 보관 (마이그레이션 도우미에서 다시 꺼내 쓴다)
  const localOnly = st.accounts.filter((a) => !a.srv && !serverIds.has(a.id));
  if (localOnly.length) {
    const cur = readLocalBackup();
    const map = new Map(cur.map((x) => [x.id, x]));
    for (const a of localOnly) {
      map.set(a.id, { id: a.id, handle: a.handle, name: a.name, emoji: a.emoji, pin: a.pin || '', balance: a.balance });
    }
    writeLocalBackup([...map.values()]);
  }
  // 2) 서버 계정으로 교체 (이미 서버로 옮긴 계정은 백업에서 제거)
  const prevActive = st.activeId;
  st.accounts = list.map(fromServerAccount);
  if (readLocalBackup().some((b) => serverIds.has(b.id))) {
    writeLocalBackup(readLocalBackup().filter((b) => !serverIds.has(b.id)));
  }
  // 3) 은행장 · 대표 계정
  st.bankerId = bankerId || (st.accounts[0] ? st.accounts[0].id : null);
  const want = opts.activeId || prevActive;
  st.activeId = (want && st.accounts.some((a) => a.id === want)) ? want : (st.accounts[0] ? st.accounts[0].id : null);
  save();
  return st.accounts;
}

/** 서버에서 바뀐 계정만 합친다 (송금·리필·은행장·프로필·WS wallet 방송) */
export function mergeServerAccounts(list, bankerId) {
  const st = load();
  for (const sa of Array.isArray(list) ? list : []) {
    if (!sa || !sa.id) continue;
    let a = st.accounts.find((x) => x.id === sa.id);
    if (!a) {
      a = fromServerAccount(sa);
      st.accounts.push(a);
    } else {
      a.srv = true;
      a.handle = sa.handle || a.handle || a.id;
      a.name = sa.name || a.name;
      a.emoji = sa.avatar || sa.emoji || a.emoji;
      if (Number.isFinite(Number(sa.balance))) a.balance = Number(sa.balance);
      a.updatedAt = sa.updatedAt || a.updatedAt;
    }
  }
  if (bankerId !== undefined && bankerId !== null) st.bankerId = bankerId;
  save();
  return st.accounts;
}

/** 서버 원장(최신순)을 계정별 입출금 내역(tx)으로 채운다 */
export function applyServerLedger(ledger) {
  const st = load();
  const byId = new Map(st.accounts.map((a) => [a.id, a]));
  for (const a of st.accounts) if (a.srv) a.tx = [];
  for (const row of Array.isArray(ledger) ? ledger : []) {
    const acc = byId.get(row.accountId);
    if (!acc) continue;
    acc.tx.push({ ts: row.ts, delta: row.delta, type: row.type, memo: row.memo || '', peer: row.peer || null, bal: row.balanceAfter });
  }
  for (const a of st.accounts) {
    if (!a.srv) continue;
    a.tx.sort((x, y) => y.ts - x.ts);
    if (a.tx.length > 80) a.tx.length = 80;
  }
  save();
}

export function isServerAccount(id) { const a = getAccount(id); return !!(a && a.srv); }
