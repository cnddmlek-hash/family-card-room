// gamemanage.js — 관리자(은행장) 게임별 켜기/끄기 스위치 (fcr-v10)
//  · 꺼 둔 게임 id 목록을 localStorage(fcr_disabled_games_v1)에 저장
//  · 온라인 방에서는 방장(또는 은행장)이 disabledGames 목록을 방 상태에 포함해 방송 → 전 참가자 로비에 실시간 적용
//  · 꺼진 게임: 일반 로비에선 숨김(관리자 화면엔 '꺼짐' 배지) · 시작 모달/시작 요청에서 차단
export const DISABLED_KEY = 'fcr_disabled_games_v1';
export const DISABLED_MSG = '현재 관리자가 잠시 꺼 둔 게임이에요';

// 꺼진 게임 목록 정리 (중복 제거 · 실제 있는 게임 id만 · 배열 순서는 GAMES 순서)
export function normalizeDisabled(list, validIds) {
  const valid = Array.isArray(validIds) ? validIds : null;
  const set = new Set();
  for (const id of Array.isArray(list) ? list : []) {
    const s = String(id == null ? '' : id).trim();
    if (!s) continue;
    if (valid && !valid.includes(s)) continue;
    set.add(s);
  }
  if (valid) return valid.filter((id) => set.has(id));
  return [...set];
}

export function parseDisabled(raw, validIds) {
  try { return normalizeDisabled(JSON.parse(raw || '[]'), validIds); } catch (e) { return []; }
}

export function serializeDisabled(list) {
  return JSON.stringify(Array.isArray(list) ? [...new Set(list)] : []);
}

export function isDisabledGame(list, id) {
  return Array.isArray(list) && list.includes(id);
}

export function toggleDisabled(list, id) {
  const cur = Array.isArray(list) ? list.slice() : [];
  return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
}

// 로비에 보여 줄 게임 — showAll(관리자)이면 전부, 아니면 꺼진 게임을 뺀다
export function visibleGames(games, disabled, showAll) {
  if (showAll) return games.slice();
  return games.filter((g) => !isDisabledGame(disabled, g.id));
}

export function countDisabled(list) {
  return Array.isArray(list) ? new Set(list).size : 0;
}

export function loadDisabled(storage, validIds) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return [];
    return parseDisabled(storage.getItem(DISABLED_KEY), validIds);
  } catch (e) { return []; }
}

export function saveDisabled(storage, list) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(DISABLED_KEY, serializeDisabled(list));
    return true;
  } catch (e) { return false; }
}
