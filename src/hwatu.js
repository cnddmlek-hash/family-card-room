// hwatu.js — 화투 48장 데이터 + 전통 화투패 이미지(SVG) 렌더러 + 보너스 쌍피 3장
// 전통 그림: Wikimedia Commons Category:SVG_Hwatu (Louie Mantia / Marcus Richert, CC BY-SA 4.0)
// 경유: ctbot000/go-stop-game assets/cards — 자세한 출처는 ATTRIBUTION.md
// 카드 앞면은 assets/hwatu/*.svg 파일을 <img>로 그리고, 월 숫자 배지·족보 표시는 HTML로 얹는다.
import { esc } from './core.js';

export const HWATU_BASE = './assets/hwatu';
export const HWATU_RATIO = '103.2 / 168.2';
export const MAX_BONUS_CARDS = 3;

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

// 월별 4장: [종류, 띠색, 표기, 전통 그림 파일]
// 파일 이름은 ctbot000/go-stop-game 의 원본 이름을 그대로 쓴다 (그림은 수정하지 않음).
const SPEC = {
  1: [['gwang', null, '광', 'm01-gwang.svg'], ['tti', 'hong', '홍단', 'm01-tti.svg'], ['pi', null, '피', 'm01-pi1.svg'], ['pi', null, '피', 'm01-pi2.svg']],
  2: [['yeol', null, '열끗', 'm02-yeol.svg'], ['tti', 'hong', '홍단', 'm02-tti.svg'], ['pi', null, '피', 'm02-pi1.svg'], ['pi', null, '피', 'm02-pi2.svg']],
  3: [['gwang', null, '광', 'm03-gwang.svg'], ['tti', 'hong', '홍단', 'm03-tti.svg'], ['pi', null, '피', 'm03-pi1.svg'], ['pi', null, '피', 'm03-pi2.svg']],
  4: [['yeol', null, '열끗', 'm04-yeol.svg'], ['tti', 'cho', '초단', 'm04-tti.svg'], ['pi', null, '피', 'm04-pi1.svg'], ['pi', null, '피', 'm04-pi2.svg']],
  5: [['yeol', null, '열끗', 'm05-yeol.svg'], ['tti', 'cho', '초단', 'm05-tti.svg'], ['pi', null, '피', 'm05-pi1.svg'], ['pi', null, '피', 'm05-pi2.svg']],
  6: [['yeol', null, '열끗', 'm06-yeol.svg'], ['tti', 'cheong', '청단', 'm06-tti.svg'], ['pi', null, '피', 'm06-pi1.svg'], ['pi', null, '피', 'm06-pi2.svg']],
  7: [['yeol', null, '열끗', 'm07-yeol.svg'], ['tti', 'cho', '초단', 'm07-tti.svg'], ['pi', null, '피', 'm07-pi1.svg'], ['pi', null, '피', 'm07-pi2.svg']],
  8: [['gwang', null, '광', 'm08-gwang.svg'], ['yeol', null, '열끗', 'm08-yeol.svg'], ['pi', null, '피', 'm08-pi1.svg'], ['pi', null, '피', 'm08-pi2.svg']],
  9: [['yeol', null, '열끗', 'm09-yeol.svg'], ['tti', 'cheong', '청단', 'm09-tti.svg'], ['pi', null, '피', 'm09-pi1.svg'], ['pi', null, '피', 'm09-pi2.svg']],
  10: [['yeol', null, '열끗', 'm10-yeol.svg'], ['tti', 'cheong', '청단', 'm10-tti.svg'], ['pi', null, '피', 'm10-pi1.svg'], ['pi', null, '피', 'm10-pi2.svg']],
  11: [['gwang', null, '광', 'm11-gwang.svg'], ['ssangpi', null, '쌍피', 'm11-ssang.svg'], ['pi', null, '피', 'm11-pi1.svg'], ['pi', null, '피', 'm11-pi2.svg']],
  12: [['gwang', null, '광', 'm12-gwang.svg'], ['yeol', null, '열끗', 'm12-yeol.svg'], ['tti', 'bi', '비띠', 'm12-tti.svg'], ['ssangpi', null, '쌍피', 'm12-ssang.svg']],
};

export const HWATU = [];
export const HWATU_BY_ID = {};
for (let m = 1; m <= 12; m++) {
  SPEC[m].forEach((sp, i) => {
    const [kind, sub, label, img] = sp;
    const card = {
      id: `${m}-${i}`, m, idx: i, kind, sub: sub || null,
      label, mname: MONTH_META[m].name, img,
      name: `${m}월 ${MONTH_META[m].name} ${label}`,
    };
    HWATU.push(card);
    HWATU_BY_ID[card.id] = card;
  });
}

// 보너스 쌍피 3장 (고스톱 전용 — 섯다 20장에는 절대 넣지 않는다). 각 2피.
export const BONUS_CARDS = [
  { id: 'b-0', m: 0, idx: 0, kind: 'bonus', bonus: true, sub: null, label: '보너스', mname: '보너스', name: '보너스 쌍피', img: 'b-0.svg', piValue: 2 },
  { id: 'b-1', m: 0, idx: 1, kind: 'bonus', bonus: true, sub: null, label: '보너스', mname: '보너스', name: '보너스 쌍피', img: 'b-1.svg', piValue: 2 },
  { id: 'b-2', m: 0, idx: 2, kind: 'bonus', bonus: true, sub: null, label: '보너스', mname: '보너스', name: '보너스 쌍피', img: 'b-2.svg', piValue: 2 },
];
export const BONUS_IDS = BONUS_CARDS.map((c) => c.id);
for (const b of BONUS_CARDS) HWATU_BY_ID[b.id] = b;

export const getHwatu = (id) => HWATU_BY_ID[id];
export const hwatuById = getHwatu;
export function isBonusCard(card) {
  const c = typeof card === 'string' ? getHwatu(card) : card;
  return !!c && (c.kind === 'bonus' || c.bonus === true);
}

export function fullDeck48() { return HWATU.map((c) => c.id); }
// 고스톱 덱: 전통 48장 + 보너스 쌍피(기본 3장, 0~3장 설정 가능) = 최대 51장
export function goStopDeck(bonusCount = MAX_BONUS_CARDS) {
  let n = MAX_BONUS_CARDS;
  if (bonusCount !== undefined && bonusCount !== null && bonusCount !== '') {
    const raw = Number(bonusCount);
    n = Number.isFinite(raw) ? Math.max(0, Math.min(MAX_BONUS_CARDS, Math.floor(raw))) : MAX_BONUS_CARDS;
  }
  return [...fullDeck48(), ...BONUS_IDS.slice(0, n)];
}
export function fullDeck51() { return goStopDeck(MAX_BONUS_CARDS); }

// 섯다 20장: 1~10월에서만 (보너스 카드 절대 없음)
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

export function hwatuImgSrc(card) {
  const c = typeof card === 'string' ? getHwatu(card) : card;
  return c ? `${HWATU_BASE}/${c.img}` : '';
}

// 카드 앞면 마크업: 전통 그림 <img> + 월 숫자 배지(1~12) + 작은 족보 표시(열/고/홍·청·초·비/쌍)
export function hwatuSVG(card, opts = {}) {
  const c = typeof card === 'string' ? getHwatu(card) : card;
  if (!c) return '';
  const extraCls = opts.cls ? ` ${opts.cls}` : '';
  const bonus = isBonusCard(c);
  const monthPill = bonus
    ? '<span class="hw-month hw-star" aria-hidden="true">★</span>'
    : `<span class="hw-month" aria-hidden="true">${c.m}</span>`;
  let mark = '';
  if (!bonus) {
    if (c.kind === 'ssangpi') mark = '<span class="hw-mark mk-ssang" aria-hidden="true">쌍</span>';
    else if (c.kind === 'yeol') mark = [2, 4, 8].includes(c.m)
      ? '<span class="hw-mark mk-godori" aria-hidden="true">열</span>'
      : '<span class="hw-mark mk-yeol" aria-hidden="true">열</span>';
    else if (c.kind === 'tti') {
      const t = c.sub === 'hong' ? '홍' : c.sub === 'cheong' ? '청' : c.sub === 'cho' ? '초' : '비';
      mark = `<span class="hw-mark mk-tti tti-${esc(c.sub || 'bi')}" aria-hidden="true">${t}</span>`;
    }
    // 광(光)은 그림에 이미 크게 표시돼 있어 따로 얹지 않는다. 피도 표시 없음.
  }
  return `<span class="hw-face${extraCls}" role="img" aria-label="${esc(c.name)}">` +
    `<img class="hsvg hw-img" src="${HWATU_BASE}/${esc(c.img)}" alt="" draggable="false" decoding="async">` +
    `${monthPill}${mark}</span>`;
}

// 카드 뒷면: 전통 붉은 바탕 + 금색 테두리 + 花 문양
let backSeq = 0;
export function hwatuBackSVG(opts = {}) {
  const extraCls = opts.cls ? ` ${opts.cls}` : '';
  const id = `hwb${++backSeq}`;
  let mesh = '';
  for (let i = -12; i < 12; i++) {
    const x = i * 12;
    mesh += `<path d="M${x} -4 L${x + 172} 172" stroke="#9B1B15" stroke-width="2.2" opacity=".6"/>`;
    mesh += `<path d="M${x} 172 L${x + 172} -4" stroke="#9B1B15" stroke-width="2.2" opacity=".6"/>`;
  }
  return `<svg class="hsvg${extraCls}" viewBox="0 0 103.2 168.2" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="카드 뒷면" preserveAspectRatio="xMidYMid meet">
    <defs><clipPath id="${id}"><rect x="0" y="0" width="103.2" height="168.2" rx="5"/></clipPath></defs>
    <g clip-path="url(#${id})">
      <rect width="103.2" height="168.2" fill="#C42B23"/>
      ${mesh}
      <rect x="6.5" y="6.5" width="90.2" height="155.2" rx="5" fill="none" stroke="#F4D28A" stroke-width="1.8"/>
      <rect x="10" y="10" width="83.2" height="148.2" rx="3.5" fill="none" stroke="#F4D28A" stroke-width="0.7" opacity=".7"/>
      <circle cx="51.6" cy="84.1" r="21" fill="#8E1712" stroke="#F4D28A" stroke-width="1.8"/>
      <circle cx="51.6" cy="84.1" r="17" fill="none" stroke="#F4D28A" stroke-width="0.6" opacity=".7"/>
      <text x="51.6" y="93.5" text-anchor="middle" font-size="24" font-weight="700" font-family="serif" fill="#F4D28A">花</text>
    </g>
    <rect x="1" y="1" width="101.2" height="166.2" rx="4.5" fill="none" stroke="#7D1712" stroke-width="1.6"/>
  </svg>`;
}

// 카드 한 장을 감싸는 공통 마크업 (버튼으로 쓰려면 data-act를 밖에서 감싼다)
export function hwCard(cardId, inner = '') {
  const c = typeof cardId === 'string' ? getHwatu(cardId) : cardId;
  return `<span class="hcard">${hwatuSVG(c)}${inner}</span>`;
}
