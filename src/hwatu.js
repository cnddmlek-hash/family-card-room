// hwatu.js — 화투 48장 데이터 + 인라인 SVG 렌더러 (외부 이미지 없음)
import { esc } from './core.js';

export const MONTH_META = {
  1: { name: '송학', plant: '🌲', color: '#E5615B', soft: '#FFE4DF' },
  2: { name: '매조', plant: '🌸', color: '#E86C9B', soft: '#FFE4EE' },
  3: { name: '벚꽃', plant: '🌸', color: '#EF8CB3', soft: '#FFE7F1' },
  4: { name: '흑싸리', plant: '🌿', color: '#4E9F6B', soft: '#E0F3E5' },
  5: { name: '난초', plant: '🪻', color: '#7C6BD6', soft: '#ECE8FF' },
  6: { name: '모란', plant: '🌺', color: '#E0559A', soft: '#FFE3F0' },
  7: { name: '홍싸리', plant: '🍂', color: '#D9773D', soft: '#FFE9DC' },
  8: { name: '공산', plant: '🌕', color: '#5B7FC7', soft: '#E3EBFF' },
  9: { name: '국진', plant: '🌼', color: '#C99600', soft: '#FFF3D0' },
  10: { name: '단풍', plant: '🍁', color: '#D64B3C', soft: '#FFE4DF' },
  11: { name: '오동', plant: '🪷', color: '#8A6FD1', soft: '#EEE8FF' },
  12: { name: '비', plant: '☔', color: '#4F9A8F', soft: '#DFF4F0' },
};

// 월별 4장: [종류, 띠색, 그림, 표기]
const SPEC = {
  1: [['gwang', null, '🦢', '광'], ['tti', 'hong', null, '홍단'], ['pi', null, '🌲', '피'], ['pi', null, '🌲', '피']],
  2: [['yeol', null, '🐤', '열끗'], ['tti', 'hong', null, '홍단'], ['pi', null, '🌸', '피'], ['pi', null, '🌸', '피']],
  3: [['gwang', null, '🌸', '광'], ['tti', 'hong', null, '홍단'], ['pi', null, '🌸', '피'], ['pi', null, '🌸', '피']],
  4: [['yeol', null, '🐦', '열끗'], ['tti', 'cho', null, '초단'], ['pi', null, '🌿', '피'], ['pi', null, '🌿', '피']],
  5: [['yeol', null, '🌉', '열끗'], ['tti', 'cho', null, '초단'], ['pi', null, '🪻', '피'], ['pi', null, '🪻', '피']],
  6: [['yeol', null, '🦋', '열끗'], ['tti', 'cheong', null, '청단'], ['pi', null, '🌺', '피'], ['pi', null, '🌺', '피']],
  7: [['yeol', null, '🐗', '열끗'], ['tti', 'cho', null, '초단'], ['pi', null, '🍂', '피'], ['pi', null, '🍂', '피']],
  8: [['gwang', null, '🌕', '광'], ['yeol', null, '🪿', '열끗'], ['pi', null, '🌾', '피'], ['pi', null, '🌾', '피']],
  9: [['yeol', null, '🍶', '열끗'], ['tti', 'cheong', null, '청단'], ['pi', null, '🌼', '피'], ['pi', null, '🌼', '피']],
  10: [['yeol', null, '🦌', '열끗'], ['tti', 'cheong', null, '청단'], ['pi', null, '🍁', '피'], ['pi', null, '🍁', '피']],
  11: [['gwang', null, '🦚', '광'], ['ssangpi', null, '🪷', '쌍피'], ['pi', null, '🪷', '피'], ['pi', null, '🪷', '피']],
  12: [['gwang', null, '☔', '광'], ['yeol', null, '🐦', '열끗'], ['tti', 'bi', null, '비띠'], ['ssangpi', null, '⚡', '쌍피']],
};

export const HWATU = [];
export const HWATU_BY_ID = {};
for (let m = 1; m <= 12; m++) {
  SPEC[m].forEach((sp, i) => {
    const [kind, sub, emoji, label] = sp;
    const card = {
      id: `${m}-${i}`, m, idx: i, kind, sub: sub || null, emoji: emoji || MONTH_META[m].plant,
      label, mname: MONTH_META[m].name,
      name: `${m}월 ${MONTH_META[m].name} ${label}`,
    };
    HWATU.push(card);
    HWATU_BY_ID[card.id] = card;
  });
}

export const getHwatu = (id) => HWATU_BY_ID[id];
export const hwatuById = getHwatu;

export function fullDeck48() { return HWATU.map((c) => c.id); }
export function seotdaDeck20() {
  const ids = [];
  for (let m = 1; m <= 10; m++) {
    const cards = HWATU.filter((c) => c.m === m);
    const gwang = cards.find((c) => c.kind === 'gwang');
    const yeol = cards.find((c) => c.kind === 'yeol');
    const pi = cards.find((c) => c.kind === 'pi');
    if (m === 8) ids.push(gwang.id, yeol.id);       // 8월: 광 + 열(기러기)
    else ids.push((gwang || yeol).id, pi.id);        // 1~7,9,10월: 광(없으면 열) + 피
  }
  return ids;
}

const RIBBON = { hong: '#E5484D', cho: '#F08A3C', cheong: '#3B82C4', bi: '#6A9A84' };
const RIBBON_HANJA = { hong: '洪', cheong: '淸', cho: '短' };

export function hwatuSVG(card, opts = {}) {
  const meta = MONTH_META[card.m];
  const c = meta.color;
  const soft = meta.soft;
  const extraCls = opts.cls ? ` ${opts.cls}` : '';
  let center = '';
  let kindBadge = card.label;
  let badgeColor = c;

  if (card.kind === 'tti') {
    const rb = RIBBON[card.sub] || c;
    badgeColor = rb;
    kindBadge = card.label;
    center = `
      <rect x="36" y="54" width="48" height="96" rx="8" fill="${rb}"/>
      <rect x="36" y="54" width="48" height="14" rx="8" fill="#ffffff" opacity=".32"/>
      <path d="M36 146 L60 153 L84 146 L84 158 L60 165 L36 158 Z" fill="${rb}" opacity=".8"/>
      ${card.sub === 'bi'
        ? `<text x="60" y="98" text-anchor="middle" font-size="24">🌿</text>`
        : `<text x="60" y="112" text-anchor="middle" font-size="26" font-weight="900" fill="#fff">${RIBBON_HANJA[card.sub] || '短'}</text>`}
    `;
  } else if (card.kind === 'ssangpi') {
    badgeColor = '#4E9F6B';
    center = `
      <text x="60" y="100" text-anchor="middle" font-size="44">${card.emoji}</text>
      <rect x="18" y="112" width="84" height="34" rx="17" fill="${c}"/>
      <text x="60" y="136" text-anchor="middle" font-size="19" font-weight="900" fill="#fff">×2 쌍피</text>`;
  } else if (card.kind === 'pi') {
    badgeColor = '#7FAE8D';
    center = `
      <text x="60" y="116" text-anchor="middle" font-size="48" opacity=".92">${card.emoji}</text>`;
  } else if (card.kind === 'gwang') {
    badgeColor = '#D99A00';
    center = `
      <circle cx="60" cy="100" r="38" fill="#FFE28A" opacity=".9"/>
      <circle cx="60" cy="100" r="38" fill="none" stroke="#F2B705" stroke-width="3" stroke-dasharray="5 6"/>
      <text x="60" y="120" text-anchor="middle" font-size="54">${card.emoji}</text>`;
  } else { // 열끗
    badgeColor = '#7C6BD6';
    center = `
      <circle cx="60" cy="100" r="36" fill="#ffffff" opacity=".75"/>
      <circle cx="60" cy="100" r="36" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="4 5"/>
      <text x="60" y="119" text-anchor="middle" font-size="50">${card.emoji}</text>`;
  }

  const godeuri = card.kind === 'yeol' && [2, 4, 8].includes(card.m);
  const gukjin = card.kind === 'yeol' && card.m === 9;
  const star = godeuri ? `<text x="96" y="66" text-anchor="middle" font-size="17">⭐</text>` : '';

  return `<svg class="hsvg${extraCls}" viewBox="0 0 120 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(card.name)}">
    <rect x="1.5" y="1.5" width="117" height="197" rx="14" fill="#FFFDF6" stroke="${c}" stroke-width="3"/>
    <rect x="7" y="7" width="106" height="186" rx="10" fill="${soft}" opacity=".75"/>
    <circle cx="26" cy="28" r="17" fill="${c}"/>
    <text x="26" y="35.5" text-anchor="middle" font-size="21" font-weight="900" fill="#fff" font-family="system-ui, sans-serif">${card.m}</text>
    <rect x="66" y="11" width="46" height="30" rx="10" fill="${badgeColor}"/>
    <text x="89" y="32" text-anchor="middle" font-size="15" font-weight="800" fill="#fff" font-family="system-ui, sans-serif">${esc(kindBadge)}</text>
    ${star}
    ${center}
    <rect x="10" y="160" width="100" height="25" rx="12.5" fill="#fff" opacity=".85" stroke="${c}" stroke-width="1.5"/>
    <text x="60" y="177.5" text-anchor="middle" font-size="13" font-weight="800" fill="#5B4A3C" font-family="system-ui, sans-serif">${esc(meta.name)} ${esc(card.kind === 'yeol' ? '열끗' : card.kind === 'gwang' ? '광' : card.label)}</text>
  </svg>`;
}

export function hwatuBackSVG(opts = {}) {
  const extraCls = opts.cls ? ` ${opts.cls}` : '';
  return `<svg class="hsvg${extraCls}" viewBox="0 0 120 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="카드 뒷면">
    <rect x="1.5" y="1.5" width="117" height="197" rx="14" fill="#FF9E8E" stroke="#F0796B" stroke-width="3"/>
    <rect x="9" y="9" width="102" height="182" rx="9" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="6 6" opacity=".75"/>
    <circle cx="34" cy="42" r="10" fill="#fff" opacity=".35"/>
    <circle cx="86" cy="158" r="10" fill="#fff" opacity=".35"/>
    <circle cx="60" cy="100" r="30" fill="#fff" opacity=".28"/>
    <text x="60" y="113" text-anchor="middle" font-size="34">🃏</text>
  </svg>`;
}

// 카드 한 장을 감싸는 공통 마크업 (버튼으로 쓰려면 data-act를 밖에서 감싼다)
export function hwCard(cardId, inner = '') {
  const c = typeof cardId === 'string' ? getHwatu(cardId) : cardId;
  return `<span class="hcard">${hwatuSVG(c)}${inner}</span>`;
}
