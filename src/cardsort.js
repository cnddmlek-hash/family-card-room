// cardsort.js — 손패 표시 정렬 (fcr-v9)
//  · 고스톱: 기본(딜링 순) → 월순(1~12) → 광·열·띠·피 순
//  · 원카드·도둑잡기·훌라·세븐포커: 무늬순(♠♥♦♣) ↔ 숫자순(A~K)
//  · 정렬 상태는 이 기기(localStorage)의 '표시용' 설정일 뿐 — 게임 엔진 상태·차례·카드 유효성(isPlayable 등)은
//    절대 건드리지 않는다. view.myHand 같은 원본 배열은 그대로 두고, 렌더링할 때만 복사해서 정렬한다.
import { esc } from './core.js';
import { getCard, SUIT_ORDER } from './cards.js';
import { getHwatu } from './hwatu.js';

const KEY = (gameId) => `fcr_cardsort_${gameId}_v1`;

const STANDARD_MODES = [
  { v: 'suit', label: '무늬순(♠♥♦♣)' },
  { v: 'num', label: '숫자순(A~K)' },
];

export const SORT_MODES = {
  gostop: [
    { v: 'deal', label: '기본(딜링 순)' },
    { v: 'month', label: '월순(1~12)' },
    { v: 'kind', label: '광·열·띠·피 순' },
  ],
  onecard: STANDARD_MODES,
  oldmaid: STANDARD_MODES,
  hula: STANDARD_MODES,
  sevenpoker: STANDARD_MODES,
};

export function sortModesFor(gameId) { return SORT_MODES[gameId] || null; }

export function getSortMode(gameId) {
  const modes = SORT_MODES[gameId];
  if (!modes) return null;
  let v = null;
  try { v = localStorage.getItem(KEY(gameId)); } catch (e) { v = null; }
  return modes.some((m) => m.v === v) ? v : modes[0].v;
}

export function setSortMode(gameId, v) {
  const modes = SORT_MODES[gameId];
  if (!modes || !modes.some((m) => m.v === v)) return getSortMode(gameId);
  try { localStorage.setItem(KEY(gameId), v); } catch (e) { /* ignore */ }
  return v;
}

export function cycleSortMode(gameId) {
  const modes = SORT_MODES[gameId];
  if (!modes) return null;
  const cur = getSortMode(gameId);
  const i = modes.findIndex((m) => m.v === cur);
  const next = modes[(i + 1) % modes.length].v;
  try { localStorage.setItem(KEY(gameId), next); } catch (e) { /* ignore */ }
  return next;
}

export function sortModeLabel(gameId, mode = getSortMode(gameId)) {
  const modes = SORT_MODES[gameId] || [];
  const m = modes.find((x) => x.v === mode);
  return m ? m.label : '';
}

// ---- 표준 카드(52장+조커) 정렬 키 ----
// 무늬순: ♠ → ♥ → ♦ → ♣, 같은 무늬 안은 A → K
// 숫자순: A → 2 → … → 10 → J → Q → K, 같은 숫자 안은 ♠ → ♥ → ♦ → ♣
// 조커는 항상 맨 뒤.
export function stdSortKey(id, mode = 'suit') {
  const c = getCard(id);
  if (!c) return [99, 99, 99];
  if (c.joker) return [98, 98, c.joker === 'black' ? 1 : 2];
  const sIdx = SUIT_ORDER.indexOf(c.s);
  const rIdx = c.r === 14 ? 1 : c.r; // A를 1로 놓고 A~K 순서
  return mode === 'num' ? [rIdx, sIdx, 0] : [sIdx, rIdx, 0];
}

// ---- 화투 카드 정렬 키 ----
// 월순: 1월 → 12월 (보너스 쌍피는 맨 뒤)
// 광·열·띠·피 순: 광 → 열끗 → 띠 → 쌍피 → 피 → 보너스, 같은 종류 안은 월순
export function hwatuSortKey(id, mode = 'month') {
  const h = getHwatu(id);
  if (!h) return [999, 999, 999];
  const bonus = h.kind === 'bonus' || h.bonus === true;
  const month = bonus ? 99 : h.m;
  if (mode === 'month') return [month, h.idx ?? 0, 0];
  const kindRank = { gwang: 0, yeol: 1, tti: 2, ssangpi: 3, pi: 4, bonus: 5 }[h.kind] ?? 6;
  return [kindRank, month, h.idx ?? 0];
}

function cmpKey(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// 표준 카드 배열(id[])을 표시용으로 정렬한 새 배열 반환 (원본 불변)
export function sortStandardCards(cards, mode = 'suit') {
  const arr = (cards || []).slice();
  if (mode !== 'suit' && mode !== 'num') return arr;
  return arr.sort((a, b) => cmpKey(stdSortKey(a, mode), stdSortKey(b, mode)));
}

// 화투 카드 배열(id[])을 표시용으로 정렬한 새 배열 반환 (원본 불변)
export function sortHwatuCards(cards, mode = 'deal') {
  const arr = (cards || []).slice();
  if (mode !== 'month' && mode !== 'kind') return arr; // 'deal' = 딜링 순 그대로
  return arr.sort((a, b) => cmpKey(hwatuSortKey(a, mode), hwatuSortKey(b, mode)));
}

// 게임 id에 맞는 정렬을 적용한 표시용 복사본
export function sortHandForDisplay(gameId, cards, mode = getSortMode(gameId)) {
  if (gameId === 'gostop') return sortHwatuCards(cards, mode || 'deal');
  return sortStandardCards(cards, mode || 'suit');
}

// 손패 라벨 옆에 붙는 콤팩트한 ⇄ 정리 버튼 (누를 때마다 정렬 기준 토글)
export function sortButtonHtml(gameId) {
  const modes = SORT_MODES[gameId];
  if (!modes) return '';
  const mode = getSortMode(gameId);
  const label = sortModeLabel(gameId, mode);
  return `<button type="button" class="sort-btn" data-sort-toggle="${esc(gameId)}" aria-label="손패 정렬 바꾸기 — 지금 ${esc(label)}" title="누를 때마다 정렬 기준이 바뀌어요 (내 화면에만 적용)">⇄ 정리 · ${esc(label)}</button>`;
}
