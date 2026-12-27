// cards.js — 표준 52장 + 조커 2장 인라인 SVG 렌더러
import { esc } from './core.js';

export const SUITS = {
  S: { sym: '♠', name: '스페이드', color: '#3E3229' },
  H: { sym: '♥', name: '하트', color: '#E5484D' },
  D: { sym: '♦', name: '다이아', color: '#E5713F' },
  C: { sym: '♣', name: '클럽', color: '#3E3229' },
};
export const SUIT_ORDER = ['S', 'H', 'D', 'C'];
export const RANK_LABEL = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const FACE_EMOJI = { 11: '🤴', 12: '👸', 13: '👑' };

export const BJ = { id: 'BJ', r: 0, s: 'BJ', name: '흑조커', joker: 'black' };
export const CJ = { id: 'CJ', r: 0, s: 'CJ', name: '컬러조커', joker: 'color' };

export function makeCard(r, s) {
  const label = RANK_LABEL[r];
  return { id: `${label}${s}`, r, s, name: `${SUITS[s].sym}${label}`, label };
}
const CARD_MAP = {};
for (const s of SUIT_ORDER) for (let r = 2; r <= 14; r++) { const c = makeCard(r, s); CARD_MAP[c.id] = c; }
CARD_MAP.BJ = BJ; CARD_MAP.CJ = CJ;

export function getCard(id) { return CARD_MAP[id]; }

export function deck52() {
  const out = [];
  for (const s of SUIT_ORDER) for (let r = 2; r <= 14; r++) out.push(`${RANK_LABEL[r]}${s}`);
  return out;
}

export function deck54() { return [...deck52(), 'BJ', 'CJ']; }

export function cardName(id) {
  const c = typeof id === 'string' ? CARD_MAP[id] : id;
  if (!c) return '?';
  if (c.joker) return c.name;
  return `${SUITS[c.s].sym}${RANK_LABEL[c.r]}`;
}

export function cardSVG(cardOrId) {
  const card = typeof cardOrId === 'string' ? CARD_MAP[cardOrId] : cardOrId;
  if (!card) return '';
  if (card.joker) {
    const dark = card.joker === 'black';
    const bg = dark ? '#3F3A52' : '#FFF4D6';
    const fg = dark ? '#FFF4D6' : '#7C6BD6';
    const stroke = dark ? '#2B2740' : '#F2B705';
    return `<svg class="psvg" viewBox="0 0 120 168" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(card.name)}">
      <rect x="1.5" y="1.5" width="117" height="165" rx="13" fill="${bg}" stroke="${stroke}" stroke-width="3"/>
      ${dark ? '' : `<rect x="7" y="7" width="106" height="154" rx="9" fill="none" stroke="#E5484D" stroke-width="2" stroke-dasharray="5 4"/>`}
      <text x="60" y="92" text-anchor="middle" font-size="52">🃏</text>
      <text x="60" y="132" text-anchor="middle" font-size="20" font-weight="900" fill="${fg}" font-family="system-ui, sans-serif" letter-spacing="2">JOKER</text>
      <text x="60" y="152" text-anchor="middle" font-size="12" font-weight="800" fill="${fg}" font-family="system-ui, sans-serif">${dark ? '흑조커 +5' : '컬러조커 +7'}</text>
    </svg>`;
  }
  const su = SUITS[card.s];
  if (!su) return '';
  const label = RANK_LABEL[card.r] != null ? String(RANK_LABEL[card.r]) : '?';
  const isFace = card.r >= 11 && card.r <= 13;   // J·Q·K 얼굴 카드만
  const isAce = card.r === 14;                   // A는 큰 무늬 글자를 가운데에 (이전엔 'undefined' 글자가 뚫렸었음)
  const center = isFace
    ? `<text x="60" y="86" text-anchor="middle" font-size="40">${FACE_EMOJI[card.r] || ''}</text>
       <text x="60" y="140" text-anchor="middle" font-size="46" font-weight="900" fill="${su.color}" font-family="system-ui, sans-serif">${su.sym}</text>`
    : `<text x="60" y="${isAce ? 113 : 110}" text-anchor="middle" font-size="${isAce ? 80 : (label === '10' ? 56 : 64)}" font-weight="900" fill="${su.color}" font-family="system-ui, sans-serif">${su.sym}</text>`;
  // 모서리 인덱스(숫자+무늬): 왼쪽 위와 180° 돌린 오른쪽 아래에 같은 좌표로 그려 '10' 두 글자도 카드 안에 여유있게 들어온다
  const corner = `<text x="12" y="34" font-size="26" font-weight="900" fill="${su.color}" font-family="system-ui, sans-serif">${label}</text>
    <text x="12" y="56" font-size="21" fill="${su.color}" font-family="system-ui, sans-serif">${su.sym}</text>`;
  return `<svg class="psvg" viewBox="0 0 120 168" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(card.name)}">
    <rect x="1.5" y="1.5" width="117" height="165" rx="13" fill="#FFFFFF" stroke="#E6D6C4" stroke-width="3"/>
    ${corner}
    <g transform="translate(120 168) rotate(180)">${corner}</g>
    ${center}
  </svg>`;
}

export function cardBackSVG(cls = '') {
  return `<svg class="psvg ${cls}" viewBox="0 0 120 168" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="카드 뒷면">
    <rect x="1.5" y="1.5" width="117" height="165" rx="13" fill="#8FBF9F" stroke="#6FA37F" stroke-width="3"/>
    <rect x="8" y="8" width="104" height="152" rx="8" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="6 5" opacity=".8"/>
    <circle cx="60" cy="84" r="27" fill="#fff" opacity=".25"/>
    <text x="60" y="95" text-anchor="middle" font-size="30">🍀</text>
    <circle cx="28" cy="30" r="7" fill="#fff" opacity=".25"/>
    <circle cx="92" cy="138" r="7" fill="#fff" opacity=".25"/>
  </svg>`;
}

// 표준 카드 한 장 래퍼 (카드 뒷면이면 hidden=true)
export function pCard(cardOrId, opts = {}) {
  const inner = opts.hidden ? cardBackSVG() : cardSVG(cardOrId);
  const cls = opts.cls ? ` ${opts.cls}` : '';
  const mark = opts.mark ? `<span class="pcard-mark">${opts.mark}</span>` : '';
  return `<span class="pcard${cls}">${inner}${mark}</span>`;
}

// --- 블랙잭/하이로우용 값 계산 ---
export function rankOf(cardOrId) {
  const c = typeof cardOrId === 'string' ? CARD_MAP[cardOrId] : cardOrId;
  return c ? c.r : 0;
}

export function bjValue(cards) {
  let total = 0, aces = 0;
  for (const c of cards) {
    const r = rankOf(c);
    if (r === 14) { aces++; total += 11; }
    else if (r >= 10) total += 10;
    else total += r;
  }
  let soft = aces > 0;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  soft = aces > 0; // 아직 11로 세는 에이스가 있으면 소프트
  return { total, soft };
}
