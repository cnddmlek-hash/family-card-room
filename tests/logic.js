// logic.js — 브라우저에서 실행하는 로직 스모크 테스트 (Node 없이 동작)
// tests/logic.html 에서 import 되고, 결과를 window.__testResult 로 공개한다.
import { evalSeotda, judgeSeotda, seotdaLabel } from '../src/games/seotda.js';
import { evaluate7, compareEval } from '../src/games/holdem.js';
import { scoreHwatu } from '../src/games/gostop.js';
import { GAMES, GAME_BY_ID } from '../src/games/index.js';
import * as wallet from '../src/wallet.js';
import { qrMatrix } from '../src/qr.js';
import { HWATU } from '../src/hwatu.js';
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
  eq('표준 52장 덱', deck52().length, 52);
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

  // 고스톱: 상대 손패 미노출
  const gs = GAME_BY_ID.gostop;
  const st2 = gs.create(players.slice(0, 2), { unit: 100, balances: balancesFor(players) });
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
