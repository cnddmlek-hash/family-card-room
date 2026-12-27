// logic.js — 브라우저에서 실행하는 로직 스모크 테스트 (Node 없이 동작)
// tests/logic.html 에서 import 되고, 결과를 window.__testResult 로 공개한다.
import { evalSeotda, judgeSeotda, seotdaLabel } from '../src/games/seotda.js';
import { evaluate7, compareEval } from '../src/games/holdem.js';
import { scoreHwatu, GOSTOP_DEFAULTS } from '../src/games/gostop.js';
import { GAMES, GAME_BY_ID } from '../src/games/index.js';
import * as wallet from '../src/wallet.js';
import { qrMatrix } from '../src/qr.js';
import { HWATU, BONUS_CARDS, BONUS_IDS, goStopDeck, fullDeck48, fullDeck51, seotdaDeck20, getHwatu, isBonusCard, hwatuSVG, hwatuBackSVG } from '../src/hwatu.js';
import { deck52 } from '../src/cards.js';

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (!ok) failed++;
  results.push({ name, ok, detail: ok ? '' : String(detail) });
}
function eq(name, a, b) { check(name, a === b, `got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`); }

// ---------- 1. 섯다 족보 ----------
{
  const H = {
    g38: ['3-0', '8-0'], g18: ['1-0', '8-0'], g13: ['1-0', '3-0'],
    t10: ['10-0', '10-2'], t9: ['9-0', '9-2'], t1: ['1-0', '1-2'],
    ali: ['1-0', '2-0'], doksa: ['1-0', '4-2'], gubping: ['1-2', '9-0'], jangping: ['1-0', '10-0'],
    jangsa: ['4-0', '10-0'], seryuk: ['4-0', '6-2'], gabo: ['2-2', '7-2'], k8: ['3-2', '5-0'], k2: ['5-0', '7-2'], mangtong: ['2-2', '8-1'],
    amhaeng: ['4-0', '7-0'], ttangjabi: ['3-0', '7-0'], munggusa: ['4-0', '9-0'], gusa: ['4-2', '9-2'],
  };
  eq('섯다 38광땡', evalSeotda(H.g38).name, '38광땡');
  eq('섯다 18광땡', evalSeotda(H.g18).name, '18광땡');
  eq('섯다 13광땡', evalSeotda(H.g13).name, '13광땡');
  eq('섯다 장땡', evalSeotda(H.t10).name, '장땡');
  eq('섯다 구땡', evalSeotda(H.t9).name, '9땡');
  eq('섯다 일땡', evalSeotda(H.t1).name, '삥땡');
  eq('섯다 알리', evalSeotda(H.ali).name, '알리');
  eq('섯다 독사', evalSeotda(H.doksa).name, '독사');
  eq('섯다 구삥', evalSeotda(H.gubping).name, '구삥');
  eq('섯다 장삥', evalSeotda(H.jangping).name, '장삥');
  eq('섯다 장사', evalSeotda(H.jangsa).name, '장사');
  eq('섯다 세륙', evalSeotda(H.seryuk).name, '세륙');
  eq('섯다 갑오', evalSeotda(H.gabo).name, '갑오');
  eq('섯다 8끗', evalSeotda(H.k8).name, '8끗');
  eq('섯다 2끗', evalSeotda(H.k2).name, '2끗');
  eq('섯다 망통', evalSeotda(H.mangtong).name, '망통');
  eq('섯다 암행어사', evalSeotda(H.amhaeng).kind, 'amhaeng');
  eq('섯다 땡잡이', evalSeotda(H.ttangjabi).kind, 'ttangjabi');
  eq('섯다 멍텅구리 구사', evalSeotda(H.munggusa).kind, 'munggusa');
  eq('섯다 구사', evalSeotda(H.gusa).kind, 'gusa');

  const chain = ['g38', 'g18', 't10', 't9', 't1', 'ali', 'doksa', 'gubping', 'jangping', 'jangsa', 'seryuk', 'gabo', 'k8', 'k2', 'mangtong'];
  for (let i = 0; i < chain.length - 1; i++) {
    const j = judgeSeotda({ a: H[chain[i]], b: H[chain[i + 1]] });
    check(`섯다 서열 ${chain[i]} > ${chain[i + 1]}`, !j.rematch && j.winners.length === 1 && j.winners[0] === 'a', JSON.stringify(j));
  }
  const tie = judgeSeotda({ a: H.g18, b: H.g13 });
  check('섯다 18광땡 = 13광땡 동급(무승부)', !tie.rematch && tie.winners.length === 2, JSON.stringify(tie));

  // 특수패
  let j = judgeSeotda({ a: H.amhaeng, b: H.g13 });
  check('암행어사 > 13광땡', j.winners[0] === 'a', JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.amhaeng, b: H.g18 });
  check('암행어사 > 18광땡', j.winners[0] === 'a', JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.amhaeng, b: H.g38 });
  check('암행어사 < 38광땡', j.winners[0] === 'b', JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.amhaeng, b: H.k2 });
  check('암행어사 vs 2끗 → 1끗으로 패배', !j.rematch && j.winners[0] === 'b' && j.eff.a === 501, JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.ttangjabi, b: H.t9 });
  check('땡잡이 > 9땡', j.winners[0] === 'a', JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.ttangjabi, b: H.t1 });
  check('땡잡이 > 1땡', j.winners[0] === 'a', JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.ttangjabi, b: H.t10 });
  check('땡잡이 < 장땡', j.winners[0] === 'b' && j.eff.a === 500, JSON.stringify(j.eff));
  j = judgeSeotda({ a: H.ttangjabi, b: H.k2 });
  check('땡잡이 vs 2끗 → 망통 패배', j.winners[0] === 'b' && j.eff.a === 500);
  j = judgeSeotda({ a: H.gusa, b: H.ali });
  check('구사 vs 알리 → 재경기', j.rematch === true, JSON.stringify(j));
  j = judgeSeotda({ a: H.gusa, b: H.seryuk });
  check('구사 vs 세륙 → 재경기', j.rematch === true, JSON.stringify(j));
  j = judgeSeotda({ a: H.gusa, b: H.t9 });
  check('구사 vs 9땡 → 재경기 아님, 9땡 승', j.rematch === false && j.winners[0] === 'b' && j.eff.a === 503, JSON.stringify(j));
  j = judgeSeotda({ a: H.munggusa, b: H.t9 });
  check('멍텅구리 구사 vs 9땡 → 재경기', j.rematch === true, JSON.stringify(j));
  j = judgeSeotda({ a: H.munggusa, b: H.t10 });
  check('멍텅구리 구사 vs 장땡 → 재경기 아님, 장땡 승', j.rematch === false && j.winners[0] === 'b', JSON.stringify(j));
  j = judgeSeotda({ a: H.munggusa, b: H.gabo });
  check('멍텅구리 구사 vs 갑오 → 재경기', j.rematch === true, JSON.stringify(j));
  j = judgeSeotda({ a: H.gusa, b: H.g13 });
  check('구사 vs 광땡 → 재경기 아님, 광땡 승', j.rematch === false && j.winners[0] === 'b', JSON.stringify(j));
  check('라벨 표기', seotdaLabel(evalSeotda(H.amhaeng), 950) === '암행어사 ✨' && seotdaLabel(evalSeotda(H.amhaeng), 501) === '암행어사 → 1끗');
}

// ---------- 2. 홀덤 7장 평가 ----------
{
  const ev = (c) => evaluate7(c);
  let a = ev(['AS', 'KS', 'QS', 'JS', '10S', '2H', '3D']);
  eq('홀덤 로얄 스트레이트 플러시 cat', a.cat, 8);
  check('홀덤 로얄 이름', a.name === '로얄 스트레이트 플러시', a.name);
  a = ev(['9H', '8H', '7H', '6H', '5H', 'AC', 'KD']);
  check('홀덤 스트레이트 플러시', a.cat === 8 && a.kickers[0] === 9, JSON.stringify(a));
  a = ev(['7S', '7H', '7D', '7C', 'KS', '2H', '3D']);
  check('홀덤 포카드', a.cat === 7 && a.kickers[0] === 7 && a.kickers[1] === 13, JSON.stringify(a));
  a = ev(['KS', 'KH', 'KD', '4S', '4H', '2C', '9D']);
  check('홀덤 풀하우스', a.cat === 6 && a.kickers[0] === 13 && a.kickers[1] === 4, JSON.stringify(a));
  a = ev(['AH', 'JH', '8H', '4H', '2H', 'KS', 'QD']);
  check('홀덤 플러시', a.cat === 5 && a.kickers[0] === 14, JSON.stringify(a));
  a = ev(['9S', '8H', '7D', '6C', '5S', 'AH', '2D']);
  check('홀덤 스트레이트', a.cat === 4 && a.kickers[0] === 9, JSON.stringify(a));
  a = ev(['AS', '2H', '3D', '4C', '5S', 'KH', 'QD']);
  check('홀덤 휠 스트레이트 A-2-3-4-5', a.cat === 4 && a.kickers[0] === 5, JSON.stringify(a));
  const wheel = a;
  const sixHigh = ev(['2S', '3H', '4D', '5C', '6S', 'KH', 'QD']);
  check('홀덤 6하이 > 휠', compareEval(sixHigh, wheel) > 0);
  a = ev(['QS', 'QH', 'QD', '7S', '2H', '9C', '4D']);
  check('홀덤 트리플', a.cat === 3 && a.kickers[0] === 12, JSON.stringify(a));
  a = ev(['JS', 'JH', '5D', '5C', 'AS', '2H', '9D']);
  check('홀덤 투페어', a.cat === 2 && a.kickers[0] === 11 && a.kickers[1] === 5 && a.kickers[2] === 14, JSON.stringify(a));
  a = ev(['10S', '10H', '5D', '7C', 'AS', '2H', '9D']);
  check('홀덤 원페어', a.cat === 1 && a.kickers[0] === 10 && a.kickers[1] === 14, JSON.stringify(a));
  a = ev(['AS', 'KH', '9D', '7C', '5S', '3H', '2D']);
  check('홀덤 하이카드', a.cat === 0 && a.kickers.join(',') === '14,13,9,7,5', JSON.stringify(a));
  // 서열 비교
  const ranks = [
    ev(['AS', 'KS', 'QS', 'JS', '10S', '2H', '3D']),
    ev(['9H', '8H', '7H', '6H', '5H', 'AC', 'KD']),
    ev(['7S', '7H', '7D', '7C', 'KS', '2H', '3D']),
    ev(['KS', 'KH', 'KD', '4S', '4H', '2C', '9D']),
    ev(['AH', 'JH', '8H', '4H', '2H', 'KS', 'QD']),
    ev(['9S', '8H', '7D', '6C', '5S', 'AH', '2D']),
    ev(['QS', 'QH', 'QD', '7S', '2H', '9C', '4D']),
    ev(['JS', 'JH', '5D', '5C', 'AS', '2H', '9D']),
    ev(['10S', '10H', '5D', '7C', 'AS', '2H', '9D']),
    ev(['AS', 'KH', '9D', '7C', '5S', '3H', '2D']),
  ];
  let ordered = true;
  for (let i = 0; i < ranks.length - 1; i++) if (compareEval(ranks[i], ranks[i + 1]) <= 0) ordered = false;
  check('홀덤 10단계 서열 정확', ordered);
  // 키커 비교
  const p1 = ev(['10S', '10H', '5D', '7C', 'AS', '2H', '9D']);
  const p2 = ev(['10S', '10H', '5D', '7C', 'KS', '2H', '9D']);
  check('홀덤 키커 A > K', compareEval(p1, p2) > 0);
  check('홀덤 동일 핸드 무승부', compareEval(p1, p1) === 0);
  // 풀하우스 두 트리플 (7장)
  a = ev(['5S', '5H', '5D', '9C', '9H', '9D', 'KS']);
  check('홀덤 트리플 2개 → 큰 트리플 풀하우스', a.cat === 6 && a.kickers[0] === 9 && a.kickers[1] === 5, JSON.stringify(a));
}

// ---------- 3. 고스톱 점수 ----------
{
  const sc = (ids) => scoreHwatu(ids);
  let s = sc(['1-0', '3-0', '8-0']);
  check('고스톱 삼광 3점', s.total === 3 && s.gwangPts === 3, JSON.stringify(s));
  s = sc(['1-0', '3-0', '12-0']);
  check('고스톱 비삼광 2점', s.total === 2 && s.gwangPts === 2, JSON.stringify(s));
  s = sc(['1-0', '3-0', '8-0', '11-0']);
  check('고스톱 사광 4점', s.total === 4 && s.gwangPts === 4, JSON.stringify(s));
  s = sc(['1-0', '3-0', '8-0', '11-0', '12-0']);
  check('고스톱 오광 15점', s.total === 15 && s.gwangPts === 15, JSON.stringify(s));
  s = sc(['1-1', '2-1', '3-1']);
  check('고스톱 홍단 3점', s.total === 3 && s.hong === 3, JSON.stringify(s));
  s = sc(['6-1', '9-1', '10-1']);
  check('고스톱 청단 3점', s.total === 3 && s.cheong === 3, JSON.stringify(s));
  s = sc(['4-1', '5-1', '7-1']);
  check('고스톱 초단 3점', s.total === 3 && s.cho === 3, JSON.stringify(s));
  s = sc(['2-0', '4-0', '8-1']);
  check('고스톱 고도리 5점', s.total === 5 && s.godori === true, JSON.stringify(s));
  s = sc(['2-0', '4-0', '8-1', '5-0', '6-0']);
  check('고스톱 고도리+열끗 5장 = 6점', s.total === 6, JSON.stringify(s));
  s = sc(['5-0', '6-0', '7-0', '9-0']);
  check('고스톱 열끗 4장 = 0점', s.total === 0, JSON.stringify(s));
  s = sc(['1-1', '2-1', '4-1', '6-1', '9-1']);
  check('고스톱 띠 5장 = 1점 (단 없음)', s.total === 1 && s.ttiCount === 5, JSON.stringify(s));
  s = sc(['1-1', '2-1', '3-1', '4-1', '5-1']);
  check('고스톱 홍단 + 띠 5장 = 4점', s.total === 4 && s.hong === 3 && s.ttiCount === 5, JSON.stringify(s));
  const ninePi = ['1-2', '1-3', '2-2', '2-3', '3-2', '3-3', '4-2', '4-3', '5-2'];
  s = sc(ninePi);
  check('고스톱 피 9장 = 0점', s.total === 0 && s.pi === 9, JSON.stringify(s));
  s = sc([...ninePi, '5-3']);
  check('고스톱 피 10장 = 1점', s.total === 1 && s.pi === 10 && s.piPts === 1, JSON.stringify(s));
  s = sc([...ninePi.slice(0, 8), '11-1']);
  check('고스톱 쌍피(2장) 포함 피 10장 = 1점', s.total === 1 && s.pi === 10, JSON.stringify(s));
  s = sc(['1-0', '3-0', '8-0', '1-1', '2-1', '3-1', '1-2', '1-3', '2-2', '2-3', '3-2', '3-3', '4-2', '4-3', '5-2', '11-1']);
  check('고스톱 종합: 삼광3 + 홍단3 + 피11장2 = 8점', s.total === 8 && s.gwangPts === 3 && s.hong === 3 && s.piPts === 2, JSON.stringify(s));
  check('화투 48장 구성', HWATU.length === 48 && HWATU.filter((c) => c.kind === 'gwang').length === 5 && HWATU.filter((c) => c.kind === 'yeol').length === 9 && HWATU.filter((c) => c.kind === 'tti').length === 10 && HWATU.filter((c) => c.kind === 'pi').length === 22 && HWATU.filter((c) => c.kind === 'ssangpi').length === 2, `g=${HWATU.filter((c) => c.kind === 'gwang').length} y=${HWATU.filter((c) => c.kind === 'yeol').length} t=${HWATU.filter((c) => c.kind === 'tti').length} p=${HWATU.filter((c) => c.kind === 'pi').length} s=${HWATU.filter((c) => c.kind === 'ssangpi').length}`);
  // 보너스 쌍피 = 2피
  s = sc(['b-0', 'b-1', 'b-2']);
  check('고스톱 보너스 쌍피 3장 = 6피 (각 2피)', s.pi === 6 && s.bonus === 3 && s.total === 0, JSON.stringify({ pi: s.pi, bonus: s.bonus }));
  s = sc([...ninePi.slice(0, 8), 'b-0']);
  check('고스톱 피 8 + 보너스(2피) = 피 10장 = 1점', s.pi === 10 && s.piPts === 1 && s.total === 1, JSON.stringify({ pi: s.pi, piPts: s.piPts }));
  eq('표준 52장 덱', deck52().length, 52);
}

// ---------- 3-2. 전통 화투패 구성 · 보너스 패 · 뻑 보너스 · 대통령 ----------
{
  const sc = (ids) => scoreHwatu(ids);
  // 덱 구성
  eq('화투 전통 48장 (fullDeck48)', fullDeck48().length, 48);
  eq('화투 전통 48장 (HWATU)', HWATU.length, 48);
  eq('보너스 쌍피 3장', BONUS_CARDS.length, 3);
  check('보너스 카드 정의 (id b-0..b-2, m 0, kind bonus, 이름 보너스 쌍피)',
    BONUS_IDS.join(',') === 'b-0,b-1,b-2' && BONUS_CARDS.every((c) => c.m === 0 && c.kind === 'bonus' && c.bonus === true && c.name === '보너스 쌍피' && !!c.img),
    JSON.stringify(BONUS_CARDS.map((c) => [c.id, c.m, c.kind, c.name])));
  eq('고스톱 덱 = 48 + 보너스 3 = 51장', goStopDeck().length, 51);
  eq('fullDeck51() = 51장', fullDeck51().length, 51);
  eq('보너스 0장 설정 → 48장', goStopDeck(0).length, 48);
  eq('보너스 1장 설정 → 49장', goStopDeck(1).length, 49);
  eq('보너스 2장 설정 → 50장', goStopDeck(2).length, 50);
  eq('보너스 9장 설정 → 최대 3장으로 제한', goStopDeck(9).length, 51);
  check('고스톱 덱 51장 모두 고유', new Set(goStopDeck()).size === 51);
  const sd20 = seotdaDeck20();
  check('섯다 20장 유지 + 보너스 절대 없음', sd20.length === 20 && sd20.every((id) => !isBonusCard(id) && getHwatu(id).m >= 1 && getHwatu(id).m <= 10), JSON.stringify(sd20));
  check('전통 48장 모두 그림 파일 매핑', HWATU.every((c) => typeof c.img === 'string' && /^m\d\d-[a-z0-9]+\.svg$/.test(c.img)), HWATU.filter((c) => !c.img).map((c) => c.id).join(','));
  check('48장 그림 파일 이름 고유', new Set(HWATU.map((c) => c.img)).size === 48);
  // 렌더러: 전통 이미지 + 월 숫자 배지(1~12)
  const svg1 = hwatuSVG(getHwatu('1-0'));
  check('hwatuSVG: <img src="./assets/hwatu/m01-gwang.svg"> + 월 배지 1', svg1.includes('<img') && svg1.includes('./assets/hwatu/m01-gwang.svg') && svg1.includes('class="hw-month"') && svg1.includes('>1</span>'), svg1.slice(0, 260));
  check('hwatuSVG: 48장 모두 월 배지 숫자 정확', HWATU.every((c) => hwatuSVG(c).includes(`<span class="hw-month" aria-hidden="true">${c.m}</span>`)));
  const svgB = hwatuSVG(getHwatu('b-0'));
  check('hwatuSVG: 보너스 카드 이미지 + 별 배지', svgB.includes('./assets/hwatu/b-0.svg') && svgB.includes('hw-star') && svgB.includes('보너스 쌍피'), svgB.slice(0, 200));
  const back = hwatuBackSVG();
  check('hwatuBackSVG: 붉은 바탕(#C42B23) + 같은 비율(103.2×168.2)', back.includes('#C42B23') && back.includes('hsvg') && back.includes('viewBox="0 0 103.2 168.2"'), back.slice(0, 200));

  // 규칙 기본값/옵션
  const gs = GAME_BY_ID.gostop;
  const optByKey = Object.fromEntries(gs.options.map((o) => [o.key, o]));
  check('기본 설정: 점당 100코인 · 보너스 3장 · 첫뻑 1,000 · 2뻑 2,000 · 3뻑 3,000 · 대통령 10,000',
    optByKey.unit.def === 100 && optByKey.bonusCount.def === 3 && optByKey.ppeok1.def === 1000 && optByKey.ppeok2.def === 2000 && optByKey.ppeok3.def === 3000 && optByKey.president.def === 10000 && GOSTOP_DEFAULTS.unit === 100,
    JSON.stringify([optByKey.unit.def, optByKey.bonusCount.def, optByKey.ppeok1.def, optByKey.ppeok2.def, optByKey.ppeok3.def, optByKey.president.def]));
  check('점당 선택지 50/100/200/500/1,000 · 보너스 0~3장 선택지',
    ['50', '100', '200', '500', '1000'].every((v) => optByKey.unit.choices.some((c) => c.v === Number(v))) &&
    ['0', '1', '2', '3'].every((v) => optByKey.bonusCount.choices.some((c) => c.v === Number(v))));
  check('규칙 금액 옵션은 house(접힌 설정)로 구분', ['ppeok1', 'ppeok2', 'ppeok3', 'president'].every((k) => optByKey[k].house === true && !optByKey[k].choices));

  // 공통 도우미: Math.random 고정(시드) + 상태 배치
  function withRng(seed, fn) {
    const orig = Math.random;
    let x = seed >>> 0;
    Math.random = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    try { return fn(); } finally { Math.random = orig; }
  }
  function allCardsOf(st) { return [...Object.values(st.hands).flat(), ...st.floor, ...st.deck, ...Object.values(st.taken).flat()]; }
  function conserved(st) { const all = allCardsOf(st); return all.length === 51 && new Set(all).size === 51; }
  function arrangeState(st, spec) {
    const ids = st.ids;
    st.hands = Object.fromEntries(ids.map((id) => [id, ((spec.hands && spec.hands[id]) || []).slice()]));
    st.floor = (spec.floor || []).slice();
    st.taken = Object.fromEntries(ids.map((id) => [id, ((spec.taken && spec.taken[id]) || []).slice()]));
    const used = new Set(allCardsOf({ hands: st.hands, floor: st.floor, deck: [], taken: st.taken }));
    const top = (spec.deckTop || []).slice();
    top.forEach((c) => used.add(c));
    const rest = goStopDeck(st.opts.bonusCount).filter((c) => !used.has(c));
    st.deck = [...rest, ...top.slice().reverse()];
    st.phase = 'play'; st.goStop = null; st.turnIdx = ids.indexOf(spec.turnPid || ids[0]);
    return conserved(st);
  }
  function freshGostop(opts = {}, nPlayers = 2) {
    const players = makePlayers(nPlayers);
    for (let seed = 1; seed < 400; seed++) {
      const st = withRng(seed, () => gs.create(players, { balances: balancesFor(players, 100000), ...opts }));
      if (st.phase === 'play') return st;
    }
    throw new Error('freshGostop: no play state');
  }
  // 월 month로 pid가 뻑을 내도록 상태 배치 (m0은 덱 첫 장, m1은 바닥, m3은 pid 손, m2는 다른 사람 손)
  function arrangePpeok(st, month, pid, extraTop = [], bonusInHand = false) {
    const n = st.ids.length;
    const handN = n === 2 ? 10 : 7;
    const floorN = n === 2 ? 8 : 6;
    const m = (k) => `${month}-${k}`;
    const used = new Set([m(0), m(1), m(2), m(3)]);
    const pool = fullDeck48().filter((c) => !used.has(c));
    let idx = 0;
    const takeN = (k) => pool.slice(idx, idx += k);
    const floor = [m(1), ...takeN(floorN - 1)];
    const hands = {};
    for (const id of st.ids) hands[id] = takeN(handN);
    const other = st.ids.find((x) => x !== pid);
    hands[pid][handN - 1] = m(3);
    hands[other][handN - 1] = m(2);
    if (bonusInHand) hands[pid][0] = 'b-0';
    return arrangeState(st, { hands, floor, deckTop: [...extraTop, m(0)] });
  }

  // --- 바닥 보너스: 선이 가져가고 바닥은 일반 패 8장(2P)·6장(3P) ---
  {
    let foundBonus = false, ok = true, detail = '';
    for (let seed = 1; seed <= 120 && ok; seed++) {
      for (const n of [2, 3]) {
        const players = makePlayers(n);
        const st = withRng(seed, () => gs.create(players, { balances: balancesFor(players, 100000) }));
        if (!conserved(st)) { ok = false; detail = `seed ${seed} n=${n} conservation`; break; }
        const floorN = n === 2 ? 8 : 6;
        if (st.floor.length !== floorN || st.floor.some((c) => isBonusCard(c))) { ok = false; detail = `seed ${seed} n=${n} floor=${st.floor.length} bonus=${st.floor.filter(isBonusCard).length}`; break; }
        const fc = {}; st.floor.forEach((c) => { const mm = getHwatu(c).m; fc[mm] = (fc[mm] || 0) + 1; });
        if (Object.values(fc).some((v) => v >= 4)) { ok = false; detail = `seed ${seed} n=${n} floor 4-of-kind month`; break; }
        const starterBonus = st.taken[st.ids[0]].filter(isBonusCard);
        if (starterBonus.length) {
          foundBonus = true;
          if (st.phase === 'play' && st.taken[st.ids[0]].length !== starterBonus.length) { ok = false; detail = `seed ${seed} starter taken has non-bonus`; break; }
        }
        for (const id of st.ids.slice(1)) if (st.taken[id].length !== 0) { ok = false; detail = `seed ${seed} non-starter taken`; break; }
      }
    }
    check('초기 바닥 보너스: 선이 가져가고 바닥은 일반 패 8장(2P)·6장(3P) · 바닥 4장 같은 월 없음', ok, detail);
    check('초기 바닥 보너스: 실제로 선이 보너스를 가져간 판이 있다', foundBonus);
  }

  // --- 손에서 보너스 패 내기: +2피 · 덱 보충 · 턴 유지 · 비밀 정보 안 샘 ---
  {
    const st = freshGostop();
    const okA = arrangeState(st, {
      hands: { p1: ['b-0', '1-2', '3-2', '4-2', '5-2', '6-2', '7-2', '8-2', '9-2', '10-2'], p2: ['1-3', '3-3', '4-3', '5-3', '6-3', '7-3', '8-3', '9-3', '10-3', '2-2'] },
      floor: ['2-1', '11-1', '11-2', '11-3', '12-0', '12-1', '12-2', '12-3'],
      deckTop: ['2-3', '2-0'],
    });
    check('보너스 시나리오 카드 보존(51장)', okA);
    const r = gs.action(st, 'p1', { type: 'play', card: 'b-0' });
    check('손에서 보너스 패 내기 성공', r.ok === true);
    check('보너스 패 → 내 taken에 +2피', st.taken.p1.includes('b-0') && scoreHwatu(st.taken.p1).pi === 2);
    check('보너스 패 → 덱에서 1장 보충되어 손패 유지(10장)', st.hands.p1.length === 10 && st.hands.p1.includes('2-3') && st.deck.length === 22, `hand=${st.hands.p1.length} deck=${st.deck.length}`);
    check('보너스 패 → 계속 내 차례(phase play, actorId p1)', st.phase === 'play' && gs.actorId(st) === 'p1');
    const v2 = gs.view(st, 'p2');
    check('뷰 살균: 보충 카드(손으로 간 카드)는 상대 뷰에 안 샘', !JSON.stringify(v2).includes('"2-3"'), JSON.stringify(v2.lastAction));
    check('카드 보존 유지(51장)', conserved(st));
    const r2 = gs.action(st, 'p1', { type: 'play', card: '1-2' });
    check('보너스 후 같은 차례에 일반 카드 내기 성공', r2.ok === true && st.hands.p1.length === 9 && gs.actorId(st) === 'p2', `phase=${st.phase} actor=${gs.actorId(st)}`);
  }

  // --- 덱에서 보너스 연속 뒤집기 ---
  {
    const st = freshGostop();
    arrangeState(st, {
      hands: { p1: ['1-2', '3-2', '4-2', '5-2', '6-2', '7-2', '8-2', '9-2', '10-2', '1-1'], p2: ['1-3', '3-3', '4-3', '5-3', '6-3', '7-3', '8-3', '9-3', '10-3', '2-1'] },
      floor: ['11-1', '11-2', '11-3', '12-0', '12-1', '12-2', '12-3', '2-2'],
      deckTop: ['b-0', 'b-1', '2-3'],
    });
    const r = gs.action(st, 'p1', { type: 'play', card: '1-2' });
    check('뒤집은 보너스 2장 연속 → 모두 taken(+4피) + 다음 장 뒤집기', r.ok === true && st.taken.p1.includes('b-0') && st.taken.p1.includes('b-1') && st.lastAction.drawCard === '2-3' && st.taken.p1.includes('2-2') && st.taken.p1.includes('2-3') && scoreHwatu(st.taken.p1).pi === 6, JSON.stringify({ draw: st.lastAction.drawCard, pi: scoreHwatu(st.taken.p1).pi }));
    check('연속 보너스 뒤집기 후 카드 보존(51장)', conserved(st));
  }

  // --- 뻑 보너스(1뻑/2뻑/3뻑) · 2인 ---
  {
    const st = freshGostop({ unit: 100 });
    arrangePpeok(st, 2, 'p1');
    gs.action(st, 'p1', { type: 'play', card: '2-3' });
    check('1뻑: ppeokCount.p1 = 1 · 상대 1인당 1,000코인 (2P +1,000/−1,000)',
      st.ppeokCount.p1 === 1 && st.instantDeltas.p1 === 1000 && st.instantDeltas.p2 === -1000 && st.phase === 'play' && st.turnsPlayed.p1 === 1,
      JSON.stringify({ pc: st.ppeokCount, d: st.instantDeltas, phase: st.phase }));
    check('1뻑: 축하 메시지 + celebrate', String(st.lastAction.celebrate && st.lastAction.celebrate.text).includes('첫뻑') && String(st.lastAction.celebrate.text).includes('+1,000'), JSON.stringify(st.lastAction.celebrate));
    check('1뻑: instantEvents 기록', st.instantEvents.length === 1 && st.instantEvents[0].count === 1 && st.instantEvents[0].perOpponent === 1000 && st.instantEvents[0].gain === 1000);
    arrangePpeok(st, 3, 'p1');
    gs.action(st, 'p1', { type: 'play', card: '3-3' });
    check('2뻑: 상대 1인당 2,000코인 (누적 +3,000/−3,000)',
      st.ppeokCount.p1 === 2 && st.instantDeltas.p1 === 3000 && st.instantDeltas.p2 === -3000 && st.phase === 'play',
      JSON.stringify({ pc: st.ppeokCount, d: st.instantDeltas }));
    check('2뻑: celebrate 메시지', String(st.lastAction.celebrate && st.lastAction.celebrate.text).includes('2뻑'));
    arrangePpeok(st, 4, 'p1');
    gs.action(st, 'p1', { type: 'play', card: '4-3' });
    check('3뻑: 상대 1인당 3,000코인 + 즉시 게임 끝(3뻑 승리)',
      st.ppeokCount.p1 === 3 && st.phase === 'done' && st.result && st.result.reason === '3뻑 승리' && st.result.winners[0] === 'p1', JSON.stringify({ phase: st.phase, reason: st.result && st.result.reason }));
    check('3뻑: 누적 정산 (+6,000/−6,000) · 제로섬',
      st.result.deltas.p1 === 6000 && st.result.deltas.p2 === -6000 && Object.values(st.result.deltas).reduce((a, b) => a + b, 0) === 0, JSON.stringify(st.result.deltas));
    check('3뻑: 결과 문구에 3뻑 승리 포함', st.result.title.includes('3뻑 승리') && st.result.lines.some((l) => l.includes('3뻑 승리')), JSON.stringify(st.result.lines));
    check('3뻑: 카드 보존(51장)', conserved(st));
  }

  // --- 뻑 보너스 · 3인 (각 상대가 1,000 / 2,000 / 3,000씩) ---
  {
    const st = freshGostop({ unit: 100 }, 3);
    arrangePpeok(st, 2, 'p1'); gs.action(st, 'p1', { type: 'play', card: '2-3' });
    check('3인 1뻑: +2,000 / −1,000 / −1,000', st.instantDeltas.p1 === 2000 && st.instantDeltas.p2 === -1000 && st.instantDeltas.p3 === -1000, JSON.stringify(st.instantDeltas));
    arrangePpeok(st, 3, 'p1'); gs.action(st, 'p1', { type: 'play', card: '3-3' });
    check('3인 2뻑: +4,000 / −2,000 / −2,000 (누적 +6,000/−3,000/−3,000)', st.instantDeltas.p1 === 6000 && st.instantDeltas.p2 === -3000 && st.instantDeltas.p3 === -3000, JSON.stringify(st.instantDeltas));
    arrangePpeok(st, 4, 'p1'); gs.action(st, 'p1', { type: 'play', card: '4-3' });
    check('3인 3뻑: +6,000 / −3,000 / −3,000 (누적 +12,000/−6,000/−6,000) + 게임 끝',
      st.phase === 'done' && st.result.reason === '3뻑 승리' && st.result.deltas.p1 === 12000 && st.result.deltas.p2 === -6000 && st.result.deltas.p3 === -6000 && Object.values(st.result.deltas).reduce((a, b) => a + b, 0) === 0,
      JSON.stringify(st.result && st.result.deltas));
    check('3인 3뻑: 카드 보존(51장)', conserved(st));
  }

  // --- 보너스 패를 먼저 낸 턴은 일반 턴으로 세지 않음 → 그 뒤 첫 뻑도 첫뻑(1,000) ---
  {
    const st = freshGostop({ unit: 100 });
    arrangePpeok(st, 2, 'p1', ['5-3'], true);
    gs.action(st, 'p1', { type: 'play', card: 'b-0' });
    check('보너스 패를 먼저 내도 turnsPlayed는 0 유지', st.turnsPlayed.p1 === 0 && st.phase === 'play' && gs.actorId(st) === 'p1');
    gs.action(st, 'p1', { type: 'play', card: '2-3' });
    check('보너스 패 뒤 첫 일반 턴의 뻑 → 첫뻑 (+1,000/−1,000)',
      st.ppeokCount.p1 === 1 && st.instantDeltas.p1 === 1000 && st.instantDeltas.p2 === -1000 && st.turnsPlayed.p1 === 1,
      JSON.stringify({ pc: st.ppeokCount, d: st.instantDeltas, turns: st.turnsPlayed }));
  }

  // --- 우리 집 규칙 금액을 바꾸면 그 금액으로 정산 (엔진에 하드코딩 없음) ---
  {
    const st = freshGostop({ unit: 200, ppeok1: 500, ppeok2: 700, ppeok3: 900 });
    check('옵션 반영: 점당 200 · 보너스 3장 · 뻑 금액 500/700/900', st.opts.unit === 200 && st.opts.bonusCount === 3 && st.opts.ppeok1 === 500 && st.opts.ppeok2 === 700 && st.opts.ppeok3 === 900);
    arrangePpeok(st, 2, 'p1'); gs.action(st, 'p1', { type: 'play', card: '2-3' });
    check('커스텀 1뻑: ±500코인', st.instantDeltas.p1 === 500 && st.instantDeltas.p2 === -500, JSON.stringify(st.instantDeltas));
    arrangePpeok(st, 3, 'p1'); gs.action(st, 'p1', { type: 'play', card: '3-3' });
    check('커스텀 2뻑: 누적 +1,200/−1,200', st.instantDeltas.p1 === 1200 && st.instantDeltas.p2 === -1200, JSON.stringify(st.instantDeltas));
    arrangePpeok(st, 4, 'p1'); gs.action(st, 'p1', { type: 'play', card: '4-3' });
    check('커스텀 3뻑: 누적 +2,100/−2,100 + 게임 끝', st.phase === 'done' && st.result.deltas.p1 === 2100 && st.result.deltas.p2 === -2100, JSON.stringify(st.result && st.result.deltas));
    const st0 = freshGostop({ bonusCount: 0 });
    check('보너스 0장 설정: 덱 48장(보너스 없음)', allCardsOf(st0).length === 48 && allCardsOf(st0).every((c) => !isBonusCard(c)));
    check('옵션 이상값 보정: unit "abc"→100 · bonusCount 9→3 · ppeok1 −5→0',
      freshGostop({ unit: 'abc' }).unit === 100 && freshGostop({ bonusCount: 9 }).opts.bonusCount === 3 && freshGostop({ ppeok1: -5 }).opts.ppeok1 === 0);
  }

  // --- 대통령(4장): 시작 손패 같은 월 4장 → 즉시 승리 · 상대 1인당 10,000코인 ---
  {
    function findPresident(opts, nPlayers) {
      const players = makePlayers(nPlayers);
      for (let seed = 1; seed <= 4000; seed++) {
        const st = withRng(seed, () => gs.create(players, { balances: balancesFor(players, 100000), ...opts }));
        if (st.result && st.result.reason === '대통령 승리') return st;
      }
      return null;
    }
    const p2 = findPresident({}, 2);
    check('대통령(2인): 발견 · 즉시 게임 끝', !!p2 && p2.phase === 'done' && p2.result.winners.length === 1, JSON.stringify(p2 && p2.result && p2.result.deltas));
    if (p2) {
      const w = p2.result.winners[0], l = p2.ids.find((x) => x !== w);
      check('대통령(2인): 상대 1인당 10,000코인 (+10,000/−10,000) · 제로섬',
        p2.result.deltas[w] === 10000 && p2.result.deltas[l] === -10000 && Object.values(p2.result.deltas).reduce((a, b) => a + b, 0) === 0,
        JSON.stringify(p2.result.deltas));
      check('대통령(2인): 4장 같은 월 카드 공개 · 문구', p2.result.president && p2.result.president.cards.length === 4 && p2.result.president.cards.every((c) => getHwatu(c).m === p2.result.president.month) && p2.result.title.includes('대통령') && p2.result.lines[0].includes('10,000'), JSON.stringify(p2.result.president));
      check('대통령(2인): celebrate + 카드 보존 51장', p2.lastAction && p2.lastAction.celebrate && p2.lastAction.celebrate.kind === 'president' && conserved(p2));
    }
    const p3 = findPresident({}, 3);
    check('대통령(3인): 발견 · 즉시 게임 끝', !!p3 && p3.phase === 'done' && p3.result.reason === '대통령 승리', JSON.stringify(p3 && p3.result && p3.result.deltas));
    if (p3) {
      const w = p3.result.winners[0];
      const ls = p3.ids.filter((x) => x !== w);
      check('대통령(3인): 각 상대 10,000코인 (+20,000/−10,000/−10,000) · 제로섬',
        p3.result.deltas[w] === 20000 && ls.every((l) => p3.result.deltas[l] === -10000) && Object.values(p3.result.deltas).reduce((a, b) => a + b, 0) === 0,
        JSON.stringify(p3.result.deltas));
      check('대통령(3인): 카드 보존 51장', conserved(p3));
    }
    const pc = findPresident({ unit: 500, president: 25000 }, 2);
    check('대통령 금액 설정 반영: 25,000코인', !!pc && pc.result.deltas[pc.result.winners[0]] === 25000 && Object.values(pc.result.deltas).reduce((a, b) => a + b, 0) === 0, JSON.stringify(pc && pc.result.deltas));
  }

  // --- 봇 대전: 51장 보존 · 제로섬 (보너스 패·뻑·대통령 모두 포함) ---
  {
    let okAll = true, errMsg = '', games = 0, ppeokGames = 0, bonusGames = 0, presidentGames = 0;
    for (const n of [2, 3]) {
      for (let k = 0; k < 16; k++) {
        const players = makePlayers(n);
        const st = withRng(100 + k * 7 + n, () => gs.create(players, { unit: 100, balances: balancesFor(players, 100000), round: 0 }));
        if (!conserved(st)) { okAll = false; errMsg = `초기 카드 보존 n=${n}`; break; }
        if (st.result && st.result.reason === '대통령 승리') presidentGames++;
        let steps = 0;
        while (st.phase !== 'done' && steps < 4000) {
          const pid = gs.actorId(st);
          const a = gs.bot(st);
          if (!a) { okAll = false; errMsg = `bot null n=${n} step ${steps} phase=${st.phase}`; break; }
          const r = gs.action(st, pid, a);
          if (!r || r.ok === false) { okAll = false; errMsg = `action rejected n=${n}: ${r && r.error}`; break; }
          if (!conserved(st)) { okAll = false; errMsg = `카드 보존 깨짐 n=${n} step=${steps}`; break; }
          steps++;
        }
        if (!okAll) break;
        if (st.phase !== 'done' || !st.result) { okAll = false; errMsg = `미종료 n=${n} steps=${steps}`; break; }
        const sum = Object.values(st.result.deltas).reduce((a, b) => a + b, 0);
        if (sum !== 0) { okAll = false; errMsg = `제로섬 위반 n=${n} sum=${sum}`; break; }
        if (Object.values(st.ppeokCount).some((c) => c > 0)) ppeokGames++;
        if (Object.values(st.taken).flat().some(isBonusCard)) bonusGames++;
        games++;
      }
      if (!okAll) break;
    }
    check('고스톱 봇 대전: 51장 카드 보존 + 제로섬 + 완주 (32판)', okAll && games === 32, `${errMsg} games=${games}`);
    check('고스톱 봇 대전: 보너스 패가 실제로 잡히고 뻑/대통령도 등장', bonusGames > 0, `bonusGames=${bonusGames} ppeokGames=${ppeokGames} presidentGames=${presidentGames}`);
  }
}

// ---------- 4. 월렛 (localStorage) ----------
{
  wallet.resetAll();
  const a = wallet.createAccount({ handle: '아빠', name: '아빠', emoji: '👨', pin: '1234' });
  const b = wallet.createAccount({ handle: '엄마', name: '엄마', emoji: '👩', pin: '' });
  check('지갑: 계정 2개 생성', a.ok && b.ok, JSON.stringify([a, b]));
  eq('지갑: 기본 잔액 100,000', a.account.balance, 100000);
  check('지갑: 중복 아이디 거부', !wallet.createAccount({ handle: '아빠', name: 'x' }).ok);
  check('지갑: PIN 검증', wallet.verifyPin('아빠', '1234') && !wallet.verifyPin('아빠', '0000'));
  const before = { a: wallet.balanceOf('아빠'), b: wallet.balanceOf('엄마') };
  const t = wallet.transfer({ from: '아빠', to: '엄마', amount: 10000, memo: '용돈' });
  check('지갑: 송금 성공', t.ok && t.amount === 10000, JSON.stringify(t));
  eq('지갑: 보낸 사람 잔액 −10,000', wallet.balanceOf('아빠'), before.a - 10000);
  eq('지갑: 받은 사람 잔액 +10,000', wallet.balanceOf('엄마'), before.b + 10000);
  const txA = wallet.txList('아빠')[0], txB = wallet.txList('엄마')[0];
  check('지갑: 송금 내역 기록', txA.type === 'send' && txA.delta === -10000 && txA.memo === '용돈' && txA.peer === '엄마' && txB.type === 'receive' && txB.delta === 10000 && txB.peer === '아빠', JSON.stringify([txA, txB]));
  const over = wallet.transfer({ from: '아빠', to: '엄마', amount: 99999999, memo: '' });
  check('지갑: 잔액 초과 송금 거부', !over.ok && wallet.balanceOf('아빠') === before.a - 10000);
  wallet.applyDelta('아빠', -85000, '게임', 'game');
  eq('지갑: 게임 결과 반영 후 잔액 5,000', wallet.balanceOf('아빠'), 5000);
  check('지갑: 1만 미만이면 리필 가능', wallet.canRefill('아빠'));
  const rf = wallet.claimRefill('아빠');
  check('지갑: 무료 리필 +50,000', rf.ok && wallet.balanceOf('아빠') === 55000, JSON.stringify(rf));
  check('지갑: 1만 이상이면 리필 불가', !wallet.canRefill('아빠') && !wallet.claimRefill('아빠').ok);
  const code = wallet.exportBackup(['아빠']);
  wallet.deleteAccount('아빠');
  check('지갑: 삭제 후 계정 없음', !wallet.getAccount('아빠'));
  const imp = wallet.importBackup(code);
  check('지갑: 백업 코드 복원', imp.ok && imp.added.length === 1 && wallet.balanceOf('아빠') === 55000 && wallet.verifyPin('아빠', '1234'), JSON.stringify(imp));
  check('지갑: 잘못된 백업 코드 거부', !wallet.importBackup('not-a-code').ok);
  check('지갑: 아이디 형식 검증', wallet.validateHandle('a') !== null && wallet.validateHandle('아빠') !== null && wallet.validateHandle('새아이디') === null && wallet.validateHandle('bad id!') !== null);
}

// ---------- 4-2. 🏦 은행장 (지정 · 지급/회수/조정/리셋 · 장부 · 정산표) ----------
{
  wallet.resetAll();
  const a1 = wallet.createAccount({ handle: '아빠', name: '아빠', emoji: '👨', pin: '1234' });
  check('은행장: 첫 계정이 자동으로 은행장', a1.ok && wallet.getBankerId() === '아빠' && wallet.isBanker('아빠'));
  wallet.createAccount({ handle: '엄마', name: '엄마', emoji: '👩', pin: '' });
  check('은행장: 두 번째 계정은 은행장이 아님', !wallet.isBanker('엄마') && wallet.getBankerId() === '아빠' && wallet.getBanker().name === '아빠');
  check('은행장: PIN 확인(4자리)', wallet.verifyPin(wallet.getBankerId(), '1234') && !wallet.verifyPin(wallet.getBankerId(), '0000'));
  check('은행장: 다른 계정으로 변경', wallet.setBanker('엄마').ok && wallet.getBankerId() === '엄마');
  check('은행장: 없는 계정 지정 거부', !wallet.setBanker('없는사람').ok);
  wallet.setBanker('아빠');
  // 코인 지급(발행)
  const m1 = wallet.bankMint('엄마', 5000, '판돈 지원');
  check('은행장 지급: +5,000코인 · 잔액 105,000', m1.ok && m1.balance === 105000 && wallet.balanceOf('엄마') === 105000 && wallet.balanceOf('아빠') === 100000);
  check('은행장 지급: 장부에 bank_mint 기록', wallet.txList('엄마')[0].type === 'bank_mint' && wallet.txList('엄마')[0].delta === 5000 && wallet.txList('엄마')[0].memo === '판돈 지원');
  // 코인 회수(차감, 0 미만 방지)
  const r1 = wallet.bankReclaim('엄마', 99999999, '회수');
  check('은행장 회수: 잔액 한도(0)까지만 차감', r1.ok && r1.balance === 0 && wallet.balanceOf('엄마') === 0 && r1.delta === -105000);
  check('은행장 회수: 장부에 bank_reclaim 기록', wallet.txList('엄마')[0].type === 'bank_reclaim' && wallet.txList('엄마')[0].delta === -105000);
  // 잔액 직접 맞추기
  const adj = wallet.bankAdjust('엄마', 73500);
  check('은행장 조정: 잔액 정확히 73,500', adj.ok && adj.balance === 73500 && adj.delta === 73500 && wallet.balanceOf('엄마') === 73500);
  check('은행장 조정: 메모 기본값 "은행장 조정"', wallet.txList('엄마')[0].type === 'bank_adjust' && wallet.txList('엄마')[0].memo === '은행장 조정');
  wallet.bankAdjust('엄마', 80000);
  check('은행장 조정: 감소 방향 delta 음수', wallet.txList('엄마')[0].delta === 6500);
  // 새 판 초기화
  const rst = wallet.bankReset(100000);
  check('은행장 초기화: 모두 기본 100,000으로', rst.ok && rst.amount === 100000 && wallet.balanceOf('아빠') === 100000 && wallet.balanceOf('엄마') === 100000);
  check('은행장 초기화: bank_reset 기록', wallet.txList('엄마')[0].type === 'bank_reset' && wallet.txList('엄마')[0].delta === 20000);
  // 전체 은행 장부
  const led = wallet.bankLedger(30);
  check('전체 은행 장부: 지급·회수·조정·초기화 기록 포함', ['bank_mint', 'bank_reclaim', 'bank_adjust', 'bank_reset'].every((t) => led.some((x) => x.type === t)) && led.length >= 4);
  wallet.transfer({ from: '아빠', to: '엄마', amount: 10000, memo: '용돈' });
  const led2 = wallet.bankLedger(30);
  check('전체 은행 장부: 가족 송금 기록도 이름과 함께 포함', led2.some((x) => x.type === 'send' && x.name === '아빠') && led2.some((x) => x.type === 'receive' && x.name === '엄마'));
  // 가족별 손익 정산표
  wallet.bankMint('아빠', 25000, '테스트');
  wallet.bankReclaim('엄마', 40000, '테스트');
  const sm = wallet.settlementSummary();
  const rowA = sm.rows.find((r) => r.id === '아빠'), rowE = sm.rows.find((r) => r.id === '엄마');
  check('손익 정산표: 잔액·기본 100,000 대비 손익', sm.baseline === 100000 && rowA.balance === 115000 && rowA.net === 15000 && rowE.balance === 70000 && rowE.net === -30000, JSON.stringify(sm.rows));
  check('손익 정산표: 합계·총손익', sm.total === 185000 && sm.netTotal === -15000);
  // 은행장 계정 삭제 시 다음 계정이 자동 승계
  wallet.deleteAccount('아빠');
  check('은행장 계정 삭제 → 남은 계정이 은행장 승계', wallet.getBankerId() === '엄마');
}

// ---------- 5. QR ----------
{
  const q = qrMatrix('https://cnddmlek-hash.github.io/family-card-room/?room=ABC234');
  check('QR 생성 (버전 4, 33x33)', q.version === 4 && q.mat.length === 33 && q.mat.flat().some(Boolean));
}

// ---------- 6. 9개 게임 봇 대전 전체 시뮬레이션 ----------
function makePlayers(n) { return Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: '플레이어' + (i + 1), emoji: '🙂' })); }
function balancesFor(players, amt = 100000) { return Object.fromEntries(players.map((p) => [p.id, amt])); }

function simulate(game, nPlayers, opts = {}) {
  const players = makePlayers(nPlayers);
  const balances = balancesFor(players, opts.balance ?? 100000);
  const st = game.create(players, { ...opts, unit: opts.unit ?? 100, balances, round: 0 });
  let steps = 0;
  while (st.phase !== 'done' && steps < 4000) {
    const pid = game.actorId(st);
    if (!pid) throw new Error('actorId null at phase ' + st.phase);
    const a = game.bot(st);
    if (!a) throw new Error('bot returned null for ' + pid + ' at phase ' + st.phase);
    const r = game.action(st, pid, a);
    if (r && r.ok === false) throw new Error(`action rejected (${game.id}) step ${steps}: ${r.error} action=${JSON.stringify(a)} phase=${st.phase}`);
    // 뷰 생성 및 JSON 직렬화 확인
    for (const p of players) {
      const v = game.view(st, p.id);
      const rt = JSON.parse(JSON.stringify(v));
      if (!rt || rt.me !== p.id) throw new Error('view invalid');
    }
    steps++;
  }
  if (st.phase !== 'done') throw new Error(`game ${game.id} did not finish in ${steps} steps`);
  const v = game.view(st, null);
  if (!JSON.parse(JSON.stringify(v)).result) throw new Error('no result');
  if (!st.result || !st.result.deltas) throw new Error('missing deltas');
  for (const p of players) if (typeof st.result.deltas[p.id] !== 'number') throw new Error('missing delta for ' + p.id);
  return { steps, result: st.result, st };
}

// 일반 게임 설정
const SIM_CONFIG = {
  gostop: [{ n: 2 }, { n: 3 }],
  seotda: [{ n: 2 }, { n: 3 }, { n: 4 }],
  onecard: [{ n: 2 }, { n: 4 }, { n: 6 }],
  oldmaid: [{ n: 2 }, { n: 3 }, { n: 6 }],
  blackjack: [{ n: 1 }, { n: 3 }],
  highlow: [{ n: 1 }, { n: 3 }],
  holdem: [{ n: 2 }, { n: 3 }, { n: 6 }],
  indianpoker: [{ n: 2 }, { n: 4 }],
  memory: [{ n: 1, opts: { size: 'easy' } }, { n: 3, opts: { size: 'normal' } }, { n: 2, opts: { size: 'hard' } }],
};

for (const game of GAMES) {
  const cfgs = SIM_CONFIG[game.id] || [{ n: 2 }];
  let ok = true, err = '', runs = 0, totalSteps = 0;
  const zeroSum = ['gostop', 'seotda', 'holdem', 'indianpoker'].includes(game.id);
  const bonusOnly = ['onecard', 'oldmaid', 'memory'].includes(game.id);
  let zsOk = true, bonusOk = true;
  for (const c of cfgs) {
    const times = c.n === 1 ? 8 : 12;
    for (let k = 0; k < times; k++) {
      try {
        const sim = simulate(game, c.n, c.opts || {});
        runs++; totalSteps += sim.steps;
        const sum = Object.values(sim.result.deltas).reduce((a, b) => a + b, 0);
        if (zeroSum && sum !== 0) { zsOk = false; err = `${game.id} zero-sum violated sum=${sum}`; }
        if (bonusOnly) {
          for (const [pid, d] of Object.entries(sim.result.deltas)) if (d < 0) { bonusOk = false; err = `${game.id} negative bonus delta`; }
          if (sim.result.winners.length && sim.result.winners.some((w) => sim.result.deltas[w] <= 0)) { bonusOk = false; err = `${game.id} winner without bonus`; }
        }
      } catch (e) { ok = false; err = `n=${c.n}: ${e.message}`; break; }
    }
    if (!ok) break;
  }
  check(`${game.emoji} ${game.name} — 봇 대전 ${runs}판 완주`, ok, err);
  if (zeroSum) check(`${game.id} — 코인 제로섬 정산`, zsOk, err);
  if (bonusOnly) check(`${game.id} — 승리 보너스 +3,000 지급`, bonusOk, err);
}

// ---------- 7. 비밀 정보 가림(뷰 살균) 검사 ----------
{
  // 섯다: 다른 사람 손패는 뷰에 없어야
  const game = GAME_BY_ID.seotda;
  const players = makePlayers(3);
  const st = game.create(players, { unit: 100, balances: balancesFor(players) });
  const v = game.view(st, 'p1');
  const otherCards = [...st.cards.p2, ...st.cards.p3];
  const leaked = otherCards.filter((c) => JSON.stringify(v).includes(`"${c}"`));
  check('뷰 살균: 섯다 — 상대 패 미노출', leaked.length === 0 && v.myCards.length === 2, JSON.stringify(leaked));
  check('뷰 살균: 섯다 — 내 패 표시', v.myCards[0] === st.cards.p1[0]);

  // 고스톱: 상대 손패 미노출 (대통령 즉시 종료 판은 피해서 일반 진행 상태로 검사)
  const gs = GAME_BY_ID.gostop;
  let st2 = null;
  for (let seed = 1; seed < 300 && !st2; seed++) {
    const orig = Math.random; let x = seed >>> 0;
    Math.random = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    let cand = null;
    try { cand = gs.create(players.slice(0, 2), { unit: 100, balances: balancesFor(players) }); } finally { Math.random = orig; }
    if (cand.phase === 'play') st2 = cand;
  }
  const v2 = gs.view(st2, 'p1');
  const hand2 = st2.hands.p2.filter((c) => !st2.floor.includes(c));
  const leak2 = hand2.filter((c) => JSON.stringify(v2).includes(`"${c}"`));
  check('뷰 살균: 고스톱 — 상대 손패 미노출', leak2.length === 0 && v2.myHand.length === 10, JSON.stringify(leak2));

  // 원카드: 덱/상대 손패 미노출
  const oc = GAME_BY_ID.onecard;
  const st3 = oc.create(players.slice(0, 3), {});
  const v3 = oc.view(st3, 'p1');
  const secret = [...st3.deck, ...st3.hands.p2, ...st3.hands.p3];
  const leak3 = secret.filter((c) => JSON.stringify(v3).includes(`"${c}"`));
  check('뷰 살균: 원카드 —덱·상대 손패 미노출', leak3.length === 0, JSON.stringify(leak3.slice(0, 3)));

  // 홀덤: 상대 홀카드 미노출
  const hm = GAME_BY_ID.holdem;
  const st4 = hm.create(players.slice(0, 2), { unit: 100, balances: balancesFor(players) });
  const v4 = hm.view(st4, 'p1');
  const leak4 = st4.cards.p2.filter((c) => JSON.stringify(v4).includes(`"${c}"`));
  check('뷰 살균: 홀덤 — 상대 홀카드 미노출', leak4.length === 0 && v4.myCards.length === 2, JSON.stringify(leak4));

  // 인디언 포커: 내 카드는 안 보이고 남의 카드는 보임
  const ip = GAME_BY_ID.indianpoker;
  const st5 = ip.create(players.slice(0, 3), { unit: 100, balances: balancesFor(players) });
  const v5 = ip.view(st5, 'p1');
  check('뷰 살균: 인디언 포커 — 내 패 숨김·남의 패 공개', !('p1' in v5.visible) && v5.visible.p2 === st5.cards.p2 && v5.visible.p3 === st5.cards.p3, JSON.stringify(Object.keys(v5.visible)));

  // 블랙잭: 딜러 두 번째 카드 숨김
  const bj = GAME_BY_ID.blackjack;
  const st6 = bj.create(players.slice(0, 2), { balances: balancesFor(players) });
  bj.action(st6, 'p1', { type: 'bet', amount: 1000 });
  bj.action(st6, 'p2', { type: 'bet', amount: 1000 });
  const v6 = bj.view(st6, 'p1');
  check('뷰 살균: 블랙잭 — 딜러 2번째 카드 숨김', v6.dealer[1] === null && v6.dealer[0] !== null, JSON.stringify(v6.dealer));

  // 짝맞추기: 안 뒤집힌 카드 미노출
  const mem = GAME_BY_ID.memory;
  const st7 = mem.create(players.slice(0, 2), { size: 'hard' });
  const v7 = mem.view(st7, 'p1');
  const hidden = v7.cards.filter((c) => !c.open && c.e !== null).length;
  check('뷰 살균: 짝맞추기 — 뒤집히지 않은 카드 미노출', hidden === 0);
}

// ---------- 결과 공개 ----------
const summary = { total: results.length, passed: results.length - failed, failed, results };
window.__testResult = summary;
document.getElementById('out').textContent = results.map((r) => `${r.ok ? '✅' : '❌'} ${r.name}${r.ok ? '' : ' — ' + r.detail}`).join('\n') + `\n\n총 ${summary.total}개 · 통과 ${summary.passed} · 실패 ${summary.failed}`;
window.__done = true;
