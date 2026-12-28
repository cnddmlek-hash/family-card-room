// logic.js — 브라우저에서 실행하는 로직 스모크 테스트 (Node 없이 동작)
// tests/logic.html 에서 import 되고, 결과를 window.__testResult 로 공개한다.
import { evalSeotda, judgeSeotda, seotdaLabel } from '../src/games/seotda.js';
import { evaluate7, compareEval } from '../src/games/holdem.js';
import { scoreHwatu, bisangOf, stealPiFromAll, GOSTOP_DEFAULTS } from '../src/games/gostop.js';
import { classifyMeld, canAttachTo, handSum, hulaPoint, findMeldInHand, HULA_STOP_MAX } from '../src/games/hula.js';
import { omokWinLine, wouldFoul33, OMOK_SIZE } from '../src/games/omok.js';
import { axLegalMoves, axApplyMove, axPickOrigin, axNeighbors, AX_N } from '../src/games/ataxx.js';
import { betControlsHtml, QUICK_RAISES } from '../src/betting.js';
import { GAMES, GAME_BY_ID } from '../src/games/index.js';
import * as wallet from '../src/wallet.js';
import { qrMatrix } from '../src/qr.js';
import { HWATU, BONUS_CARDS, BONUS_IDS, goStopDeck, fullDeck48, fullDeck51, seotdaDeck20, getHwatu, isBonusCard, hwatuSVG, hwatuBackSVG } from '../src/hwatu.js';
import { deck52, deck54, getCard, cardSVG, SUITS, RANK_LABEL } from '../src/cards.js';
import { isPlayable, requiredSuit, attackVal, syncOneCard } from '../src/games/onecard.js';
import { isOpenCard, bestFive } from '../src/games/sevenpoker.js';
import { msPlaceMines, msCountAdj, msNeighbors, msOpenCascade, MS_SIZES } from '../src/games/minesweeper.js';
import { c4DropRow, c4WinLine, c4LegalCols, C4_ROWS, C4_COLS } from '../src/games/connect4.js';
import { LIAR_WORDS, LIAR_TOPICS, LIAR_HINTS, liarTally, normLiarText, liarWordCount } from '../src/games/liar.js';
import { CHOSUNG_WORDS, CHOSUNG_TOPICS, chosungOf, normChosungAnswer, isCorrectChosung, chosungWordCount } from '../src/games/chosung.js';
import { DRAW_WORDS, DRAW_COLORS, DRAW_WIDTHS, normDrawAnswer, isCorrectDraw, DRAW_LIMITS } from '../src/games/drawquiz.js';
import { sortHandForDisplay, sortStandardCards, sortHwatuCards, cycleSortMode, setSortMode, SORT_MODES } from '../src/cardsort.js';
import yutGame, { YUT_RESULTS, YUT_TRACKS, YUT_NODE_POS, YUT_NODES, YUT_CORNERS, rollYut, forward, backDest, adv, distToFinish, moveOptionsFor, nodeOf, canRoll, yutNodeLabel } from '../src/games/yutnori.js';
import { normalizeDisabled, parseDisabled, serializeDisabled, isDisabledGame, toggleDisabled, visibleGames, countDisabled, loadDisabled, saveDisabled, DISABLED_KEY, DISABLED_MSG } from '../src/gamemanage.js';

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
  // pick(고르기) 단계에서는 손에서 낸 카드(hand) 또는 덱에서 뒤집은 카드(draw)가 '대기(pending)' 상태
  function pendingCards(st) {
    if (st.phase !== 'pick' || !st.pick) return [];
    return st.pick.source === 'hand' ? [st.pick.handCard] : [st.pick.drawCard];
  }
  function allCardsOf(st) { return [...Object.values(st.hands).flat(), ...st.floor, ...st.deck, ...Object.values(st.taken).flat(), ...pendingCards(st)]; }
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
    st.phase = 'play'; st.goStop = null; st.pick = null; st.turnIdx = ids.indexOf(spec.turnPid || ids[0]);
    return conserved(st);
  }
  // 명시한 카드(먹은 패·바닥·낼 손패·덱 위) 말고는 자동으로 손패·덱에 채운다 (카드 중복 없음)
  function arrangeSimple(st, spec) {
    const ids = st.ids;
    const handN = ids.length === 2 ? 10 : 7;
    const taken = Object.fromEntries(ids.map((id) => [id, ((spec.taken && spec.taken[id]) || []).slice()]));
    const floor = (spec.floor || []).slice();
    const deckTop = (spec.deckTop || []).slice();
    const handSpec = spec.hand || {};
    const allSpec = [...Object.values(taken).flat(), ...floor, ...deckTop, ...Object.values(handSpec).flat()];
    if (new Set(allSpec).size !== allSpec.length) return false;
    const used = new Set(allSpec);
    const pool = goStopDeck(st.opts.bonusCount).filter((c) => !used.has(c));
    const hands = {};
    let pi = 0;
    for (const id of ids) {
      const pres = (handSpec[id] || []).slice();
      const want = (spec.handSize && spec.handSize[id] != null) ? spec.handSize[id] : handN;
      if (pres.length > want) return false;
      while (pres.length < want) pres.push(pool[pi++]);
      hands[id] = pres;
    }
    if (pi > pool.length) return false;
    const rest = pool.slice(pi);
    st.hands = hands; st.floor = floor;
    st.taken = Object.fromEntries(ids.map((id) => [id, taken[id]]));
    st.deck = [...rest, ...deckTop.slice().reverse()];
    st.phase = 'play'; st.goStop = null; st.pick = null; st.turnIdx = ids.indexOf(spec.turnPid || ids[0]);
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

  // --- 첫뻑 규칙: 각자 자기 첫 번째 턴의 뻑만 첫뻑! 도중 뻑은 0코인 ---
  {
    const stA = freshGostop({ unit: 100 });
    arrangePpeok(stA, 2, 'p1');
    gs.action(stA, 'p1', { type: 'play', card: '2-3' });
    check('첫뻑(a): 첫 턴(turn 0) 뻑 → 첫뻑 1,000코인 지급',
      stA.ppeokCount.p1 === 1 && stA.instantDeltas.p1 === 1000 && stA.instantDeltas.p2 === -1000 && stA.turnsPlayed.p1 === 1,
      JSON.stringify({ pc: stA.ppeokCount, d: stA.instantDeltas, t: stA.turnsPlayed }));

    // (b) p1이 뻑을 없이 첫 턴을 보낸 뒤, 두 번째 턴에 첫 뻑 → 보너스 0
    const st = freshGostop({ unit: 100 });
    const okWarm = arrangeState(st, {
      hands: { p1: ['1-2', '3-2', '4-2', '5-2', '6-2', '7-2', '8-2', '9-2', '10-2', '11-2'], p2: ['1-3', '3-3', '4-3', '5-3', '6-3', '7-3', '8-3', '9-3', '10-3', '11-3'] },
      floor: ['2-1', '12-0', '12-1', '12-2', '12-3', '2-2', '2-3', '11-1'],
      deckTop: ['10-0'],
    });
    gs.action(st, 'p1', { type: 'play', card: '4-2' });
    check('첫뻑(b): 준비 — p1 첫 턴(뻑 아님) 완료 → turnsPlayed.p1=1 · 차례 p2',
      okWarm && st.turnsPlayed.p1 === 1 && st.ppeokCount.p1 === 0 && st.phase === 'play' && gs.actorId(st) === 'p2',
      JSON.stringify({ okWarm, t: st.turnsPlayed, pc: st.ppeokCount, phase: st.phase, actor: gs.actorId(st) }));
    arrangePpeok(st, 3, 'p1');
    gs.action(st, 'p1', { type: 'play', card: '3-3' });
    check('첫뻑(b): 두 번째 턴(turn 1)의 첫 뻑 → 보너스 0코인 (첫뻑 아님)',
      st.ppeokCount.p1 === 1 && st.instantDeltas.p1 === 0 && st.instantDeltas.p2 === 0 && st.phase === 'play' && st.turnsPlayed.p1 === 2 && gs.actorId(st) === 'p2',
      JSON.stringify({ pc: st.ppeokCount, d: st.instantDeltas, phase: st.phase, t: st.turnsPlayed }));
    check('첫뻑(b): 배너 "첫 턴이 아니라 보너스 없음" · instantEvents 0코인 기록 · 로그',
      String(st.lastAction.celebrate && st.lastAction.celebrate.kind) === 'ppeokNone' && String(st.lastAction.celebrate.text).includes('첫 턴이 아니라') && String(st.lastAction.celebrate.text).includes('보너스 없음') && st.instantEvents.length === 1 && st.instantEvents[0].count === 1 && st.instantEvents[0].gain === 0 && st.log.some((l) => l.t.includes('보너스 없음')),
      JSON.stringify({ cel: st.lastAction.celebrate, ie: st.instantEvents }));
    arrangePpeok(st, 4, 'p1');
    gs.action(st, 'p1', { type: 'play', card: '4-3' });
    check('첫뻑(b): 도중 뻑 뒤 2뻑 → 2,000코인 지급 (뻑 횟수 기준)',
      st.ppeokCount.p1 === 2 && st.instantDeltas.p1 === 2000 && st.instantDeltas.p2 === -2000 && st.phase === 'play',
      JSON.stringify({ pc: st.ppeokCount, d: st.instantDeltas }));
    arrangePpeok(st, 5, 'p1');
    gs.action(st, 'p1', { type: 'play', card: '5-3' });
    check('첫뻑(b): 3뻑 → 3,000코인 + 게임 끝 (누적 +5,000/−5,000)',
      st.ppeokCount.p1 === 3 && st.phase === 'done' && st.result.reason === '3뻑 승리' && st.result.deltas.p1 === 5000 && st.result.deltas.p2 === -5000,
      JSON.stringify({ pc: st.ppeokCount, phase: st.phase, d: st.result && st.result.deltas }));

    // (c) 보너스 패를 먼저 낸 뒤 첫 일반 턴에 뻑 → 여전히 첫뻑
    const stC = freshGostop({ unit: 100 });
    arrangePpeok(stC, 2, 'p1', ['5-3'], true);
    gs.action(stC, 'p1', { type: 'play', card: 'b-0' });
    check('첫뻑(c): 보너스 패를 먼저 내도 turnsPlayed 0 유지', stC.turnsPlayed.p1 === 0 && gs.actorId(stC) === 'p1');
    gs.action(stC, 'p1', { type: 'play', card: '2-3' });
    check('첫뻑(c): 보너스 패 뒤 첫 일반 턴 뻑 → 첫뻑 1,000코인',
      stC.ppeokCount.p1 === 1 && stC.instantDeltas.p1 === 1000 && stC.instantDeltas.p2 === -1000 && stC.phase === 'play',
      JSON.stringify({ pc: stC.ppeokCount, d: stC.instantDeltas }));
  }

  // --- 고/스톱 타이밍: 점수를 먹어 기준 점수에 오르면 그 턴에 바로 묻는다 ---
  {
    const st = freshGostop({ unit: 100 });
    // p1: 사광 4점 + 홍단 2장(1-1, 2-1) → 이번 턴 3-2를 내서 바닥 3-1(홍단)과 짝 → 홍단 3점 완성 = 7점
    const ok1 = arrangeSimple(st, {
      taken: { p1: ['1-0', '3-0', '8-0', '12-0', '1-1', '2-1'] },
      floor: ['3-1', '2-2', '4-2', '5-2', '6-2', '9-2', '10-2', '11-2'],
      hand: { p1: ['3-2'] },
      deckTop: ['7-2'],
    });
    const r = gs.action(st, 'p1', { type: 'play', card: '3-2' });
    check('고/스톱(1): 점수를 먹어 7점에 오르면 그 턴에 바로 phase goStop',
      ok1 && r.ok === true && st.phase === 'goStop' && st.goStop && st.goStop.pid === 'p1' && st.goStop.score === 7 && gs.actorId(st) === 'p1' && scoreHwatu(st.taken.p1).total === 7,
      JSON.stringify({ ok1, phase: st.phase, gs: st.goStop, sc: scoreHwatu(st.taken.p1).total }));
    check('고/스톱(1): 손패가 남아 있으면 isLast=false (고·스톱 둘 다 가능)',
      st.hands.p1.length === 9 && st.goStop.isLast === false, JSON.stringify({ hand: st.hands.p1.length, isLast: st.goStop.isLast }));
    const v = gs.view(st, 'p1');
    check('고/스톱(1): 뷰 — phase goStop · actorId p1 · 점수/족보(사광+홍단) 표시',
      v.phase === 'goStop' && v.actorId === 'p1' && v.scores.p1.total === 7 && v.scores.p1.parts.some((p) => p.includes('홍단')) && v.scores.p1.parts.some((p) => p.includes('사광')),
      JSON.stringify(v.scores.p1));
    const rg = gs.action(st, 'p1', { type: 'go' });
    check('고/스톱(2): 고! → 1고 · lastOffer=7 · 다음 차례(p2)',
      rg.ok === true && st.gos.p1 === 1 && st.lastOffer.p1 === 7 && st.phase === 'play' && gs.actorId(st) === 'p2',
      JSON.stringify({ gos: st.gos, lastOffer: st.lastOffer, phase: st.phase, actor: gs.actorId(st) }));
    // 고 이후, 점수가 그대로(7점)인 채 내 턴을 마치면 다시 묻지 않는다
    const ok2 = arrangeSimple(st, {
      taken: { p1: ['1-0', '3-0', '8-0', '12-0', '1-1', '2-1', '3-1'] },
      floor: ['2-2', '4-2', '5-2', '6-2', '9-2', '10-2', '11-2', '7-2'],
      hand: { p1: ['8-2'] },
      deckTop: ['1-2'],
      turnPid: 'p1',
    });
    gs.action(st, 'p1', { type: 'play', card: '8-2' });
    check('고/스톱(3): 고 이후 점수가 그대로면 다시 묻지 않음 (phase play 유지)',
      ok2 && st.phase === 'play' && gs.actorId(st) === 'p2' && scoreHwatu(st.taken.p1).total === 7,
      JSON.stringify({ ok2, phase: st.phase, actor: gs.actorId(st), sc: scoreHwatu(st.taken.p1).total }));
    // 고 이후, 다음 턴에 1점 더 먹으면(띠 4장 → 5장 = +1점 → 8점) 다시 고/스톱
    const ok3 = arrangeSimple(st, {
      taken: { p1: ['1-0', '3-0', '8-0', '12-0', '1-1', '2-1', '3-1'] },
      floor: ['6-1', '9-2', '2-2', '4-2', '5-2', '10-2', '11-2', '7-2'],
      hand: { p1: ['6-2'] },
      deckTop: ['9-1'],
      turnPid: 'p1',
    });
    gs.action(st, 'p1', { type: 'play', card: '6-2' });
    check('고/스톱(4): 고 이후 1점 더 먹으면(8점) 다시 phase goStop · gos 유지',
      ok3 && st.phase === 'goStop' && st.goStop.pid === 'p1' && st.goStop.score === 8 && st.gos.p1 === 1 && scoreHwatu(st.taken.p1).total === 8 && scoreHwatu(st.taken.p1).ttiCount === 5,
      JSON.stringify({ ok3, phase: st.phase, gs: st.goStop, sc: scoreHwatu(st.taken.p1).total, tti: scoreHwatu(st.taken.p1).ttiCount }));
    const rs = gs.action(st, 'p1', { type: 'stop' });
    check('고/스톱(5): 스톱 → 스톱 승리 정산 (phase done)',
      rs.ok === true && st.phase === 'done' && st.result && st.result.reason === '스톱 승리' && st.result.winners[0] === 'p1',
      JSON.stringify({ phase: st.phase, reason: st.result && st.result.reason }));

    // 마지막 손패로 기준 점수에 오르면 묻지 않고 바로 스톱 승리
    const stL = freshGostop({ unit: 100 });
    const okL = arrangeSimple(stL, {
      taken: { p1: ['1-0', '3-0', '8-0', '12-0', '1-1', '2-1'] },
      floor: ['3-1', '2-2', '4-2', '5-2', '6-2', '9-2', '10-2', '11-2'],
      hand: { p1: ['3-2'] },
      handSize: { p1: 1 },
      deckTop: ['7-2'],
    });
    gs.action(stL, 'p1', { type: 'play', card: '3-2' });
    check('고/스톱(6): 마지막 손패로 7점 달성 → 묻지 않고 바로 스톱 승리 정산',
      okL && stL.phase === 'done' && stL.result && stL.result.reason === '스톱 승리' && stL.result.winners[0] === 'p1' && stL.hands.p1.length === 0 && scoreHwatu(stL.taken.p1).total === 7,
      JSON.stringify({ okL, phase: stL.phase, reason: stL.result && stL.result.reason, hand: stL.hands.p1.length }));

    // 3인 고스톱: 기준 점수 3점에서도 그 턴에 바로 묻는다
    const st3 = freshGostop({ unit: 100 }, 3);
    const ok3p = arrangeSimple(st3, {
      taken: { p1: ['1-0', '3-0', '8-0'] },   // 삼광 3점
      floor: ['2-2', '4-2', '5-2', '6-2', '9-2', '10-2'],
      hand: { p1: ['7-2'] },
      deckTop: ['11-2'],
    });
    gs.action(st3, 'p1', { type: 'play', card: '7-2' });
    check('고/스톱(7): 3인(기준 3점) — 이미 3점이면 점수를 먹은 그 턴에 바로 goStop · isLast=false',
      ok3p && st3.phase === 'goStop' && st3.goStop.pid === 'p1' && st3.goStop.score === 3 && st3.goStop.isLast === false && st3.hands.p1.length === 6,
      JSON.stringify({ ok3p, phase: st3.phase, gs: st3.goStop, hand: st3.hands.p1.length }));
  }

  // --- 바닥에 같은 월 두 장 → 둘 중 한 장만 고르는 pick 단계 (손패 매칭·뒤집은 패 매칭 둘 다) ---
  {
    // (a) 손패 매칭
    const st = freshGostop({ unit: 100 });
    const okA = arrangeSimple(st, {
      floor: ['5-2', '5-3', '2-2', '4-2', '6-2', '9-2', '10-2', '11-2'],
      hand: { p1: ['5-1'] },
      deckTop: ['7-2'],
    });
    const r = gs.action(st, 'p1', { type: 'play', card: '5-1' });
    check('고르기(a): 바닥 5월 두 장 → 자동으로 먹지 않고 phase pick에서 멈춤 (선택지 5-2·5-3)',
      okA && r.ok === true && st.phase === 'pick' && st.pick && st.pick.pid === 'p1' && st.pick.source === 'hand' && st.pick.month === 5 && st.pick.options.slice().sort().join(',') === '5-2,5-3' && gs.actorId(st) === 'p1',
      JSON.stringify({ okA, phase: st.phase, pick: st.pick && { pid: st.pick.pid, m: st.pick.month, o: st.pick.options } }));
    check('고르기(a): 아직 아무 카드도 먹지 않음 · 바닥 두 장 그대로 · 손패만 한 장 줄어듦',
      st.taken.p1.length === 0 && st.floor.includes('5-2') && st.floor.includes('5-3') && st.hands.p1.length === 9 && st.floor.length === 8,
      JSON.stringify({ taken: st.taken.p1, floor: st.floor, hand: st.hands.p1.length }));
    const v1 = gs.view(st, 'p1'), v2 = gs.view(st, 'p2');
    check('고르기(a): 뷰 살균 — 차례인 p1에게만 pick(두 장)이 보이고 p2에게는 안 보임',
      v1.pick && v1.pick.options.length === 2 && v1.pick.pid === 'p1' && !v2.pick && v2.phase === 'pick' && v2.actorId === 'p1',
      JSON.stringify({ p1pick: v1.pick, p2pick: v2.pick, p2actor: v2.actorId }));
    check('고르기(a): 다른 사람·바닥에 없는 패·잘못된 타입은 거부',
      gs.action(st, 'p2', { type: 'pick', card: '5-2' }).ok === false && gs.action(st, 'p1', { type: 'pick', card: '2-2' }).ok === false && gs.action(st, 'p1', { type: 'play', card: '5-1' }).ok === false && st.phase === 'pick',
      JSON.stringify({ phase: st.phase }));
    const rp = gs.action(st, 'p1', { type: 'pick', card: '5-2' });
    check('고르기(a): 5-2 선택 → 5-2·5-1만 내 먹은 패로, 5-3은 바닥에 남음',
      rp.ok === true && st.taken.p1.includes('5-2') && st.taken.p1.includes('5-1') && !st.taken.p1.includes('5-3') && st.floor.includes('5-3') && !st.floor.includes('5-2') && st.phase === 'play' && gs.actorId(st) === 'p2',
      JSON.stringify({ taken: st.taken.p1, floor: st.floor, phase: st.phase }));
    check('고르기(a): 고른 뒤 덱 뒤집기까지 정상 진행(뒤집은 7-2는 바닥으로) · 카드 보존 51장 · 턴 1회',
      st.floor.includes('7-2') && st.lastAction.drawCard === '7-2' && conserved(st) && st.turnsPlayed.p1 === 1,
      JSON.stringify({ floor: st.floor, draw: st.lastAction.drawCard, turns: st.turnsPlayed }));

    // (b) 뒤집은 패 매칭
    const stB = freshGostop({ unit: 100 });
    const okB = arrangeSimple(stB, {
      floor: ['6-2', '6-3', '2-2', '4-2', '9-2', '10-2', '11-2', '12-2'],
      hand: { p1: ['8-2'] },
      deckTop: ['6-0'],
    });
    const rb = gs.action(stB, 'p1', { type: 'play', card: '8-2' });
    check('고르기(b): 뒤집은 패가 바닥 같은 월 두 장과 만나면 phase pick(source draw)으로 멈춤',
      okB && rb.ok === true && stB.phase === 'pick' && stB.pick && stB.pick.source === 'draw' && stB.pick.pid === 'p1' && stB.pick.options.slice().sort().join(',') === '6-2,6-3' && stB.pick.drawCard === '6-0' && stB.lastAction.drawCard === '6-0' && stB.floor.includes('8-2'),
      JSON.stringify({ okB, phase: stB.phase, pick: stB.pick && { src: stB.pick.source, o: stB.pick.options, d: stB.pick.drawCard }, floor: stB.floor }));
    check('고르기(b): 아직 뒤집은 패·바닥 두 장 모두 내 것이 아님',
      !stB.taken.p1.includes('6-0') && !stB.taken.p1.includes('6-2') && !stB.taken.p1.includes('6-3') && stB.floor.includes('6-2') && stB.floor.includes('6-3'),
      JSON.stringify(stB.taken.p1));
    const botPickB = gs.bot(stB);
    check('고르기(b): 봇은 pick 단계에서 {type:pick} 액션을 낸다', botPickB && botPickB.type === 'pick' && ['6-2', '6-3'].includes(botPickB.card), JSON.stringify(botPickB));
    const rpB = gs.action(stB, 'p1', { type: 'pick', card: '6-3' });
    check('고르기(b): 6-3 선택 → 6-3·6-0만 내 먹은 패로 · 6-2는 바닥에 남음 · 차례 p2로 넘어감',
      rpB.ok === true && stB.taken.p1.slice().sort().join(',') === '6-0,6-3' && stB.floor.includes('6-2') && stB.phase === 'play' && gs.actorId(stB) === 'p2' && conserved(stB),
      JSON.stringify({ taken: stB.taken.p1, floor: stB.floor, phase: stB.phase }));

    // (c) 봇 가치 우선순위: 광(11-0) > 쌍피(11-1)
    const stC = freshGostop({ unit: 100 });
    const okC = arrangeSimple(stC, {
      floor: ['11-0', '11-1', '2-2', '4-2', '6-2', '9-2', '10-2', '12-2'],
      hand: { p1: ['11-2'] },
      deckTop: ['7-2'],
    });
    gs.action(stC, 'p1', { type: 'play', card: '11-2' });
    const bp = gs.bot(stC);
    check('고르기(c): 봇은 광(11-0) > 쌍피(11-1) → 광을 고른다', okC && stC.phase === 'pick' && bp && bp.type === 'pick' && bp.card === '11-0', JSON.stringify({ phase: stC.phase, bp }));
    const rpC = gs.action(stC, 'p1', bp);
    check('고르기(c): 봇 선택으로 11-0·11-2가 내 먹은 패로, 11-1은 바닥에 남음',
      rpC.ok === true && stC.taken.p1.slice().sort().join(',') === '11-0,11-2' && stC.floor.includes('11-1') && conserved(stC),
      JSON.stringify(stC.taken.p1));

    // (d) 손패 pick → 고른 뒤 뒤집은 패가 또 다른 월의 두 장과 매칭 → 두 번째 pick → 완료
    const stD = freshGostop({ unit: 100 });
    const okD = arrangeSimple(stD, {
      floor: ['5-2', '5-3', '6-2', '6-3', '2-2', '4-2', '9-2', '10-2'],
      hand: { p1: ['5-1'] },
      deckTop: ['6-0'],
    });
    gs.action(stD, 'p1', { type: 'play', card: '5-1' });
    check('고르기(d): 첫 번째 pick(손패 5월)', okD && stD.phase === 'pick' && stD.pick.source === 'hand');
    gs.action(stD, 'p1', { type: 'pick', card: '5-3' });
    check('고르기(d): 고른 뒤 뒤집은 6-0이 바닥 6-2·6-3과 만나 두 번째 pick(source draw)으로 멈춤',
      stD.phase === 'pick' && stD.pick && stD.pick.source === 'draw' && stD.pick.drawCard === '6-0' && stD.pick.options.slice().sort().join(',') === '6-2,6-3' && stD.taken.p1.slice().sort().join(',') === '5-1,5-3' && stD.floor.includes('5-2') && stD.floor.includes('6-2') && stD.floor.includes('6-3'),
      JSON.stringify({ phase: stD.phase, pick: stD.pick && { src: stD.pick.source, o: stD.pick.options, d: stD.pick.drawCard }, taken: stD.taken.p1, floor: stD.floor }));
    gs.action(stD, 'p1', { type: 'pick', card: '6-2' });
    check('고르기(d): 두 번째 선택 6-2 → 6-2·6-0까지 내 먹은 패 · 5-2·6-3은 바닥에 남음 · 차례 넘어감',
      stD.phase === 'play' && gs.actorId(stD) === 'p2' && stD.taken.p1.slice().sort().join(',') === '5-1,5-3,6-0,6-2' && stD.floor.includes('5-2') && stD.floor.includes('6-3') && !stD.floor.includes('6-2') && stD.turnsPlayed.p1 === 1 && conserved(stD),
      JSON.stringify({ phase: stD.phase, actor: gs.actorId(stD), taken: stD.taken.p1, floor: stD.floor, turns: stD.turnsPlayed }));

    // (e) 바닥 두 장 중 하나를 고른 뒤 뒤집은 패가 남은 한 장과 같은 월(4장째) → 뻑이 아니라 4장 모두 내 것
    const stE = freshGostop({ unit: 100 });
    const okE = arrangeSimple(stE, {
      floor: ['5-2', '5-3', '2-2', '4-2', '9-2', '10-2', '11-2', '12-2'],
      hand: { p1: ['5-1'] },
      deckTop: ['5-0'],
    });
    gs.action(stE, 'p1', { type: 'play', card: '5-1' });
    gs.action(stE, 'p1', { type: 'pick', card: '5-2' });
    check('고르기(e): 5-2 선택 후 뒤집은 5-0(4장째) → 뻑이 아니라 남은 5-3과 짝 → 5월 4장 전부 내 먹은 패',
      okE && stE.ppeokCount.p1 === 0 && stE.phase === 'play' && ['5-0', '5-1', '5-2', '5-3'].every((c) => stE.taken.p1.includes(c)) && stE.floor.every((c) => getHwatu(c).m !== 5) && conserved(stE),
      JSON.stringify({ pc: stE.ppeokCount.p1, phase: stE.phase, taken: stE.taken.p1, floor: stE.floor }));

    // (f) 뻑으로 세 장 쌓인 월은 4장째를 내면 고르지 않고 폭탄(4장 싹쓸이)
    const stF = freshGostop({ unit: 100 });
    const okF = arrangeSimple(stF, {
      floor: ['8-0', '8-1', '8-2', '2-2', '4-2', '9-2', '10-2', '11-2'],
      hand: { p1: ['8-3'] },
      deckTop: ['7-2'],
    });
    const rf = gs.action(stF, 'p1', { type: 'play', card: '8-3' });
    check('고르기(f): 바닥 같은 월 3장 + 4장째 → pick 없이 폭탄(4장 싹쓸이) · phase play 유지',
      okF && rf.ok === true && stF.phase === 'play' && ['8-0', '8-1', '8-2', '8-3'].every((c) => stF.taken.p1.includes(c)) && stF.lastAction.events.some((e) => e.includes('폭탄')) && conserved(stF),
      JSON.stringify({ phase: stF.phase, taken: stF.taken.p1, ev: stF.lastAction.events }));
  }

  // --- 효과음 이벤트(sfx): 엔진이 재생할 소리를 view.sfx로 알려준다 ---
  {
    const st = freshGostop({ unit: 100 });
    arrangeSimple(st, { floor: ['5-2', '2-2', '4-2', '6-2', '9-2', '10-2', '11-2', '12-2'], hand: { p1: ['3-2'] }, deckTop: ['7-2'] });
    const before = gs.view(st, 'p1').sfx.seq;
    gs.action(st, 'p1', { type: 'play', card: '3-2' });
    const v = gs.view(st, 'p1');
    check('효과음: 패 내기 → sfx.seq 증가 + slap/flip 이벤트 기록',
      v.sfx && v.sfx.seq === before + 1 && v.sfx.ev.some((e) => e[0] === 'slap') && v.sfx.ev.some((e) => e[0] === 'flip'), JSON.stringify(v.sfx));
    const st2 = freshGostop({ unit: 100 });
    arrangeSimple(st2, { floor: ['4-0', '2-2', '3-2', '6-2', '9-2', '10-2', '11-2', '12-2'], hand: { p1: ['4-2'] }, deckTop: ['7-2'] });
    gs.action(st2, 'p1', { type: 'play', card: '4-2' });
    check('효과음: 짝 맞음 → match 이벤트', gs.view(st2, 'p1').sfx.ev.some((e) => e[0] === 'match'), JSON.stringify(gs.view(st2, 'p1').sfx));
  }

  // --- 🔒 카드 불변식: 무작위 봇 대전 210판(2인+3인) · 매 수마다 중복 0 · 총 48+보너스장 · 월별 정확히 4장 ---
  {
    function invariantCheck(st) {
      const all = [];
      for (const id of st.ids) all.push(...st.hands[id]);
      all.push(...st.floor, ...st.deck);
      for (const id of st.ids) all.push(...st.taken[id]);
      // pick(고르기) 대기 중인 카드: 손패에서 낸 카드(hand) 또는 덱에서 뒤집은 카드(draw)
      if (st.phase === 'pick' && st.pick) all.push(st.pick.source === 'hand' ? st.pick.handCard : st.pick.drawCard);
      const seen = new Set();
      const dups = [];
      for (const c of all) { if (seen.has(c)) dups.push(c); seen.add(c); }
      const want = 48 + st.opts.bonusCount;
      const mc = {};
      let bonusN = 0;
      for (const c of seen) { const m = getHwatu(c).m; if (m >= 1 && m <= 12) mc[m] = (mc[m] || 0) + 1; else bonusN++; }
      const monthBad = [];
      for (let m = 1; m <= 12; m++) if (mc[m] !== 4) monthBad.push(`${m}월 ${mc[m] || 0}장`);
      if (bonusN !== st.opts.bonusCount) monthBad.push(`보너스 ${bonusN}장(기대 ${st.opts.bonusCount})`);
      let pickBad = false;
      if (st.pick) pickBad = !st.pick.options.every((c) => st.floor.includes(c) && getHwatu(c).m === st.pick.month && st.floor.filter((f) => getHwatu(f).m === st.pick.month).length === 2);
      return { ok: dups.length === 0 && all.length === want && monthBad.length === 0 && !pickBad, dups, total: all.length, want, monthBad, pickBad };
    }
    let okInv = true, invErr = '', moves = 0, gamesRun = 0, pickMoves = 0, ppeokEvents = 0, specialEvents = 0, bonusEvents = 0, goEvents = 0;
    for (const n of [2, 3]) {
      for (let k = 0; k < 105; k++) {
        const players = makePlayers(n);
        const st = withRng(5000 + k * 13 + n * 7, () => gs.create(players, { unit: 100, balances: balancesFor(players, 1000000), round: 0 }));
        let iv = invariantCheck(st);
        if (!iv.ok) { okInv = false; invErr = `초기 n=${n} k=${k}: ${JSON.stringify(iv)}`; break; }
        let steps = 0;
        while (st.phase !== 'done' && steps < 4000) {
          const pid = gs.actorId(st);
          const a = gs.bot(st);
          if (!a) { okInv = false; invErr = `bot null n=${n} k=${k} phase=${st.phase}`; break; }
          if (st.phase === 'pick') pickMoves++;
          const r = gs.action(st, pid, a);
          if (!r || r.ok === false) { okInv = false; invErr = `rejected n=${n} k=${k} step=${steps}: ${r && r.error}`; break; }
          const ev = (st.lastAction && st.lastAction.events || []).join(' ');
          if (ev.includes('뻑')) ppeokEvents++;
          if (/쪽!|쓸!|폭탄|따닥/.test(ev)) specialEvents++;
          if (ev.includes('보너스')) bonusEvents++;
          iv = invariantCheck(st);
          if (!iv.ok) { okInv = false; invErr = `n=${n} k=${k} step=${steps} phase=${st.phase}: ${JSON.stringify(iv)}`; break; }
          if (st.phase === 'goStop' && st.hands[st.goStop.pid].length === 0) { okInv = false; invErr = `손패 0장인데 고/스톱 n=${n} k=${k}`; break; }
          if (st.phase === 'goStop') goEvents++;
          steps++; moves++;
        }
        if (!okInv) break;
        if (st.phase !== 'done' || !st.result) { okInv = false; invErr = `미종료 n=${n} k=${k} steps=${steps}`; break; }
        const sum = Object.values(st.result.deltas).reduce((a, b) => a + b, 0);
        if (sum !== 0) { okInv = false; invErr = `제로섬 위반 n=${n} k=${k} sum=${sum}`; break; }
        gamesRun++;
      }
      if (!okInv) break;
    }
    check('🔒 카드 불변식: 무작위 210판(2인+3인) — 매 수마다 중복 0 · 총 48+보너스장 · 월별 정확히 4장 · 제로섬',
      okInv && gamesRun === 210, `${invErr} games=${gamesRun} moves=${moves}`);
    check('🔒 불변식 테스트가 pick·뻑·쪽/쓸/폭탄·보너스·고/스톱 경로를 실제로 지나감',
      pickMoves > 0 && ppeokEvents > 0 && specialEvents > 0 && bonusEvents > 0 && goEvents > 0,
      `pick=${pickMoves} ppeok=${ppeokEvents} special=${specialEvents} bonus=${bonusEvents} gostop=${goEvents}`);
  }
}

// ---------- 3-3. 고스톱 v4: 비상 · 보너스 피 뺏기 · 국진 1회 변경 · 4~6인 광팔기 관전 · 선(승자 시작) · 배너/외침 ----------
{
  const gs = GAME_BY_ID.gostop;
  const mkP = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: '플레이어' + (i + 1), emoji: '🙂' }));
  const bal = (players) => Object.fromEntries(players.map((p) => [p.id, 100000]));
  function withRng(seed, fn) {
    const orig = Math.random; let x = seed >>> 0;
    Math.random = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    try { return fn(); } finally { Math.random = orig; }
  }
  function fresh(players, opts = {}) {
    for (let seed = 1; seed < 800; seed++) {
      const st = withRng(seed, () => gs.create(players, { balances: bal(players), ...opts }));
      if (st.phase === 'play') return st;
    }
    throw new Error('fresh: no play state');
  }
  function allCards(st) {
    const all = [];
    for (const id of st.ids) all.push(...st.hands[id]);
    all.push(...st.floor, ...st.deck);
    for (const id of st.ids) all.push(...st.taken[id]);
    if (st.phase === 'pick' && st.pick) all.push(st.pick.source === 'hand' ? st.pick.handCard : st.pick.drawCard);
    return all;
  }
  function conserved(st) {
    const all = allCards(st); const seen = new Set(all);
    const want = 48 + st.opts.bonusCount;
    const mc = {}; let bonusN = 0;
    for (const c of seen) { const m = getHwatu(c).m; if (m >= 1 && m <= 12) mc[m] = (mc[m] || 0) + 1; else bonusN++; }
    let monthOk = true;
    for (let m = 1; m <= 12; m++) if (mc[m] !== 4) monthOk = false;
    return { ok: all.length === want && seen.size === want && monthOk && bonusN === st.opts.bonusCount, total: all.length, want, dup: all.length - seen.size, monthOk, bonusN };
  }
  function arrange(st, spec) {
    const ids = st.ids;
    const handN = ids.length === 2 ? 10 : 7;
    const taken = Object.fromEntries(ids.map((id) => [id, ((spec.taken && spec.taken[id]) || []).slice()]));
    const floor = (spec.floor || []).slice();
    const deckTop = (spec.deckTop || []).slice();
    const handSpec = spec.hand || {};
    const allSpec = [...Object.values(taken).flat(), ...floor, ...deckTop, ...Object.values(handSpec).flat()];
    if (new Set(allSpec).size !== allSpec.length) return false;
    const used = new Set(allSpec);
    const pool = goStopDeck(st.opts.bonusCount).filter((c) => !used.has(c));
    const hands = {}; let pi = 0;
    for (const id of ids) {
      const pres = (handSpec[id] || []).slice();
      const want = (spec.handSize && spec.handSize[id] != null) ? spec.handSize[id] : handN;
      if (pres.length > want) return false;
      while (pres.length < want) pres.push(pool[pi++]);
      hands[id] = pres;
    }
    if (pi > pool.length) return false;
    st.hands = hands; st.floor = floor;
    st.taken = Object.fromEntries(ids.map((id) => [id, taken[id]]));
    st.deck = [...pool.slice(pi), ...deckTop.slice().reverse()];
    st.phase = 'play'; st.goStop = null; st.pick = null; st.banner = null;
    st.turnIdx = ids.indexOf(spec.turnPid || ids[0]);
    return conserved(st).ok;
  }

  // --- 비상 알림 (bisangOf 순수 함수) ---
  {
    const has = (own, dead, label) => bisangOf(own, dead).includes(label);
    check('비상: 홍단 2장(1-1·2-1) + 3-1 살아 있음 → 홍단비상', has(['1-1', '2-1'], [], '홍단비상'));
    check('비상: 홍단 2장이지만 3-1을 상대가 먹어 죽음 → 홍단비상 아님', !has(['1-1', '2-1'], ['3-1'], '홍단비상'));
    check('비상: 청단 2장(6-1·9-1) → 청단비상 (10-1 생존) / 10-1 죽으면 아님', has(['6-1', '9-1'], [], '청단비상') && !has(['6-1', '9-1'], ['10-1'], '청단비상'));
    check('비상: 초단 2장(4-1·7-1) → 초단비상 / 5-1 죽으면 아님', has(['4-1', '7-1'], [], '초단비상') && !has(['4-1', '7-1'], ['5-1'], '초단비상'));
    check('비상: 고도리 2장(2-0·8-1) → 고도리비상 / 4-0 죽으면 아님', has(['2-0', '8-1'], [], '고도리비상') && !has(['2-0', '8-1'], ['4-0'], '고도리비상'));
    check('비상: 광 2장 + 남은 광 생존 → 광비상 / 남은 광 전부 죽으면 아님', has(['1-0', '3-0'], [], '광비상') && !has(['1-0', '3-0'], ['8-0', '11-0', '12-0'], '광비상'));
    check('비상: 광 1장이면 아님 · 4광+5번째 생존 → 광비상(오광 가능) · 5광 완성 → 아님', !has(['1-0'], [], '광비상') && has(['1-0', '3-0', '8-0', '11-0'], [], '광비상') && !has(['1-0', '3-0', '8-0', '11-0', '12-0'], [], '광비상'));
    check('비상: 3장 다 먹었거나 1장만 먹으면 비상 아님', bisangOf(['1-1', '2-1', '3-1'], []).length === 0 && bisangOf(['1-1'], []).length === 0);
  }
  // --- 비상 상태: 새로 생길 때만 flash/배너/사이렌/외침 ---
  {
    const st = fresh(mkP(2), { unit: 100 });
    const ok = arrange(st, {
      taken: { p1: ['1-1'], p2: [] },
      floor: ['2-1', '4-2', '5-2', '6-2', '9-2', '10-2', '11-2', '12-2'],
      hand: { p1: ['2-2'] },
      deckTop: ['7-2'],
    });
    const r = gs.action(st, 'p1', { type: 'play', card: '2-2' });
    const v = gs.view(st, 'p1');
    check('비상(상태): 2번째 홍단(2-1)을 먹는 순간 → bisang.p1에 홍단비상 · flash · 배너 · 사이렌/외침',
      ok && r.ok === true && (st.bisang.p1 || []).includes('홍단비상') && st.bisangFlash.some((f) => f.pid === 'p1' && f.label === '홍단비상')
      && v.bisang.p1.includes('홍단비상') && st.banner && st.banner.kind === 'bisang' && st.banner.text.includes('홍단비상')
      && st.sfx.ev.some((e) => e[0] === 'bisang') && st.sfx.ev.some((e) => e[0] === 'say' && e[2] === '홍단 비상!'),
      JSON.stringify({ b: st.bisang, flash: st.bisangFlash, banner: st.banner, sfx: st.sfx.ev }));
    const oppCard = st.hands.p2.find((c) => !isBonusCard(c));
    gs.action(st, 'p2', { type: 'play', card: oppCard });
    check('비상(상태): 이미 알린 비상은 다시 flash/사이렌/배너 없음', (st.bisangFlash || []).length === 0 && !(st.sfx.ev || []).some((e) => e[0] === 'bisang') && !(st.banner && st.banner.kind === 'bisang'),
      JSON.stringify({ flash: st.bisangFlash, banner: st.banner, sfx: st.sfx.ev }));
  }

  // --- 보너스 패(쌍피): 다른 모든 참가자에게서 피 1장씩 뺏어오기 ---
  {
    // (a) 손패 보너스: 모든 상대에게서 피 1장씩 (일반 피 우선, 없으면 non-bonus 쌍피, 보너스는 안 뺏음, 0장이면 건너뜀)
    const st = fresh(mkP(3), { unit: 100 });
    const ok = arrange(st, {
      taken: { p1: [], p2: ['4-2', '11-1'], p3: ['b-1'] },
      floor: ['2-2', '3-2', '5-2', '6-2', '9-2', '10-2'],
      hand: { p1: ['b-0'] },
      deckTop: ['8-2'],
    });
    const r = gs.action(st, 'p1', { type: 'play', card: 'b-0' });
    check('보너스(손패): 상대 전원에게서 피 1장씩 — p2는 일반 피(4-2) 먼저 · p3는 보너스뿐이라 건너뜀 · 2피+1피 = 3피 · 카드 불변식',
      ok && r.ok === true && st.taken.p1.includes('b-0') && st.taken.p1.includes('4-2') && !st.taken.p2.includes('4-2') && st.taken.p2.includes('11-1')
      && st.taken.p3.includes('b-1') && !st.taken.p1.includes('b-1') && scoreHwatu(st.taken.p1).pi === 3
      && st.phase === 'play' && gs.actorId(st) === 'p1' && (st.lastAction.events.join(' ')).includes('뺏어오기')
      && st.log.some((l) => l.t.includes('뺏어오기')) && st.sfx.ev.some((e) => e[0] === 'steal') && conserved(st).ok,
      JSON.stringify({ taken: st.taken, ev: st.lastAction.events, sfx: st.sfx.ev }));
    // (b) 일반 피가 없으면 non-bonus 쌍피 1장을 뺏아온다
    const st2 = fresh(mkP(2), { unit: 100 });
    const ok2 = arrange(st2, {
      taken: { p1: [], p2: ['11-1'] },
      floor: ['2-2', '3-2', '4-2', '5-2', '6-2', '9-2', '10-2', '12-2'],
      hand: { p1: ['b-1'] },
      deckTop: ['8-2'],
    });
    gs.action(st2, 'p1', { type: 'play', card: 'b-1' });
    check('보너스(손패): 상대에게 일반 피가 없으면 non-bonus 쌍피(11-1) 1장을 뺏아온다', ok2 && st2.taken.p1.includes('11-1') && st2.taken.p2.length === 0 && conserved(st2).ok, JSON.stringify(st2.taken));
    // (c) 뒤집은 보너스
    const st3 = fresh(mkP(3), { unit: 100 });
    const ok3 = arrange(st3, {
      taken: { p1: [], p2: ['4-3'], p3: ['5-3'] },
      floor: ['2-2', '3-2', '5-2', '6-2', '9-2', '10-2'],
      hand: { p1: ['2-3'] },
      deckTop: ['b-2', '8-2'],
    });
    const r3 = gs.action(st3, 'p1', { type: 'play', card: '2-3' });
    check('보너스(뒤집기): 뒤집힌 보너스로도 상대 전원에게서 피 1장씩(4-3·5-3) 뺏어옴 · 보너스 2피 + 뺏은 2피 + 낸 패로 먹은 2-2·2-3 2피 = 6피',
      ok3 && r3.ok === true && st3.taken.p1.includes('b-2') && st3.taken.p1.includes('4-3') && st3.taken.p1.includes('5-3')
      && !st3.taken.p2.includes('4-3') && !st3.taken.p3.includes('5-3') && scoreHwatu(st3.taken.p1).pi === 6
      && st3.sfx.ev.some((e) => e[0] === 'steal') && (st3.lastAction.events.join(' ')).includes('뺏어오기') && conserved(st3).ok,
      JSON.stringify({ taken: st3.taken, ev: st3.lastAction.events }));
    // (d) 바닥 보너스: 선이 가져갈 때도 같은 뺏기 로직 · 실제 딜에서 바닥 보너스 판 확인
    const st4 = fresh(mkP(3), { unit: 100 });
    st4.taken.p2 = ['1-2']; st4.taken.p3 = ['11-2'];
    const ev = [];
    const got = stealPiFromAll(st4, st4.ids[0], ev, '🎁 바닥 보너스 효과', true);
    check('보너스(바닥): 선이 바닥 보너스를 가져갈 때도 상대에 피가 있으면 다른 참가자 피 1장씩 뺏어오기',
      got.length === 2 && st4.taken[st4.ids[0]].includes('1-2') && st4.taken[st4.ids[0]].includes('11-2') && st4.taken.p2.length === 0 && st4.taken.p3.length === 0 && ev.join(' ').includes('뺏어오기'),
      JSON.stringify({ got, taken: st4.taken, ev }));
    let foundBoardBonus = false, boardOk = true;
    for (let seed = 1; seed < 300 && !foundBoardBonus; seed++) {
      const players = mkP(2);
      const stB = withRng(seed, () => gs.create(players, { balances: bal(players), bonusCount: 3 }));
      if (stB.phase !== 'play') continue;
      const sb = stB.taken[stB.ids[0]].filter(isBonusCard);
      if (sb.length) { foundBoardBonus = true; boardOk = conserved(stB).ok && stB.log.some((l) => l.t.includes('바닥 보너스')); }
    }
    check('보너스(바닥): 바닥 보너스 판 — 선이 가져가고 51장 불변식 유지', foundBoardBonus && boardOk);
  }

  // --- 9월 국진(열끗 ⇄ 쌍피) 1회 변경 ---
  {
    const ninePi = ['1-2', '1-3', '2-2', '2-3', '3-2', '3-3', '4-2', '4-3', '5-2'];
    const y = scoreHwatu(['9-0', ...ninePi.slice(0, 8)]);
    const p = scoreHwatu(['9-0', ...ninePi.slice(0, 8)], 'ssangpi');
    check('국진 점수(기본 열끗): 9-0 + 피 8장 → 열끗 1장 · 피 8 · 0점', y.yeol === 1 && y.pi === 8 && y.total === 0 && y.gukjinMode === 'yeol', JSON.stringify({ yeol: y.yeol, pi: y.pi, total: y.total }));
    check('국진 점수(쌍피 변경): 9-0 + 피 8장 → 피 10장 = 1점 · 열끗 0 · 쌍피 1장 포함', p.yeol === 0 && p.pi === 10 && p.piPts === 1 && p.total === 1 && p.gukjinAsPi === true, JSON.stringify({ yeol: p.yeol, pi: p.pi, total: p.total }));
    const y2 = scoreHwatu(['9-0', '5-0', '6-0', '7-0']);
    const p2 = scoreHwatu(['9-0', '5-0', '6-0', '7-0'], 'ssangpi');
    check('국진 점수: 열끗 4장 → 0점 / 쌍피 변경 시 열끗 3장 + 피 2점', y2.yeol === 4 && y2.pi === 0 && p2.yeol === 3 && p2.pi === 2, JSON.stringify({ y2: [y2.yeol, y2.pi], p2: [p2.yeol, p2.pi] }));
    const seven = ['9-0', '2-0', '4-0', '5-0', '6-0', '7-0', '8-1'];
    check('국진 점수: 열끗 7장(멍따) → 변경 시 열끗 6장(멍따 아님) + 피 2점', scoreHwatu(seven).yeol === 7 && scoreHwatu(seven, 'ssangpi').yeol === 6 && scoreHwatu(seven, 'ssangpi').pi === 2);

    const st = fresh(mkP(3), { unit: 100 });
    const ok = arrange(st, {
      taken: { p1: ['9-0', ...ninePi], p2: [], p3: [] },
      floor: ['6-2', '7-2', '10-2', '11-2', '12-2', '8-3'],
      hand: { p1: ['6-3'] },
      deckTop: ['12-3'],
    });
    const v0 = gs.view(st, 'p1');
    check('국진(상태): 9-0 보유·내 차례 → canSwitchGukjin true · 기본 yeol · 0점', ok && v0.canSwitchGukjin === true && v0.gukjinMode.p1 === 'yeol' && v0.gukjinSwitched.p1 === false && v0.scores.p1.total === 0,
      JSON.stringify({ ok, can: v0.canSwitchGukjin, mode: v0.gukjinMode, sc: v0.scores.p1 && v0.scores.p1.total }));
    const r = gs.action(st, 'p1', { type: 'gukjin' });
    const v1 = gs.view(st, 'p1');
    check('국진(상태): 1회 변경 → ssangpi · switched=true · 점수 0→2점 · 로그/잠금',
      r.ok === true && st.gukjinMode.p1 === 'ssangpi' && st.gukjinSwitched.p1 === true && v1.scores.p1.total === 2 && v1.scores.p1.pi === 11 && v1.scores.p1.yeol === 0
      && v1.canSwitchGukjin === false && st.log.some((l) => l.t.includes('국진') && l.t.includes('쌍피')) && conserved(st).ok,
      JSON.stringify({ res: r, mode: st.gukjinMode, sw: st.gukjinSwitched, sc: v1.scores.p1 }));
    check('국진(상태): 두 번째 변경은 거부 (한 판에 1회)', gs.action(st, 'p1', { type: 'gukjin' }).ok === false && st.gukjinMode.p1 === 'ssangpi');
    const stB = fresh(mkP(2), { unit: 100 });
    arrange(stB, { taken: { p1: ['9-0', '1-2'], p2: [] }, floor: ['4-2', '5-2', '6-2', '9-2', '10-2', '11-2', '12-2', '3-3'], hand: { p1: ['4-3'] }, deckTop: ['7-2'] });
    check('국진(상태): 9-0이 없는 상대·차례가 아닌 사람은 거부', gs.action(stB, 'p2', { type: 'gukjin' }).ok === false && stB.gukjinSwitched.p2 === false);
    const st2 = fresh(mkP(3), { unit: 100 });
    const ok2 = arrange(st2, {
      taken: { p1: ['1-0', '3-0', '8-0', '9-0', ...ninePi] },
      floor: ['7-2', '10-2', '11-2', '12-2', '8-3'],
      hand: { p1: ['6-3'] }, handSize: { p1: 1 },
      deckTop: ['9-3'],
    });
    gs.action(st2, 'p1', { type: 'gukjin' });
    gs.action(st2, 'p1', { type: 'play', card: '6-3' });
    check('국진(정산): 쌍피로 바꾸면 스톱 점수에 반영 (삼광 3 + 피 11장 2 = 5점) · result.winPoints 5',
      ok2 && st2.phase === 'done' && st2.result && st2.result.reason === '스톱 승리' && st2.result.winPoints === 5 && st2.result.lines[0].includes('피 11장'),
      JSON.stringify({ ok2, phase: st2.phase, wp: st2.result && st2.result.winPoints, lines: st2.result && st2.result.lines.slice(0, 2) }));
    const st3 = fresh(mkP(2), { unit: 100 });
    arrange(st3, {
      taken: { p1: ['9-0', ...ninePi.slice(0, 8)], p2: [] },
      floor: ['6-2', '7-2', '10-2', '11-2', '12-2', '8-3'],
      hand: { p1: ['6-3'] }, handSize: { p1: 1 },
      deckTop: ['12-3'],
    });
    const b1 = gs.bot(st3);
    check('국진(봇): 쌍피로 바꾸면 점수가 더 높으면 {type:gukjin} 자동 선택', b1 && b1.type === 'gukjin', JSON.stringify(b1));
    gs.action(st3, 'p1', b1);
    const b2 = gs.bot(st3);
    check('국진(봇): 변경 후에는 다시 gukjin을 내지 않고 카드를 낸다', b2 && b2.type === 'play' && st3.gukjinSwitched.p1 === true, JSON.stringify(b2));
    const st4 = fresh(mkP(2), { unit: 100 });
    arrange(st4, {
      taken: { p1: ['9-0', '5-0', '6-0', '7-0', '10-0', '1-2', '1-3', '2-2', '2-3', '3-2', '3-3', '4-2'], p2: [] },
      floor: ['6-2', '11-2', '12-2', '8-3', '4-3', '10-2', '11-3', '12-3'],
      hand: { p1: ['6-3'] }, handSize: { p1: 1 },
      deckTop: ['7-3'],
    });
    const b4 = gs.bot(st4);
    check('국진(봇): 바꾸면 점수가 낮아지면 변경하지 않는다 (열끗 1점 유지)', b4 && b4.type !== 'gukjin' && scoreHwatu(st4.taken.p1).total === 1 && scoreHwatu(st4.taken.p1, 'ssangpi').total === 0,
      JSON.stringify({ b4, sc: [scoreHwatu(st4.taken.p1).total, scoreHwatu(st4.taken.p1, 'ssangpi').total] }));
  }

  // --- 4~6인 광팔기 + 관전 모드 ---
  {
    for (const n of [4, 5, 6]) {
      const players = mkP(n);
      const st = withRng(11 + n, () => gs.create(players, { balances: bal(players), unit: 100, gwangSellMode: 'auto' }));
      const cv = conserved(st);
      check(`광팔기 ${n}인: 진행자 3명(손패 7장·바닥 6장·덱 24장) + 관전 ${n - 3}명 · 51장 불변식 · 기준 3점`,
        st.phase === 'play' && st.ids.length === 3 && st.spectatorIds.length === n - 3 && st.ids.every((id) => st.hands[id].length === 7) && st.floor.length === 6 && (st.deck.length + st.taken[st.ids[0]].filter(isBonusCard).length) === 24
        && cv.ok && st.threshold === 3 && st.log.some((l) => l.t.includes('광팔기') && l.t.includes('관전')),
        JSON.stringify({ phase: st.phase, ids: st.ids, spec: st.spectatorIds, deck: st.deck.length, cv, log0: st.log[0] }));
      const sid = st.spectatorIds[0];
      const vs = gs.view(st, sid);
      const secretCard = st.hands[st.ids[0]].find((c) => !st.floor.includes(c) && !isBonusCard(c));
      check(`광팔기 ${n}인: 관전자 뷰 — isSpectator · myHand 없음 · activeIds 3명 · actorId는 진행자 · 남의 손패 미노출`,
        vs.isSpectator === true && vs.myHand.length === 0 && vs.activeIds.length === 3 && vs.actorId === st.ids[0] && vs.scores[sid] === undefined
        && !secretCard || !JSON.stringify(vs).includes(`"${secretCard}"`),
        JSON.stringify({ isSpec: vs.isSpectator, act: vs.actorId, leak: secretCard }));
      const va = gs.view(st, st.ids[0]);
      check(`광팔기 ${n}인: 진행자 뷰 — spectatorIds 표시 · 내 손패 7장 · isSpectator false`, va.spectatorIds.length === n - 3 && va.myHand.length === 7 && va.isSpectator === false);
    }
    const players4 = mkP(4);
    const r0 = withRng(5, () => gs.create(players4, { balances: bal(players4), unit: 100, round: 0, gwangSellMode: 'auto' }));
    const r1 = withRng(5, () => gs.create(players4, { balances: bal(players4), unit: 100, round: 1, gwangSellMode: 'auto' }));
    const w2 = withRng(5, () => gs.create(players4, { balances: bal(players4), unit: 100, round: 1, startSeat: 2, gwangSellMode: 'auto' }));
    check('광팔기: 4인 — 라운드마다 진행자 3명이 돌아가고, startSeat(전 판 승자)면 그 사람부터 선',
      r0.ids.join(',') === 'p1,p2,p3' && r1.ids.join(',') === 'p2,p3,p4' && r1.spectatorIds.join(',') === 'p1'
      && w2.ids.join(',') === 'p3,p4,p1' && w2.spectatorIds.join(',') === 'p2' && w2.starterFromWinner === true && w2.starterId === 'p3'
      && w2.log.some((l) => l.t.includes('선:') && l.t.includes('(전 판 승자)')), JSON.stringify({ r0: r0.ids, r1: r1.ids, w2: w2.ids }));
    let feeOk = true, feeDetail = '', winSeen = 0, nagaSeen = 0;
    for (let k = 0; k < 24; k++) {
      const players = mkP(4);
      const st = withRng(300 + k * 7, () => gs.create(players, { unit: 100, balances: bal(players), spectatorFee: 1000, gwangSellMode: 'auto' }));
      let steps = 0;
      while (st.phase !== 'done' && steps < 4000) {
        const pid = gs.actorId(st); const a = gs.bot(st);
        const r = gs.action(st, pid, a);
        if (!r || r.ok === false) { feeOk = false; feeDetail = `rejected ${k}: ${r && r.error}`; break; }
        steps++;
      }
      if (!feeOk) break;
      if (st.phase !== 'done' || !st.result) { feeOk = false; feeDetail = `미종료 ${k}`; break; }
      const sum = Object.values(st.result.deltas).reduce((a, b) => a + b, 0);
      if (sum !== 0) { feeOk = false; feeDetail = `zero-sum ${sum} k=${k}`; break; }
      if (st.result.reason === '스톱 승리' || st.result.reason === '3뻑 승리' || st.result.reason === '대통령 승리') {
        winSeen++;
        if (st.result.deltas[st.spectatorIds[0]] !== -1000 || !st.result.lines.some((l) => l.includes('광팔기'))) { feeOk = false; feeDetail = `fee ${k} ${JSON.stringify(st.result.deltas)} ${st.result.reason}`; break; }
      } else {
        nagaSeen++;
        if (st.result.deltas[st.spectatorIds[0]] !== 0) { feeOk = false; feeDetail = `nagari fee ${k} ${JSON.stringify(st.result.deltas)}`; break; }
      }
    }
    check('광팔기: 승자로 끝나면 관전자 구경료 1,000코인 → 승자 (나가리는 0) · 전원 제로섬 · 24판', feeOk && winSeen + nagaSeen === 24 && winSeen > 0, `${feeDetail} win=${winSeen} naga=${nagaSeen}`);
    let capOk = false, capDetail = '';
    for (let k = 0; k < 30 && !capOk; k++) {
      const players = mkP(4);
      const st = withRng(700 + k * 11, () => gs.create(players, { unit: 100, balances: { p1: 100000, p2: 100000, p3: 100000, p4: 250 }, spectatorFee: 1000, gwangSellMode: 'auto' }));
      let steps = 0;
      while (st.phase !== 'done' && steps < 4000) { const pid = gs.actorId(st); const r = gs.action(st, pid, gs.bot(st)); if (!r || r.ok === false) break; steps++; }
      if (st.phase !== 'done') break;
      if (st.result.winners[0]) { capOk = st.result.deltas.p4 === -250 && Object.values(st.result.deltas).reduce((a, b) => a + b, 0) === 0; capDetail = JSON.stringify(st.result.deltas); }
    }
    check('광팔기: 관전자 잔액이 구경료보다 적으면 잔액 한도까지만 (250코인) · 제로섬', capOk, capDetail);
    let zeroOk = false;
    for (let k = 0; k < 20 && !zeroOk; k++) {
      const players = mkP(4);
      const st = withRng(50 + k, () => gs.create(players, { unit: 100, balances: bal(players), spectatorFee: 0, gwangSellMode: 'auto' }));
      let steps = 0;
      while (st.phase !== 'done' && steps < 4000) { const pid = gs.actorId(st); const r = gs.action(st, pid, gs.bot(st)); if (!r || r.ok === false) break; steps++; }
      if (st.phase === 'done' && st.result.winners[0]) zeroOk = st.result.deltas.p4 === 0;
    }
    check('광팔기: 구경료 0코인 설정이면 관전자 정산 0', zeroOk);
  }

  // --- fcr-v8: 고스톱 4~6인 광팔기 직접 선택 (phase 'gwangSell') · 진행 속도 옵션 ---
  {
    const allPreview = (st) => { const all = [...st.gwangSell.deck]; for (const id of st.allIds) all.push(...st.gwangSell.preview[id]); return all; };
    const allPlay = (st) => { const all = []; for (const id of st.ids) all.push(...st.hands[id]); all.push(...st.floor, ...st.deck); for (const id of st.ids) all.push(...st.taken[id]); if (st.phase === 'pick' && st.pick) all.push(st.pick.source === 'hand' ? st.pick.handCard : st.pick.drawCard); return all; };
    const ok51 = (all) => { const seen = new Set(all); const mc = {}; let bonusN = 0;
      for (const c of seen) { const m = getHwatu(c).m; if (m >= 1 && m <= 12) mc[m] = (mc[m] || 0) + 1; else bonusN++; }
      let monthOk = true; for (let m = 1; m <= 12; m++) if (mc[m] !== 4) monthOk = false;
      return all.length === 51 && seen.size === 51 && monthOk && bonusN === 3; };

    for (const n of [4, 5, 6]) {
      const players = mkP(n);
      const st = withRng(101 + n, () => gs.create(players, { balances: bal(players), unit: 100 }));
      check(`광팔기 선택 ${n}인: 기본 select 모드 — phase 'gwangSell' · 전원 미리보기 3장 · 51장 불변식 · pending ${n}명`,
        st.phase === 'gwangSell' && ok51(allPreview(st)) && st.gwangSell.pending.length === n && st.gwangSell.order.length === n
        && st.allIds.every((id) => st.gwangSell.preview[id].length === 3) && gs.actorId(st) === st.gwangSell.order[0]
        && st.opts.gwangSellMode === 'select' && st.opts.speed === 'normal',
        JSON.stringify({ phase: st.phase, pending: st.gwangSell.pending, total: allPreview(st).length, opts: st.opts }));
      const v1 = gs.view(st, 'p1');
      const leak = [];
      for (const o of st.allIds) if (o !== 'p1') for (const c of st.gwangSell.preview[o]) if (JSON.stringify(v1).includes(`"${c}"`)) leak.push([o, c]);
      check(`광팔기 선택 ${n}인: 뷰 미노출 — 내 미리보기 3장만 · 상대 미리보기 카드 0건 노출 · canChoose`,
        v1.phase === 'gwangSell' && v1.gwangSell.myPreview.join(',') === st.gwangSell.preview.p1.join(',') && v1.gwangSell.myPreview.length === 3
        && leak.length === 0 && v1.gwangSell.canChoose === true && v1.gwangSell.total === n && v1.gwangSell.sellMax === n - 3,
        JSON.stringify({ mine: v1.gwangSell.myPreview, leak }));
      const v0 = gs.view(st, null);
      check(`광팔기 선택 ${n}인: 뷰어 없는 보드 뷰에는 미리보기 카드 없음`,
        v0.gwangSell.myPreview.length === 0 && st.allIds.every((id) => !st.gwangSell.preview[id].some((c) => JSON.stringify(v0).includes(`"${c}"`))));
    }

    // 4인: p1 광팔기 → 남은 3명 자동 치기 확정 → 즉시 3인 고스톱 시작 (미리보기 3장은 손패로 이어받음)
    {
      const players = mkP(4);
      const st = withRng(21, () => gs.create(players, { balances: bal(players), unit: 100 }));
      const pv2 = st.gwangSell.preview.p2.slice();
      const r = gs.action(st, 'p1', { type: 'gwangsel', choice: 'sell' });
      const all = allPlay(st);
      check('광팔기 선택: 4인 — p1 광팔기 → 남은 3명 자동 치기 확정 · phase play · 진행 p2,p3,p4 · 관전 p1 · 51장 불변식',
        r.ok === true && st.phase === 'play' && st.ids.join(',') === 'p2,p3,p4' && st.spectatorIds.join(',') === 'p1'
        && st.ids.every((id) => st.hands[id].length === 7) && st.floor.length === 6 && (st.deck.length + st.taken[st.ids[0]].filter(isBonusCard).length) === 24 && ok51(all)
        && st.threshold === 3 && gs.actorId(st) === 'p2' && st.starterId === 'p2'
        && st.log.some((l) => l.t.includes('광팔기') && l.t.includes('관전'))
        && st.banner && st.banner.kind === 'gwangSell' && st.banner.text.includes('광팔기')
        && st.gwangSell === null,
        JSON.stringify({ r: r && r.error, phase: st.phase, ids: st.ids, spec: st.spectatorIds, deck: st.deck.length, log: st.log.slice(-3).map((l) => l.t) }));
      check('광팔기 선택: 진행자 손패는 미리보기 3장을 그대로 이어받는다', st.hands.p2.slice(0, 3).join(',') === pv2.join(','), JSON.stringify({ h: st.hands.p2.slice(0, 3), pv2 }));
      check('광팔기 선택: 시작 직후 관전자 뷰 isSpectator · 진행자 3명 · 진행자 뷰 손패 7장',
        gs.view(st, 'p1').isSpectator === true && gs.view(st, 'p1').myHand.length === 0 && gs.view(st, 'p2').myHand.length === 7 && gs.view(st, 'p2').activeIds.length === 3);
    }
    // 4인: p1,p2,p3 치기 → p4 자동 광팔기 확정
    {
      const players = mkP(4);
      const st = withRng(22, () => gs.create(players, { balances: bal(players), unit: 100 }));
      const r1 = gs.action(st, 'p1', { type: 'gwangsel', choice: 'play' });
      const midOk = st.phase === 'gwangSell' && st.gwangSell.decided.p1 === 'play' && st.gwangSell.pending.join(',') === 'p2,p3,p4';
      gs.action(st, 'p2', { type: 'gwangsel', choice: 'play' });
      const mid2 = st.phase === 'gwangSell' && st.gwangSell.pending.join(',') === 'p3,p4';
      const r3 = gs.action(st, 'p3', { type: 'gwangsel', choice: 'play' });
      check('광팔기 선택: 4인 — p1·p2·p3 치기 확정 → p4 자동 광팔기 · phase play · 진행 p1,p2,p3 · 관전 p4',
        r1.ok && midOk && mid2 && r3.ok && st.phase === 'play' && st.ids.join(',') === 'p1,p2,p3' && st.spectatorIds.join(',') === 'p4'
        && st.log.some((l) => l.t.includes('자동 광팔기')) && ok51(allPlay(st)),
        JSON.stringify({ phase: st.phase, ids: st.ids, spec: st.spectatorIds, log: st.log.slice(-4).map((l) => l.t) }));
    }
    // 5인: p1 play, p2 sell, p3 play, p4 play → p5 자동 광팔기
    {
      const players = mkP(5);
      const st = withRng(23, () => gs.create(players, { balances: bal(players), unit: 100 }));
      gs.action(st, 'p1', { type: 'gwangsel', choice: 'play' });
      const a2 = gs.action(st, 'p2', { type: 'gwangsel', choice: 'sell' });
      const sellSfx = st.sfx.ev.some((e) => e[0] === 'say' && e[2] === '광팔기!') && st.banner && st.banner.kind === 'gwangSell';
      gs.action(st, 'p3', { type: 'gwangsel', choice: 'play' });
      const beforeLast = st.phase === 'gwangSell' && st.gwangSell.pending.join(',') === 'p4,p5';
      gs.action(st, 'p4', { type: 'gwangsel', choice: 'play' });
      check('광팔기 선택: 5인 — p1·p3·p4 치기 → p5 자동 광팔기 · 진행 p1,p3,p4 · 관전 p2,p5 · 51장 불변식 · 광팔기 음성/배너',
        a2.ok && sellSfx && beforeLast && st.phase === 'play' && st.ids.join(',') === 'p1,p3,p4' && st.spectatorIds.join(',') === 'p2,p5' && ok51(allPlay(st)),
        JSON.stringify({ phase: st.phase, ids: st.ids, spec: st.spectatorIds }));
    }
    // 5인: p1 play, p2 sell, p3 sell → s = 5-3 = 2 → 남은 p4,p5 자동 치기 (남은 인원 = 필요 자리)
    {
      const players = mkP(5);
      const st = withRng(24, () => gs.create(players, { balances: bal(players), unit: 100 }));
      gs.action(st, 'p1', { type: 'gwangsel', choice: 'play' });
      gs.action(st, 'p2', { type: 'gwangsel', choice: 'sell' });
      const still = st.phase === 'gwangSell' && st.gwangSell.pending.join(',') === 'p3,p4,p5';
      const r3 = gs.action(st, 'p3', { type: 'gwangsel', choice: 'sell' });
      check('광팔기 선택: 5인 — 관전 자리가 다 차면(2명) 남은 인원 자동 치기 확정 (p4,p5) · 진행 p1,p4,p5',
        still && r3.ok && st.phase === 'play' && st.ids.join(',') === 'p1,p4,p5' && st.spectatorIds.join(',') === 'p2,p3'
        && st.log.some((l) => l.t.includes('자동 치기 확정')) && ok51(allPlay(st)),
        JSON.stringify({ phase: st.phase, ids: st.ids, spec: st.spectatorIds, log: st.log.slice(-4).map((l) => l.t) }));
    }
    // 6인: 세 명 광팔기 → 나머지 세 명 자동 치기
    {
      const players = mkP(6);
      const st = withRng(25, () => gs.create(players, { balances: bal(players), unit: 100 }));
      gs.action(st, 'p1', { type: 'gwangsel', choice: 'sell' });
      gs.action(st, 'p2', { type: 'gwangsel', choice: 'sell' });
      const mid = st.phase === 'gwangSell' && st.gwangSell.pending.length === 4;
      gs.action(st, 'p3', { type: 'gwangsel', choice: 'sell' });
      check('광팔기 선택: 6인 — 3명 광팔기 → 남은 3명 자동 치기 확정 · 진행 p4,p5,p6 · 관전 p1,p2,p3',
        mid && st.phase === 'play' && st.ids.join(',') === 'p4,p5,p6' && st.spectatorIds.join(',') === 'p1,p2,p3' && ok51(allPlay(st)),
        JSON.stringify({ phase: st.phase, ids: st.ids, spec: st.spectatorIds }));
    }
    // 6인: 세 명 치기 → 나머지 세 명 자동 광팔기
    {
      const players = mkP(6);
      const st = withRng(26, () => gs.create(players, { balances: bal(players), unit: 100 }));
      gs.action(st, 'p1', { type: 'gwangsel', choice: 'play' });
      gs.action(st, 'p2', { type: 'gwangsel', choice: 'play' });
      gs.action(st, 'p3', { type: 'gwangsel', choice: 'play' });
      check('광팔기 선택: 6인 — 3명 치기 → 나머지 p4,p5,p6 자동 광팔기 · 진행 p1,p2,p3',
        st.phase === 'play' && st.ids.join(',') === 'p1,p2,p3' && st.spectatorIds.join(',') === 'p4,p5,p6'
        && st.gwangSell === null && ok51(allPlay(st)), JSON.stringify({ ids: st.ids, spec: st.spectatorIds }));
    }
    // startSeat(전 판 승자)면 선택 순서도 그 사람부터
    {
      const players = mkP(4);
      const st = withRng(27, () => gs.create(players, { balances: bal(players), unit: 100, startSeat: 2 }));
      check('광팔기 선택: startSeat=2 → order p3,p4,p1,p2 · 첫 차례 p3 · starterFromWinner',
        st.phase === 'gwangSell' && st.gwangSell.order.join(',') === 'p3,p4,p1,p2' && gs.actorId(st) === 'p3' && st.starterFromWinner === true && st.starterId === 'p3',
        JSON.stringify({ order: st.gwangSell.order, actor: gs.actorId(st) }));
      gs.action(st, 'p3', { type: 'gwangsel', choice: 'play' });
      gs.action(st, 'p4', { type: 'gwangsel', choice: 'play' });
      gs.action(st, 'p1', { type: 'gwangsel', choice: 'play' });
      check('광팔기 선택: startSeat=2에서 세 명 치기 → 선은 순서 첫 사람 p3 · (전 판 승자) 표시',
        st.phase === 'play' && st.ids.join(',') === 'p3,p4,p1' && st.starterId === 'p3' && st.starterFromWinner === true
        && st.log.some((l) => l.t.includes('(전 판 승자)')), JSON.stringify({ ids: st.ids, log: st.log.slice(-2).map((l) => l.t) }));
    }
    // 거부 케이스 · 흐름 검증
    {
      const players = mkP(4);
      const st = withRng(28, () => gs.create(players, { balances: bal(players), unit: 100 }));
      const bad1 = gs.action(st, 'p1', { type: 'play', card: '1-0' });
      const bad2 = gs.action(st, 'p1', { type: 'gwangsel', choice: 'nope' });
      const bad3 = gs.action(st, 'px', { type: 'gwangsel', choice: 'play' });
      const ok1 = gs.action(st, 'p2', { type: 'gwangsel', choice: 'play' });   // 순서와 달라도 본인 선택 가능
      const dup = gs.action(st, 'p2', { type: 'gwangsel', choice: 'sell' });
      check('광팔기 선택: 잘못된 행동·알 수 없는 선택·참가자 아닌 사람 거부 · 이미 선택한 사람 재선택 거부 · 미결정은 본인 차례 아니어도 선택 가능',
        bad1.ok === false && bad2.ok === false && bad3.ok === false && ok1.ok === true && dup.ok === false
        && st.phase === 'gwangSell' && st.gwangSell.decided.p2 === 'play',
        JSON.stringify({ bad1: bad1.error, bad2: bad2.error, bad3: bad3.error, ok1, dup: dup.error }));
    }
    // 2·3인과 auto 모드는 바로 본 게임 (gwangSell 건너뜀)
    {
      const s2 = withRng(31, () => gs.create(mkP(2), { balances: bal(mkP(2)), unit: 100 }));
      const s3 = withRng(32, () => gs.create(mkP(3), { balances: bal(mkP(3)), unit: 100 }));
      const s4a = withRng(33, () => gs.create(mkP(4), { balances: bal(mkP(4)), unit: 100, gwangSellMode: 'auto' }));
      const s4bad = withRng(34, () => gs.create(mkP(4), { balances: bal(mkP(4)), unit: 100, gwangSellMode: 'weird', speed: 'turbo' }));
      check('광팔기 선택: 2인·3인·auto 모드는 gwangSell 건너뛰고 바로 phase play',
        s2.phase === 'play' && s2.ids.length === 2 && s3.phase === 'play' && s3.ids.length === 3
        && s4a.phase === 'play' && s4a.ids.length === 3 && s4a.spectatorIds.length === 1,
        JSON.stringify({ p2: s2.phase, p3: s3.phase, a4: s4a.phase }));
      check('진행 속도·광팔기 방식 옵션: 기본 normal·select · 알 수 없는 값은 기본값으로 보정',
        s2.opts.speed === 'normal' && s2.opts.gwangSellMode === 'select' && s4bad.opts.speed === 'normal' && s4bad.opts.gwangSellMode === 'select' && s4bad.phase === 'gwangSell',
        JSON.stringify({ s2: s2.opts, s4bad: s4bad.opts, phase: s4bad.phase }));
      const slow = withRng(35, () => gs.create(mkP(2), { balances: bal(mkP(2)), unit: 100, speed: 'slow' }));
      check('진행 속도 옵션: slow 값이 게임 opts에 저장', slow.opts.speed === 'slow');
    }
    // select 모드에서도 제로섬 구경료 정산 유지 + 봇 광팔기 50판 무오류
    {
      let okFee = true, errFee = '', winN = 0, nagaN = 0, games = 0;
      for (let k = 0; k < 50; k++) {
        const n = [4, 5, 6][k % 3];
        const players = mkP(n);
        const st = withRng(5000 + k * 13, () => gs.create(players, { unit: 100, balances: bal(players), spectatorFee: 1000 }));
        let steps = 0, sawGS = st.phase === 'gwangSell';
        while (st.phase !== 'done' && steps < 5000) {
          const pid = gs.actorId(st); const a = gs.bot(st);
          if (!pid || !a) { okFee = false; errFee = `null bot n=${n} k=${k} phase=${st.phase}`; break; }
          const r = gs.action(st, pid, a);
          if (!r || r.ok === false) { okFee = false; errFee = `rejected n=${n} k=${k} phase=${st.phase}: ${r && r.error}`; break; }
          if (st.phase !== 'gwangSell' && st.phase !== 'done' && !ok51(allPlay(st))) { okFee = false; errFee = `51장 깨짐 n=${n} k=${k} step=${steps}`; break; }
          steps++;
        }
        if (!okFee) break;
        if (!sawGS || st.phase !== 'done' || !st.result) { okFee = false; errFee = `미종료/광팔기 건너뜀 n=${n} k=${k}`; break; }
        if (st.spectatorIds.length !== n - 3) { okFee = false; errFee = `관전 인원 n=${n} k=${k} ${st.spectatorIds}`; break; }
        const sum = Object.values(st.result.deltas).reduce((a, b) => a + b, 0);
        if (sum !== 0) { okFee = false; errFee = `제로섬 sum=${sum} n=${n} k=${k}`; break; }
        const isWin = ['스톱 승리', '3뻑 승리', '대통령 승리'].includes(st.result.reason);
        if (isWin) { winN++; if (st.spectatorIds.some((sid) => st.result.deltas[sid] !== -1000) || !st.result.lines.some((l) => l.includes('광팔기'))) { okFee = false; errFee = `구경료 n=${n} k=${k} ${JSON.stringify(st.result.deltas)}`; break; } }
        else { nagaN++; if (st.spectatorIds.some((sid) => st.result.deltas[sid] !== 0)) { okFee = false; errFee = `나가리 구경료 n=${n} k=${k}`; break; } }
        games++;
      }
      check('🔒 광팔기 선택 모드 봇 50판(4·5·6인) — 봇 광팔기 선택 무오류 · 51장 불변식 · 제로섬 · 승자 시 구경료 1,000코인(나가리 0)',
        okFee && games === 50 && winN > 0, `${errFee} games=${games} win=${winN} naga=${nagaN}`);
    }
  }

  // --- 선(전 판 승자) 시작 + 고/스톱/뻑/대통령 배너와 한국어 외침 ---
  {
    const p2 = mkP(2), p3 = mkP(3);
    const s1 = withRng(3, () => gs.create(p2, { balances: bal(p2), startSeat: 1 }));
    check('선(승자 시작): 2인 startSeat=1 → p2가 선(먼저 시작) · starterFromWinner · 로그에 (전 판 승자)',
      s1.starterId === 'p2' && s1.ids[0] === 'p2' && s1.starterFromWinner === true && s1.turnIdx === 0
      && s1.log.some((l) => l.t.includes('선:') && l.t.includes('플레이어2') && l.t.includes('(전 판 승자)'))
      && gs.view(s1, 'p1').starterId === 'p2' && gs.view(s1, 'p1').starterFromWinner === true,
      JSON.stringify({ ids: s1.ids, st: s1.starterId, log: s1.log.slice(-2) }));
    const s2 = withRng(3, () => gs.create(p3, { balances: bal(p3), startSeat: 2 }));
    check('선(승자 시작): 3인 startSeat=2 → p3 선 · 순서 p3→p1→p2', s2.ids.join(',') === 'p3,p1,p2' && s2.starterId === 'p3' && s2.starterFromWinner === true, JSON.stringify(s2.ids));
    const s3 = withRng(3, () => gs.create(p2, { balances: bal(p2) }));
    check('선: startSeat 없으면(나가리·무승부·첫 판) 기존처럼 첫 자리부터 · starterFromWinner false', s3.ids.join(',') === 'p1,p2' && s3.starterFromWinner === false);
    const s4 = withRng(3, () => gs.create(p3, { balances: bal(p3), startSeat: 99 }));
    check('선: 범위 밖 startSeat는 무시', s4.ids.join(',') === 'p1,p2,p3' && s4.starterFromWinner === false);

    const st = fresh(p2, { unit: 100 });
    arrange(st, { taken: { p1: ['1-0', '3-0', '8-0', '12-0', '1-1', '2-1'] }, floor: ['3-1', '2-2', '4-2', '5-2', '6-2', '9-2', '10-2', '11-2'], hand: { p1: ['3-2'] }, deckTop: ['7-2'] });
    gs.action(st, 'p1', { type: 'play', card: '3-2' });
    const rg = gs.action(st, 'p1', { type: 'go' });
    const vb = gs.view(st, 'p2');
    check('고 배너/외침: 1고 → 모두가 보는 배너 "원고!" + say "원고!" · go 소리',
      rg.ok === true && st.gos.p1 === 1 && vb.banner && vb.banner.kind === 'go' && vb.banner.text.includes('원고!') && vb.banner.text.includes('(1고)') && vb.banner.text.includes('플레이어1')
      && st.sfx.ev.some((e) => e[0] === 'go') && st.sfx.ev.some((e) => e[0] === 'say' && e[2] === '원고!'),
      JSON.stringify({ banner: vb.banner, sfx: st.sfx.ev }));
    st.phase = 'goStop'; st.goStop = { pid: 'p1', score: 9, isLast: false }; st.turnIdx = 0;
    gs.action(st, 'p1', { type: 'go' });
    const b2 = JSON.parse(JSON.stringify(st.banner));
    st.phase = 'goStop'; st.goStop = { pid: 'p1', score: 10, isLast: false }; st.turnIdx = 0;
    gs.action(st, 'p1', { type: 'go' });
    check('고 배너/외침: 2고 "🔥🔥 투고! (2고)" · 3고 "💥💥💥 쓰리고! (3고 · ×2배)" + say',
      b2.kind === 'go' && b2.text.includes('투고!') && b2.text.includes('(2고)') && st.banner && st.banner.text.includes('쓰리고!') && st.banner.text.includes('(3고 · ×2배)')
      && st.sfx.ev.some((e) => e[0] === 'say' && e[2] === '쓰리고!'),
      JSON.stringify({ b2, b3: st.banner, sfx: st.sfx.ev }));
    st.phase = 'goStop'; st.goStop = { pid: 'p1', score: 10, isLast: false }; st.turnIdx = 0;
    const rs = gs.action(st, 'p1', { type: 'stop' });
    check('스톱 배너/외침: "🛑 …님 스톱!" + say "스톱!" · stop 소리 · 정산',
      rs.ok === true && st.phase === 'done' && st.banner && st.banner.kind === 'stop' && st.banner.text.includes('스톱!')
      && st.sfx.ev.some((e) => e[0] === 'stop') && st.sfx.ev.some((e) => e[0] === 'say' && e[2] === '스톱!'),
      JSON.stringify({ banner: st.banner, sfx: st.sfx.ev }));
    const sp = fresh(p2, { unit: 100 });
    {
      const month = 2; const m = (k) => `${month}-${k}`;
      const used = new Set([m(0), m(1), m(2), m(3)]);
      const pool = fullDeck48().filter((c) => !used.has(c));
      let idx = 0; const takeN = (k) => pool.slice(idx, idx += k);
      const floor = [m(1), ...takeN(7)];
      const hands = { p1: takeN(10), p2: takeN(10) };
      hands.p1[9] = m(3); hands.p2[9] = m(2);
      arrange(sp, { hands, floor, deckTop: [m(0)] });
    }
    gs.action(sp, 'p1', { type: 'play', card: '2-3' });
    check('뻑 배너/외침: 첫뻑 → "🔥 …님 첫뻑!" 배너 + say "첫뻑!"',
      sp.banner && sp.banner.kind === 'ppeok1' && sp.banner.text.includes('첫뻑!') && sp.sfx.ev.some((e) => e[0] === 'say' && e[2] === '첫뻑!') && sp.sfx.ev.some((e) => e[0] === 'ppeok'),
      JSON.stringify({ banner: sp.banner, sfx: sp.sfx.ev }));
    let pres = null;
    for (let seed = 1; seed <= 4000 && !pres; seed++) {
      const players = mkP(2);
      const stx = withRng(seed, () => gs.create(players, { balances: bal(players) }));
      if (stx.result && stx.result.reason === '대통령 승리') pres = stx;
    }
    check('대통령 배너/외침: 대통령 승리 → "👑 …님 대통령!" 배너 + say "대통령!"',
      !!pres && pres.banner && pres.banner.kind === 'president' && pres.banner.text.includes('대통령!') && pres.sfx.ev.some((e) => e[0] === 'say' && e[2] === '대통령!'),
      JSON.stringify(pres && { b: pres.banner, sfx: pres.sfx.ev }));
  }

  // --- 🔒 4~6인 광팔기 무작위 봇 대전 120판: 매 수 불변식 + 제로섬 + 관전자 정산 누락 없음 ---
  {
    let ok4 = true, err4 = '', games4 = 0;
    for (const n of [4, 5, 6]) {
      const times = n === 4 ? 50 : n === 5 ? 40 : 30;
      for (let k = 0; k < times; k++) {
        const players = mkP(n);
        const st = withRng(9000 + k * 17 + n * 5, () => gs.create(players, { unit: 100, balances: bal(players), round: k % 3, gwangSellMode: 'auto' }));
        let iv = conserved(st);
        if (!iv.ok) { ok4 = false; err4 = `init n=${n} k=${k} ${JSON.stringify(iv)}`; break; }
        let steps = 0;
        while (st.phase !== 'done' && steps < 4000) {
          const pid = gs.actorId(st); const a = gs.bot(st);
          if (!a) { ok4 = false; err4 = `bot null n=${n} k=${k} phase=${st.phase}`; break; }
          const r = gs.action(st, pid, a);
          if (!r || r.ok === false) { ok4 = false; err4 = `rejected n=${n} k=${k} step=${steps}: ${r && r.error}`; break; }
          iv = conserved(st);
          if (!iv.ok) { ok4 = false; err4 = `n=${n} k=${k} step=${steps} ${JSON.stringify(iv)}`; break; }
          steps++;
        }
        if (!ok4) break;
        if (st.phase !== 'done' || !st.result) { ok4 = false; err4 = `미종료 n=${n} k=${k}`; break; }
        const sum = Object.values(st.result.deltas).reduce((a, b) => a + b, 0);
        if (sum !== 0) { ok4 = false; err4 = `제로섬 위반 n=${n} k=${k} sum=${sum}`; break; }
        if (st.result.deltas[st.spectatorIds[0]] === undefined) { ok4 = false; err4 = `관전자 delta 누락 n=${n} k=${k}`; break; }
        games4++;
      }
      if (!ok4) break;
    }
    check('🔒 고스톱 4~6인 광팔기 봇 대전 120판 — 51장 불변식(중복 0·48+보너스·월 4장) + 제로섬 + 관전자 정산', ok4 && games4 === 120, `${err4} games=${games4}`);
  }
}

// ---------- 3-4. 새 게임 4종: 훌라 · 세븐포커 · 오목 · 세균전 + 베팅 UX + 원카드! + 선(승자 시작) ----------
{
  // ==== 훌라 ====
  {
    const hu = GAME_BY_ID.hula;
    const set3 = classifyMeld(['7S', '7H', '7D']);
    check('훌라: 같은 숫자 3장 = 세트', !!set3 && set3.type === 'set' && set3.rank === 7, JSON.stringify(set3));
    check('훌라: 같은 숫자 4장 = 세트 / 5장은 불가', !!classifyMeld(['7S', '7H', '7D', '7C']) && classifyMeld(['7S', '7H', '7D', '7C', '7C']) === null);
    check('훌라: 같은 무늬 연속 3장 = 런 (♥10-J-Q) · Q-K-A 허용 · A-2-3 불가', !!classifyMeld(['10H', 'JH', 'QH']) && classifyMeld(['10H', 'JH', 'QH']).type === 'run' && !!classifyMeld(['QH', 'KH', 'AH']) && classifyMeld(['AH', '2H', '3H']) === null);
    check('훌라: 무늬 섞이거나 숫자 건너뛰면 멜드 불가', classifyMeld(['5H', '6H', '7S']) === null && classifyMeld(['5H', '6H', '8H']) === null && classifyMeld(['5H', '6H']) === null);
    const mRun = { type: 'run', suit: 'H', low: 5, high: 7, cards: ['5H', '6H', '7H'] };
    const mSet = { type: 'set', cards: ['7S', '7H', '7D'] };
    check('훌라: 붙이기 — 런 양 끝(♥4·♥8)만 가능(♥9·♦8 불가) / 세트(3장)에 같은 숫자 가능(4장이면 불가)', canAttachTo(mRun, '4H') && canAttachTo(mRun, '8H') && !canAttachTo(mRun, '9H') && !canAttachTo(mRun, '8D') && canAttachTo(mSet, '7C') && !canAttachTo({ ...mSet, cards: ['7S', '7H', '7D', '7C'] }, '7C'));
    eq('훌라: 카드 점수 A=1·K=13·Q=12·J=11·10', [hulaPoint('AS'), hulaPoint('KS'), hulaPoint('QH'), hulaPoint('JD'), hulaPoint('10C')].join(','), '1,13,12,11,10');
    check('훌라: findMeldInHand — 7 트리플을 찾아낸다', (findMeldInHand(['7S', '7H', '7D', '2C', '5H']) || []).length === 3);

    const players = makePlayers(2);
    const bal = balancesFor(players, 100000);
    const mk = (handsSpec, discardTop, drawCard) => {
      const st = hu.create(players, { unit: 10, balances: bal, round: 0 });
      const allIds = [...deck52()];
      const h1 = handsSpec.p1; const h2 = handsSpec.p2;
      let rest = allIds.filter((c) => !h1.includes(c) && !h2.includes(c) && c !== discardTop && c !== drawCard);
      const top = discardTop || rest.pop();
      st.hands = { p1: h1.slice(), p2: h2.slice() };
      st.discard = [top];
      st.deck = drawCard ? [...rest, drawCard] : rest;
      st.melds = []; st.meldSeq = 0; st.turnIdx = 0; st.phase = 'draw'; st.sel = {}; st.turnCount = 0; st.result = null;
      st.startBalances = { p1: 100000, p2: 100000 };
      return st;
    };
    const total52 = (st) => st.ids.reduce((a, id) => a + st.hands[id].length, 0) + st.deck.length + st.discard.length + st.melds.reduce((a, m) => a + m.cards.length, 0);

    let st = mk({ p1: ['7S', '7H', '7D', '2C', '5H', '6H', '9D'], p2: ['3S', '3H', '3C', '4D', '8H', '9H', 'KH'] });
    const vOpp = hu.view(st, 'p1');
    check('훌라(뷰 살균): 상대 손패 미노출 · 내 손패 7장만', vOpp.myHand.length === 7 && !st.hands.p2.some((c) => JSON.stringify(vOpp).includes(`"${c}"`)));
    check('훌라: 덱에서 1장 뽑기 → phase action · 손패 8장 · 52장 보존', hu.action(st, 'p1', { type: 'draw', from: 'deck' }).ok === true && st.phase === 'action' && st.hands.p1.length === 8 && total52(st) === 52, JSON.stringify({ ph: st.phase, n: st.hands.p1.length }));
    hu.action(st, 'p1', { type: 'select', card: '7S' }); hu.action(st, 'p1', { type: 'select', card: '7H' }); hu.action(st, 'p1', { type: 'select', card: '7D' });
    check('훌라: 카드 3장 선택 후 멜드 내기 → 세트 멜드 1개 · 손패 5장 · 52장 보존', hu.action(st, 'p1', { type: 'meld' }).ok === true && st.melds.length === 1 && st.melds[0].type === 'set' && st.hands.p1.length === 5 && total52(st) === 52, JSON.stringify(st.melds));
    check('훌라: 멜드에 붙일 수 없는 카드는 거부', hu.action(st, 'p1', { type: 'attach', meldId: st.melds[0].id, card: '8H' }).ok === false);
    hu.action(st, 'p1', { type: 'select', card: '5H' }); hu.action(st, 'p1', { type: 'select', card: '6H' });
    check('훌라: 3장 미만은 멜드 거부', hu.action(st, 'p1', { type: 'meld' }).ok === false);
    hu.action(st, 'p1', { type: 'select', card: '5H' }); hu.action(st, 'p1', { type: 'select', card: '6H' });
    hu.action(st, 'p1', { type: 'select', card: '9D' });
    check('훌라: 버리기 → 차례 p2로 · phase draw · 버린 패에 9D', hu.action(st, 'p1', { type: 'discard' }).ok === true && st.phase === 'draw' && st.turnIdx === 1 && st.discard[st.discard.length - 1] === '9D' && total52(st) === 52);
    check('훌라: 버린 패 가져오기 — top이 손으로 오고 discard에서 빠짐', (() => { const before = st.discard[st.discard.length - 1]; const r = hu.action(st, 'p2', { type: 'draw', from: 'discard' }); return r.ok === true && st.hands.p2.includes(before) && !st.discard.includes(before) && st.phase === 'action' && total52(st) === 52; })());
    check('훌라: 차례 아닌 사람은 거부', hu.action(st, 'p1', { type: 'draw', from: 'deck' }).ok === false);

    // 스톱: 멜드로 손패를 줄여 합 5점 이하 → 스톱 · 진 사람 손패 합 × 점당
    let stS = mk({ p1: ['AS', 'AH', '2H', '7S', '7H', '7D', '7C'], p2: ['10H', 'JH', 'QH', '2S', '2D', '2C', '4C'] }, '9D', 'AD');
    hu.action(stS, 'p1', { type: 'draw', from: 'deck' });
    const stopTooHigh = hu.action(stS, 'p1', { type: 'stop' });
    const meldQuad = hu.action(stS, 'p1', { type: 'meld', cards: ['7S', '7H', '7D', '7C'] });
    const sumAfter = handSum(stS.hands.p1);
    const stopOk = hu.action(stS, 'p1', { type: 'stop' });
    check('훌라: 손패 합 5 초과면 스톱 거부 · 4장 세트 멜드로 합 5점이 되면 스톱 승리 · 진 사람 손패 합×점당(43×10=430) 제로섬',
      stopTooHigh.ok === false && meldQuad.ok === true && sumAfter === 5 && stopOk.ok === true && stS.phase === 'done' && stS.result.reason === '스톱'
      && stS.result.winners[0] === 'p1' && stS.result.deltas.p1 === 430 && stS.result.deltas.p2 === -430 && total52(stS) === 52,
      JSON.stringify({ stopTooHigh, sumAfter, res: stS.result && stS.result.deltas }));

    // 훌라: 손패를 모두 멜드해 비우면 ×2 배당
    st = mk({ p1: ['5S', '6S', '7S', '8S', '9S', '10S', 'JS'], p2: ['10H', 'JH', 'QH', '2S', '2D', '2C', '4C'] }, '9D', '4S');
    hu.action(st, 'p1', { type: 'draw', from: 'deck' });
    const huR = hu.action(st, 'p1', { type: 'meld', cards: ['4S', '5S', '6S', '7S', '8S', '9S', '10S', 'JS'] });
    check('훌라: 손패를 모두 멜드해 비우면 훌라!! ×2 배당 (43점×10×2=860) · 제로섬 · 52장 보존',
      huR.ok === true && st.phase === 'done' && st.result.reason === '훌라' && st.result.deltas.p1 === 860 && st.result.deltas.p2 === -860 && total52(st) === 52,
      JSON.stringify({ res: huR, r: st.result && st.result.deltas, t: total52(st) }));

    // 붙이기: 내가 낸 런에 손의 카드를 붙여 손패를 줄인다
    st = mk({ p1: ['5H', '6H', '7H', '4H', '2C', '3D', '9D'], p2: ['3S', '3H', '3C', '4D', '8H', '9H', 'KH'] }, '9S', '2S');
    hu.action(st, 'p1', { type: 'draw', from: 'deck' });
    hu.action(st, 'p1', { type: 'meld', cards: ['5H', '6H', '7H'] });
    hu.action(st, 'p1', { type: 'select', card: '4H' });
    const att = hu.action(st, 'p1', { type: 'attach', meldId: st.melds[0].id });
    check('훌라: 붙이기(4H) → 런이 ♥4-5-6-7로 확장 · 손패 4장 · low=4 · 52장 보존', att.ok === true && st.melds[0].cards.includes('4H') && st.melds[0].low === 4 && st.hands.p1.length === 4 && total52(st) === 52, JSON.stringify(st.melds[0]));
  }

  // ==== 세븐포커 ====
  {
    const sp = GAME_BY_ID.sevenpoker;
    const players3 = makePlayers(3);
    const bal3 = balancesFor(players3, 100000);
    const st = sp.create(players3, { unit: 100, balances: bal3 });
    check('세븐포커: 3인 — 각자 4장(히든 3 + 4구 오픈 1) · 앤티 100씩 팟 300 · 4구 베팅 시작',
      st.ids.every((id) => st.cards[id].length === 4) && st.contrib.p1 === 100 && sp.view(st, 'p1').pot === 300 && st.street === '4구' && sp.actorId(st) === st.ids[(st.btnIdx + 1) % 3],
      JSON.stringify({ lens: st.ids.map((id) => st.cards[id].length), pot: sp.view(st, 'p1').pot, street: st.street }));
    const v1 = sp.view(st, 'p1');
    const p2Hidden = st.cards.p2.filter((c, i) => !isOpenCard(i));
    check('세븐포커(뷰 살균): 상대 히든 카드 미노출 · 오픈 1장 + 히든 3장 표시 · 내 패 4장은 다 보임',
      v1.rowsUp.p2.length === 1 && v1.rowsDown.p2 === 3 && v1.myCards.length === 4 && v1.rowsUp.p1.length === 1 && v1.rowsDown.p1 === 3
      && !p2Hidden.some((c) => JSON.stringify(v1).includes(`"${c}"`)), JSON.stringify({ up: v1.rowsUp.p2, down: v1.rowsDown.p2, leak: p2Hidden }));

    const streetsSeen = [st.street];
    let guard = 0;
    while (st.phase === 'bet' && guard++ < 60) {
      const pid = sp.actorId(st);
      const need = sp.view(st, pid).toCall;
      const r = sp.action(st, pid, need > 0 ? { type: 'call' } : { type: 'check' });
      if (!r || r.ok === false) throw new Error('sevenpoker check failed: ' + (r && r.error));
      if (st.phase === 'bet' && !streetsSeen.includes(st.street)) streetsSeen.push(st.street);
    }
    check('세븐포커: 4구→5구→6구→7구 베팅 후 쇼다운 — 7장씩(오픈 3+히든 4) · 평가 이름 · 제로섬',
      streetsSeen.join(',') === '4구,5구,6구,7구' && st.phase === 'done' && st.ids.every((id) => st.cards[id].length === 7) && st.showdown && st.showdown.rows.every((r) => r.eval && r.eval.name)
      && Object.values(st.result.deltas).reduce((a, b) => a + b, 0) === 0 && st.result.winners.length >= 1,
      JSON.stringify({ streetsSeen, phase: st.phase, lens: st.ids.map((id) => st.cards[id].length), deltas: st.result && st.result.deltas }));

    // eval7 재사용: 로얄 스트레이트 플러시 승리
    const stR = sp.create(makePlayers(2), { unit: 100, balances: balancesFor(makePlayers(2), 100000) });
    stR.cards.p1 = ['AS', 'KS', 'QS', 'JS', '10S', '2H', '3D'];
    stR.cards.p2 = ['2S', '3H', '4D', '5C', '7S', '8H', '9D'];
    let g2 = 0;
    while (stR.phase === 'bet' && g2++ < 30) {
      const pid = sp.actorId(stR);
      const need = sp.view(stR, pid).toCall;
      const rr = sp.action(stR, pid, need > 0 ? { type: 'call' } : { type: 'check' });
      if (!rr || rr.ok === false) break;
    }
    check('세븐포커: 홀덤 eval7 재사용 — 로얄 스트레이트 플러시가 최고 패로 승리 · 팟(앤티 2×100) 순이익 +100/−100',
      stR.phase === 'done' && stR.result.winners.join(',') === 'p1' && stR.result.deltas.p1 === 100 && stR.result.deltas.p2 === -100
      && stR.showdown.rows.find((r) => r.pid === 'p1').eval.cat === 8 && stR.showdown.rows.find((r) => r.pid === 'p1').eval.name.includes('로얄'),
      JSON.stringify({ winners: stR.result.winners, d: stR.result.deltas, name: stR.showdown && stR.showdown.rows.map((r) => r.name) }));

    // 폴드 승리
    const stF = sp.create(makePlayers(3), { unit: 100, balances: balancesFor(makePlayers(3), 100000) });
    sp.action(stF, sp.actorId(stF), { type: 'fold' });
    sp.action(stF, sp.actorId(stF), { type: 'fold' });
    check('세븐포커: 둘 다 폴드 → 남은 사람이 팟(앤티 300) 획득 · ±100/±100/+200 제로섬',
      stF.phase === 'done' && stF.result.winners.length === 1 && stF.result.deltas[stF.result.winners[0]] === 200 && Object.values(stF.result.deltas).reduce((a, b) => a + b, 0) === 0,
      JSON.stringify(stF.result && stF.result.deltas));

    // 직접 입력 레이즈
    const stRa = sp.create(makePlayers(2), { unit: 100, balances: balancesFor(makePlayers(2), 100000) });
    const raPid = sp.actorId(stRa);
    const ra = sp.action(stRa, raPid, { type: 'raise', amount: 2000 });
    check('세븐포커: 직접 입력 레이즈 2,000 → rbet 2,000 · 이번 베팅 2,000', ra.ok === true && stRa.rbet[raPid] === 2000 && stRa.bet.cur === 2000, JSON.stringify({ rb: stRa.rbet[raPid], cur: stRa.bet.cur }));
    check('세븐포커: 베팅 버튼에 빠른 레이즈·직접 입력·올인 포함', (() => { const h = betControlsHtml(sp.view(stRa, sp.actorId(stRa)), sp.actorId(stRa), { foldLabel: '폴드' }); return h.includes('+1,000') && h.includes('data-bet-custom') && h.includes('올인'); })());
  }

  // ==== 오목 ====
  {
    const om = GAME_BY_ID.omok;
    const N = OMOK_SIZE;
    const mkBoard = (stones) => { const b = Array(N * N).fill(null); for (const [r, c, p] of stones) b[r * N + c] = p; return b; };
    const idx = (r, c) => r * N + c;
    let b = mkBoard([[7, 3, 'A'], [7, 4, 'A'], [7, 5, 'A'], [7, 6, 'A'], [7, 7, 'A']]);
    const wlH = omokWinLine(b, idx(7, 7), 'A');
    check('오목: 가로 5목 감지', !!wlH && wlH.length === 5 && wlH.every((i) => Math.floor(i / N) === 7));
    b = mkBoard([[3, 7, 'A'], [4, 7, 'A'], [5, 7, 'A'], [6, 7, 'A'], [7, 7, 'A']]);
    check('오목: 세로 5목 감지', !!omokWinLine(b, idx(7, 7), 'A'));
    b = mkBoard([[3, 3, 'A'], [4, 4, 'A'], [5, 5, 'A'], [6, 6, 'A'], [7, 7, 'A']]);
    check('오목: 대각(＼) 5목 감지', !!omokWinLine(b, idx(5, 5), 'A'));
    b = mkBoard([[3, 11, 'A'], [4, 10, 'A'], [5, 9, 'A'], [6, 8, 'A'], [7, 7, 'A']]);
    check('오목: 반대 대각(／) 5목 감지', !!omokWinLine(b, idx(7, 7), 'A'));
    b = mkBoard([[7, 3, 'A'], [7, 4, 'A'], [7, 5, 'A'], [7, 6, 'A']]);
    check('오목: 4목은 승리 아님', omokWinLine(b, idx(7, 6), 'A') === null);

    const players2 = makePlayers(2);
    const bal = balancesFor(players2, 100000);
    const st = om.create(players2, { stake: 1000, balances: bal });
    check('오목: 2인 · 흑(p1)부터 · 판돈 1000 · 15×15', om.actorId(st) === 'p1' && st.blackId === 'p1' && st.stake === 1000 && st.board.length === 225);
    om.action(st, 'p1', { type: 'place', idx: idx(7, 7) });
    check('오목: 한 수 두면 상대 차례로 · 이미 돌 있는 자리 거부 · 차례 아닌 사람 거부', om.actorId(st) === 'p2' && om.action(st, 'p2', { type: 'place', idx: idx(7, 7) }).ok === false && om.action(st, 'p1', { type: 'place', idx: idx(7, 8) }).ok === false);
    const stW = om.create(players2, { stake: 2000, balances: bal });
    for (const c of [3, 4, 5, 6]) stW.board[idx(7, c)] = 'p1';
    stW.moves = [{ pid: 'p1', idx: idx(7, 3), n: 1 }, { pid: 'p1', idx: idx(7, 4), n: 2 }, { pid: 'p1', idx: idx(7, 5), n: 3 }, { pid: 'p1', idx: idx(7, 6), n: 4 }];
    om.action(stW, 'p1', { type: 'place', idx: idx(7, 7) });
    check('오목: 5목 완성 → 즉시 승리 · 판돈 2,000코인 제로섬 정산 · 승리 라인 5칸',
      stW.phase === 'done' && stW.result.winners.join(',') === 'p1' && stW.result.deltas.p1 === 2000 && stW.result.deltas.p2 === -2000 && stW.winLine.length === 5,
      JSON.stringify({ r: stW.result && stW.result.deltas, wl: stW.winLine }));

    const bf = mkBoard([[7, 5, 'p1'], [7, 6, 'p1'], [5, 7, 'p1'], [6, 7, 'p1']]);
    check('오목: 3-3 금지 판정 — 중앙(7,7)에 놓으면 가로·세로 열린 3 두 방향 = foul · 다른 자리는 foul 아님', wouldFoul33(bf, idx(7, 7), 'p1') === true && wouldFoul33(bf, idx(7, 8), 'p1') === false);
    const stF0 = om.create(players2, { stake: 1000, foul33: 0, balances: bal });
    const stF1 = om.create(players2, { stake: 1000, foul33: 1, balances: bal });
    for (const [r, c] of [[7, 5], [7, 6], [5, 7], [6, 7]]) { stF0.board[idx(r, c)] = 'p1'; stF1.board[idx(r, c)] = 'p1'; }
    stF0.moves = [{ pid: 'p1', idx: idx(7, 5), n: 1 }]; stF1.moves = [{ pid: 'p1', idx: idx(7, 5), n: 1 }];
    check('오목: 3-3 금지 토글 — 끄면 허용 · 켜면 흑의 3-3 수 거부',
      om.action(stF0, 'p1', { type: 'place', idx: idx(7, 7) }).ok === true && om.action(stF1, 'p1', { type: 'place', idx: idx(7, 7) }).ok === false && stF1.board[idx(7, 7)] === null,
      JSON.stringify({ f0: stF0.board[idx(7, 7)], f1: stF1.board[idx(7, 7)] }));
    const stFW = om.create(players2, { stake: 1000, foul33: 1, balances: bal });
    stFW.turnIdx = 1; stFW.moves = [{ pid: 'p1', idx: 0, n: 1 }];
    for (const [r, c] of [[7, 5], [7, 6], [5, 7], [6, 7]]) stFW.board[idx(r, c)] = 'p2';
    check('오목: 3-3 금지는 흑만 — 백(p2)의 3-3 수는 허용', om.action(stFW, 'p2', { type: 'place', idx: idx(7, 7) }).ok === true);

    const stU = om.create(players2, { stake: 1000, balances: bal });
    om.action(stU, 'p1', { type: 'place', idx: idx(7, 7) });
    om.action(stU, 'p2', { type: 'place', idx: idx(7, 8) });
    const vU = om.view(stU, 'p1');
    const ru = om.action(stU, 'p1', { type: 'undo' });
    check('오목: 무르기 — 현재 차례(p1)가 직전 수(p2)를 되돌리면 돌 사라지고 차례 p2로 · moves −1',
      vU.canUndo === true && ru.ok === true && stU.board[idx(7, 8)] === null && stU.board[idx(7, 7)] === 'p1' && om.actorId(stU) === 'p2' && stU.moves.length === 1,
      JSON.stringify({ can: vU.canUndo, res: ru, actor: om.actorId(stU) }));
    check('오목: 차례 아닌 사람의 무르기 거부 · 다 되돌린 뒤 수가 없으면 무르기 거부',
      om.action(stU, 'p1', { type: 'undo' }).ok === false && om.action(stU, 'p2', { type: 'undo' }).ok === true && om.action(stU, 'p1', { type: 'undo' }).ok === false && stU.moves.length === 0);

    const stB = om.create(players2, { stake: 1000, balances: bal });
    for (const c of [4, 5, 6, 7]) stB.board[idx(7, c)] = 'p1';
    stB.moves = [{ pid: 'p1', idx: idx(7, 4), n: 1 }]; stB.turnIdx = 0;
    const botWin = om.bot(stB);
    check('오목(봇): 이길 수 있는 4목이 있으면 5목 완성 자리(7,3 또는 7,8) 선택', botWin && [idx(7, 3), idx(7, 8)].includes(botWin.idx) && botWin.type === 'place', JSON.stringify(botWin));
    const stBlk = om.create(players2, { stake: 1000, balances: bal });
    for (const c of [4, 5, 6, 7]) stBlk.board[idx(7, c)] = 'p2';
    stBlk.moves = [{ pid: 'p2', idx: idx(7, 4), n: 1 }]; stBlk.turnIdx = 0;
    const botBlk = om.bot(stBlk);
    check('오목(봇): 상대 4목을 막는 자리(7,3 또는 7,8) 선택', botBlk && [idx(7, 3), idx(7, 8)].includes(botBlk.idx), JSON.stringify(botBlk));
    const stC = om.create(players2, { stake: 1000, balances: bal });
    check('오목(봇): 빈 판 첫 수는 중앙(7,7)', om.bot(stC) && om.bot(stC).idx === idx(7, 7));
    const stS = om.create(players2, { stake: 1000, balances: bal, startSeat: 1 });
    check('오목: 전 판 승자(p2) 시작 → p2가 흑(선공) · starterFromWinner', om.actorId(stS) === 'p2' && stS.blackId === 'p2' && stS.starterFromWinner === true && stS.starterId === 'p2');
  }

  // ==== 세균전 ====
  {
    const ax = GAME_BY_ID.ataxx;
    const N = AX_N;
    const mkB = (stones) => { const b = Array(N * N).fill(null); for (const [i, p] of stones) b[i] = p; return b; };
    const resClone = axApplyMove(mkB([[0, 'p1'], [8, 'p2']]), 0, 1, 'p1');
    check('세균전: 1칸 복제(clone) — 출발칸 유지 · 도착칸 내 말 · 주변 8칸의 상대 말 감염',
      resClone.jump === false && resClone.board[0] === 'p1' && resClone.board[1] === 'p1' && resClone.board[8] === 'p1' && resClone.converted === 1,
      JSON.stringify({ b: [resClone.board[0], resClone.board[1], resClone.board[8]], c: resClone.converted, j: resClone.jump }));
    const resJump = axApplyMove(mkB([[0, 'p1'], [24, 'p2']]), 0, 16, 'p1');
    check('세균전: 2칸 점프(jump) — 출발칸 비고 · 도착칸 점령 · 인접한 상대 말 감염',
      resJump.jump === true && resJump.board[0] === null && resJump.board[16] === 'p1' && resJump.board[24] === 'p1' && resJump.converted === 1,
      JSON.stringify({ b: [resJump.board[0], resJump.board[16], resJump.board[24]], j: resJump.jump, c: resJump.converted }));
    const pick1 = axPickOrigin(mkB([[0, 'p1'], [16, 'p1']]), 'p1', 1);
    check('세균전: 목적지에 인접한 내 말이 있으면 복제(1칸) 선택 · 없으면 2칸 점프', pick1.from === 0 && pick1.jump === false && axPickOrigin(mkB([[16, 'p1']]), 'p1', 1).jump === true);
    const legal0 = axLegalMoves(mkB([[0, 'p1'], [48, 'p1'], [6, 'p2'], [42, 'p2']]), 'p1');
    check('세균전: 초기 2인 배치(대각 모서리 2곳씩) — 합법 수 존재', legal0.length > 0);

    const players2 = makePlayers(2);
    const st = ax.create(players2, { round: 0 });
    check('세균전: 2인 시작 — 모서리 4곳에 대각 2:2 배치 · p1부터 · 선 표시',
      st.board[0] === 'p1' && st.board[48] === 'p1' && st.board[6] === 'p2' && st.board[42] === 'p2' && ax.actorId(st) === 'p1' && st.starterId === 'p1');
    const v0 = ax.view(st, 'p1');
    const to = v0.legal[0];
    const rMv = ax.action(st, 'p1', { type: 'move', to });
    check('세균전: 빛나는 칸(to) 누르면 자동 복제/점프 + 감염 · 차례 p2로', rMv.ok === true && st.board[to] === 'p1' && st.moves === 1 && ax.actorId(st) === 'p2', JSON.stringify({ r: rMv, to }));
    check('세균전: 3인 — 모서리 3곳에 1개씩 · 4인 — 모서리 4곳에 1개씩', (() => {
      const s3 = ax.create(makePlayers(3), {}); const s4 = ax.create(makePlayers(4), {}); const cnt = (bb) => bb.filter(Boolean).length;
      return cnt(s3.board) === 3 && s3.board[0] === 'p1' && s3.board[48] === 'p2' && s3.board[6] === 'p3' && cnt(s4.board) === 4 && s4.board[42] === 'p4';
    })());

    // 건너뛰기: p2가 둘 곳이 없으면 자동 패스
    const stP = ax.create(players2, {});
    const bP = Array(N * N).fill(null);
    for (let r = 1; r <= 5; r++) for (let c = 1; c <= 5; c++) bP[r * N + c] = 'p1';
    bP[24] = 'p2';
    stP.board = bP; stP.turnIdx = 0; stP.moves = 0; stP.passed = {}; stP.log = [];
    const noMoveP2 = axLegalMoves(bP, 'p2').length === 0;
    const mvP = axLegalMoves(bP, 'p1')[0];
    const rP = mvP ? ax.action(stP, 'p1', { type: 'move', from: mvP.from, to: mvP.to }) : { ok: false };
    check('세균전: 상대가 둘 곳이 없으면 자동으로 건너뛰고(로그) 다시 p1 차례',
      noMoveP2 && rP.ok === true && ax.actorId(stP) === 'p1' && stP.log.some((l) => l.t.includes('건너뛰')), JSON.stringify({ noMoveP2, r: rP, actor: ax.actorId(stP), log: stP.log.slice(-2) }));

    // 판 가득 참 → 종료 · 가장 많은 칸 우승 (+3,000)
    const stE = ax.create(players2, {});
    stE.board = Array(N * N).fill('p1'); stE.board[24] = null; stE.turnIdx = 0; stE.moves = 0; stE.passed = {};
    const rE = ax.action(stE, 'p1', { type: 'move', to: 24 });
    check('세균전: 판이 가득 차면 종료 — 가장 많은 칸 p1 우승 (+3,000코인 보너스) · 결과 lines',
      rE.ok === true && stE.phase === 'done' && stE.result.winners.join(',') === 'p1' && stE.result.deltas.p1 === 3000 && stE.result.deltas.p2 === 0 && stE.result.lines.length === 2 && stE.result.lines[0].includes('1위'),
      JSON.stringify({ r: rE, d: stE.result && stE.result.deltas, lines: stE.result && stE.result.lines }));

    // 한 명만 남으면 종료 (p2의 마지막 말이 감염되어 0칸)
    const stL = ax.create(players2, {});
    stL.board = Array(N * N).fill(null);
    stL.board[24] = 'p2'; stL.board[17] = 'p1'; stL.board[25] = null;
    stL.turnIdx = 0; stL.moves = 0; stL.passed = {};
    const rL = ax.action(stL, 'p1', { type: 'move', from: 17, to: 25 });
    check('세균전: 상대 말을 모두 감염시켜 한 명만 남으면 즉시 종료 — p1 우승', rL.ok === true && stL.phase === 'done' && stL.result.winners.join(',') === 'p1' && stL.board[24] === 'p1', JSON.stringify({ r: rL, d: stL.result && stL.result.deltas }));
  }

  // ==== 베팅 UX (섯다·홀덤·세븐포커·인디언포커 공용 빠른 레이즈 + 직접 입력) ====
  {
    const seo = GAME_BY_ID.seotda;
    const players3 = makePlayers(3);
    const bal3 = balancesFor(players3, 100000);
    const st = seo.create(players3, { unit: 500, balances: bal3 });
    const html = betControlsHtml(seo.view(st, 'p1'), 'p1', { foldLabel: '다이' });
    check('베팅 UX(섯다): 빠른 레이즈 +1,000·+5,000·+10,000·+50,000 · 직접 입력칸 · 올인 · 하프 기본 버튼',
      QUICK_RAISES.join(',') === '1000,5000,10000,50000' && ['+1,000', '+5,000', '+10,000', '+50,000'].every((t) => html.includes(t))
      && html.includes('bet-custom-inp') && html.includes('data-bet-custom') && html.includes('올인') && html.includes('bet-quick'), html.slice(0, 200));
    check('베팅 UX(섯다): 판돈 단위 선택지 100/500/1,000/5,000/10,000', ['100', '500', '1000', '5000', '10000'].every((x) => seo.options[0].choices.some((c) => c.v === Number(x))));
    const stSm = seo.create(players3, { unit: 500, balances: { p1: 3000, p2: 100000, p3: 100000 } });
    const htmlSm = betControlsHtml(seo.view(stSm, 'p1'), 'p1', { foldLabel: '다이' });
    check('베팅 UX: 잔액이 작으면 프리셋을 잔액(앤티 뺀 2,500)에 맞게 캡 (+1,000 / +2,500, +5,000 대신)', htmlSm.includes('+1,000') && htmlSm.includes('+2,500') && !htmlSm.includes('+5,000'), htmlSm.slice(0, 300));
    const stR = seo.create(players3, { unit: 500, balances: bal3 });
    const r1 = seo.action(stR, 'p1', { type: 'raise', amount: 7500 });
    check('베팅 UX(섯다): 직접 입력 레이즈 7,500 → 이번 베팅 7,500 · rbet 7,500 · 다음 사람 콜 금액 7,500', r1.ok === true && stR.bet.cur === 7500 && stR.rbet.p1 === 7500 && seo.view(stR, 'p2').toCall === 7500,
      JSON.stringify({ cur: stR.bet.cur, rb: stR.rbet, toCall: seo.view(stR, 'p2').toCall }));
    const stD = seo.create(players3, { unit: 500, balances: bal3 });
    seo.action(stD, 'p1', { type: 'raise' });
    check('베팅 UX(섯다): 금액 없는 기본 레이즈는 기존처럼 단위(500)만큼', stD.bet.cur === 500);
    const stCap = seo.create(players3, { unit: 500, balances: { p1: 3000, p2: 100000, p3: 100000 } });
    seo.action(stCap, 'p1', { type: 'raise', amount: 999999 });
    check('베팅 UX(섯다): 잔액보다 큰 레이즈 금액은 잔액 한도(2,500: 앤티 500 제외)까지만 = 올인', stCap.stack.p1 === 0 && stCap.rbet.p1 === 2500 && stCap.bet.cur === 2500, JSON.stringify({ stack: stCap.stack.p1, rb: stCap.rbet.p1, cur: stCap.bet.cur }));
    const hm = GAME_BY_ID.holdem;
    const stH = hm.create(players3, { unit: 100, balances: bal3 });
    const hp = hm.actorId(stH);
    const rh = hm.action(stH, hp, { type: 'raise', amount: 4000 });
    check('베팅 UX(홀덤): 직접 입력 레이즈 4,000 반영 (이번 베팅 200 + 4,000 = 4,200)', rh.ok === true && stH.rbet[hp] === 4200 && stH.bet.cur === 4200, JSON.stringify({ rb: stH.rbet[hp], cur: stH.bet.cur }));
    check('베팅 UX(홀덤): 베팅 버튼에 빠른 레이즈·직접 입력·폴드 포함', (() => { const h = betControlsHtml(hm.view(stH, hm.actorId(stH)), hm.actorId(stH), { foldLabel: '폴드' }); return h.includes('+1,000') && h.includes('data-bet-custom') && h.includes('폴드'); })());
    const ip = GAME_BY_ID.indianpoker;
    const stI = ip.create(players3, { unit: 100, balances: bal3 });
    const iap = ip.actorId(stI);
    const ri = ip.action(stI, iap, { type: 'raise', amount: 1200 });
    check('베팅 UX(인디언포커): 직접 입력 레이즈 1,200 반영', ri.ok === true && stI.rbet[iap] === 1200 && stI.bet.cur === 1200);
  }

  // ==== 선(전 판 승자 시작) — 다른 게임들 ====
  {
    const players3 = makePlayers(3);
    const bal3 = balancesFor(players3, 100000);
    const stS = GAME_BY_ID.seotda.create(players3, { unit: 100, balances: bal3, startSeat: 1 });
    check('선(승자 시작) 섯다: startSeat=1 → p2 선(먼저 베팅) · dealerIdx 1 · 로그 (전 판 승자)', stS.dealerIdx === 1 && GAME_BY_ID.seotda.actorId(stS) === 'p2' && stS.starterFromWinner === true && stS.log[0].t.includes('(전 판 승자)'), JSON.stringify({ d: stS.dealerIdx, a: GAME_BY_ID.seotda.actorId(stS) }));
    const stO = GAME_BY_ID.onecard.create(players3, { startSeat: 2 });
    check('선(승자 시작) 원카드: startSeat=2 → p3부터', stO.curIdx === 2 && GAME_BY_ID.onecard.actorId(stO) === 'p3' && stO.starterFromWinner === true && stO.log.some((l) => l.t.includes('(전 판 승자)')));
    const stH = GAME_BY_ID.holdem.create(players3, { unit: 100, balances: bal3, startSeat: 2 });
    check('선(승자 시작) 홀덤: startSeat=2 → p3가 버튼(선) · 로그 (전 판 승자)', stH.btnIdx === 2 && stH.starterFromWinner === true && stH.log[0].t.includes('(전 판 승자)'));
    const stM = GAME_BY_ID.memory.create(makePlayers(2), { size: 'easy', startSeat: 1 });
    check('선(승자 시작) 짝맞추기: startSeat=1 → p2부터', stM.cur === 1 && GAME_BY_ID.memory.actorId(stM) === 'p2' && stM.starterFromWinner === true);
    const stHu = GAME_BY_ID.hula.create(players3, { unit: 10, balances: bal3, startSeat: 1 });
    check('선(승자 시작) 훌라: startSeat=1 → p2가 선', stHu.ids[0] === 'p2' && stHu.starterId === 'p2' && stHu.starterFromWinner === true && stHu.log[0].t.includes('(전 판 승자)'));
    const stSp = GAME_BY_ID.sevenpoker.create(players3, { unit: 100, balances: bal3, startSeat: 1 });
    check('선(승자 시작) 세븐포커: startSeat=1 → p2가 먼저 베팅(선)', GAME_BY_ID.sevenpoker.actorId(stSp) === 'p2' && stSp.starterId === 'p2' && stSp.starterFromWinner === true);
    const stAx = GAME_BY_ID.ataxx.create(players3, { startSeat: 2 });
    check('선(승자 시작) 세균전: startSeat=2 → p3부터', GAME_BY_ID.ataxx.actorId(stAx) === 'p3' && stAx.starterId === 'p3' && stAx.starterFromWinner === true);
  }

  // ==== 원카드!: 1장 남기고 안 외친 사람은 누구나 잡을 수 있는 펄스 버튼 ====
  {
    const oc = GAME_BY_ID.onecard;
    const players3 = makePlayers(3);
    const total54 = (s) => s.ids.reduce((a, id) => a + s.hands[id].length, 0) + s.deck.length + s.discard.length;
    const st = oc.create(players3, {});
    st.deck.push(...st.hands.p2.slice(1)); st.hands.p2 = [st.hands.p2[0]]; st.oneCardSafe.p2 = false; st.curIdx = 0; st.phase = 'play';
    check('원카드!: 1장 남기고 안 외친 사람이 있으면 뷰에 노출 (oneUnsafeIds · canCatchIds · 내가 아니면 canCallOneCard false)', (() => { const v = oc.view(st, 'p1'); return v.oneUnsafeIds.join(',') === 'p2' && v.canCatchIds.join(',') === 'p2' && v.canCallOneCard === false; })());
    const deckBefore = st.deck.length;
    const rc = oc.action(st, 'p1', { type: 'onecard', target: 'p2' });
    check('원카드!(잡기): 다른 사람이 1장 남기고 안 외쳤으면 누구나 잡기 → +1장 페널티 · 덱 −1 · 로그 · 54장 보존',
      rc.ok === true && st.hands.p2.length === 2 && st.deck.length === deckBefore - 1 && total54(st) === 54 && st.log.some((l) => l.t.includes('원카드 잡았어요')) && st.oneCardSafe.p2 === false,
      JSON.stringify({ n: st.hands.p2.length, d: st.deck.length, log: st.log.slice(-1) }));
    check('원카드!: 잡을 사람이 없으면 거부', oc.action(st, 'p1', { type: 'onecard' }).ok === false);
    st.deck.push(...st.hands.p1.slice(1)); st.hands.p1 = [st.hands.p1[0]]; st.oneCardSafe.p1 = false;
    const vSelf = oc.view(st, 'p1');
    const rd = oc.action(st, 'p1', { type: 'onecard' });
    check('원카드!(외치기): 내가 1장이면 내가 눌러 보호 → oneCardSafe[me]=true · 로그 “원카드!” · 다시 누르면 잡을 사람 없음 거부',
      vSelf.canCallOneCard === true && rd.ok === true && st.oneCardSafe.p1 === true && st.log.some((l) => l.t.includes('원카드!')) && oc.action(st, 'p1', { type: 'onecard' }).ok === false,
      JSON.stringify({ safe: st.oneCardSafe, log: st.log.slice(-1) }));
    st.hands.p1.push(st.deck.pop()); syncOneCard(st);
    const afterDraw = st.oneCardSafe.p1;
    st.hands.p1.pop(); syncOneCard(st);
    check('원카드!: 손장수가 1이 아니게 되면 안전 상태 초기화 · 다시 1장이 되면 또 미선언(false)', afterDraw === false && st.oneCardSafe.p1 === false, JSON.stringify({ afterDraw, again: st.oneCardSafe.p1 }));

    const st2 = oc.create(players3, {});
    st2.deck.push(...st2.hands.p2.slice(1)); st2.hands.p2 = [st2.hands.p2[0]]; st2.oneCardSafe.p2 = false;
    const top = st2.discard[st2.discard.length - 1];
    const extra = st2.deck.splice(0);
    st2.discard = [...extra, top];   // 덱은 비고, 맨 위(top)는 그대로 그 밑에 버린 패 더미 전부
    const totalBefore = total54(st2);
    const rc2 = oc.action(st2, 'p1', { type: 'onecard' });
    check('원카드!: 덱이 비었으면 맨 위 카드 밑의 버린 패 더미를 다시 섞어 +1장 · 54장 보존 · 바닥 맨 위 유지',
      rc2.ok === true && st2.hands.p2.length === 2 && st2.discard.length === 1 && st2.discard[0] === top && st2.deck.length > 0 && total54(st2) === totalBefore && totalBefore === 54,
      JSON.stringify({ n: st2.hands.p2.length, d: st2.deck.length, disc: st2.discard.length, tb: totalBefore, r: rc2 }));

    const st3 = oc.create(players3, {});
    st3.hands.p1 = [st3.hands.p1[0]]; st3.oneCardSafe.p1 = false; st3.curIdx = 0;
    const bSelf = oc.bot(st3);
    check('원카드!(봇): 자기 차례에 1장이고 아직 안 외쳤으면 {type:onecard}로 늦게라도 외친다', bSelf && bSelf.type === 'onecard', JSON.stringify(bSelf));
    const st4 = oc.create(players3, {});
    st4.hands.p2 = [st4.hands.p2[0]]; st4.oneCardSafe.p2 = false; st4.curIdx = 0;
    const origRnd = Math.random; Math.random = () => 0.1;
    const bCatch = oc.bot(st4);
    Math.random = origRnd;
    check('원카드!(봇): 다른 사람이 1장 남기고 안 외쳤으면 봇이 잡을 수 있다', bCatch && bCatch.type === 'onecard' && bCatch.target === 'p2', JSON.stringify(bCatch));

    const st5 = oc.create(players3, {});
    const p1hand = st5.hands.p1;
    const topCard = st5.discard[st5.discard.length - 1];
    const topC = getCard(topCard);
    const restPool = [...deck54()].filter((c) => !p1hand.includes(c) && c !== topCard);
    const matchCard = restPool.find((c) => { const cc = getCard(c); return cc && (cc.s === topC.s || cc.r === topC.r) && attackVal(c) === 0 && cc.r !== 7 && cc.r !== 11 && cc.r !== 12 && cc.r !== 13 && c !== p1hand[0]; });
    st5.hands.p1 = [matchCard, p1hand[0]]; st5.curIdx = 0; st5.phase = 'play'; st5.pendingAttack = 0; st5.suitOverride = null;
    st5.oneCardSafe.p1 = false;
    const played = oc.action(st5, 'p1', { type: 'play', card: matchCard });
    check('원카드!: 카드를 내서 1장이 되면 safe=false로 표시되고 차례는 그대로 다음 사람으로 넘어간다 (차단 없음)',
      played.ok === true && st5.hands.p1.length === 1 && st5.oneCardSafe.p1 === false && st5.phase === 'play' && st5.curIdx === 1 && oc.actorId(st5) === st5.ids[1],
      JSON.stringify({ ph: st5.phase, cur: st5.curIdx, safe: st5.oneCardSafe.p1, n: st5.hands.p1.length }));
  }
}

// ---------- 3-5. 섯다 봇 스트레스 120판 + 구사 재경기 반환값 (봇 '행동 못 찾음' 판 팅김 방지) ----------
{
  const seo = GAME_BY_ID.seotda;
  // (1) 구사 재경기: doShowdown이 반드시 {ok:true}를 돌려준다 (예전엔 undefined → 봇이 거부된 줄 알고 모든 대체 행동 실패 → 판 팅김)
  const players = makePlayers(2);
  const st = seo.create(players, { unit: 100, balances: balancesFor(players, 100000) });
  st.cards.p1 = ['4-1', '9-1'];   // 구사 (4+9)
  st.cards.p2 = ['1-2', '2-2'];   // 3끗 (≤ 6끗) → 구사 무효·재경기
  seo.action(st, seo.actorId(st), { type: 'check' });   // p1 체크
  const rmR = seo.action(st, seo.actorId(st), { type: 'check' });   // p2 체크 → 베팅 종료 → 쇼다운 → 구사 재경기
  check('섯다(구사 재경기): 재딜 뒤에도 action이 {ok:true} 반환 · rematchCount 1 · 새 판(phase bet 또는 done) · 로그에 구사/재경기',
    !!rmR && rmR.ok === true && st.rematchCount === 1 && (st.phase === 'bet' || st.phase === 'done') && st.log.some((l) => l.t.includes('구사') && l.t.includes('재경기')),
    JSON.stringify({ rmR: rmR === undefined ? 'undefined' : rmR, rc: st.rematchCount, phase: st.phase, log: st.log.slice(-2) }));

  // (2) 무작위 120판: 봇 + 가끔 초대형 레이즈·올인 섞기 · 잔액 0/100/500 등 · 무승부·재경기 포함
  const balSets = [
    [100000, 100000, 100000], [0, 100, 500], [500, 500, 500], [100, 300, 700, 2000],
    [0, 0, 0], [50, 50, 50], [100000, 100, 100000], [50000, 50000, 50000, 50000, 50000, 50000],
    [1000, 1000, 1000], [300, 300, 300], [10000, 10000], [100, 100], [700, 300, 900],
  ];
  const units = [100, 500, 1000, 10000];
  let stressOk = true, stressErr = '', games = 0, rematchGames = 0, allins = 0, bigRaises = 0;
  for (let g = 0; g < 120; g++) {
    const n = 2 + (g % 5);
    const bs = balSets[g % balSets.length];
    const ps = Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1), emoji: '🙂' }));
    const balances = Object.fromEntries(ps.map((p, i) => [p.id, bs[i % bs.length]]));
    const unit = units[g % units.length];
    let s;
    try { s = seo.create(ps, { unit, balances, round: g % 2 }); }
    catch (e) { stressOk = false; stressErr = `create throw g=${g}: ${e.message}`; break; }
    const cards20 = (x) => { const all = Object.values(x.cards).flat(); return all.length === x.ids.length * 2 && new Set(all).size === all.length; };
    let steps = 0, bad = '';
    while (s.phase !== 'done' && steps < 4000) {
      const pid = seo.actorId(s);
      if (!pid) { bad = `actorId null phase=${s.phase}`; break; }
      const v = seo.view(s, pid);
      const stack = s.stack[pid] || 0;
      let a;
      const mix = (g + steps) % 17 === 0;
      if (mix && stack > v.toCall && stack > 0) { a = { type: 'raise', amount: (steps % 2 ? 999999 : unit * 50) }; bigRaises++; }
      else if (mix && stack > 0) { a = { type: 'allin' }; allins++; }
      else {
        try { a = seo.bot(s); } catch (e) { bad = `bot throw: ${e.message}`; break; }
      }
      if (!a) { bad = `bot null phase=${s.phase} pid=${pid} bet=${JSON.stringify(s.bet && { ai: s.bet.actorIdx, cur: s.bet.cur, over: s.bet.over })}`; break; }
      if (a.type === 'allin') allins++;
      let r;
      try { r = seo.action(s, pid, a); } catch (e) { bad = `action throw: ${e.message} a=${JSON.stringify(a)}`; break; }
      if (!r || r.ok === false) { bad = `rejected a=${JSON.stringify(a)} err=${r && r.error} phase=${s.phase} pid=${pid}`; break; }
      if (s.phase !== 'done') {
        if (!cards20(s)) { bad = `카드 20장 보존 깨짐 step=${steps}`; break; }
        if (s.ids.some((id) => (s.stack[id] || 0) < 0)) { bad = `음수 스택 step=${steps}`; break; }
      }
      steps++;
    }
    if (!bad && s.phase !== 'done') bad = `미종료 steps=${steps}`;
    if (!bad) {
      const sum = Object.values(s.result.deltas).reduce((a, b) => a + b, 0);
      if (sum !== 0) bad = `제로섬 위반 sum=${sum}`;
      else if (s.rematchCount > 0) rematchGames++;
    }
    if (bad) { stressOk = false; stressErr = `g=${g} n=${n} unit=${unit} bal=${JSON.stringify(balances)} :: ${bad}`; break; }
    games++;
  }
  check('섯다 봇 스트레스 120판 — 잔액 0·100·500·올인·초대형 레이즈·무승부 재경기 섞어도 거부/오류/null 없음 · 20장 보존 · 음수 스택 없음 · 제로섬',
    stressOk && games === 120, `${stressErr} games=${games} rematchGames=${rematchGames} allins=${allins} bigRaises=${bigRaises}`);
}

// ---------- 4. 월렛 (localStorage) ----------
{
  wallet.resetAll();
  const a = wallet.createAccount({ handle: '아뻑', name: '아뻑', emoji: '👨', pin: '1234' });
  const b = wallet.createAccount({ handle: '엄마', name: '엄마', emoji: '👩', pin: '' });
  check('지갑: 계정 2개 생성', a.ok && b.ok, JSON.stringify([a, b]));
  eq('지갑: 기본 잔액 100,000', a.account.balance, 100000);
  check('지갑: 중복 아이디 거부', !wallet.createAccount({ handle: '아뻑', name: 'x' }).ok);
  check('지갑: PIN 검증', wallet.verifyPin('아뻑', '1234') && !wallet.verifyPin('아뻑', '0000'));
  const before = { a: wallet.balanceOf('아뻑'), b: wallet.balanceOf('엄마') };
  const t = wallet.transfer({ from: '아뻑', to: '엄마', amount: 10000, memo: '용돈' });
  check('지갑: 송금 성공', t.ok && t.amount === 10000, JSON.stringify(t));
  eq('지갑: 보낸 사람 잔액 −10,000', wallet.balanceOf('아뻑'), before.a - 10000);
  eq('지갑: 받은 사람 잔액 +10,000', wallet.balanceOf('엄마'), before.b + 10000);
  const txA = wallet.txList('아뻑')[0], txB = wallet.txList('엄마')[0];
  check('지갑: 송금 내역 기록', txA.type === 'send' && txA.delta === -10000 && txA.memo === '용돈' && txA.peer === '엄마' && txB.type === 'receive' && txB.delta === 10000 && txB.peer === '아뻑', JSON.stringify([txA, txB]));
  const over = wallet.transfer({ from: '아뻑', to: '엄마', amount: 99999999, memo: '' });
  check('지갑: 잔액 초과 송금 거부', !over.ok && wallet.balanceOf('아뻑') === before.a - 10000);
  wallet.applyDelta('아뻑', -85000, '게임', 'game');
  eq('지갑: 게임 결과 반영 후 잔액 5,000', wallet.balanceOf('아뻑'), 5000);
  check('지갑: 1만 미만이면 리필 가능', wallet.canRefill('아뻑'));
  const rf = wallet.claimRefill('아뻑');
  check('지갑: 무료 리필 +50,000', rf.ok && wallet.balanceOf('아뻑') === 55000, JSON.stringify(rf));
  check('지갑: 1만 이상이면 리필 불가', !wallet.canRefill('아뻑') && !wallet.claimRefill('아뻑').ok);
  const code = wallet.exportBackup(['아뻑']);
  wallet.deleteAccount('아뻑');
  check('지갑: 삭제 후 계정 없음', !wallet.getAccount('아뻑'));
  const imp = wallet.importBackup(code);
  check('지갑: 백업 코드 복원', imp.ok && imp.added.length === 1 && wallet.balanceOf('아뻑') === 55000 && wallet.verifyPin('아뻑', '1234'), JSON.stringify(imp));
  check('지갑: 잘못된 백업 코드 거부', !wallet.importBackup('not-a-code').ok);
  check('지갑: 아이디 형식 검증', wallet.validateHandle('a') !== null && wallet.validateHandle('아뻑') !== null && wallet.validateHandle('새아이디') === null && wallet.validateHandle('bad id!') !== null);
}

// ---------- 4-2. 🏦 은행장 (지정 · 지급/회수/조정/리셋 · 장부 · 정산표) ----------
{
  wallet.resetAll();
  const a1 = wallet.createAccount({ handle: '아뻑', name: '아뻑', emoji: '👨', pin: '1234' });
  check('은행장: 첫 계정이 자동으로 은행장', a1.ok && wallet.getBankerId() === '아뻑' && wallet.isBanker('아뻑'));
  wallet.createAccount({ handle: '엄마', name: '엄마', emoji: '👩', pin: '' });
  check('은행장: 두 번째 계정은 은행장이 아님', !wallet.isBanker('엄마') && wallet.getBankerId() === '아뻑' && wallet.getBanker().name === '아뻑');
  check('은행장: PIN 확인(4자리)', wallet.verifyPin(wallet.getBankerId(), '1234') && !wallet.verifyPin(wallet.getBankerId(), '0000'));
  check('은행장: 다른 계정으로 변경', wallet.setBanker('엄마').ok && wallet.getBankerId() === '엄마');
  check('은행장: 없는 계정 지정 거부', !wallet.setBanker('없는사람').ok);
  wallet.setBanker('아뻑');
  // 코인 지급(발행)
  const m1 = wallet.bankMint('엄마', 5000, '판돈 지원');
  check('은행장 지급: +5,000코인 · 잔액 105,000', m1.ok && m1.balance === 105000 && wallet.balanceOf('엄마') === 105000 && wallet.balanceOf('아뻑') === 100000);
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
  check('은행장 초기화: 모두 기본 100,000으로', rst.ok && rst.amount === 100000 && wallet.balanceOf('아뻑') === 100000 && wallet.balanceOf('엄마') === 100000);
  check('은행장 초기화: bank_reset 기록', wallet.txList('엄마')[0].type === 'bank_reset' && wallet.txList('엄마')[0].delta === 20000);
  // 전체 은행 장부
  const led = wallet.bankLedger(30);
  check('전체 은행 장부: 지급·회수·조정·초기화 기록 포함', ['bank_mint', 'bank_reclaim', 'bank_adjust', 'bank_reset'].every((t) => led.some((x) => x.type === t)) && led.length >= 4);
  wallet.transfer({ from: '아뻑', to: '엄마', amount: 10000, memo: '용돈' });
  const led2 = wallet.bankLedger(30);
  check('전체 은행 장부: 가족 송금 기록도 이름과 함께 포함', led2.some((x) => x.type === 'send' && x.name === '아뻑') && led2.some((x) => x.type === 'receive' && x.name === '엄마'));
  // 가족별 손익 정산표
  wallet.bankMint('아뻑', 25000, '테스트');
  wallet.bankReclaim('엄마', 40000, '테스트');
  const sm = wallet.settlementSummary();
  const rowA = sm.rows.find((r) => r.id === '아뻑'), rowE = sm.rows.find((r) => r.id === '엄마');
  check('손익 정산표: 잔액·기본 100,000 대비 손익', sm.baseline === 100000 && rowA.balance === 115000 && rowA.net === 15000 && rowE.balance === 70000 && rowE.net === -30000, JSON.stringify(sm.rows));
  check('손익 정산표: 합계·총손익', sm.total === 185000 && sm.netTotal === -15000);
  // 은행장 계정 삭제 시 다음 계정이 자동 승계
  wallet.deleteAccount('아뻑');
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
    if (st.phase === 'reveal' && st.reveal) {   // 짝맞추기: 틀린 두 장 보여 주기 → 보드가 자동으로 넘김
      const rr = game.action(st, st.reveal.pid, { type: 'resolve' });
      if (rr && rr.ok === false) throw new Error(`resolve rejected (${game.id}): ${rr.error}`);
      steps++;
      continue;
    }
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
  race:[{n:1},{n:20}],travel:[{n:2},{n:6,opts:{teams:'pair'}}],
  flick:[{n:2},{n:4}],pool:[{n:2},{n:4}],croc:[{n:2},{n:20}],
  gostop: [{ n: 2 }, { n: 3 }, { n: 4 }, { n: 6 }],
  seotda: [{ n: 2 }, { n: 3 }, { n: 4 }],
  onecard: [{ n: 2 }, { n: 4 }, { n: 6 }],
  oldmaid: [{ n: 2 }, { n: 3 }, { n: 6 }],
  blackjack: [{ n: 1 }, { n: 3 }],
  highlow: [{ n: 1 }, { n: 3 }],
  holdem: [{ n: 2 }, { n: 3 }, { n: 6 }],
  indianpoker: [{ n: 2 }, { n: 4 }],
  memory: [{ n: 1, opts: { size: 'easy' } }, { n: 3, opts: { size: 'normal' } }, { n: 2, opts: { size: 'hard' } }],
  hula: [{ n: 2 }, { n: 3 }, { n: 4 }],
  sevenpoker: [{ n: 2 }, { n: 3 }, { n: 5 }],
  omok: [{ n: 2 }],
  ataxx: [{ n: 2 }, { n: 3 }, { n: 4 }],
  yutnori: [{ n: 2 }, { n: 3 }, { n: 4 }, { n: 4, opts: { team: 'team' } }],
};

for (const game of GAMES) {
  const cfgs = SIM_CONFIG[game.id] || [{ n: 2 }];
  let ok = true, err = '', runs = 0, totalSteps = 0;
  const zeroSum = ['gostop', 'seotda', 'holdem', 'indianpoker', 'hula', 'sevenpoker', 'omok'].includes(game.id);
  const bonusOnly = ['onecard', 'oldmaid', 'memory', 'ataxx', 'yutnori'].includes(game.id);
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

  // 짝맞추기: 안 뒤집힌 카드 미노출 (한 번이라도 뒤집었던 카드 포함 — #10)
  const mem = GAME_BY_ID.memory;
  const st7 = mem.create(players.slice(0, 2), { size: 'hard' });
  const v7 = mem.view(st7, 'p1');
  const hidden = v7.cards.filter((c) => !c.open && c.e !== null).length;
  check('뷰 살균: 짝맞추기 — 뒤집히지 않은 카드 미노출', hidden === 0);
  // 두 장을 뒤졌다 틀리면: 1.8초 동안 두 장을 그대로 보여 주는 reveal 단계 → resolve 후 완전히 뒤집고 다음 사람으로
  let mism = null;
  for (let i = 0; i < st7.cards.length && !mism; i++) for (let j = i + 1; j < st7.cards.length && !mism; j++) if (st7.cards[i].e !== st7.cards[j].e) mism = [i, j];
  mem.action(st7, 'p1', { type: 'flip', i: mism[0] });
  mem.action(st7, 'p1', { type: 'flip', i: mism[1] });
  const vr0 = mem.view(st7, 'p2');
  check('짝맞추기: 틀리면 phase reveal — 첫째·둘째 두 장 모두 그림이 보인다 (두번째 장 보여 주기)',
    st7.phase === 'reveal' && st7.reveal && st7.reveal.a1 === mism[0] && st7.reveal.a2 === mism[1] && st7.revealMs === 1800
    && vr0.cards[mism[0]].open && vr0.cards[mism[0]].e === st7.cards[mism[0]].e && vr0.cards[mism[1]].open && vr0.cards[mism[1]].e === st7.cards[mism[1]].e
    && st7.log.some((l) => l.t.includes('틀렸어요')), JSON.stringify(st7.reveal));
  check('짝맞추기: reveal 동안 차례 고정·보드 잠금 (actorId null · flip 거부 · 미매칭 다른 카드는 여전히 비노출)',
    mem.actorId(st7) === null && mem.action(st7, 'p1', { type: 'flip', i: mism[0] }).ok === false && mem.action(st7, 'p2', { type: 'flip', i: mism[0] }).ok === false
    && mem.view(st7, 'p2').cards.filter((c) => c.e !== null).length === 2);
  mem.action(st7, 'p1', { type: 'resolve' });
  const v7b = mem.view(st7, 'p2');
  check('짝맞추기: reveal 뒤 resolve → 두 장 완전히 뒤집힘(open=false · e=null) + 다음 사람(p2) 차례로 (#10)',
    st7.phase === 'play' && st7.cur === 1 && v7b.cards.every((c) => !c.open && c.e === null && !('known' in c)) && v7b.log.some((l) => l.t.includes('틀렸어요')),
    JSON.stringify(v7b.cards.slice(mism[0], mism[0] + 1)));
  check('짝맞추기: reveal이 없을 땐 resolve 거부', mem.action(st7, 'p2', { type: 'resolve' }).ok === false);
  // 한 번 본 카드도 그림을 다시 보여 주지 않는다 (p2가 첫 장 뒤집음)
  mem.action(st7, 'p2', { type: 'flip', i: mism[0] });
  const v7c = mem.view(st7, 'p2');
  check('짝맞추기: 첫 장만 뒤집힌 순간, 나머지(예전에 봤던 카드 포함)는 모두 e=null',
    v7c.cards.filter((c) => c.open).length === 1 && v7c.cards.filter((c) => !c.open && c.e !== null).length === 0);
  // 맞힘(짝)은 reveal 없이 즉시 matched → 같은 사람이 한 번 더
  const mate = st7.cards.map((c, i) => i).filter((i) => !st7.cards[i].matched && i !== mism[0]);
  const m1 = mate.find((i) => st7.cards[i].e === st7.cards[mism[0]].e);
  mem.action(st7, 'p2', { type: 'flip', i: m1 });
  check('짝맞추기: 짝이 맞으면 reveal 없이 즉시 matched · 같은 사람(p2) 한 번 더', st7.phase === 'play' && st7.cur === 1 && st7.cards[mism[0]].matched && st7.cards[m1].matched);

  // 원카드: 7을 내기 전에는 지정 무늬가 없다 (#9)
  const st8 = oc.create(players.slice(0, 2), {});
  check('원카드: 시작 시 suitOverride=null · activeSuit는 실제 바닥 무늬(조커면 null)',
    st8.suitOverride === null && requiredSuit(st8) === (getCard(st8.discard[0]).joker ? null : getCard(st8.discard[0]).s), JSON.stringify({ top: st8.discard[0], rs: requiredSuit(st8) }));
  const v8 = oc.view(st8, 'p1');
  check('원카드: 시작 뷰에 가짜 지정 무늬(♠)가 없다', v8.suitOverride === null, JSON.stringify({ suitOverride: v8.suitOverride, activeSuit: v8.activeSuit }));
}

// ---------- 8. 트럼프 카드 그래픽·원카드 규칙·섯다 190조합·프로필·PIN 로그인 (#8 #9 #11 #12 #15) ----------
{
  // ---- #8/#11: 54장 전체 카드 SVG 검사 ----
  {
    const ids = deck54();
    const bad = [], badAce = [], badCorner = [];
    for (const id of ids) {
      const c = getCard(id);
      const svg = cardSVG(id);
      if (!svg || /undefined|NaN/.test(svg)) bad.push(id);
      if (c.r === 14) {
        // A는 가운데에 큰 무늬 글자 하나만 (얼굴 이모지 undefined 금지)
        const m = svg.match(/font-size="80"[^>]*>([^<]+)</);
        if (!m || m[1] !== SUITS[c.s].sym) badAce.push([id, m && m[1]]);
      }
      if (c.r) {
        const label = RANK_LABEL[c.r];
        // 모서리 라벨이 위/아래 두 번, 같은 좌표(12)로 들어간다 → '10' 두 글자도 카드 안에 들어옴
        const hits = svg.split(`>${label}</text>`).length - 1;
        if (hits < 2) badCorner.push([id, label, hits]);
        if (!svg.includes('<g transform="translate(120 168) rotate(180)">')) badCorner.push([id, 'no-mirror']);
      }
    }
    check('트럼프 54장 SVG: undefined/NaN 글자 없음 (#8)', bad.length === 0, JSON.stringify(bad));
    check('A 4장(♠♥♦♣A): 가운데에 큰 무늬 글자 — undefined 제거 (#8)', badAce.length === 0, JSON.stringify(badAce));
    check('모든 카드 모서리 인덱스 위·아래 2곳에 같은 좌표로 들어가 10도 안 넘침 (#11)', badCorner.length === 0, JSON.stringify(badCorner.slice(0, 5)));
    const svg10 = cardSVG('10H');
    check('♥10: 왼쪽 위·오른쪽 아래 모두 x=12(반전) 기준이라 카드 밖으로 나가지 않음',
      (svg10.match(/<text x="12" y="34"/g) || []).length === 2 && !svg10.includes('x="106"'));
  }

  // ---- #9: 원카드 낼 수 있는 카드 규칙 ----
  {
    const mk = (top, so = null) => ({ discard: [top], suitOverride: so, pendingAttack: 0 });
    check('원카드: 바닥 ♥Q — ♥5(같은 무늬) ✓ · Q♠(같은 숫자) ✓ · 3♣ ✗',
      isPlayable(mk('QH'), '5H') && isPlayable(mk('QH'), 'QS') && !isPlayable(mk('QH'), '3C'));
    check('원카드: 바닥 ♥A 공격 카드 — ♥Q 낼 수 있음 (예전엔 지정 무늬 ♠ 때문에 막혔음)',
      requiredSuit(mk('AH')) === 'H' && isPlayable(mk('AH'), 'QH') && !isPlayable(mk('AH'), 'QC'));
    check('원카드: 바닥이 조커면 무늬 지정 없음 · 아무 카드나 가능',
      requiredSuit(mk('CJ')) === null && isPlayable(mk('CJ'), '3C') && isPlayable(mk('BJ'), '4D') && isPlayable(mk('CJ'), '9S'));
    check('원카드: 7을 내고 고른 무늬가 있을 때만 지정 무늬 적용',
      isPlayable(mk('7H', 'S'), '3S') && !isPlayable(mk('7H', 'S'), '3H') && !isPlayable(mk('7H', 'S'), '3D'));
    check('원카드: 공격 카드(2·A·조커)·7은 언제나 낼 수 있음',
      isPlayable(mk('QH'), '2C') && isPlayable(mk('QH'), 'AS') && isPlayable(mk('QH'), '7D') && isPlayable(mk('QH'), 'CJ'));
    // 7을 내면 suit 페이즈로 가고, 고른 뒤에만 suitOverride가 생긴다
    const oc = GAME_BY_ID.onecard;
    const players = makePlayers(2);
    const st = oc.create(players, {});
    // 바닥을 7로, 첫 사람 손에 7이 아닌 같은 무늬 카드를 넣어 7을 내게 한다
    st.discard = ['7D'];
    st.suitOverride = null;
    st.hands.p1 = ['2S', '5D', '9C', '4H', '6S', '8C', 'JH'];
    st.curIdx = 0; st.dir = 1; st.nextIdx = 1; st.pendingAttack = 0; st.phase = 'play';
    check('원카드: 7 내기 전엔 같은 무늬(♦)나 공격 카드만 playable (5♦·2♠·4♥·A 없음)',
      isPlayable(st, '5D') && isPlayable(st, '2S') && !isPlayable(st, '4H') && !isPlayable(st, 'JH'));
    const r7 = oc.action(st, 'p1', { type: 'play', card: '2S' });
    check('원카드: 공격 카드 2♠ 내기 성공', r7.ok === true && st.pendingAttack === 2);
  }

  // ---- fcr-v8: ♠K 낸 뒤 한 번 더 — 같은 무늬(스페이드) 연속 제출 (모든 무늬 · 2/3/4/6인) + 2인 Q/J 한 번 더 ----
  {
    const oc = GAME_BY_ID.onecard;
    const full54 = deck54();
    let kOk = true, kDetail = '';
    for (const n of [2, 3, 4, 6]) {
      for (const s of ['S', 'H', 'D', 'C']) {
        const st = oc.create(makePlayers(n), {});
        const ks = 'K' + s, same = '5' + s;
        st.discard = ['3' + s]; st.suitOverride = null; st.pendingAttack = 0; st.phase = 'play';
        st.curIdx = 0; st.dir = 1; st.nextIdx = 1 % n;
        const rest = full54.filter((c) => ![ks, same, '3' + s].includes(c));
        st.hands.p1 = [ks, same];
        for (let i = 1; i < n; i++) st.hands['p' + (i + 1)] = rest.splice(0, 7);
        st.deck = rest;
        const r1 = oc.action(st, 'p1', { type: 'play', card: ks });
        const v1 = oc.view(st, 'p1');
        const r2 = oc.action(st, 'p1', { type: 'play', card: same });
        const ok = r1.ok && v1.actorId === 'p1' && v1.playable.includes(same) && r2.ok
          && st.discard[st.discard.length - 2] === ks && st.discard[st.discard.length - 1] === same && st.suitOverride === null;
        if (!ok) { kOk = false; kDetail = `n=${n} s=${s} r1=${JSON.stringify(r1)} v1=${JSON.stringify({ actor: v1.actorId, playable: v1.playable })} r2=${JSON.stringify(r2)}`; }
      }
    }
    check('원카드 fcr-v8: K 낸 뒤 한 번 더 — 4무늬 × 2·3·4·6인 모두 같은 무늬 카드를 연속으로 낼 수 있다', kOk, kDetail);

    let p2Ok = true, p2Detail = '';
    for (const card of ['QS', 'QH', 'QD', 'QC', 'JS', 'JH', 'JD', 'JC', 'KS', 'KH', 'KD', 'KC']) {
      const s = card[1];
      const st = oc.create(makePlayers(2), {});
      st.discard = ['3' + s]; st.suitOverride = null; st.pendingAttack = 0; st.phase = 'play';
      st.curIdx = 0; st.dir = 1; st.nextIdx = 1;
      const rest = full54.filter((c) => ![card, '5' + s, '3' + s].includes(c));
      st.hands.p1 = [card, '5' + s]; st.hands.p2 = rest.splice(0, 7); st.deck = rest;
      const r1 = oc.action(st, 'p1', { type: 'play', card });
      const v = oc.view(st, 'p1');
      const r2 = oc.action(st, 'p1', { type: 'play', card: '5' + s });
      const ok = r1.ok && v.actorId === 'p1' && v.playable.includes('5' + s) && r2.ok && st.discard[st.discard.length - 1] === '5' + s;
      if (!ok) { p2Ok = false; p2Detail = `${card} r1=${JSON.stringify(r1)} actor=${v.actorId} playable=${JSON.stringify(v.playable)} r2=${JSON.stringify(r2)}`; }
    }
    check('원카드 fcr-v8: 2인 — Q·J·K 어느 무늬든 낸 직후 같은 사람이 같은 무늬를 연속 제출 성공', p2Ok, p2Detail);

    // 7로 지정 무늬가 남아 있어도 K를 내면 지정 무늬가 풀리고 K 무늬를 따라간다
    const stt = oc.create(makePlayers(3), {});
    stt.discard = ['7D']; stt.suitOverride = 'S'; stt.pendingAttack = 0; stt.phase = 'play';
    stt.curIdx = 0; stt.dir = 1; stt.nextIdx = 1;
    const rest2 = full54.filter((c) => !['KS', '5S', '7D'].includes(c));
    stt.hands.p1 = ['KS', '5S']; stt.hands.p2 = rest2.splice(0, 7); stt.hands.p3 = rest2.splice(0, 7); stt.deck = rest2;
    const rr1 = oc.action(stt, 'p1', { type: 'play', card: 'KS' });
    const vv = oc.view(stt, 'p1');
    const rr2 = oc.action(stt, 'p1', { type: 'play', card: '5S' });
    check('원카드 fcr-v8: 7 지정 무늬(S) 뒤 ♠K → 지정 무늬 해제(suitOverride null) · ♠5 연속 제출 성공',
      rr1.ok && stt.suitOverride === null && vv.playable.includes('5S') && rr2.ok && stt.discard[stt.discard.length - 1] === '5S',
      JSON.stringify({ rr1, so: stt.suitOverride, playable: vv.playable, rr2 }));
  }

  // ---- #12: 섯다 20장 전체 조합 190가지 전수 검사 + 특수패 ----
  {
    const deck20 = seotdaDeck20();
    check('섯다 덱 20장: 1월=1-0(광)+1-2(피) · 3월=3-0(광)+3-2(피) · 8월=8-0(광)+8-1(열)',
      deck20.length === 20 && new Set(deck20).size === 20 &&
      deck20.includes('1-0') && deck20.includes('1-2') && getHwatu('1-0').kind === 'gwang' && getHwatu('1-2').kind === 'pi' &&
      deck20.includes('3-0') && deck20.includes('3-2') && getHwatu('3-0').kind === 'gwang' && getHwatu('3-2').kind === 'pi' &&
      deck20.includes('8-0') && deck20.includes('8-1') && getHwatu('8-0').kind === 'gwang' && getHwatu('8-1').kind === 'yeol',
      JSON.stringify(deck20));
    check('섯다 덱 20장: 각 월 정확히 2장(1~10월)', (() => { const c = {}; deck20.forEach((id) => { const m = getHwatu(id).m; c[m] = (c[m] || 0) + 1; }); return Object.keys(c).length === 10 && Object.values(c).every((v) => v === 2); })());
    // 독립적인 참조 판정기로 190조합 모두 대조
    const ref = (a, b) => {
      const ca = getHwatu(a), cb = getHwatu(b); const lo = Math.min(ca.m, cb.m), hi = Math.max(ca.m, cb.m);
      const g = (x, y) => ca.kind === 'gwang' && cb.kind === 'gwang' && lo === x && hi === y;
      if (ca.m === cb.m) return { kind: 'ttang', base: 700 + ca.m };
      if (g(3, 8)) return { kind: 'gwang38', base: 1000 };
      if (g(1, 8)) return { kind: 'gwang18', base: 900 };
      if (g(1, 3)) return { kind: 'gwang13', base: 900 };
      const yeol = (m) => (ca.m === m && ca.kind === 'yeol') || (cb.m === m && cb.kind === 'yeol');
      if ((ca.m === 4 || cb.m === 4) && (ca.m === 7 || cb.m === 7) && yeol(4) && yeol(7)) return { kind: 'amhaeng', base: 501 };
      if ((ca.m === 3 || cb.m === 3) && (ca.m === 7 || cb.m === 7) && yeol(7)) return { kind: 'ttangjabi', base: 500 };
      if ((ca.m === 4 || cb.m === 4) && (ca.m === 9 || cb.m === 9)) return { kind: yeol(4) && yeol(9) ? 'munggusa' : 'gusa', base: 503 };
      const mid = { '1-2': 610, '1-4': 600, '1-9': 590, '1-10': 580, '4-10': 570, '4-6': 560 };
      const mk2 = `${lo}-${hi}`;
      if (mid[mk2] != null) return { kind: 'mid', base: mid[mk2] };
      const k = (ca.m + cb.m) % 10;
      return { kind: 'kkeut', base: 500 + k, k };
    };
    let mismatch = [], gwangBad = [];
    for (let i = 0; i < deck20.length; i++) for (let j = i + 1; j < deck20.length; j++) {
      const e = evalSeotda([deck20[i], deck20[j]]);
      const r = ref(deck20[i], deck20[j]);
      if (e.base !== r.base) mismatch.push([deck20[i], deck20[j], e.name, e.base, r.base]);
      const ca = getHwatu(deck20[i]), cb = getHwatu(deck20[j]);
      if (ca.kind === 'gwang' && cb.kind === 'gwang') {
        const lo = Math.min(ca.m, cb.m), hi = Math.max(ca.m, cb.m);
        const want = lo === 3 && hi === 8 ? '38광땡' : lo === 1 && hi === 8 ? '18광땡' : '13광땡';
        if (e.name !== want) gwangBad.push([deck20[i], deck20[j], e.name]);
      }
    }
    check('섯다 190조합 전수: 점수(base)가 참조 판정기와 모두 일치', mismatch.length === 0, JSON.stringify(mismatch.slice(0, 3)));
    check('섯다 광땡 3조합: 3-0+8-0=38광땡 · 1-0+8-0=18광땡 · 1-0+3-0=13광땡 (#12)',
      gwangBad.length === 0 && evalSeotda(['3-0', '8-0']).name === '38광땡' && evalSeotda(['8-0', '3-0']).name === '38광땡' && evalSeotda(['1-0', '8-0']).name === '18광땡' && evalSeotda(['1-0', '3-0']).name === '13광땡', JSON.stringify(gwangBad));
    // 특수패·땡·끗 대표값
    eq('섯다 3-0+8-0 → 38광땡 (3끗 아님)', evalSeotda(['3-0', '8-0']).name, '38광땡');
    eq('섯다 3-2+8-1(3월 피+8월 열끗) → 1끗', evalSeotda(['3-2', '8-1']).name, '1끗');
    eq('섯다 5-0+8-1 → 3끗', evalSeotda(['5-0', '8-1']).name, '3끗');
    eq('섯다 3-0+10-2 → 3끗 (3+10=13)', evalSeotda(['3-0', '10-2']).name, '3끗');
    eq('섯다 6-0+7-2 → 3끗', evalSeotda(['6-0', '7-2']).name, '3끗');
  }

  // ---- #15: 프로필 수정은 계정을 새로 만들지 않는다 · 아이디+PIN 로그인 ----
  {
    wallet.resetAll();
    const a = wallet.createAccount({ handle: '수아파파', name: '수아파파', emoji: '👨', pin: '1234' });
    const id0 = a.account.id;
    wallet.setActive(id0);
    wallet.applyDelta(id0, 5000, '테스트 보너스', 'bonus');
    const before = JSON.parse(JSON.stringify(wallet.getAccount(id0)));
    const r1 = wallet.updateAccount(id0, { name: '수아파파2', handle: '수아파파', emoji: '🦊', pin: '1234' });
    const after1 = wallet.getAccount(id0);
    check('프로필 수정: 이모지·이름 변경 → 같은 id · 이모지/이름만 바뀜 (#15)', r1.ok && after1.id === id0 && after1.emoji === '🦊' && after1.name === '수아파파2');
    check('프로필 수정: 코인·내역·은행장·PIN 그대로 유지',
      after1.balance === before.balance && after1.tx.length === before.tx.length && wallet.isBanker(id0) && after1.pin === '1234' && wallet.getActiveId() === id0);
    const r2 = wallet.updateAccount(id0, { handle: '수아파파new' });
    const after2 = wallet.getAccount(id0);
    check('프로필 수정: 핸들(아이디)을 바꿔도 계정 id·코인·내역·은행장 그대로 (자리 연결 안 끊김)',
      r2.ok && after2.id === id0 && after2.handle === '수아파파new' && after2.balance === before.balance && after2.tx.length === before.tx.length && wallet.isBanker(id0));
    check('프로필 수정: 계정 수가 늘지 않음 (새 계정 생성 없음)', wallet.accounts().length === 1);
    // 아이디 + PIN 4자리 로그인 → 같은 계정 그대로
    const lg = wallet.loginAccount('수아파파new', '1234');
    check('PIN 로그인: 기존 아이디 + PIN → 같은 계정 복귀 (코인·내역 그대로)',
      lg.ok && lg.account.id === id0 && lg.account.balance === before.balance && lg.account.tx.length === before.tx.length && lg.account.emoji === '🦊');
    check('PIN 로그인: @를 붙여도 되고 대소문자 무시', wallet.loginAccount('@수아파파new', '1234').ok === true);
    check('PIN 로그인: 틀린 PIN · 빈 PIN 거부 (오류 문구 안내)',
      wallet.loginAccount('수아파파new', '0000').ok === false && /PIN/.test(wallet.loginAccount('수아파파new', '0000').error) && wallet.loginAccount('수아파파new', '').ok === false);
    check('PIN 로그인: 없는 아이디 거부 · 계정 수 그대로 1개', wallet.loginAccount('없는아이디', '1234').ok === false && wallet.accounts().length === 1);
    const lg2 = wallet.loginAccount('수아파파new', '1234');
    wallet.setActive(lg2.account.id);
    check('PIN 로그인 후 활성 계정 = 같은 계정', wallet.getActiveId() === id0 && wallet.getActive().balance === before.balance);
    // 은행장이 자기 계정 잔액도 수정 (#17)
    wallet.bankAdjust(id0, 77777, '은행장 조정');
    check('은행장: 자기 계정 잔액 수정 가능 (77,777코인) · 내역에 bank_adjust 기록',
      wallet.balanceOf(id0) === 77777 && wallet.txList(id0)[0].type === 'bank_adjust' && wallet.txList(id0)[0].delta === 77777 - before.balance);
    wallet.resetAll();
  }
}


// ---------- 22. fcr-v9: 신규 게임 5종(지뢰찾기 배틀·사목·라이어 게임·초성 퀴즈·그림 퀴즈) + ⇄ 카드 정리 + 카테고리 ----------
{
  // ---- 22-1. 카탈로그 18게임 · 카테고리 ----
  eq('fcr-v10: 로비 게임 카탈로그 총 24게임', GAMES.length, 24);
  const newIds = ['minesweeper', 'connect4', 'liar', 'chosung', 'drawquiz', 'yutnori'];
  check('fcr-v9/v10: 신규 6종(지뢰찾기·사목·라이어·초성·그림 퀴즈·윷놀이) 등록 + NEW 배지',
    newIds.every((id) => GAME_BY_ID[id] && GAME_BY_ID[id].badge === 'NEW'), newIds.map((id) => [id, !!(GAME_BY_ID[id])]));
  const catCounts = {};
  for (const g of GAMES) catCounts[g.cat] = (catCounts[g.cat] || 0) + 1;
  check('fcr-v10: 전 게임 카테고리 지정 (화투 2 · 트럼프 8 · 보드·퍼즐 9 · 파티·퀴즈 5)',
    catCounts['화투'] === 2 && catCounts['트럼프'] === 8 && catCounts['보드·퍼즐'] === 9 && catCounts['파티·퀴즈'] === 5, catCounts);
  check('fcr-v9: 신규 5종 인원/특성 (지뢰 1~4 · 사목 2 · 라이어 3~20 · 초성 1~20 · 그림 2~20)',
    GAME_BY_ID.minesweeper.minPlayers === 1 && GAME_BY_ID.minesweeper.maxPlayers === 4 &&
    GAME_BY_ID.connect4.minPlayers === 2 && GAME_BY_ID.connect4.maxPlayers === 2 &&
    GAME_BY_ID.liar.minPlayers === 3 && GAME_BY_ID.liar.maxPlayers === 20 &&
    GAME_BY_ID.chosung.minPlayers === 1 && GAME_BY_ID.chosung.maxPlayers === 20 &&
    GAME_BY_ID.drawquiz.minPlayers === 2 && GAME_BY_ID.drawquiz.maxPlayers === 20);

  // ---- 22-2. ⇄ 카드 정리 (표시용 정렬 · 엔진 불변) ----
  const hwSrc = ['3-0', '1-2', '12-0', '1-0'];
  const hwCopy = hwSrc.slice();
  eq('카드 정리: 고스톱 기본(딜링 순)은 순서 그대로', sortHwatuCards(hwSrc, 'deal').join(','), hwSrc.join(','));
  eq('카드 정리: 고스톱 월순(1~12)', sortHwatuCards(hwSrc, 'month').join(','), '1-0,1-2,3-0,12-0');
  eq('카드 정리: 고스톱 광·열·띠·피 순', sortHwatuCards(hwSrc, 'kind').join(','), '1-0,3-0,12-0,1-2');
  check('카드 정리: 원본 배열 불변(복사 정렬)', hwSrc.join(',') === hwCopy.join(','));
  const stdSrc = ['2H', 'AS', 'KC', '10S', 'BJ', '7D'];
  eq('카드 정리: 표준 카드 무늬순(♠♥♦♣ · 무늬 안 A~K · 조커 뒤)', sortStandardCards(stdSrc, 'suit').join(','), 'AS,10S,2H,7D,KC,BJ');
  eq('카드 정리: 표준 카드 숫자순(A~K · 숫자 안 ♠♥♦♣)', sortStandardCards(stdSrc, 'num').join(','), 'AS,2H,7D,10S,KC,BJ');
  check('카드 정리: 대상 5게임 모드 수 (고스톱 3 · 원카드·도둑잡기·훌라·세븐포커 각 2)',
    SORT_MODES.gostop.length === 3 && ['onecard', 'oldmaid', 'hula', 'sevenpoker'].every((g) => SORT_MODES[g] && SORT_MODES[g].length === 2));
  setSortMode('gostop', 'deal'); setSortMode('onecard', 'suit');
  eq('카드 정리: 고스톱 토글 deal→month', cycleSortMode('gostop'), 'month');
  eq('카드 정리: 고스톱 토글 month→kind', cycleSortMode('gostop'), 'kind');
  eq('카드 정리: 고스톱 토글 kind→deal', cycleSortMode('gostop'), 'deal');
  eq('카드 정리: 원카드 토글 suit→num', cycleSortMode('onecard'), 'num');
  eq('카드 정리: 원카드 토글 num→suit', cycleSortMode('onecard'), 'suit');
  {
    const oc = GAME_BY_ID.onecard;
    const pl = makePlayers(2);
    const st = oc.create(pl, {});
    st.phase = 'play'; st.discard = ['5S']; st.suitOverride = null; st.pendingAttack = 0; st.dir = 1; st.curIdx = 0; st.nextIdx = 1;
    st.hands.p1 = ['2H', 'AS', '9S']; st.oneCardSafe = { p1: false, p2: false };
    const v1 = oc.view(st, 'p1');
    const disp = sortHandForDisplay('onecard', v1.myHand, 'suit');
    const v2 = oc.view(st, 'p1');
    check('카드 정리: 정렬해도 엔진 손패 순서·playable 판정은 그대로 (표시용 복사만)',
      disp.join(',') === 'AS,9S,2H' && st.hands.p1.join(',') === '2H,AS,9S' && v1.playable.join(',') === v2.playable.join(',') && v2.playable.includes('9S'));
    setSortMode('onecard', 'suit');
  }

  // ---- 22-3. 💣 지뢰찾기 배틀 ----
  {
    const ms = GAME_BY_ID.minesweeper;
    check('지뢰찾기: 판 크기 3단 (쉬움 6×6/5 · 보통 7×7/8 · 어려움 9×9/14)',
      MS_SIZES.easy.rows === 6 && MS_SIZES.easy.mines === 5 && MS_SIZES.normal.rows === 7 && MS_SIZES.normal.cols === 7 && MS_SIZES.normal.mines === 8 && MS_SIZES.hard.rows === 9 && MS_SIZES.hard.mines === 14);
    eq('지뢰찾기: 이웃 칸 수 (모서리 3 · 변 5 · 가운데 8)', [msNeighbors(0, 7, 7).length, msNeighbors(3, 7, 7).length, msNeighbors(24, 7, 7).length].join(','), '3,5,8');
    let safeBad = 0, countBad = 0;
    for (let t = 0; t < 40; t++) {
      const rows = 7, cols = 7, safe = (t * 5) % 49;
      const m = msPlaceMines(rows, cols, 8, safe);
      if (m[safe]) safeBad++;
      if (m.filter(Boolean).length !== 8) countBad++;
    }
    check('지뢰찾기: 첫 클릭 칸은 절대 안전 (40회 모두 첫 클릭 칸 지뢰 0 · 지뢰 수 8 유지)', safeBad === 0 && countBad === 0, { safeBad, countBad });
    {
      const rows = 5, cols = 5, m = Array(25).fill(false);
      m[0] = true; m[24] = true; m[12] = true; // (0,0) (4,4) (2,2)
      const adj = msCountAdj(m, rows, cols);
      check('지뢰찾기: 주변 지뢰 수(adj) 계산 — (0,1)=1 · (2,3)=1 · (1,1)=2 · 지뢰 칸=0',
        adj[1] === 1 && adj[13] === 1 && adj[6] === 2 && adj[12] === 0 && adj[0] === 0);
    }
    {
      const st = { rows: 5, cols: 5, revealed: Array(25).fill(false), mines: Array(25).fill(false), adj: Array(25).fill(0) };
      st.mines[0] = true; st.mines[4] = true;
      st.adj = msCountAdj(st.mines, 5, 5);
      const opened = msOpenCascade(st, 24);
      check('지뢰찾기: 빈칸 클릭 시 연쇄 오픈 (지뢰 2개 제외 23칸 모두 열림 · 지뢰는 안 열림)',
        opened.length === 23 && st.revealed.filter(Boolean).length === 23 && !st.revealed[0] && !st.revealed[4], { n: opened.length });
    }
    {
      const pl = makePlayers(2);
      const st = ms.create(pl, { size: 'easy' });
      eq('지뢰찾기: 기본 판 6×6 · 지뢰 5 · 선 p1', [st.rows, st.cols, st.mineCount, ms.actorId(st)].join(','), '6,6,5,p1');
      // 첫 클릭 안전·점수 흐름을 결정적으로 보기 위해 지뢰를 (1 · 12 · 23 · 30 · 35)에 미리 놓아 둔다 (칸 0은 숫자 1 → +1점)
      st.mines = Array(36).fill(false); [1, 12, 23, 30, 35].forEach((i) => { st.mines[i] = true; });
      st.adj = msCountAdj(st.mines, 6, 6); st.minesPlaced = true;
      let r = ms.action(st, 'p1', { type: 'flagmode' });
      check('지뢰찾기: 깃발 모드 토글(내 화면) + 깃발 꽂기(차례 유지) · 남은 지뢰 수 표시',
        r.ok && st.flagMode.p1 === true && ms.actorId(st) === 'p1' && ms.action(st, 'p1', { type: 'flag', i: 35 }).ok && st.flags[35] === true && ms.actorId(st) === 'p1' && ms.view(st, 'p1').flagsLeft === 4);
      const bad = ms.action(st, 'p2', { type: 'reveal', i: 2 });
      check('지뢰찾기: 내 차례가 아니면 열기 거부', bad.ok === false && /차례/.test(bad.error || ''));
      r = ms.action(st, 'p1', { type: 'reveal', i: 0 });
      const v = ms.view(st, 'p1');
      check('지뢰찾기: 안전 칸 열기 +1점 · 차례 p2 · 열린 칸 숫자 표시',
        r.ok && !st.mines[0] && v.cells[0].r === true && v.cells[0].adj === 1 && st.scores.p1 === 1 && ms.actorId(st) === 'p2', { score: st.scores.p1 });
      const hiddenLeak = v.cells.some((c) => !c.r && (c.mine || c.boom));
      check('지뢰찾기: view에 안 열린 칸의 지뢰 정보 없음 (mine/boom 숨김 · mines 필드 없음)',
        !hiddenLeak && !('mines' in v) && !JSON.stringify(v).includes('"mines"'));
      // 빈칸 연쇄 오픈 보너스 (+3점): p2가 빈칸이 있는 다른 판에서 확인
      const st2 = ms.create(pl, { size: 'normal' });
      st2.mines = Array(49).fill(false); [10, 20, 30, 40, 5, 15, 25, 35].forEach((i) => { st2.mines[i] = true; });
      st2.adj = msCountAdj(st2.mines, 7, 7); st2.minesPlaced = true;
      const blankIdx = st2.adj.findIndex((a, i) => a === 0 && !st2.mines[i]);
      if (blankIdx >= 0) {
        const rr = ms.action(st2, 'p1', { type: 'reveal', i: blankIdx });
        check('지뢰찾기: 빈칸 클릭 → 연쇄 오픈 +2점 보너스 (총 +3점)',
          rr.ok && st2.scores.p1 === 3 && st2.revealed[blankIdx] === true, { sc: st2.scores.p1, blankIdx });
      }
      // 지뢰 밟기 → -2점 · 탈락 → 남은 사람 1명이라 종료
      const mineIdx = 1;
      const beforeScore = st.scores.p2 || 0;
      r = ms.action(st, 'p2', { type: 'reveal', i: mineIdx });
      check('지뢰찾기: 지뢰를 밟으면 -2점(0 미만 없음) · 탈락 💥 · 남은 사람 1명이면 게임 종료',
        r.ok && st.alive.p2 === false && st.scores.p2 === Math.max(0, beforeScore - 2) && st.revealed[mineIdx] === true && st.phase === 'done' && !!st.result && st.result.winners.length >= 1,
        { ph: st.phase, sc: st.scores, alive: st.alive });
      check('지뢰찾기: 우승 보너스 +3,000코인(result.deltas) · 로그에 펑!',
        st.result.deltas.p1 === 3000 && st.result.deltas.p2 === 0 && st.log.some((l) => /펑!|지뢰를 밟/.test(l.t)));
    }
    {
      const solo = ms.create([makePlayers(1)[0]], { size: 'normal' });
      eq('지뢰찾기: 혼자 솔로 가능 (1인 create)', [solo.ids.length, ms.actorId(solo)].join(','), '1,p1');
      let sim = ms.create(makePlayers(3), { size: 'normal' });
      let steps = 0, botErr = null;
      while (sim.phase !== 'done' && steps < 400) {
        const actor = ms.actorId(sim);
        const a = ms.bot(sim);
        const rr = a ? ms.action(sim, actor, a) : { ok: false, error: 'no bot action' };
        if (!rr || rr.ok === false) { botErr = { step: steps, a, rr }; break; }
        steps++;
      }
      check('지뢰찾기: 봇 3명 자동 대전이 끝까지 진행 (오류 0 · 한 판 종료 · 결과/델타 존재)',
        !botErr && sim.phase === 'done' && !!sim.result && sim.ids.every((id) => id in sim.result.deltas), { steps, botErr, ph: sim.phase });
    }
  }

  // ---- 22-4. 🔴 사목 (Connect 4) ----
  {
    const c4 = GAME_BY_ID.connect4;
    const empty = Array(42).fill(null);
    eq('사목: 7열×6행 · 빈 판에 col 0 → 맨 아래 행(5)', [C4_ROWS, C4_COLS, c4DropRow(empty, 0)].join(','), '6,7,5');
    const b2 = empty.slice(); b2[5 * 7 + 0] = 'p1';
    eq('사목: 돌이 하나 쌓이면 같은 열은 다음 칸(행 4)으로', c4DropRow(b2, 0), 4);
    const bFull = empty.slice(); for (let r = 0; r < 6; r++) bFull[r * 7 + 2] = 'p1';
    eq('사목: 가득 찬 열은 -1', c4DropRow(bFull, 2), -1);
    const mk = (cells, pid = 'p1') => { const b = Array(42).fill(null); for (const [r, c] of cells) b[r * 7 + c] = pid; return b; };
    check('사목: 가로 4개 승리', (c4WinLine(mk([[5, 0], [5, 1], [5, 2], [5, 3]]), 5, 3, 'p1') || []).length === 4);
    check('사목: 세로 4개 승리', (c4WinLine(mk([[3, 4], [4, 4], [5, 4], [2, 4]]), 5, 4, 'p1') || []).length === 4);
    check('사목: 대각선 ↘ 4개 승리', (c4WinLine(mk([[2, 1], [3, 2], [4, 3], [5, 4]]), 5, 4, 'p1') || []).length === 4);
    check('사목: 대각선 ↙ 4개 승리', (c4WinLine(mk([[2, 5], [3, 4], [4, 3], [5, 2]]), 3, 4, 'p1') || []).length === 4);
    check('사목: 3개만 있으면 승리 아님', c4WinLine(mk([[5, 0], [5, 1], [5, 2]]), 5, 2, 'p1') === null);
    const mixed = mk([[5, 0], [5, 1], [5, 2]]); mixed[5 * 7 + 3] = 'p2';
    check('사목: 상대 돌이 끼면 승리 아님', c4WinLine(mixed, 5, 2, 'p1') === null);
    {
      const st = c4.create(makePlayers(2), {});
      eq('사목: 선 p1 시작', c4.actorId(st), 'p1');
      const seq = [0, 0, 1, 1, 2, 2, 3];
      let okAll = true, err = null;
      for (let i = 0; i < seq.length; i++) {
        const who = i % 2 === 0 ? 'p1' : 'p2';
        const rr = c4.action(st, who, { type: 'drop', col: seq[i] });
        if (!rr.ok) { okAll = false; err = { i, rr }; break; }
      }
      check('사목: 번갈아 7수 → p1 가로 4개 연결 승리 · 승리 4칸 winLine · 우승 보너스 +3,000',
        okAll && st.phase === 'done' && st.winner === 'p1' && (st.winLine || []).length === 4 && st.result.winners[0] === 'p1' && st.result.deltas.p1 === 3000 && st.result.deltas.p2 === 0,
        { err, ph: st.phase, wl: st.winLine });
    }
    {
      const st = c4.create(makePlayers(2), { startSeat: 1 });
      check('사목: 리매치 승자 선(startSeat=1) → p2부터 시작 · 차례 아닌 사람 거부',
        c4.actorId(st) === 'p2' && c4.action(st, 'p1', { type: 'drop', col: 3 }).ok === false);
      const full = c4.create(makePlayers(2), {});
      const b = full.board.slice(); const pat = ['baabbab', 'aabbaaa', 'abbabaa', 'aababbb', 'baabbba', 'bbabaab'];
      for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) b[r * 7 + c] = (r === 0 && c === 0) ? null : (pat[r][c] === 'a' ? 'p1' : 'p2');
      full.board = b; full.moves = 41; full.cur = 1;
      const rr = c4.action(full, 'p2', { type: 'drop', col: 0 });
      check('사목: 42칸 가득 차고 4개 없음 → 무승부 처리 (deltas 0 · winners 비움)',
        rr.ok && full.phase === 'done' && full.result.winners.length === 0 && full.result.deltas.p1 === 0 && full.result.deltas.p2 === 0 && /무승부/.test(full.result.title),
        { rr, ph: full.phase, res: full.result });
    }
    {
      const st = c4.create(makePlayers(2), {});
      st.board = Array(42).fill(null); st.board[5 * 7 + 0] = 'p1'; st.board[5 * 7 + 1] = 'p1'; st.board[5 * 7 + 2] = 'p1';
      st.board[4 * 7 + 0] = 'p2'; st.board[4 * 7 + 3] = 'p2'; st.cur = 0;
      const winMove = c4.bot(st);
      check('사목 봇: 바로 이기는 열(3) 선택', winMove && winMove.type === 'drop' && winMove.col === 3, winMove);
      const st2 = c4.create(makePlayers(2), {});
      st2.board = Array(42).fill(null); st2.board[5 * 7 + 0] = 'p2'; st2.board[5 * 7 + 1] = 'p2'; st2.board[5 * 7 + 2] = 'p2';
      st2.board[4 * 7 + 0] = 'p1'; st2.cur = 0;
      const blockMove = c4.bot(st2);
      check('사목 봇: 상대 3 연결을 막는 수(열 3) 선택', blockMove && blockMove.col === 3, blockMove);
      let sim = c4.create(makePlayers(2), {});
      let steps = 0, botErr = null;
      while (sim.phase !== 'done' && steps < 60) {
        const a = c4.bot(sim);
        const rr = a ? c4.action(sim, c4.actorId(sim), a) : { ok: false, error: 'no bot action' };
        if (!rr || rr.ok === false) { botErr = { steps, a, rr }; break; }
        steps++;
      }
      check('사목 봇 대전: 정상 종료 (오류 0 · 승리/무승부 결과)', !botErr && sim.phase === 'done' && !!sim.result, { steps, botErr });
    }
  }

  // ---- 22-5. 🕵️ 라이어 게임 ----
  {
    const liar = GAME_BY_ID.liar;
    check('라이어: 주제 6종(음식·동물·직업·장소·사물·스포츠) 각 20단어 이상 = 총 120단어 이상',
      LIAR_TOPICS.length === 6 && ['음식', '동물', '직업', '장소', '사물', '스포츠'].every((t) => t in LIAR_WORDS && LIAR_WORDS[t].length >= 20) && liarWordCount() >= 120,
      { n: liarWordCount(), lens: LIAR_TOPICS.map((t) => LIAR_WORDS[t].length) });
    check('라이어: 봇 힌트 풀 — 주제마다 10개 이상', LIAR_TOPICS.every((t) => (LIAR_HINTS[t] || []).length >= 10));
    eq('라이어: 정답 비교 정규화 (공백·부호 무시)', normLiarText(' 사과!! '), '사과');
    const tally1 = liarTally({ p1: 'p3', p2: 'p3', p3: 'p1' }, ['p1', 'p2', 'p3'], 'p3');
    const tally2 = liarTally({ p1: 'p2', p2: 'p1', p3: 'p1' }, ['p1', 'p2', 'p3'], 'p3');
    const tally3 = liarTally({ p1: 'p2', p2: 'p3', p3: 'p2' }, ['p1', 'p2', 'p3'], 'p3');
    const tally4 = liarTally({ p1: 'p3', p2: 'p3', p3: 'p1', p4: 'p1' }, ['p1', 'p2', 'p3', 'p4'], 'p3');
    check('라이어: 투표 집계 — 라이어 최다 득표=지목 · 다른 사람 지목=도망 · 동점이면 도망(라이어 승)',
      tally1.caught === true && tally1.counts.p3 === 2 && tally2.caught === false && tally2.top.join(',') === 'p1' && tally3.caught === false && tally4.caught === false && tally4.top.length === 2,
      { tally1, tally2, tally4 });

    // 한 판 전체 흐름 (3인): 역할 확인 → 힌트 → 투표 → 라이어 지목 → 역전 실패 → 시민 승리 + 정보 비노출 검증
    {
      const pl = makePlayers(3);
      const st = liar.create(pl, { topic: '음식' });
      const liarId = st.liarId;
      const citizens = st.ids.filter((id) => id !== liarId);
      const word = st.word;
      check('라이어: 3인 create — 라이어 1명 · 주제 고정(음식) · 제시어는 사전 단어 · phase role',
        st.phase === 'role' && st.topicName === '음식' && LIAR_WORDS['음식'].includes(word) && st.order.length === 3);
      const vL = liar.view(st, liarId), vC = liar.view(st, citizens[0]);
      check('라이어: 역할 확인 — 라이어 화면엔 제시어 없음(myWord null · myIsLiar true · liarId 없음)',
        vL.myIsLiar === true && vL.myWord === null && vL.liarId === null && !JSON.stringify(vL).includes(word));
      check('라이어: 역할 확인 — 시민 화면엔 제시어가 보이고 라이어가 누구인지 없음(liarId null)',
        vC.myIsLiar === false && vC.myWord === word && vC.liarId === null);
      const first = liar.actorId(st);
      const notFirst = st.ids.find((id) => id !== first);
      check('라이어: 역할 확인은 자기 차례에만 (차례 아닌 사람 confirm 거부)',
        liar.action(st, notFirst, { type: 'confirm' }).ok === false && liar.action(st, first, { type: 'confirm' }).ok === true);
      let guard = 0;
      while (st.phase === 'role' && guard++ < 10) liar.action(st, liar.actorId(st), { type: 'confirm' });
      eq('라이어: 역할 확인 완료 → 힌트 단계', st.phase, 'hint');
      const hintTexts = ['배고플 때 생각나요', '냠냠 먹는 거예요', '맛있는 거!'];
      guard = 0;
      while (st.phase === 'hint' && guard++ < 10) liar.action(st, liar.actorId(st), { type: 'hint', text: hintTexts[(guard - 1) % hintTexts.length] });
      const vH = liar.view(st, liarId);
      check('라이어: 힌트 한 줄씩 입력 → 투표 단계 · 3바퀴 힌트 9개 모두에게 공개 · 라이어 화면에 제시어 여전히 없음',
        st.phase === 'vote' && st.hints.length === 9 && vH.hints.length === 9 && vH.myWord === null && !JSON.stringify(vH).includes(word),
        { ph: st.phase, hints: st.hints });
      guard = 0;
      while (st.phase === 'vote' && guard++ < 10) {
        const a = liar.actorId(st);
        const target = a === liarId ? citizens[0] : liarId;
        const rr = liar.action(st, a, { type: 'vote', target });
        if (!rr.ok) break;
      }
      check('라이어: 라이어 최다 득표 → 지목 성공 → 라이어 역전 기회(liarGuess) 단계 · 모두에게 liarId 공개',
        st.phase === 'liarGuess' && liar.actorId(st) === liarId && liar.view(st, citizens[0]).liarId === liarId && liar.view(st, citizens[0]).voteCounts[liarId] === 2);
      const vGuessL = liar.view(st, liarId);
      check('라이어: 지목된 라이어 화면에도 제시어는 여전히 숨김(myWord null · view JSON에 단어 없음 · revealWord null)',
        vGuessL.myWord === null && !JSON.stringify(vGuessL).includes(word) && vGuessL.revealWord === null);
      const rr = liar.action(st, liarId, { type: 'guess', text: '없는단어' });
      check('라이어: 라이어 추측 실패 → 시민 승리 · 시민 각 +1,500코인 · 결과에 제시어·라이어 공개',
        rr.ok && st.phase === 'done' && st.result.customTitle === true && /시민 승리/.test(st.result.title) &&
        citizens.every((id) => st.result.winners.includes(id) && st.result.deltas[id] === 1500) && st.result.deltas[liarId] === 0 &&
        st.result.lines.some((l) => l.includes(word)) && liar.view(st, citizens[0]).revealWord === word,
        st.result);
    }
    {
      const pl = makePlayers(3);
      const st = liar.create(pl, { topic: '동물' });
      while (st.phase === 'role') liar.action(st, liar.actorId(st), { type: 'confirm' });
      while (st.phase === 'hint') liar.action(st, liar.actorId(st), { type: 'hint', text: '귀엽기도 해요' });
      while (st.phase === 'vote') {
        const a = liar.actorId(st);
        liar.action(st, a, { type: 'vote', target: a === st.liarId ? st.ids.find((id) => id !== st.liarId) : st.liarId });
      }
      const rr = liar.action(st, st.liarId, { type: 'guess', text: ` ${st.word}!! ` });
      check('라이어: 지목돼도 제시어를 맞히면 역전 승리 (공백·부호 무시) · 라이어 +4,000코인 · 시민 0',
        rr.ok && st.phase === 'done' && /라이어 승리/.test(st.result.title) && st.result.winners.length === 1 && st.result.winners[0] === st.liarId &&
        st.result.deltas[st.liarId] === 4000 && st.result.deltas[st.ids.find((id) => id !== st.liarId)] === 0, st.result);
    }
    {
      const pl = makePlayers(4);
      const st = liar.create(pl, { topic: '장소' });
      while (st.phase === 'role') liar.action(st, liar.actorId(st), { type: 'confirm' });
      while (st.phase === 'hint') liar.action(st, liar.actorId(st), { type: 'hint', text: '가고 싶은 곳이에요' });
      const others = st.ids.filter((id) => id !== st.liarId);
      let k = 0;
      while (st.phase === 'vote') {
        const a = liar.actorId(st);
        const target = a === st.liarId ? others[0] : (k++ % 2 === 0 ? others[0] : others[1]);
        liar.action(st, a, { type: 'vote', target });
      }
      check('라이어: 투표에서 지목되지 않으면(도망) 라이어 승리 +4,000코인',
        st.phase === 'done' && st.result.winners[0] === st.liarId && st.result.deltas[st.liarId] === 4000 && /라이어 승리/.test(st.result.title), st.result);
    }
    {
      const sim = liar.create(makePlayers(4), { topic: '스포츠' });
      let steps = 0, err = null;
      const word = sim.word, liarId = sim.liarId, ids = sim.ids;
      while (sim.phase !== 'done' && steps < 200) {
        const vL = liar.view(sim, liarId);
        if (vL.myWord !== null || JSON.stringify(vL).includes(word)) { err = { leak: true, ph: sim.phase }; break; }
        if (['role', 'hint', 'vote'].includes(sim.phase) && liar.view(sim, ids.find((id) => id !== liarId)).liarId !== null) { err = { citizenLeak: true, ph: sim.phase }; break; }
        const a = liar.actorId(sim);
        const act = liar.bot(sim);
        const rr = act ? liar.action(sim, a, act) : { ok: false, error: 'no bot action' };
        if (!rr || rr.ok === false) { err = { step: steps, act, rr }; break; }
        steps++;
      }
      check('라이어 봇 4인 자동 진행: 끝까지 오류 0 · 전 단계 정보 비노출(라이어 화면에 제시어 0 · 시민 화면에 liarId 0)',
        !err && sim.phase === 'done' && !!sim.result, { steps, err, ph: sim.phase });
    }
  }

  // ---- 22-6. 🔤 초성 퀴즈 ----
  {
    const cho = GAME_BY_ID.chosung;
    eq('초성: 한글 초성 추출 (사과→ㅅㄱ · 아이스크림→ㅇㅇㅅㅋㄹ · 까치→ㄲㅊ)',
      [chosungOf('사과'), chosungOf('아이스크림'), chosungOf('까치')].join('|'), 'ㅅㄱ|ㅇㅇㅅㅋㄹ|ㄲㅊ');
    check('초성: 사전 132단어 · 주제 6종 각 20단어 이상 · 중복 없음',
      chosungWordCount() >= 120 && CHOSUNG_TOPICS.length === 6 && CHOSUNG_TOPICS.every((t) => CHOSUNG_WORDS[t].length >= 20) &&
      new Set(CHOSUNG_TOPICS.flatMap((t) => CHOSUNG_WORDS[t])).size === chosungWordCount(), { n: chosungWordCount() });
    check('초성: 정답 판정 (공백·부호 무시 · 다른 단어 거부)',
      isCorrectChosung('사과', ' 사과! ') === true && isCorrectChosung('사과', '사과의') === false && normChosungAnswer(' 사과 ') === '사과');

    const pl = makePlayers(2);
    const st = cho.create(pl, { rounds: '5', topic: '동물' });
    eq('초성: 라운드 5판 · 주제 동물 · 선 p1 · 0번 문제', [st.totalRounds, st.topic, cho.actorId(st), st.round].join(','), '5,동물,p1,0');
    const v0 = cho.view(st, 'p1');
    check('초성: 현재 문제 정답 단어는 view에 노출되지 않음(초성·글자수만) · canAct',
      !JSON.stringify(v0).includes(st.word) && v0.word === undefined && v0.chosung === chosungOf(st.word) && v0.wordLen === [...st.word].length && v0.canAct === true && v0.display === chosungOf(st.word),
      { ch: st.chosung, w: st.word, len: v0.wordLen });
    const hr = cho.action(st, 'p1', { type: 'hint' });
    const vHint = cho.view(st, 'p2');
    check('초성: 💡 힌트 → 첫 글자 공개(display = 첫 글자 + 나머지 초성) · 문제당 1회만',
      hr.ok && st.hintUsed === true && vHint.display === [...st.word][0] + chosungOf(st.word).slice(1) && vHint.hintUsed === true && cho.action(st, 'p1', { type: 'hint' }).ok === false,
      { display: vHint.display, word: st.word });
    const wrong = '없는단어';
    const wr = cho.action(st, 'p1', { type: 'answer', text: wrong });
    check('초성: 오답이면 땡! · 그 문제에서 시도 완료(tried) → 다음 사람(p2) 차례',
      wr.ok && st.tried.p1 === true && cho.actorId(st) === 'p2' && st.scores.p1 === 0, { actor: cho.actorId(st) });
    const q0word = st.word;
    const pr = cho.action(st, 'p2', { type: 'pass' });
    check('초성: 모두 틀리거나 패스하면 정답 공개 후 다음 문제(2/5) · 차례 넘김',
      pr.ok && st.round === 1 && st.phase === 'play' && st.log.some((l) => l.t.includes(`정답은 '${q0word}'`)) && !st.tried.p1 && cho.actorId(st) === 'p1',
      { round: st.round, actor: cho.actorId(st) });
    const q1word = st.word;
    const q1actor = cho.actorId(st);
    const cr = cho.action(st, q1actor, { type: 'answer', text: q1word });
    check('초성: 정답 → +1점 · +500코인 · 다음 문제로 (3/5) · 점수판 반영',
      cr.ok && st.scores[q1actor] === 1 && st.coins[q1actor] === 500 && st.round === 2 && cho.view(st, q1actor).scores[q1actor] === 1, { sc: st.scores, coins: st.coins, round: st.round });
    let guard = 0;
    while (st.phase === 'play' && guard++ < 30) cho.action(st, cho.actorId(st), { type: 'answer', text: st.word });
    check('초성: 5판 종료 → 결과 · 우승자 +3,000 보너스 + 모은 코인 델타 · 점수 순위',
      st.phase === 'done' && !!st.result && st.result.winners.length >= 1 && st.result.deltas[st.result.winners[0]] >= 3000 && st.result.ranking.length === 2,
      st.result);
    const sim = cho.create(makePlayers(2), { rounds: '5', topic: 'random' });
    let steps = 0, err = null;
    while (sim.phase !== 'done' && steps < 200) {
      const a = cho.actorId(sim);
      const act = cho.bot(sim);
      const rr = act ? cho.action(sim, a, act) : { ok: false, error: 'no bot' };
      if (!rr || rr.ok === false) { err = { step: steps, act, rr }; break; }
      steps++;
    }
    check('초성 봇 2명 자동 진행: 5문제 끝까지 오류 0 (힌트·정답·패스 혼합)', !err && sim.phase === 'done' && !!sim.result, { steps, err });
  }

  // ---- 22-7. 🎨 그림 퀴즈 ----
  {
    const dq = GAME_BY_ID.drawquiz;
    check('그림 퀴즈: 단어 사전 100개 이상 · 중복 없음',
      DRAW_WORDS.length >= 100 && new Set(DRAW_WORDS).size === DRAW_WORDS.length && DRAW_WORDS.every((w) => typeof w === 'string' && w.length >= 1),
      { n: DRAW_WORDS.length, uniq: new Set(DRAW_WORDS).size });
    check('그림 퀴즈: 색 5종(검정·빨강·파랑·초록·노랑) · 굵기 2종',
      DRAW_COLORS.length === 5 && DRAW_COLORS.map((c) => c.name).join(',') === '검정,빨강,파랑,초록,노랑' && DRAW_WIDTHS.length === 2);
    check('그림 퀴즈: 정답 판정 (공백·부호 무시)', isCorrectDraw('사과', ' 사과! ') === true && isCorrectDraw('사과', '사과의') === false && normDrawAnswer(' 사과 ') === '사과');

    const pl = makePlayers(2);
    const st = dq.create(pl, { roundsPerPlayer: '1', startSeat: 0 });
    const word0 = st.word;
    eq('그림 퀴즈: 2인 × 1바퀴 = 2판 · 출제자 p1 · draw 단계', [st.totalRounds, st.drawerId, st.phase, dq.actorId(st)].join(','), '2,p1,draw,p1');
    check('그림 퀴즈: 출제자가 아니면 stroke/done 거부',
      dq.action(st, 'p2', { type: 'stroke', stroke: { c: 0, w: 0, e: false, p: [[10, 10], [20, 20]] } }).ok === false &&
      dq.action(st, 'p2', { type: 'done' }).ok === false);
    const sr = dq.action(st, 'p1', { type: 'stroke', stroke: { c: 1, w: 1, e: false, p: [[-50, 10], [2000, 900], [500, 300]] } });
    check('그림 퀴즈: stroke 추가 + 좌표 0~1000/0~750으로 제한',
      sr.ok && st.strokes.length === 1 && st.strokes[0].p[0][0] === 0 && st.strokes[0].p[1][0] === 1000 && st.strokes[0].p[1][1] === 750, st.strokes[0]);
    dq.action(st, 'p1', { type: 'stroke', stroke: { c: 2, w: 0, e: false, p: [[100, 100], [150, 150]] } });
    check('그림 퀴즈: ↩ 되돌리기(undo) → 마지막 획 제거 · 🗑 전체 지우기(clear) → 모두 제거',
      dq.action(st, 'p1', { type: 'undo' }).ok && st.strokes.length === 1 && dq.action(st, 'p1', { type: 'clear' }).ok && st.strokes.length === 0 && dq.action(st, 'p1', { type: 'undo' }).ok === false);
    dq.action(st, 'p1', { type: 'stroke', stroke: { c: 0, w: 0, e: false, p: [[400, 300], [500, 350], [520, 420]] } });
    dq.action(st, 'p1', { type: 'stroke', stroke: { c: 4, w: 1, e: true, p: [[450, 320], [480, 340]] } });
    const dr = dq.action(st, 'p1', { type: 'done' });
    const vG = dq.view(st, 'p2'), vD = dq.view(st, 'p1');
    check('그림 퀴즈: 그리기 완료 → guess 단계 · 다른 사람 화면엔 제시어 없음(word null · canGuess · 초성 힌트 없음) · 출제자 화면엔 제시어',
      dr.ok && st.phase === 'guess' && dq.actorId(st) === 'p2' && vG.word === null && vG.canGuess === true && vG.chosungHint === null && vG.wordLen === [...word0].length &&
      !JSON.stringify(vG).includes(word0) && vG.strokes.length === 2 && vD.word === word0 && vD.isDrawer === true && vD.canGuess === false,
      { ph: st.phase, w: vG.word, can: vG.canGuess, len: vG.wordLen, dw: vD.word });
    check('그림 퀴즈: 출제자는 정답 입력 불가 · 패스는 시도 없는 추측자만',
      dq.action(st, 'p1', { type: 'guess', text: word0, anyAct: true }).ok === false);
    const wr = dq.action(st, 'p2', { type: 'guess', text: '없는단어', anyAct: true });
    check('그림 퀴즈: 오답 → 땡! · 모두 시도하면 정답 공개하고 다음 출제자(p2)로 교대 · 그림 초기화',
      wr.ok && st.round === 1 && st.phase === 'draw' && st.drawerId === 'p2' && st.strokes.length === 0 && st.log.some((l) => l.t.includes(`정답은 '${word0}'`) && l.t.includes('아쉽게')),
      { round: st.round, drawer: st.drawerId });
    dq.action(st, 'p2', { type: 'done' });
    const word1 = st.word;
    const vGuess2 = dq.view(st, 'p1');
    const gr = dq.action(st, 'p1', { type: 'guess', text: `${word1}!`, anyAct: true });
    check('그림 퀴즈: 정답 → 출제자 +200 · 정답자 +300코인 · 점수 반영 · 마지막 판 종료 후 우승 보너스 정산',
      gr.ok && st.phase === 'done' && st.scores.p1 === 1 && st.coins.p1 === 300 && st.coins.p2 === 200 &&
      st.result.winners.join(',') === 'p1' && st.result.deltas.p1 === 3300 && st.result.deltas.p2 === 200 && !JSON.stringify(vGuess2).includes(word1),
      { ph: st.phase, sc: st.scores, coins: st.coins, res: st.result });
    {
      const stL = dq.create(makePlayers(2), { roundsPerPlayer: '1' });
      for (let i = 0; i < DRAW_LIMITS.strokes; i++) dq.action(stL, stL.drawerId, { type: 'stroke', stroke: { c: 0, w: 0, e: false, p: [[10, 10], [20, 20]] } });
      const over = dq.action(stL, stL.drawerId, { type: 'stroke', stroke: { c: 0, w: 0, e: false, p: [[10, 10], [20, 20]] } });
      check('그림 퀴즈: 획 상한(80획) 넘으면 거부 (온라인 메시지 보호)', stL.strokes.length === DRAW_LIMITS.strokes && over.ok === false && !!over.error, over);
    }
    {
      const bots2 = [{ id: 'b1', name: '봇1', emoji: '🤖', isBot: true }, { id: 'h1', name: '사람', emoji: '🙂', isBot: false }];
      const sim = dq.create(bots2, { roundsPerPlayer: '1' });
      const bw = sim.word;
      eq('그림 퀴즈: 봇이 출제자면(b1) draw 단계 · actor b1 · drawerIsBot',
        [sim.drawerId, dq.actorId(sim), dq.view(sim, 'h1').drawerIsBot].join(','), 'b1,b1,true');
      const vh = dq.view(sim, 'h1');
      check('그림 퀴즈: 봇 출제자 폴백 — 화면에 초성 힌트·글자수 표시 · 제시어(word)는 사람 화면에 절대 없음',
        vh.word === null && vh.chosungHint === chosungOf(bw) && vh.wordLen === [...bw].length && !JSON.stringify(vh).includes(bw), { ch: vh.chosungHint, w: bw });
      const b1 = dq.bot(sim); const r1 = dq.action(sim, 'b1', b1);
      const b2 = dq.bot(sim); const r2 = dq.action(sim, 'b1', b2);
      check('그림 퀴즈: 봇 출제자 행동(botDraw → done) 성공 → guess 단계 · 초성 힌트 유지',
        b1 && b1.type === 'botDraw' && r1.ok && b2 && b2.type === 'done' && r2.ok && sim.phase === 'guess' && dq.view(sim, 'h1').chosungHint === chosungOf(bw), { b1, b2, ph: sim.phase });
      const gr2 = dq.action(sim, 'h1', { type: 'guess', text: bw, anyAct: true });
      check('그림 퀴즈: 봇 출제 그림에서 사람이 정답 → 다음 출제자 h1로 교대',
        gr2.ok && sim.phase === 'draw' && sim.drawerId === 'h1' && sim.round === 1, { ph: sim.phase, d: sim.drawerId });
      dq.action(sim, 'h1', { type: 'done' });
      let steps = 0, err = null;
      while (sim.phase !== 'done' && steps < 40) {
        const a = dq.actorId(sim);
        if (a !== 'b1') { err = { step: steps, unexpectedActor: a, ph: sim.phase }; break; }
        const act = dq.bot(sim);
        const rr = act ? dq.action(sim, a, act) : { ok: false, error: 'no bot' };
        if (!rr || rr.ok === false) { err = { step: steps, act, rr }; break; }
        steps++;
      }
      check('그림 퀴즈: 봇 추측자(b1)가 guess/pass로 마지막 판을 자동 진행 → 정상 종료',
        !err && sim.phase === 'done' && !!sim.result, { steps, err, ph: sim.phase });
    }
  }
}

// ---------- 23. fcr-v10: 🪵 전통 윷놀이 + 🎛️ 관리자(은행장) 게임 ON/OFF ----------
{
  const RP = (st, owner, no) => st.pieces.find((p) => p.owner === owner && p.no === no);
  const setP = (p, track, idx) => { p.state = 'board'; p.track = track; p.idx = idx; };
  const waitAll = (st) => st.pieces.forEach((p) => { p.state = 'wait'; p.track = null; p.idx = -1; });
  const withRnd = (seq, fn) => {
    const orig = Math.random; let i = 0;
    Math.random = () => (i < seq.length ? seq[i++] : 0.9);
    try { return fn(); } finally { Math.random = orig; }
  };
  const rndFor = (bits) => bits.map((b) => (b ? 0.1 : 0.9));   // 1 = 배(평평한 면)가 위

  // ---- 23-1. 29칸 윷판 그래프 ----
  eq('윷놀이: 윷판 29칸 (외곽 20 + 대각선 4+4 + 가운데 방 1)', YUT_NODES.length, 29);
  check('윷놀이: 29칸 좌표 모두 고유 · 외곽 20칸(O0~O19) · 지름길 9칸 · 방(C)은 두 대각선이 공유',
    new Set(YUT_NODES).size === 29 && YUT_NODES.filter((n) => /^O\d+$/.test(n)).length === 20 &&
    ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C'].every((n) => !!YUT_NODE_POS[n]) &&
    YUT_TRACKS.A.filter((n) => n === 'C').length === 1 && YUT_TRACKS.B.filter((n) => n === 'C').length === 1);
  check('윷놀이: 이름 붙은 자리 — 출발·도착(참먹이) · 모(5) · 뒷모(10) · 찌모(15) · 방(가운데)',
    yutNodeLabel('O0') === '출발·도착' && yutNodeLabel('O5') === '모(5)' && yutNodeLabel('O10') === '뒷모(10)' && yutNodeLabel('O15') === '찌모(15)' && yutNodeLabel('C') === '방' && YUT_CORNERS.length === 5);
  check('윷놀이: 트랙 구성 — 바깥 19칸(20걸음 완주) · 모 대각선 10칸(11걸음) · 뒷모 대각선 5칸(6걸음) · 방→참먹이 2칸(3걸음)',
    YUT_TRACKS.outer.length === 19 && YUT_TRACKS.A.length === 10 && YUT_TRACKS.B.length === 5 && YUT_TRACKS.C.length === 2 &&
    YUT_TRACKS.outer[0] === 'O1' && YUT_TRACKS.outer[4] === 'O5' && YUT_TRACKS.outer[9] === 'O10' && YUT_TRACKS.outer[14] === 'O15' && YUT_TRACKS.outer[18] === 'O19');
  check('윷놀이: 완주까지 남은 거리 — 모 6칸 · 뒷모 6칸 · 방 3칸 · O19 1칸',
    distToFinish('outer', 4) === 6 && distToFinish('outer', 9) === 6 && distToFinish('A', 2) === 3 && distToFinish('B', 2) === 3 && distToFinish('outer', 18) === 1);

  // ---- 23-2. 도·개·걸·윷·모·빽도 (윷가락 4개 16조합) ----
  const rollWith = (bits, backdo = true) => { let k = 0; const rnd = () => (bits[k++] ? 0.1 : 0.9); return rollYut(rnd, backdo); };
  const cnt = (backdo) => { const c = {}; for (let m = 0; m < 16; m++) { const bits = [0, 1, 2, 3].map((i) => (m >> i) & 1); const r = rollWith(bits, backdo).r; c[r] = (c[r] || 0) + 1; } return c; };
  const cOn = cnt(true), cOff = cnt(false);
  check('윷놀이: 윷가락 4개 16조합 — 빽도 포함 시 도 3 · 개 6 · 걸 4 · 윷 1 · 모 1 · 빽도 1',
    cOn.do === 3 && cOn.gae === 6 && cOn.geol === 4 && cOn.yut === 1 && cOn.mo === 1 && cOn.backdo === 1, cOn);
  check('윷놀이: 빽도 옵션 끄면 표시 가락 조합도 도가 됨 — 도 4 · 빽도 0',
    cOff.do === 4 && !cOff.backdo && cOff.gae === 6 && cOff.geol === 4 && cOff.yut === 1 && cOff.mo === 1, cOff);
  check('윷놀이: 표시된 가락 하나만 배=빽도 · 다른 가락 하나만 배=도 · 둘=개 · 셋=걸 · 0개=윷 · 4개=모',
    rollWith([1, 0, 0, 0]).r === 'backdo' && rollWith([0, 1, 0, 0]).r === 'do' && rollWith([1, 1, 0, 0]).r === 'gae' &&
    rollWith([1, 1, 1, 0]).r === 'geol' && rollWith([0, 0, 0, 0]).r === 'yut' && rollWith([1, 1, 1, 1]).r === 'mo' &&
    rollWith([0, 1, 0, 0], false).r === 'do');
  eq('윷놀이: 결과별 이동 칸 (도1·개2·걸3·윷4·모5·빽도-1)', Object.values(YUT_RESULTS).map((d) => d.steps).join(','), '1,2,3,4,5,-1');

  // ---- 23-3. 지름길 (모·뒷모·방) ----
  check('윷놀이: 모(O5)에서 3칸 → 대각선 방(C)', forward('outer', 4, 3).track === 'A' && forward('outer', 4, 3).idx === 2 && YUT_TRACKS.A[2] === 'C');
  check('윷놀이: 모에서 6칸이면 방을 지나쳐 찌모(O15) · 10칸은 아직 · 11칸이면 완주',
    YUT_TRACKS.A[forward('outer', 4, 6).idx] === 'O15' && forward('outer', 4, 10).out === false && forward('outer', 4, 11).out === true && forward('outer', 4, 15).out === true);
  check('윷놀이: 뒷모(O10)에서 대각선 6칸이면 완주 (5칸은 B4)',
    forward('outer', 9, 5).track === 'B' && forward('outer', 9, 5).idx === 4 && forward('outer', 9, 6).out === true);
  check('윷놀이: 방에 멈춘 말은 다음 이동에 참먹이 쪽 최단 — 1칸 B3 · 2칸 B4 · 3칸 완주 (A·B 어느 쪽에서 왔든)',
    forward('A', 2, 1).track === 'C' && YUT_TRACKS.C[forward('A', 2, 1).idx] === 'B3' && YUT_TRACKS.C[forward('A', 2, 2).idx] === 'B4' &&
    forward('A', 2, 3).out === true && forward('B', 2, 3).out === true && forward('B', 2, 1).track === 'C');
  check('윷놀이: 모서리를 지나치기만 하면 바깥 길 유지 — O3(+2)=O5에 꼭 멈춤 · O4(+2)=O6(지나침)',
    YUT_TRACKS.outer[forward('outer', 2, 2).idx] === 'O5' && forward('outer', 2, 2).track === 'outer' &&
    YUT_TRACKS.outer[forward('outer', 3, 2).idx] === 'O6' && forward('outer', 3, 2).track === 'outer');
  check('윷놀이: 바깥 둘레 완주 20걸음 (O19에서 1걸음이면 완주)', forward('outer', 18, 1).out === true && forward('outer', 17, 1).out === false);
  check('윷놀이: 대기열에서 — 도→O1 · 개→O2 · 걸→O3 · 윷→O4 · 모→O5(모)',
    YUT_TRACKS.outer[adv('outer', 0).idx] === 'O1' && YUT_TRACKS.outer[adv('outer', 1).idx] === 'O2' && YUT_TRACKS.outer[adv('outer', 2).idx] === 'O3' &&
    YUT_TRACKS.outer[adv('outer', 3).idx] === 'O4' && YUT_TRACKS.outer[adv('outer', 4).idx] === 'O5');
  check('윷놀이: 빽도 경로 — O1→대기열 · A1→모(O5) · B1→뒷모(O10) · 방(A)→A2 · 방(B)→B2 · B3→방',
    backDest('outer', 0).wait === true && backDest('A', 0).track === 'outer' && backDest('A', 0).idx === 4 &&
    backDest('B', 0).track === 'outer' && backDest('B', 0).idx === 9 && backDest('A', 2).track === 'A' && backDest('A', 2).idx === 1 &&
    backDest('B', 2).track === 'B' && backDest('B', 2).idx === 1 && backDest('C', 0).track === 'B' && backDest('C', 0).idx === 2);

  // ---- 23-4. 게임 만들기 · 옵션 ----
  {
    const st = yutGame.create(makePlayers(2), {});
    eq('윷놀이: create — 기본 말 4개씩 · 선 p1 · 개인전(소유자=자기)', [st.pieces.length, st.ownerOf.p1, st.ownerOf.p2, yutGame.actorId(st), st.teamMode].join(','), '8,p1,p2,p1,false');
    check('윷놀이: 등록 정보 — 보드·퍼즐 · 2~4인 · NEW 배지', GAME_BY_ID.yutnori.cat === '보드·퍼즐' && GAME_BY_ID.yutnori.minPlayers === 2 && GAME_BY_ID.yutnori.maxPlayers === 4 && GAME_BY_ID.yutnori.badge === 'NEW', GAME_BY_ID.yutnori.cat);
    check('윷놀이: 옵션 3종(말 개수 2/3/4 · 편 나누기 개인전/2:2 팀전 · 빽도 포함/없음)',
      GAME_BY_ID.yutnori.options.length === 3 && GAME_BY_ID.yutnori.options[0].choices.length === 3 && GAME_BY_ID.yutnori.options[1].choices.some((c) => c.v === 'team') && GAME_BY_ID.yutnori.options[2].choices.some((c) => c.v === 'off'));
    const st2 = yutGame.create(makePlayers(3), { pieces: '2' });
    check('윷놀이: 말 개수 옵션 2개 → 한 사람당 말 2개', st2.pieces.length === 6 && st2.pieces.filter((p) => p.owner === 'p1').length === 2);
    const stT = yutGame.create(makePlayers(4), { team: 'team' });
    check('윷놀이: 4인 팀전 — 팀 A(p1·p3) vs 팀 B(p2·p4) · 말은 팀 소유(팀당 4개)',
      stT.teamMode === true && stT.owners.length === 2 && stT.owners[0].members.join(',') === 'p1,p3' && stT.owners[1].members.join(',') === 'p2,p4' &&
      stT.ownerOf.p3 === 't0' && stT.ownerOf.p4 === 't1' && stT.pieces.filter((p) => p.owner === 't0').length === 4);
    const st3 = yutGame.create(makePlayers(3), { team: 'team' });
    check('윷놀이: 팀전은 4명일 때만 — 3인이면 개인전으로 진행', st3.teamMode === false && st3.owners.length === 3 && st3.log[0].t.includes('팀전은 4명일 때만'));
  }

  // ---- 23-5. 던지기 · 결과 누적 · 윷·모 한 번 더 ----
  {
    const st = yutGame.create(makePlayers(2), {});
    withRnd(rndFor([1, 1, 1, 1]), () => {
      const r = yutGame.action(st, 'p1', { type: 'roll' });
      check('윷놀이: 모(5칸) → 결과 배열에 추가 · 한 번 더 던질 수 있음(again) · 윷가락 4개 기록',
        r.ok && st.pending.join(',') === 'mo' && st.again === true && canRoll(st) && st.lastRoll.result === 'mo' && st.lastRoll.sticks.length === 4 && st.log.some((l) => l.t.includes('모!') && l.t.includes('한 번 더')));
    });
    withRnd(rndFor([0, 1, 0, 0]), () => {
      const r = yutGame.action(st, 'p1', { type: 'roll' });
      check('윷놀이: 한 번 더 던져 도 — 결과 [모, 도] 누적 · again 해제', r.ok && st.pending.join(',') === 'mo,do' && st.again === false && !canRoll(st));
    });
    const r1 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'wait' });
    check('윷놀이: 결과 배정 — 모로 새 말을 내면 5번째 칸 모(O5)에 꼭 멈춤 · 남은 결과 [도] · 차례 유지',
      r1.ok && nodeOf(RP(st, 'p1', 1)) === 'O5' && st.pending.join(',') === 'do' && yutGame.actorId(st) === 'p1');
    const r2 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'wait' });
    check('윷놀이: 도로 다음 말 내기 → O1 · 결과 소진 · 한 번 더 없음 → 차례 p2로',
      r2.ok && nodeOf(RP(st, 'p1', 2)) === 'O1' && st.pending.length === 0 && st.again === false && yutGame.actorId(st) === 'p2');
    withRnd(rndFor([0, 0, 0, 0]), () => {
      const r = yutGame.action(st, 'p2', { type: 'roll' });   // 윷(4칸)
      check('윷놀이: p2 윷 → 결과 [윷] · again', r.ok && st.pending.join(',') === 'yut' && st.again === true);
    });
    const r3 = yutGame.action(st, 'p2', { type: 'move', ri: 0, target: 'wait' });
    check('윷놀이: 윷을 쓰고 나면 같은 사람(p2)이 한 번 더 던짐 — 차례 유지 · canRoll',
      r3.ok && nodeOf(RP(st, 'p2', 1)) === 'O4' && yutGame.actorId(st) === 'p2' && st.canRoll !== false && canRoll(st));
    withRnd(rndFor([1, 0, 0, 0]), () => { yutGame.action(st, 'p2', { type: 'roll' }); });   // 빽도
    check('윷놀이: 빽도가 결과에 쌓임 · again 아님', st.pending.join(',') === 'backdo' && st.again === false);
    const r4 = yutGame.action(st, 'p2', { type: 'move', ri: 0, target: 'O4' });   // O4 → O3
    check('윷놀이: 빽도로 O4 → O3 한 칸 뒤로 · 결과 소진 후 p1 차례', r4.ok && nodeOf(RP(st, 'p2', 1)) === 'O3' && yutGame.actorId(st) === 'p1');
  }

  // ---- 23-6. 지름길 (모 → 방 → 완주) ----
  {
    const st = yutGame.create(makePlayers(2), {});
    waitAll(st);
    setP(RP(st, 'p1', 1), 'outer', 4);   // O5(모)
    st.cur = 0; st.pending = ['geol']; st.again = false;
    const r = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O5' });
    check('윷놀이: 모(O5)에 선 말이 걸(3) → 대각선 지름길로 방(C)에 멈춤',
      r.ok && nodeOf(RP(st, 'p1', 1)) === 'C' && RP(st, 'p1', 1).track === 'A' && st.log.some((l) => l.t.includes('방')));
    st.cur = 0; st.pending = ['geol']; st.again = false;
    const v = yutGame.view(st, 'p1');
    check('윷놀이: 방에 멈춘 말의 다음 결과 미리보기 — 걸(3)이면 완주(out) · 대기열의 말은 O3', v.moves.some((m) => m.target === 'C' && m.out === true) && v.moves.some((m) => m.target === 'wait' && m.dest === 'O3'), v.moves);
    const r2 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'C' });
    check('윷놀이: 방에서 참먹이 쪽 최단으로 걸(3) 완주', r2.ok && RP(st, 'p1', 1).state === 'done' && st.log.some((l) => l.t.includes('완주')));
  }

  // ---- 23-7. 잡기 + 한 번 더 ----
  {
    const st = yutGame.create(makePlayers(3), {});
    waitAll(st);
    setP(RP(st, 'p1', 1), 'outer', 1);   // O2
    setP(RP(st, 'p2', 1), 'outer', 2);   // O3
    setP(RP(st, 'p2', 2), 'outer', 2);   // O3 (업힌 상대 2동)
    setP(RP(st, 'p3', 1), 'outer', 5);   // O6
    st.cur = 0; st.pending = ['do']; st.again = false;
    const r = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O2' });
    check('윷놀이: 잡기 — O2→O3 도착, 상대 말 2개(업힌 말 포함) 모두 대기열로 · 한 번 더 · 차례 유지 · 다른 상대 말은 그대로',
      r.ok && nodeOf(RP(st, 'p1', 1)) === 'O3' && RP(st, 'p2', 1).state === 'wait' && RP(st, 'p2', 2).state === 'wait' && nodeOf(RP(st, 'p3', 1)) === 'O6' &&
      st.again === true && st.cur === 0 && st.pending.length === 0 && canRoll(st) && st.log.some((l) => l.t.includes('잡았다')), st.log.slice(-2).map((l) => l.t));
  }

  // ---- 23-8. 업기 ----
  {
    const st = yutGame.create(makePlayers(2), {});
    waitAll(st);
    setP(RP(st, 'p1', 1), 'outer', 1);   // O2
    setP(RP(st, 'p1', 2), 'outer', 4);   // O5
    st.cur = 0; st.pending = ['geol']; st.again = false;
    const opts = moveOptionsFor(st, 'p1', 'geol');
    check('윷놀이: 이동 선택지 — 같은 결과로 옮길 수 있는 말들(업기 대상·대기열 포함)',
      opts.some((o) => o.target === 'O2' && o.dest === 'O5' && o.stack === 1) && opts.some((o) => o.target === 'O5') && opts.some((o) => o.target === 'wait' && o.dest === 'O3'), opts);
    const r = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O2' });
    const atO5 = st.pieces.filter((p) => p.owner === 'p1' && p.state === 'board' && nodeOf(p) === 'O5').length;
    check('윷놀이: 업기 — 내 말이 있는 칸에 도착하면 한 덩어리(2동)', r.ok && atO5 === 2 && st.log.some((l) => l.t.includes('업기!')), atO5);
    st.cur = 0; st.pending = ['do']; st.again = false;
    const v = yutGame.view(st, 'p1');
    const r2 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O5' });
    check('윷놀이: 업힌 2동이 함께 이동 → 둘 다 A1(모 대각선 첫 칸) · 말 번호 유지',
      r2.ok && v.moves.some((m) => m.target === 'O5' && m.dest === 'A1') && nodeOf(RP(st, 'p1', 1)) === 'A1' && nodeOf(RP(st, 'p1', 2)) === 'A1' && RP(st, 'p1', 1).no === 1 && RP(st, 'p1', 2).no === 2);
  }

  // ---- 23-9. 빽도 ----
  {
    const st = yutGame.create(makePlayers(2), {});
    waitAll(st);
    st.cur = 0; st.pending = ['backdo']; st.again = false;
    const v = yutGame.view(st, 'p1');
    check('윷놀이: 빽도 — 말판 위에 내 말이 없으면 도처럼 새 말을 첫 칸에 내는 선택지',
      v.moves.length === 1 && v.moves[0].target === 'wait' && v.moves[0].dest === 'O1' && v.moves[0].asDo === true, v.moves);
    const r = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'wait' });
    check('윷놀이: 빽도(말판이 빈 경우) → 새 말 O1 · 로그 안내', r.ok && nodeOf(RP(st, 'p1', 1)) === 'O1' && st.log.slice(-1)[0].t.includes('빽도'));
    st.cur = 0; st.pending = ['backdo']; st.again = false;
    const r2 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O1' });
    check('윷놀이: 빽도 — 첫 칸(O1) 말은 대기열로 돌아감', r2.ok && RP(st, 'p1', 1).state === 'wait');
    setP(RP(st, 'p1', 1), 'A', 0);   // A1
    st.cur = 0; st.pending = ['backdo']; st.again = false;
    const r3 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'A1' });
    check('윷놀이: 빽도 — 대각선 A1 → 모(O5)로 되돌아감', r3.ok && nodeOf(RP(st, 'p1', 1)) === 'O5' && RP(st, 'p1', 1).track === 'outer');
    setP(RP(st, 'p1', 1), 'A', 2);   // 방
    st.cur = 0; st.pending = ['backdo']; st.again = false;
    const r4 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'C' });
    check('윷놀이: 빽도 — 방에 있던 말은 들어왔던 대각선(A2)으로', r4.ok && nodeOf(RP(st, 'p1', 1)) === 'A2' && RP(st, 'p1', 1).track === 'A');
  }

  // ---- 23-10. 완주 · 승리 정산 ----
  {
    const st = yutGame.create(makePlayers(2), { pieces: '2' });
    waitAll(st);
    setP(RP(st, 'p1', 1), 'outer', 18);   // O19
    setP(RP(st, 'p1', 2), 'outer', 17);   // O18
    st.cur = 0; st.pending = ['do']; st.again = false;
    const r = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O19' });
    check('윷놀이: 마지막 칸(O19)에서 도 → 완주(나기) · 남은 말 1개 · 게임은 계속', r.ok && RP(st, 'p1', 1).state === 'done' && st.phase === 'play' && st.log.some((l) => l.t.includes('완주')));
    st.cur = 0; st.pending = ['gae']; st.again = false;
    const r2 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O18' });
    const res = st.result || {};
    check('윷놀이: 말을 모두 완주하면 승리 — phase done · 승자 p1 · 우승 보너스 +3,000코인 델타',
      r2.ok && st.phase === 'done' && res.winners.join(',') === 'p1' && res.deltas.p1 === 3000 && res.deltas.p2 === 0 && res.ranking[0] === 'p1' && res.bonus === 3000 && yutGame.actorId(st) === null && !!res.lines && res.lines[0].includes('+3,000'), res);
  }

  // ---- 23-11. 봇 완주 30판 (2·3·4인 · 팀전 · 말 2/3/4 · 빽도 on/off) ----
  {
    let fails = 0, stepsMax = 0, detail = '';
    for (let k = 0; k < 30; k++) {
      const n = [2, 3, 4][k % 3];
      const team = n === 4 && k % 2 === 0 ? 'team' : 'solo';
      const st = yutGame.create(makePlayers(n), { pieces: ['4', '2', '3'][k % 3], team, backdo: k % 4 === 0 ? 'off' : 'on' });
      let steps = 0;
      try {
        while (st.phase !== 'done' && steps < 4000) {
          const pid = yutGame.actorId(st);
          if (!pid) throw new Error('actor 없음 phase=' + st.phase);
          const a = yutGame.bot(st);
          if (!a) throw new Error('봇 행동 없음 phase=' + st.phase);
          const r = yutGame.action(st, pid, a);
          if (!r || r.ok === false) throw new Error(`step ${steps} ${JSON.stringify(a)} → ${r && r.error}`);
          JSON.parse(JSON.stringify(yutGame.view(st, pid)));
          steps++;
        }
        if (st.phase !== 'done' || !st.result) throw new Error('완주 못 함 (' + steps + '수)');
        stepsMax = Math.max(stepsMax, steps);
        const wOk = st.result.winners.length === (st.teamMode ? 2 : 1) && st.result.winners.every((w) => st.result.deltas[w] === 3000);
        if (!wOk) throw new Error('승자/보너스 이상 ' + JSON.stringify(st.result.winners));
      } catch (e) { fails++; detail = `k=${k} n=${n} team=${team}: ${e.message}`; break; }
    }
    check('윷놀이: 봇 완주 30판 (2·3·4인 · 팀전 · 말 2/3/4개 · 빽도 on/off) — 거부 0 · 무한 대기 0 · 승자·보너스 정상', fails === 0 && stepsMax > 0, detail);
    const stT = yutGame.create(makePlayers(4), { team: 'team' });
    let tsteps = 0, terr = '';
    while (stT.phase !== 'done' && tsteps < 4000) {
      const pid = yutGame.actorId(stT); const a = yutGame.bot(stT); const r = yutGame.action(stT, pid, a);
      if (!r || r.ok === false) { terr = JSON.stringify(r); break; }
      tsteps++;
    }
    check('윷놀이: 팀전 봇 대전 — 우승 팀 두 명 모두 승자 · 각자 +3,000코인', !terr && stT.phase === 'done' && stT.result.winners.length === 2 && stT.result.winners.every((w) => stT.result.deltas[w] === 3000) && stT.result.customTitle === true && stT.result.title.includes('승리'), { terr, res: stT.result && stT.result.winners });
  }

  // ---- 23-12. 뷰 · 거부 · 결과 버리기 ----
  {
    const st = yutGame.create(makePlayers(2), {});
    waitAll(st);
    st.cur = 0; st.pending = ['do']; st.again = false;
    const v = yutGame.view(st, 'p1');
    const rt = JSON.parse(JSON.stringify(v));
    check('윷놀이: view — JSON 직렬화 · me/actorId · pending 결과마다 moves(대기열·말판 이동) · 참가자/말 정보',
      rt.me === 'p1' && rt.actorId === 'p1' && rt.pending.join(',') === 'do' && rt.moves.length === 1 && rt.moves[0].target === 'wait' && rt.moves[0].dest === 'O1' && rt.owners.length === 2 && rt.pieces.length === 8);
    const bad = yutGame.action(st, 'p2', { type: 'move', ri: 0, target: 'wait' });
    check('윷놀이: 차례가 아니면 행동 거부', bad.ok === false && /차례/.test(bad.error || ''));
    const bad2 = yutGame.action(st, 'p1', { type: 'move', ri: 0, target: 'O9' });
    check('윷놀이: 옮길 수 없는 칸은 거부 · 결과는 그대로', bad2.ok === false && st.pending.length === 1);
    const sk = yutGame.action(st, 'p1', { type: 'skip' });
    check('윷놀이: 결과 버리기 → pending 비움 · 한 번 더 아니면 다음 사람 차례', sk.ok && st.pending.length === 0 && yutGame.actorId(st) === 'p2');
  }

  // ---- 23-13. 🎛️ 관리자(은행장) 게임별 ON/OFF — 저장 · 필터 · 차단 문구 ----
  const ids24 = GAMES.map((g) => g.id);
  eq('게임 관리: 차단 안내 문구', DISABLED_MSG, '현재 관리자가 잠시 꺼 둔 게임이에요');
  eq('게임 관리: 저장 키', DISABLED_KEY, 'fcr_disabled_games_v1');
  eq('게임 관리: 목록 정리 — 중복 제거 · 없는 게임 id 제외 · GAMES 순서 유지', normalizeDisabled(['yutnori', 'gostop', 'yutnori', 'nope', '', null], ids24).join(','), 'gostop,yutnori');
  check('게임 관리: 망가진 저장값·없는 게임은 빈 목록/무시', parseDisabled('{broken', ids24).length === 0 && parseDisabled(null, ids24).length === 0 && parseDisabled('["bogus"]', ids24).length === 0);
  check('게임 관리: 켜기/끄기 토글 — 끄면 추가 · 다시 누르면 켜짐(제거)', (() => { const a = toggleDisabled([], 'yutnori'); const b = toggleDisabled(a, 'gostop'); const c = toggleDisabled(b, 'yutnori'); return a.join(',') === 'yutnori' && b.join(',') === 'yutnori,gostop' && c.join(',') === 'gostop'; })());
  eq('게임 관리: serializeDisabled — 중복 제거한 JSON 배열', serializeDisabled(['gostop', 'gostop', 'yutnori']), '["gostop","yutnori"]');
  {
    const fake = { data: {}, getItem(k) { return k in this.data ? this.data[k] : null; }, setItem(k, v) { this.data[k] = String(v); } };
    const off = ['yutnori', 'liar'];
    check('게임 관리: localStorage 저장/불러오기 라운드트립 (불러올 때 GAMES 순서로 정리)', saveDisabled(fake, off) && fake.data[DISABLED_KEY] === '["yutnori","liar"]' && loadDisabled(fake, ids24).join(',') === 'liar,yutnori', fake.data);
    check('게임 관리: 저장소가 없거나 망가져도 안전(빈 목록)', loadDisabled(null, ids24).length === 0 && loadDisabled({ getItem() { throw new Error('x'); } }, ids24).length === 0);
  }
  {
    const off = ['yutnori', 'gostop'];
    const visible = visibleGames(GAMES, off, false);
    const allForManager = visibleGames(GAMES, off, true);
    check('게임 관리: 일반 로비엔 꺼진 게임 숨김(24→22) · 은행장(관리자) 화면엔 전부 보임(꺼짐 배지용)',
      visible.length === 22 && !visible.some((g) => g.id === 'yutnori' || g.id === 'gostop') && allForManager.length === 24 && countDisabled(off) === 2 && isDisabledGame(off, 'yutnori') && !isDisabledGame(off, 'liar'));
    check('게임 관리: 꺼 둔 게임이 없으면 24개 모두 보임 · 모두 켜기(빈 목록)로 복구',
      visibleGames(GAMES, [], false).length === 24 && visibleGames(GAMES, normalizeDisabled([], ids24), false).length === 24 && countDisabled([]) === 0);
    const after = toggleDisabled(toggleDisabled(off, 'yutnori'), 'gostop');
    check('게임 관리: 꺼진 두 게임을 하나씩 다시 켜면 빈 목록 → 로비 24개 복구',
      after.length === 0 && visibleGames(GAMES, after, false).length === 24);
  }
}

// ---------- fcr-v11 ----------
{
  const p = makePlayers(2);
  for (const id of ['race','travel','croc','flick','pool']) {
    const g = GAME_BY_ID[id], st = g.create(p, {balances:balancesFor(p,100000)});
    const a = g.bot(st), before = JSON.stringify(st);
    check(id+' 차례가 아닌 참가자와 오래된 입력 거부',
      !g.action(st,p[1].id,a).ok && !g.action(st,p[0].id,{...a,seq:-1}).ok && JSON.stringify(st)===before);
  }
  const g=GAME_BY_ID.race,s=g.create(p,{balances:balancesFor(p,100)});
  check('경마 잔액 초과 거부',!g.action(s,p[0].id,{type:'stake',i:500}).ok);
  for(const player of p){
    g.action(s,player.id,{type:'stake',i:100});
    g.action(s,player.id,{type:'pick',i:2});
  }
  check('경주 중 정산 대기와 변경 차단',s.phase==='reveal'&&!s.result&&!g.action(s,g.actorId(s),{type:'pick',i:1}).ok);
  g.action(s,g.actorId(s),{type:'resolve'});
  check('경마 전원 동일 말 적중 또는 미적중 단일 정산',s.order.length===6&&new Set(s.order).size===6&&Object.values(s.result.deltas).every(d=>d===(s.order[0]===2?Math.round(100*s.odds[2])-100:-100)));
  const amounts=Array(6).fill(100);
  const tickets=amounts.map((_,i)=>({id:'horse'+i,name:'선수'+i}));
  const race=g.create(tickets,{balances:balancesFor(tickets,100)});
  check('경마 모든 말의 컨디션과 배당 교체',race.condition.every((x,i)=>s.condition[i]!==x&&s.odds[i]!==race.odds[i]));
  check('경마 승률 합계와 역배당',race.weights.reduce((a,b)=>a+b,0)===100&&race.weights.every((w,i)=>race.odds[i]===Math.round(970/w)/10));
  const y=GAME_BY_ID.yutnori,ys=y.create(p,{}),yp=y.actorId(ys);
  check('윷 힘 범위 검사', [0,-1,101,2.3,'90'].every(power=>!y.action(ys,yp,{type:'roll',power}).ok)&&!ys.lastRoll);
  check('윷 힘 공개와 동기화',y.action(ys,yp,{type:'roll',power:87}).ok&&p.every(v=>y.view(ys,v.id).lastRoll.power===87));
  tickets.forEach(({id},i)=>{
    g.action(race,id,{type:'stake',i:100});
    g.action(race,id,{type:'pick',i});
  });
  check('경마 경로 후진 없음',race.paths.every(path=>path.every((v,i)=>!i||v>path[i-1])));
  g.action(race,g.actorId(race),{type:'resolve'});
  check('경마 여섯 마리 중 1위만 배당 지급',tickets.every(({id},i)=>race.result.deltas[id]===(i===race.order[0]?Math.round(race.odds[i]*100)-100:-100)));
  const c=GAME_BY_ID.croc,t=c.create(p,{});
  check('악어 함정은 공개하지 않음',[null,...t.ids].every(id=>!Object.hasOwn(c.view(t,id),'secret')));
  c.action(t,p[0].id,{type:'tooth',i:t.secret});
  check('악어 결과 대기 중 탈락 미공개 및 재입력 차단',t.phase==='reveal'&&!t.result&&!t.out.length&&!c.action(t,p[0].id,{type:'tooth',i:0}).ok);
  c.action(t,p[0].id,{type:'resolve'});
  check('악어 함정 탈락과 생존자 우승',t.result.winners[0]===p[1].id);
  const w=GAME_BY_ID.travel,u=w.create(makePlayers(4),{teams:'pair'});
  check('도시 팀전과 거래 순서',u.team && !w.action(u,u.ids[0],{type:'buy'}).ok);
  for(const id of ['pool','flick']){
    const game=GAME_BY_ID[id],st=game.create(p,{}),a=game.bot(st);
    check(id+' 과도한 발사 속도 거부',!game.action(st,p[0].id,{...a,x:100}).ok);
    const copy=JSON.parse(JSON.stringify(st));
    game.action(st,p[0].id,a);game.action(copy,p[0].id,a);
    check(id+' 동일 샷의 최종 위치 일치',JSON.stringify(st.pieces)===JSON.stringify(copy.pieces));
  }
  const seven=deck52().slice(0,7),ev=evaluate7(seven),five=bestFive(seven,ev);
  check('세븐포커 공개 패 7장 중 기존 족보와 같은 5장 강조',five.length===5&&compareEval(ev,evaluate7(five))===0);
}
// 호텔 투어 회귀 검사
{
  const game=GAME_BY_ID.travel;
  const t=game.create(makePlayers(3),{});
  const act=a=>game.action(t,game.actorId(t),a).ok;
  const orig=Math.random;
  try {
    Math.random=()=>0;
    act({type:'roll'});
    check('호텔 투어 · 빈 도시에서 호텔 직접 구입',t.offer===2 && act({type:'build',i:2,level:3}) && t.cash[0]===970 && t.level[2]===3);
    t.cur=1;act({type:'roll'});
    check('호텔 투어 · 방문자에게 임대료 475 부과',t.cash[0]===1445&&t.cash[1]===1125);
    t.cur=0;t.pos[0]=2;act({type:'roll'});act({type:'build',i:4,level:0});
    check('호텔 투어 · 증축은 차액만 지불',act({type:'build',i:4,level:2})&&t.cash[0]===1005);
    t.fest=2;t.cur=2;t.cash[2]=2000;act({type:'roll'});
    check('호텔 투어 · 축제와 구역 효과 합산',t.cash[2]===575&&t.payment===1425);
  } finally { Math.random=orig; }
}
// V13 · 마지막 힌트 전에는 투표할 수 없다
for(const rounds of [2,3]){
  const g=GAME_BY_ID.liar,t=g.create(makePlayers(4),{hintRounds:rounds});
  for(let i=0;i<4;i++)g.action(t,g.actorId(t),{type:'confirm'});
  let ok=true;
  for(let k=0;k<4*rounds;k++){
    const pid=g.actorId(t);
    ok=ok && t.phase==='hint' && t.hintLap===1+Math.floor(k/4) && !g.action(t,pid,{type:'vote',target:t.ids[0]}).ok;
    g.action(t,pid,{type:'hint',text:'단서'+k});
  }
  check('라이어 4인 '+rounds+'바퀴 후 투표 및 각자 동일 횟수',ok&&t.phase==='vote'&&t.ids.every(id=>t.hints.filter(h=>h.pid===id).length===rounds));
}
{
  const g=GAME_BY_ID.croc,t=g.create(makePlayers(6),{});
  const counts=[];
  while(t.phase!=='done'){
    counts.push(t.count);
    const pid=g.actorId(t);
    g.action(t,pid,{type:'tooth',i:t.secret});
    g.action(t,pid,{type:'resolve'});
  }
  check('악어 6인전 탈락 때마다 이빨 축소, 최소 6개',counts.join(',')==='12,10,8,6,6');
}
// ---------- 결과 공개 ----------
const summary = { total: results.length, passed: results.length - failed, failed, results };
window.__testResult = summary;
document.getElementById('out').textContent = results.map((r) => `${r.ok ? '✅' : '❌'} ${r.name}${r.ok ? '' : ' — ' + r.detail}`).join('\n') + `\n\n총 ${summary.total}개 · 통과 ${summary.passed} · 실패 ${summary.failed}`;
window.__done = true;
