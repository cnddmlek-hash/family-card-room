// app.js — 가족 카드방 메인 컨트롤러 (로비 · 지갑 · 게임 진행 · 온라인 방 · 결과 정산)
import { esc, fmt, uid, timeAgo, BOT_PROFILES, logHtml, shuffle, pickBotProfile } from './core.js';
import { toast, showModal, closeAllModals, hasOpenModal, closeTopModal } from './ui.js';
import * as audio from './audio.js';
import * as wallet from './wallet.js';
import { GAMES, GAME_BY_ID, GAME_CATS } from './games/index.js';
import { cycleSortMode, sortModeLabel } from './cardsort.js';
import { loadDisabled, saveDisabled, normalizeDisabled, isDisabledGame, toggleDisabled, visibleGames, countDisabled, DISABLED_MSG } from './gamemanage.js';
import { qrSVG } from './qr.js';
import { getHwatu, hwatuSVG } from './hwatu.js';
import { pCard } from './cards.js';
import { createRoomOverWs, joinRoomOverWs, describeNetError } from './net.js';
import * as api from './api.js';
import * as srv from './server.js';

const BOT_STACK = 50000;
const MAX_ROOM = 20;          // 자리·온라인 방 최대 인원 (정원 20명)
const SEATS_KEY = 'fcr_seats_v1';
const WINS_KEY = 'fcr_wins_v1';

const S = {
  screen: 'lobby',        // 'lobby' | 'game'
  tab: 'local',           // 로비 탭: 'local' | 'online'
  mode: 'local',          // 'local' | 'host' | 'guest'
  gameCat: 'all',         // fcr-v9: 로비 카테고리 칩 ('all' | '화투' | '트럼프' | '보드·퍼즐' | '파티·퀴즈')
  disabledGames: [],      // fcr-v10: 은행장이 꺼 둔 게임 id 목록 (localStorage fcr_disabled_games_v1)
  local: { seats: [], wins: {}, seq: 1 },
  online: null,           // { code, hostApi|guestApi, meId, players:[], wins:{} }
  session: null,
  curtain: false,
  loadingModal: null,
};
let sidSeq = 0;
let walletModalCtx = null;
let walletTab = 'wallet'; // 'wallet' | 'banker'
let bankerVerified = false;
let gmVerified = false;   // fcr-v10: 게임 관리(켜기/끄기) PIN 확인 여부
let gmViewMode = 'all';   // fcr-v10: 게임 관리 목록 보기 ('all' | 'cat')
let gmCtx = null;         // fcr-v10: 열려 있는 게임 관리 모달
const $ = (sel, root = document) => root.querySelector(sel);

// ============================================================
// 로컬 자리(좌석) · 멤버
// ============================================================
function loadLocal() {
  let seats = [], wins = {}, seq = 1;
  try { const raw = JSON.parse(localStorage.getItem(SEATS_KEY) || '{}'); seats = Array.isArray(raw.seats) ? raw.seats : []; seq = raw.seq || 1; } catch (e) { /* ignore */ }
  try { wins = JSON.parse(localStorage.getItem(WINS_KEY) || '{}') || {}; } catch (e) { /* ignore */ }
  seats = seats.filter((s) => s && (s.bot || (s.accountId && wallet.getAccount(s.accountId))));
  S.local = { seats, wins, seq };
  S.disabledGames = loadDisabled(localStorage, validGameIds());
}
function saveLocal() {
  try {
    localStorage.setItem(SEATS_KEY, JSON.stringify({ seats: S.local.seats, seq: S.local.seq }));
    localStorage.setItem(WINS_KEY, JSON.stringify(S.local.wins));
  } catch (e) { /* ignore */ }
}
function localMembers() {
  return S.local.seats.map((s) => {
    if (s.bot) return { id: s.id, name: s.bot.name, emoji: s.bot.emoji, isBot: true, accountId: null };
    const a = wallet.getAccount(s.accountId);
    return a ? { id: s.id, name: a.name, emoji: a.emoji, isBot: false, accountId: a.id } : null;
  }).filter(Boolean);
}
function nextSeatId() { return 's' + (S.local.seq++); }
function addSeatForAccount(accountId) {
  if (!wallet.getAccount(accountId)) return false;
  if (S.local.seats.length >= MAX_ROOM) { toast(`자리는 최대 ${MAX_ROOM}명까지예요`, 'warn'); return false; }
  if (S.local.seats.some((s) => s.accountId === accountId)) { toast('이미 앉아 있는 아이디예요', 'warn'); return false; }
  S.local.seats.push({ id: nextSeatId(), accountId });
  saveLocal();
  return true;
}
function addBotLocal() {
  if (S.local.seats.length >= MAX_ROOM) { toast(`자리는 최대 ${MAX_ROOM}명까지예요`, 'warn'); return false; }
  const used = new Set(S.local.seats.filter((s) => s.bot).map((s) => s.bot.name));
  const prof = pickBotProfile(used);
  S.local.seats.push({ id: nextSeatId(), bot: { name: prof.name, emoji: prof.emoji } });
  saveLocal();
  return true;
}
// 🤖 봇 다시 뽑기: 기존 봇을 모두 빼고 같은 수만큼 새 이름·새 이모지로 다시 채운다
function rerollBotsLocal() {
  const n = S.local.seats.filter((s) => s.bot).length;
  if (!n) return 0;
  S.local.seats = S.local.seats.filter((s) => !s.bot);
  for (let i = 0; i < n; i++) addBotLocal();
  saveLocal();
  return n;
}
function addBotHost() {
  if (!S.online) return false;
  if (S.online.players.length >= MAX_ROOM) { toast(`방 인원은 최대 ${MAX_ROOM}명까지예요`, 'warn'); return false; }
  const used = new Set(S.online.players.filter((p) => p.isBot).map((p) => p.name));
  const prof = pickBotProfile(used);
  let n = 1; while (S.online.players.some((p) => p.id === 'bot' + n)) n++;
  S.online.players.push({ id: 'bot' + n, name: prof.name, emoji: prof.emoji, handle: '', coins: BOT_STACK, isHost: false, isBot: true, connected: true });
  broadcastRoom();
  return true;
}
function rerollBotsHost() {
  if (!S.online) return 0;
  const n = S.online.players.filter((p) => p.isBot).length;
  if (!n) return 0;
  S.online.players = S.online.players.filter((p) => !p.isBot);
  for (let i = 0; i < n; i++) addBotHost();
  broadcastRoom();
  return n;
}
function participants() {
  if (S.mode === 'local') return localMembers();
  if (S.online) return S.online.players.filter((p) => p.isHost || p.isBot || p.connected);
  return [];
}
function memberCoins(m) {
  if (m.isBot) return m.coins ?? BOT_STACK;
  if (S.mode === 'local') return wallet.balanceOf(m.accountId);
  if (m.isHost) return wallet.getActive() ? wallet.getActive().balance : 0;
  return m.coins ?? 0;
}
function localWins(accountId) { return S.local.wins[accountId] || { total: 0, byGame: {} }; }
function onlineWins(pid) { return (S.online && S.online.wins && S.online.wins[pid]) || { total: 0, byGame: {} }; }

// ============================================================
// 상단 바
// ============================================================
function renderTopbar() {
  const acc = wallet.getActive();
  const muted = audio.isMuted();
  const sp = srv.statusInfo();
  const bar = $('#topbar');
  bar.innerHTML = `
    <button class="brand" data-top="home"><span class="brand-emoji">🎲</span><span class="brand-name">놀이방</span></button>
    <div class="top-right">
      <button class="srv-pill srv-${sp.cls}" data-top="server" title="서버 연결 상태 · 눌러서 설정" aria-label="서버 연결 상태: ${sp.text}">${sp.text}</button>
      <button class="sound-btn" data-top="sound" aria-label="${muted ? '효과음 켜기' : '효과음 끄기'}" title="${muted ? '효과음 꺼짐' : '효과음 켜짐'}">${muted ? '🔇' : '🔊'}</button>
      <button class="coin-chip" data-top="wallet" aria-label="지갑 열기">
        <span class="coin-av">${acc ? esc(acc.emoji) : '🙂'}</span>
        <span class="coin-txt"><b>${acc ? esc(acc.name) : '손님'}</b><i>🪙 ${acc ? fmt(acc.balance) : 0}</i></span>
        <span class="btn-wallet">지갑</span>
      </button>
    </div>`;
  bar.onclick = (e) => {
    const t = e.target.closest('[data-top]');
    if (!t) return;
    if (t.dataset.top === 'wallet') openWalletModal();
    else if (t.dataset.top === 'server') openServerModal();
    else if (t.dataset.top === 'sound') {
      const nowMuted = audio.toggleMuted();
      renderTopbar();
      if (!nowMuted) audio.play('bonus');
      toast(nowMuted ? '🔇 효과음을 껐어요' : '🔊 효과음을 켰어요', 'info', 1400);
    }
    else if (t.dataset.top === 'home') { if (S.screen === 'game') confirmBackToLobby(); else if (S.tab !== (S.mode === 'local' ? 'local' : 'online')) { S.tab = S.mode === 'local' ? 'local' : 'online'; renderLobby(); } }
  };
}

// ============================================================
// 로비 렌더
// ============================================================
// v11 기기별 보기 설정. 계정, 게임 규칙, 온라인 방 정보와 분리.
const prefKey = 'fcr_display_v11';
const prefs = { stars:[], recent:[], counts:{}, large:false, safe:false, focus:false, voice:false, aim:false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(prefKey)||'{}')); } catch {}
function saveDisplay(){
  try { localStorage.setItem(prefKey,JSON.stringify(prefs)); } catch {}
  document.body.classList.toggle('vx-large',prefs.large);
  document.body.classList.toggle('vx-focus',prefs.focus);
}
let lobbyY=0;
function entering(id){
  if(S.screen==='lobby')lobbyY=window.scrollY;
  prefs.recent=[id,...prefs.recent.filter(k=>k!==id)].slice(0,6);
  prefs.counts[id]=(prefs.counts[id]||0)+1;
  saveDisplay();
  window.scrollTo(0,0);
}
function displayOptions(){
  const options={large:'부모님 모드 · 큰 글씨와 버튼, 느린 봇',voice:'내 차례 음성 안내',safe:'올인·스톱·고액 송금 전 확인',aim:'오목 두 번 눌러 착수',focus:'집중 모드 · 채팅과 기록 접기'};
  const m=showModal({title:'화면 및 조작 설정',body:Object.entries(options).map(([k,label])=>
    `<label class="vx-setting"><input type="checkbox" data-display="${k}" ${prefs[k]?'checked':''}>${label}</label>`).join('')+'<p>이 기기에 저장됩니다. 고스톱 속도는 게임 설정에서 따로 조절하세요. 고액 송금 기준은 50,000코인입니다.</p>'});
  m.body.onchange=e=>{
    const k=e.target.dataset.display;if(!Object.hasOwn(options,k))return;
    prefs[k]=e.target.checked;saveDisplay();
    if(S.screen==='game'){if(k==='focus'){delete S.session.logsOpen;delete S.session.chatOpen}renderGameScreen()}
  };
}
function renderLobby() {
  S.screen = 'lobby';
  if (S.mode !== 'local') S.tab = 'online';
  renderTopbar();
  const scr = $('#screen');
  const tab = S.mode === 'local' ? S.tab : 'online';
  const chatFocus = captureChatFocus();
  const cat = S.gameCat || 'all';
  const disabled = effectiveDisabled();
  const manager = canManageGames();
  const visibleAll = visibleGames(GAMES, disabled, manager);
  const shownGames = cat === 'all' ? visibleAll : cat==='popular' ? visibleAll.filter(g=>prefs.counts[g.id]).sort((a,b)=>prefs.counts[b.id]-prefs.counts[a.id]) :
    ['stars','recent'].includes(cat) ? prefs[cat].map(id=>visibleAll.find(g=>g.id===id)).filter(Boolean) : visibleAll.filter((g) => g.cat === cat);
  scr.innerHTML = `
    <div class="lobby">
      <section class="hero">
        <div class="hero-title">🎲 놀이방</div>
        <div class="hero-sub">가족끼리 즐기는 ${GAMES.length}가지 게임! 한 기기에서 돌려가며, 또는 각자 폰으로 실시간으로! 가족 아이디와 코인 지갑까지 있어요.</div>
        <div class="mode-tabs" role="tablist">
          <button class="mode-tab ${tab === 'local' ? 'on' : ''}" data-lobby="tab-local" role="tab">🏠 한 기기에서 <small>패스 & 플레이</small></button>
          <button class="mode-tab ${tab === 'online' ? 'on' : ''}" data-lobby="tab-online" role="tab">🌐 각자 폰으로 <small>온라인 방</small></button>
        </div>
      </section>
      <div class="lobby-grid">
        <section class="panel room-panel" id="room-panel">
          ${tab === 'local' ? localRoomHtml() : onlineRoomHtml()}
        </section>
        <section class="panel games-panel">
          <div class="panel-title"><span>🎮 게임 고르기</span><span class="pt-right">${manager ? '<button type="button" class="btn btn-peach sm gm-open-btn" data-lobby="gamemanage">🎛️ 게임 관리</button>' : ''}<small>${S.mode === 'guest' ? '방장이 게임을 골라요!' : `탭해서 시작! (${shownGames.length}/${GAMES.length})`}</small></span></div>
          <div class="vx-tools">
            ${[['stars','⭐ 즐겨찾기'],['recent','최근'],['popular','인기']].map(([key,title])=>`<button class="chip-btn ${cat===key?'sel':''}" data-lobby="cat" data-cat="${key}">${title}</button>`).join('')}
            ${S.mode!=='guest'?'<button class="chip-btn" data-lobby="random">🎲 랜덤</button>':''}
            <button class="chip-btn" data-lobby="display">⚙ 설정</button>
          </div>
          <div class="cat-chips" role="tablist" aria-label="게임 카테고리">
            <button type="button" class="cat-chip ${cat === 'all' ? 'on' : ''}" data-lobby="cat" data-cat="all">전체 ${visibleAll.length}</button>
            ${GAME_CATS.map((c) => `<button type="button" class="cat-chip ${cat === c ? 'on' : ''}" data-lobby="cat" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
          ${!manager && disabled.length ? `<div class="hint-box gm-info-hint">🛠 지금 ${countDisabled(disabled)}개 게임은 관리자가 잠시 꺼 두었어요.</div>` : ''}
          <div class="games-grid">
            ${shownGames.length ? shownGames.map((g) => {
              const persons = S.mode === 'local' ? localMembers().length : (S.online ? S.online.players.length : 0);
              const enough = persons >= g.minPlayers;
              const off = isDisabledGame(disabled, g.id);
              return `<button class="game-card ${S.mode === 'guest' ? 'locked' : ''} ${enough ? '' : 'need-more'} ${off ? 'off' : ''}" data-game="${g.id}" data-theme="${esc(g.cat)}" ${S.mode === 'guest' ? 'disabled' : ''}>
                <span class="gc-top"><span class="gc-emoji">${g.emoji}</span><span class="gc-tag">${g.minPlayers}~${g.maxPlayers}명${g.betting ? ' · 코인' : ''}</span>${off ? '<span class="gc-off">꺼짐</span>' : ''}${g.badge ? `<span class="gc-new">${esc(g.badge)}</span>` : ''}</span>
                <span class="gc-name">${esc(g.name)}</span>
                <span class="gc-desc">${esc(g.tagline)}</span>
              </button>`;
            }).join('') : '<div class="hint-box">게임이 없어요. 시작 설정에서 ⭐를 눌러 즐겨찾기에 추가하세요. 최근·인기는 이 기기의 플레이 기록을 사용해요.</div>'}
          </div>
        </section>
      </div>
    </div>`;
  scr.onclick = onLobbyClick;
  restoreChatBar(chatFocus);
}

function localRoomHtml() {
  const seats = S.local.seats;
  const rows = seats.map((s, i) => {
    if (s.bot) {
      return `<div class="seat-row bot">
        <span class="seat-num">${i + 1}</span><span class="seat-av">${esc(s.bot.emoji)}</span>
        <span class="seat-info"><b>${esc(s.bot.name)}</b><i>AI 봇</i></span>
        <span class="seat-coins">🤖</span>
        <button class="icon-btn" data-lobby="seat-remove" data-id="${s.id}" aria-label="빼기">✕</button>
      </div>`;
    }
    const a = wallet.getAccount(s.accountId);
    if (!a) return '';
    const w = localWins(a.id);
    return `<div class="seat-row">
      <span class="seat-num">${i + 1}</span><span class="seat-av">${esc(a.emoji)}</span>
      <span class="seat-info"><b>${esc(a.name)}${wallet.isBanker(a.id) ? ' <span class="banker-badge" title="은행장">🏦</span>' : ''}</b><i>@${esc(a.handle)}${a.pin ? ' 🔒' : ''}${w.total ? ` · 🏆 ${w.total}승` : ''}</i></span>
      <span class="seat-coins">🪙 ${fmt(a.balance)}</span>
      <button class="icon-btn" data-lobby="seat-remove" data-id="${s.id}" aria-label="빼기">✕</button>
    </div>`;
  }).join('');
  const needMore = seats.length < 2;
  return `
    ${serverBannerHtml()}
    <div class="panel-title"><span>👨‍👩‍👧‍👦 우리 가족 자리</span><small>${seats.length}/${MAX_ROOM}명</small></div>
    <div class="seat-list">${rows || `<div class="empty-note">아직 앉은 사람이 없어요. 가족 계정을 앉혀 주세요!</div>`}</div>
    ${needMore ? `<div class="hint-box">💡 2명 이상 앉혀 주세요. AI 봇을 추가하면 혼자서도 바로 놀 수 있어요!</div>` : ''}
    <div class="btn-row room-btns">
      <button class="btn btn-primary" data-lobby="seat-add">＋ 가족 계정 앉히기</button>
      <button class="btn btn-sage" data-lobby="bot-add">🤖 AI 봇 추가</button>
      ${seats.some((s) => s.bot) ? '<button class="btn btn-peach" data-lobby="bot-reroll">🎲 봇 다시 뽑기</button>' : ''}
    </div>
    <div class="room-foot">
      <button class="btn btn-ghost" data-lobby="wallet">💰 지갑 · 코인 나누기</button>
      <button class="btn btn-ghost" data-lobby="tab-online">🌐 각자 폰으로 같이 하기 →</button>
    </div>`;
}

function serverBannerHtml() {
  if (!srv.isOnline() || srv.isLoggedIn()) return '';
  const hasLocal = wallet.accounts().length > 0 || wallet.localBackupList().length > 0;
  if (!hasLocal) return '';
  return `<div class="hint-box good srv-banner">🟢 놀이방 서버에 연결됐어요! 기존 계정을 서버에 등록하면 폰·태블릿에서 같은 계정·코인으로 이어서 써요.
    <div class="btn-row"><button type="button" class="btn btn-primary sm" data-lobby="server-migrate">📦 기존 계정 서버에 등록/로그인</button></div></div>`;
}

function onlineRoomHtml() {
  if (!S.online) {
    const logged = srv.isLoggedIn();
    return `
      ${serverBannerHtml()}
      <div class="panel-title"><span>🌐 각자 폰으로 온라인 방</span><small>${srv.isOnline() ? '서버 연결됨' : '오프라인'}</small></div>
      <p class="panel-desc">방을 만들면 <b>6자리 코드</b>와 <b>카톡 공유 링크·QR</b>이 생겨요. 가족이 각자 폰으로 링크를 누르면 같은 판에 들어와요!</p>
      <div class="btn-row"><button class="btn btn-primary big" data-lobby="online-create">🌐 새 방 만들기</button></div>
      <div class="join-row">
        <input id="join-code-input" type="text" maxlength="6" placeholder="방 코드 6자리 (예: ABC234)" autocapitalize="characters" autocomplete="off">
        <button class="btn btn-sage" data-lobby="online-join">참여</button>
      </div>
      <div class="hint-box">${srv.isOnline()
        ? (logged ? '💡 놀이방 서버를 거쳐 연결돼요. 폰·태블릿 어디서든 방 코드만 알면 들어와요!' : '🔐 온라인 방은 놀이방 서버에 로그인해야 만들어요. 💰 지갑에서 닉네임/아이디 + 4자리 숫자 코드(PIN)로 로그인해 주세요.')
        : '⚪ 지금은 오프라인 모드예요. 온라인 방은 놀이방 서버에 연결됐을 때 만들 수 있어요. 지금은 한 기기에서 돌려가며 즐겨 주세요!'}</div>
      ${savedRoomBannerHtml()}`;
  }
  const o = S.online;
  const isHost = S.mode === 'host';
  const link = roomLink(o.code);
  const players = o.players.map((p) => {
    const w = onlineWins(p.id);
    return `<div class="seat-row ${p.connected === false ? 'out' : ''}">
      <span class="seat-av">${esc(p.emoji)}</span>
      <span class="seat-info"><span class="seat-name-row"><b>${esc(p.name)}</b>${(o.bankerId || 'host') === p.id ? ' <span class="banker-badge" title="은행장">🏦</span>' : ''}${p.isHost ? '<span class="mini-tag">방장</span>' : ''}${p.isBot ? '<span class="mini-tag">AI 봇</span>' : ''}${p.id === o.meId ? '<span class="mini-tag me">나</span>' : ''}</span>
        <i>${p.handle ? '@' + esc(p.handle) + ' · ' : ''}🪙 ${fmt(p.coins ?? 0)}${w.total ? ` · 🏆 ${w.total}승` : ''}</i></span>
      ${isHost && p.isBot ? `<button class="icon-btn" data-lobby="bot-remove" data-id="${p.id}" aria-label="봇 빼기">✕</button>` : `<span class="seat-coins">${p.isHost ? '👑' : p.isBot ? '🤖' : '📱'}</span>`}
    </div>`;
  }).join('');
  return `
    <div class="panel-title"><span>🌐 온라인 방 ${isHost ? '(내가 방장)' : '(참여 중)'}</span><small>${o.players.length}/${MAX_ROOM}명</small></div>
    <div class="room-code-box">
      <div class="rc-label">방 코드 <small>(탭하면 코드만 복사)</small></div>
      <button type="button" class="rc-code rc-copy" data-lobby="copy-code" aria-label="방 코드 ${esc(o.code)} 복사" title="탭해서 방 코드만 복사">${o.code.split('').map((c) => `<span>${c}</span>`).join('')}</button>
      <div class="btn-row">
        <button class="btn btn-primary sm" data-lobby="copy-link">📋 링크 복사</button>
        <button class="btn btn-sage sm" data-lobby="share-link">💬 카톡으로 공유</button>
      </div>
    </div>
    <div class="qr-row">
      <div class="qrbox">${qrSVG(link, { quiet: 2 })}</div>
      <div class="qr-note">가족 폰 카메라나 피클 앱으로<br>QR을 찍으면 바로 들어와요!</div>
    </div>
    <div class="seat-list">${players}</div>
    ${isHost ? `<div class="btn-row room-btns">
        <button class="btn btn-sage" data-lobby="bot-add">🤖 AI 봇 추가</button>
        ${o.players.some((p) => p.isBot) ? '<button class="btn btn-peach" data-lobby="bot-reroll">🎲 봇 다시 뽑기</button>' : ''}
        <button class="btn btn-peach" data-lobby="bonus">👑 방장 보너스</button>
      </div>` : `<div class="hint-box">💡 ${S.session && S.screen === 'game' ? '' : '방장님이 게임을 고르면 자동으로 시작돼요!'}</div>`}
    <div class="room-foot">
      <button class="btn btn-ghost" data-lobby="banker">🏦 은행장 · 잔액 수정</button>
      <button class="btn btn-ghost" data-lobby="wallet">💰 지갑 · 코인 나누기</button>
      <button class="btn btn-ghost danger" data-lobby="leave-room">🚪 ${isHost ? '방 닫기' : '방 나가기'}</button>
    </div>
    ${chatBarHtml()}`;
}

function roomLink(code) {
  return `${location.origin}${location.pathname}?room=${code}`;
}
function savedRoomBannerHtml() {
  const sr = loadSavedRoom();
  if (!sr) return '';
  return `<div class="hint-box good">🔁 이전에 들어와 있던 방 <b>${esc(sr.code)}</b>${sr.role === 'host' ? ' (내가 방장)' : ''}이(가) 있어요. <button type="button" class="btn btn-peach sm" data-lobby="restore-room">이전 방으로 복귀</button></div>`;
}
// 초대 메시지: 방 코드 + 링크를 함께 복사/공유 (#14)
function roomInviteText(code) {
  return `🎲 놀이방 초대!\n방 코드: ${code}\n👉 ${roomLink(code)}`;
}

function onLobbyClick(e) {
  const t = e.target.closest('[data-lobby],[data-game]');
  if (!t) return;
  if (t.dataset.game) { openGameStartModal(t.dataset.game); return; }
  const cmd = t.dataset.lobby;
  if(cmd==='display'){displayOptions();return}
  if(cmd==='random'){
    const list=GAMES.filter(g=>!gameIsDisabled(g.id)&&participants().length>=g.minPlayers);
    if(list.length)openGameStartModal(list[Math.floor(Math.random()*list.length)].id);else toast('참가자를 추가하세요');
    return;
  }
  if (cmd === 'cat') { S.gameCat = t.dataset.cat || 'all'; renderLobby(); return; }
  if (cmd === 'tab-local') { S.tab = 'local'; renderLobby(); }
  else if (cmd === 'tab-online') { S.tab = 'online'; renderLobby(); }
  else if (cmd === 'seat-add') modalAccountPicker();
  else if (cmd === 'bot-add') { if (S.mode === 'host') { if (addBotHost()) { toast('🤖 AI 봇이 들어왔어요!'); renderLobby(); } } else if (addBotLocal()) { toast('🤖 AI 봇이 앉았어요!'); renderLobby(); } }
  else if (cmd === 'bot-remove') { if (S.mode === 'host' && S.online) { S.online.players = S.online.players.filter((p) => p.id !== t.dataset.id); broadcastRoom(); renderLobby(); } }
  else if (cmd === 'bot-reroll') {
    if (S.mode === 'host') { const n = rerollBotsHost(); if (n) { toast(`🎲 봇 ${n}명을 새 이름으로 다시 뽑았어요!`); renderLobby(); } }
    else if (S.mode === 'local') { const n = rerollBotsLocal(); if (n) { toast(`🎲 봇 ${n}명을 새 이름으로 다시 뽑았어요!`); renderLobby(); } }
  }
  else if (cmd === 'seat-remove') { S.local.seats = S.local.seats.filter((s) => s.id !== t.dataset.id); saveLocal(); renderLobby(); }
  else if (cmd === 'wallet') openWalletModal();
  else if (cmd === 'banker') { openWalletModal(); tryOpenBankerTab(); }
  else if (cmd === 'gamemanage') { openGameManagerModal(); }
  else if (cmd === 'online-create') createOnlineRoom();
  else if (cmd === 'online-join') { const inp = $('#join-code-input'); const code = (inp ? inp.value : '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 6) { toast('방 코드 6자리를 입력해 주세요', 'warn'); return; } joinOnlineRoom(code); }
  else if (cmd === 'copy-link') copyText(roomInviteText(S.online.code), '초대 메시지(방 코드+링크)를 복사했어요! 카톡에 붙여넣으세요 📋');
  else if (cmd === 'share-link') shareLink(roomInviteText(S.online.code));
  else if (cmd === 'copy-code') { copyText(S.online.code, `방 코드 복사 완료! (${S.online.code})`); audio.play('coin', 0); }
  else if (cmd === 'restore-room') { const sr = loadSavedRoom(); if (sr) restoreSavedRoom(sr); }
  else if (cmd === 'server-migrate') openMigrateModal();
  else if (cmd === 'bonus') openBonusModal();
  else if (cmd === 'leave-room') modalConfirm({ title: S.mode === 'host' ? '방을 닫을까요?' : '방에서 나갈까요?', text: S.mode === 'host' ? '들어와 있는 가족들의 연결이 끊겨요.' : '다시 들어오려면 방 코드가 필요해요.', okLabel: S.mode === 'host' ? '방 닫기' : '나가기', onOk: () => leaveOnlineRoom() });
}

function copyText(text, okMsg = '복사했어요!') {
  const done = () => toast(okMsg, 'good');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { toast('복사가 안 됐어요. 길게 눌러 복사해 주세요.', 'warn'); }
  ta.remove();
}
function shareLink(text) {
  if (navigator.share) {
    navigator.share({ title: '🎲 놀이방 초대!', text }).catch(() => { /* 취소 */ });
  } else copyText(text, '초대 문구를 복사했어요! 카톡에 붙여넣으세요 📋');
}

// ============================================================
// 온라인 방 만들기 / 참여 / 나가기
// ============================================================
// fcr-v16: opts.onCancel 을 주면 로딩창에 '취소하고 로비로' 버튼이 붙는다 (기존 호출은 그대로)
function showLoading(text, opts = {}) {
  closeLoading();
  const cancelHtml = opts.onCancel ? `<button type="button" class="btn btn-ghost loading-cancel" data-loading-cancel>${esc(opts.cancelLabel || '취소하고 로비로')}</button>` : '';
  const m = showModal({ title: opts.title || '잠시만요…', emoji: '⏳', body: `<div class="loading-box"><div class="spinner"></div><p>${esc(text)}</p>${cancelHtml}</div>`, dismissible: false });
  S.loadingModal = m;
  if (opts.onCancel) {
    const b = m.body.querySelector('[data-loading-cancel]');
    if (b) b.addEventListener('click', () => { try { opts.onCancel(); } catch (e) { console.error(e); } });
  }
}
function closeLoading() { if (S.loadingModal) { S.loadingModal.close(); S.loadingModal = null; } }

function hostProfile() {
  const a = wallet.getActive();
  return { id: 'host', name: a ? a.name : '방장', emoji: a ? a.emoji : '👑', handle: a ? a.handle : '', coins: a ? a.balance : 0, isHost: true, isBot: false, connected: true };
}

// 닉네임·이모지를 바꾸면 온라인 방의 내 참가자 칸도 바로 새 프로필로 (호스트는 방 전체에 방송)
function refreshMyProfileInRoom() {
  if (!S.online) return;
  const acc = wallet.getActive(); if (!acc) return;
  const meP = S.online.players.find((p) => p.id === S.online.meId);
  if (meP) { meP.name = acc.name; meP.emoji = acc.emoji; }
  if (S.mode === 'host') broadcastRoom();
}

// ---------- 온라인 방 기억 (#16): 탭을 잠시 비우거나 새로고침해도 그 방으로 돌아온다 ----------
const ROOM_KEY = 'fcr_active_room_v1';
function loadSavedRoom() {
  try {
    const r = JSON.parse(localStorage.getItem(ROOM_KEY) || 'null');
    if (r && r.code && (Date.now() - (r.updatedAt || 0)) < 24 * 3600 * 1000) return r;
  } catch (e) { /* ignore */ }
  return null;
}
function saveRoom(patch) {
  try {
    const cur = loadSavedRoom() || {};
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    // fcr-v16: 자동 복귀를 멈춰 둔(autoRestore:false) 방이라도, 실제로 다시 들어가면 자동 복귀를 되살린다
    if (patch.autoRestore !== false) next.autoRestore = true;
    localStorage.setItem(ROOM_KEY, JSON.stringify(next));
  } catch (e) { /* ignore */ }
}
// fcr-v16: 이번 자동 복귀만 멈춤 — 기록은 남겨 로비의 '이전 방으로 복귀' 버튼으로 수동 재시도 가능 (updatedAt 유지)
function markSavedRoomNoAutoRestore(code) {
  try {
    const r = JSON.parse(localStorage.getItem(ROOM_KEY) || 'null');
    if (r && r.code && (!code || r.code === code)) {
      localStorage.setItem(ROOM_KEY, JSON.stringify({ ...r, autoRestore: false }));
    }
  } catch (e) { /* ignore */ }
}
function clearSavedRoom() { try { localStorage.removeItem(ROOM_KEY); } catch (e) { /* ignore */ } }

function roomWsHandlers() {
  return {
    onMessage: (msg) => onRoomMessage(msg),
    onClose: (info) => onRoomConnClosed(info),
  };
}

// 앱 안에서 쓰는 참가자 id → 서버 계정 id
function playerAccountId(p) {
  if (!p || p.isBot) return null;
  if (p.isHost) {
    if (S.online && S.online.hostAccountId) return S.online.hostAccountId;
    const a = wallet.getActive();
    return a ? a.id : null;
  }
  return p.id;
}

// 서버 계정 미러(지갑) → 온라인 방 참가자 코인 미러
function syncOnlinePlayerCoins() {
  if (!S.online || !srv.isOnline()) return;
  for (const p of S.online.players) {
    if (p.isBot) continue;
    const accId = playerAccountId(p);
    const a = accId ? wallet.getAccount(accId) : null;
    if (a) p.coins = a.balance;
  }
}

function attachHostConn(conn, joined) {
  const o = S.online;
  o.conn = conn;
  o.hostAccountId = (joined && joined.room && joined.room.hostId) || (joined && joined.you && joined.you.playerId) || o.hostAccountId;
  o.hostApi = {
    transport: 'ws',
    send(playerId, msg) { conn.relay(msg, playerId); },
    broadcast(msg) { conn.relay(msg); },
    destroy() { try { conn.close(); } catch (e) { /* ignore */ } },
    isAlive() { return conn.isOpen(); },
  };
  o.guestApi = null;
  o.meId = 'host';
  o.code = (joined && joined.room && joined.room.code) || o.code;
}

function attachGuestConn(conn, joined) {
  const o = S.online;
  o.conn = conn;
  if (joined && joined.room && joined.room.hostId) o.hostAccountId = joined.room.hostId;
  o.meId = (joined && joined.you && joined.you.playerId) || o.meId;
  o.guestApi = {
    transport: 'ws',
    myPeerId: o.meId,
    send(msg) { conn.relay(msg, o.hostAccountId); },
    isAlive() { return conn.isOpen(); },
    destroy() { try { conn.close(); } catch (e) { /* ignore */ } },
  };
  o.hostApi = null;
}

// 방장이 서버에 저장해 둔 스냅샷({players, wins, bankerId})을 손님 화면에 반영
function applyHostSnapshot(snap) {
  if (!snap || typeof snap !== 'object' || !S.online) return;
  if (Array.isArray(snap.players) && snap.players.length && !S.online.players.length) {
    S.online.players = snap.players.map((p) => ({ ...p }));
  }
  if (snap.wins && typeof snap.wins === 'object') S.online.wins = snap.wins;
  if (snap.bankerId) S.online.bankerId = snap.bankerId;
  if (Array.isArray(snap.disabledGames)) S.online.disabledGames = normalizeDisabled(snap.disabledGames, validGameIds());
}

function saveHostRoomSnap() {
  if (S.mode !== 'host' || !S.online) return;
  const a = wallet.getActive();
  const snapshot = { players: S.online.players, wins: S.online.wins, bankerId: S.online.bankerId || 'host', disabledGames: (S.online.disabledGames || []).slice() };
  saveRoom({
    code: S.online.code, role: 'host', name: a ? a.name : '방장', avatar: a ? a.emoji : '👑', handle: a ? a.handle : '',
    snapshot,
  });
  // 서버에도 스냅샷을 저장해 둔다 → 새로고침·재접속한 손님이 joined.state 로 바로 받는다
  if (S.online.conn && S.online.conn.isOpen && S.online.conn.isOpen()) {
    try { S.online.conn.sendState(snapshot); } catch (e) { /* ignore */ }
  }
}

async function createOnlineRoom() {
  let acc = wallet.getActive();
  if (!acc) { openAccountForm(null, { first: true, onDone: () => createOnlineRoom() }); return; }
  if (S.online && S.mode === 'host') return;
  if (!srv.isOnline() || !srv.isLoggedIn()) { openServerRequiredModal('create'); return; }
  showLoading('온라인 방을 만드는 중…');
  try {
    const { conn, joined } = await createRoomOverWs(api.getToken(), roomWsHandlers());
    const code = joined.room.code;
    S.online = { code, conn: null, hostApi: null, guestApi: null, meId: 'host', players: [hostProfile()], wins: {}, bankerId: 'host', hostAccountId: joined.you.playerId, disabledGames: S.disabledGames.slice() };
    S.mode = 'host'; S.tab = 'online'; S.session = null;
    attachHostConn(conn, joined);
    updateURL(code);
    saveHostRoomSnap();
    closeLoading();
    renderLobby();
    toast('🌐 방이 만들어졌어요! 링크를 가족에게 보내세요 🎉', 'good', 3200);
  } catch (err) {
    closeLoading();
    modalConfirm({ title: '온라인 방을 만들지 못했어요', text: describeNetError(err), okLabel: '확인', hideCancel: true });
  }
}

async function joinOnlineRoom(code) {
  code = String(code || '').toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(code)) { toast('방 코드는 영문·숫자 6자리예요', 'warn'); return; }
  let acc = wallet.getActive();
  if (!acc) { openAccountForm(null, { first: true, onDone: () => joinOnlineRoom(code) }); return; }
  if (!srv.isOnline() || !srv.isLoggedIn()) { openServerRequiredModal('join', code); return; }
  showLoading('방에 들어가는 중…');
  try {
    const { conn, joined } = await joinRoomOverWs(code, api.getToken(), roomWsHandlers());
    if (joined.you.isHost) {
      // 내가 방장인 방으로 돌아왔다 (예: 방장 기기에서 새로고침·재접속)
      const snap = joined.state && typeof joined.state === 'object' ? joined.state : {};
      const hp = hostProfile();
      const players = (Array.isArray(snap.players) ? snap.players : []).map((p) => (p.id === 'host' ? { ...hp, isHost: true, isBot: false, connected: true } : { ...p }));
      if (!players.some((p) => p.id === 'host')) players.unshift(hp);
      S.online = { code, conn: null, hostApi: null, guestApi: null, meId: 'host', players, wins: snap.wins || {}, bankerId: 'host', hostAccountId: joined.you.playerId };
      if (Array.isArray(snap.disabledGames)) S.online.disabledGames = normalizeDisabled(snap.disabledGames, validGameIds());
      S.mode = 'host'; S.tab = 'online'; S.session = null; S.screen = 'lobby';
      attachHostConn(conn, joined);
      updateURL(code);
      saveHostRoomSnap();
      closeLoading();
      renderLobby();
      toast(`🔁 방 ${code}의 방장으로 들어왔어요!`, 'good', 2600);
      return;
    }
    S.online = { code, conn: null, hostApi: null, guestApi: null, meId: joined.you.playerId, players: [], wins: {}, bankerId: 'host', hostAccountId: joined.room.hostId, welcomed: false };
    S.mode = 'guest'; S.tab = 'online'; S.session = null;
    attachGuestConn(conn, joined);
    if (joined.state && typeof joined.state === 'object') applyHostSnapshot(joined.state);
    const a = wallet.getActive();
    conn.relay({ t: 'hello', profile: { handle: a.handle, name: a.name, emoji: a.emoji, balance: a.balance } }, joined.room.hostId);
    // welcome 메시지가 곧 도착 (시간 초과 시 안내)
    setTimeout(() => { if (S.mode === 'guest' && S.online && S.online.conn === conn && !S.online.welcomed) { closeLoading(); toast('방장의 응답이 없어요. 코드를 확인해 주세요.', 'warn', 4000); leaveOnlineRoom(true); } }, 8000);
  } catch (err) {
    closeLoading();
    modalConfirm({ title: '방에 들어가지 못했어요', text: describeNetError(err), okLabel: '확인', hideCancel: true });
  }
}

// 방장(호스트) 연결이 예고 없이 끊겼을 때 → 5분 유예 안에 같은 방·같은 자리로 다시 join
async function reconnectHostRoom(o) {
  if (!o || o.reconnecting || o.leaving || S.online !== o || S.mode !== 'host') return;
  if (!srv.isOnline() || !srv.isLoggedIn()) { toast('방 연결이 끊겼어요. 서버에 다시 로그인한 뒤 복귀해 주세요.', 'warn', 4200); return; }
  o.reconnecting = true;
  const code = o.code;
  toast(`🔁 방 ${code}에 다시 연결 중…`, 'info', 2600);
  let conn = null; let joined = null;
  for (let attempt = 0; attempt < 5 && !conn; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, Math.min(4000, 900 * attempt)));
    if (S.online !== o || o.leaving || S.mode !== 'host') { o.reconnecting = false; return; }
    try {
      const r = await joinRoomOverWs(code, api.getToken(), roomWsHandlers());
      if (!r.joined.you.isHost) { r.conn.close(); throw Object.assign(new Error('방장이 다른 사람으로 바뀌었어요'), { code: 'host_changed' }); }
      conn = r.conn; joined = r.joined;
    } catch (e) {
      const c = String(e && e.code);
      if (c === 'room_not_found' || c === 'ROOM_NOT_FOUND') { o.reconnecting = false; toast('방이 사라졌어요. 새 방을 만들어 주세요.', 'warn', 3600); leaveOnlineRoom(true); return; }
      if (c === 'unauthorized' || c === 'SESSION_INVALID' || c === 'AUTH_REQUIRED') { o.reconnecting = false; leaveOnlineRoom(true); return; }
      if (c === 'host_changed') { o.reconnecting = false; leaveOnlineRoom(true); return; }
    }
  }
  o.reconnecting = false;
  if (!conn || S.online !== o) { if (S.online === o) toast('방 연결이 끊겼어요. 로비의 🔁 이전 방으로 복귀 버튼을 눌러 다시 들어와 주세요.', 'warn', 4500); return; }
  attachHostConn(conn, joined);
  onServerRoomEvent(joined.room);
  toast(`✅ 방 ${code}에 다시 연결됐어요!`, 'good', 2400);
  if (S.session && S.screen === 'game') { try { hostSync(S.session); } catch (e) { /* ignore */ } }
  broadcastRoom();
  renderLobbySafe();
}

// 손님 연결이 예고 없이 끊겼을 때(탭 전환·잠자기 등) → 같은 자리로 자동 재접속
async function reconnectGuestRoom(o) {
  if (!o || o.reconnecting || o.leaving || S.online !== o || S.mode !== 'guest') return;
  if (!srv.isOnline() || !srv.isLoggedIn()) { o.reconnecting = false; return; }
  o.reconnecting = true;
  const code = o.code;
  toast(`🔁 방 ${code}에 다시 연결 중…`, 'info', 2600);
  let ok = false;
  for (let attempt = 0; attempt < 5 && !ok; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, Math.min(4000, 900 * attempt)));
    if (S.online !== o || S.mode !== 'guest' || o.leaving) { o.reconnecting = false; return; }
    try {
      const { conn, joined } = await joinRoomOverWs(code, api.getToken(), roomWsHandlers());
      if (joined.you.isHost) { conn.close(); o.reconnecting = false; leaveOnlineRoom(true); toast('방장이 다른 분으로 바뀌었어요. 다시 들어와 주세요.', 'warn', 3600); return; }
      attachGuestConn(conn, joined);
      o.welcomed = false;
      o.hostAccountId = (joined.room && joined.room.hostId) || o.hostAccountId;
      if (joined.state && typeof joined.state === 'object') applyHostSnapshot(joined.state);
      const a = wallet.getActive();
      conn.relay({ t: 'hello', profile: { handle: a.handle, name: a.name, emoji: a.emoji, balance: a.balance } }, o.hostAccountId);
      ok = true;
    } catch (e) {
      const c = String(e && e.code);
      if (c === 'room_not_found' || c === 'ROOM_NOT_FOUND') { o.reconnecting = false; toast('방이 사라졌어요.', 'warn', 3200); leaveOnlineRoom(true); return; }
      if (c === 'unauthorized' || c === 'SESSION_INVALID' || c === 'AUTH_REQUIRED') { o.reconnecting = false; leaveOnlineRoom(true); return; }
    }
  }
  o.reconnecting = false;
  if (ok) toast(`✅ 방 ${code}에 다시 연결됐어요!`, 'good', 2400);
  else { toast('방 연결이 끊겼어요. 로비의 🔁 이전 방으로 복귀 버튼을 눌러 다시 들어와 주세요.', 'warn', 4500); renderLobby(); }
}

// 앱을 새로 열었을 때 저장된 방으로 자동 복귀 (#16 · fcr-v16: 5초 타임아웃 · 취소 버튼 · 무한 로딩 방지)
const RESTORE_TIMEOUT_MS = 5000;
let restoreAttemptSeq = 0;
async function restoreSavedRoom(saved) {
  if (!saved || !saved.code) return;
  if (S.mode !== 'local' || S.online) return;
  if (!srv.isOnline() || !srv.isLoggedIn()) return;
  const attemptId = ++restoreAttemptSeq;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const signal = ctl ? ctl.signal : undefined;
  let attemptConn = null;
  let timedOut = false;
  let stallTimer = null;
  const isCurrent = () => attemptId === restoreAttemptSeq; // 취소하면 seq 가 바뀌어 무효화 · 타임아웃은 seq 유지(아래 catch 가 처리)

  // 취소 버튼: 진행 중인 시도를 무효화(abort → 소켓 닫힘)하고 저장된 방을 지운 뒤 로비로
  const cancel = () => {
    if (attemptId !== restoreAttemptSeq) return; // 이미 끝났거나 취소된 시도
    restoreAttemptSeq++;                         // 뒤늦게 도착하는 응답이 상태·로딩창을 건드리지 못하게
    clearTimeout(stallTimer);
    try { if (ctl) ctl.abort(); } catch (e) { /* ignore */ }
    closeLoading();
    clearSavedRoom();
    if (attemptConn && S.online && S.online.conn === attemptConn) leaveOnlineRoom(true);
    else renderLobbySafe();
    toast('이전 방 자동 복귀를 취소했어요.', 'info', 2600);
  };

  const loadingText = saved.role === 'host' ? `이전 방 ${saved.code} 다시 여는 중…` : `방 ${saved.code}에 다시 연결 중…`;
  showLoading(loadingText, { onCancel: cancel });
  // 개별 대기 타임아웃(5초) + 전체 5초 마감 타이머 — 어느 쪽이 먼저 끝나도 로딩이 멈춰 있지 않는다
  stallTimer = setTimeout(() => {
    if (!isCurrent()) return;
    timedOut = true;
    try { if (ctl) ctl.abort(); } catch (e) { /* ignore */ }
  }, RESTORE_TIMEOUT_MS);

  try {
    const { conn, joined } = await joinRoomOverWs(saved.code, api.getToken(), roomWsHandlers(), { timeoutMs: RESTORE_TIMEOUT_MS, signal });
    attemptConn = conn;
    if (!isCurrent() || timedOut) {
      clearTimeout(stallTimer);
      try { conn.close(); } catch (e) { /* ignore */ }
      if (!isCurrent()) return; // 취소된 시도 — 정리는 cancel() 이 이미 했다
      throw Object.assign(new Error('이전 방 응답 시간이 초과됐어요.'), { code: 'timeout' });
    }
    clearTimeout(stallTimer);
    if (!joined.you.isHost) {
      S.online = { code: saved.code, conn: null, hostApi: null, guestApi: null, meId: joined.you.playerId, players: [], wins: {}, bankerId: 'host', hostAccountId: joined.room.hostId, welcomed: false };
      S.mode = 'guest'; S.tab = 'online'; S.session = null; S.screen = 'lobby';
      attachGuestConn(conn, joined);
      if (joined.state && typeof joined.state === 'object') applyHostSnapshot(joined.state);
      const a = wallet.getActive();
      conn.relay({ t: 'hello', profile: { handle: a.handle, name: a.name, emoji: a.emoji, balance: a.balance } }, joined.room.hostId);
      // welcome 이 오면 onGuestData 가 로딩을 닫는다 — 방장이 응답하지 않으면 8초 뒤 안내하고 닫는다
      setTimeout(() => {
        if (S.mode === 'guest' && S.online && S.online.conn === conn && !S.online.welcomed) {
          closeLoading();
          toast(saved.role === 'host' ? '방장의 응답이 없어요. 코드를 확인해 주세요.' : '방장이 아직 방을 다시 열지 않았어요. 잠시 뒤 로비의 🔁 이전 방으로 복귀를 눌러 주세요.', 'warn', 4200);
        }
      }, 8000);
      renderLobby();
      return;
    }
    const hp = hostProfile();
    const snap = saved.snapshot || (joined.state && typeof joined.state === 'object' ? joined.state : null) || {};
    const players = (Array.isArray(snap.players) ? snap.players : []).map((p) => (p.id === 'host' ? { ...hp, isHost: true, isBot: false, connected: true } : { ...p }));
    if (!players.some((p) => p.id === 'host')) players.unshift(hp);
    S.online = { code: saved.code, conn: null, hostApi: null, guestApi: null, meId: 'host', players, wins: snap.wins || {}, bankerId: 'host', hostAccountId: joined.you.playerId };
    if (Array.isArray(snap.disabledGames)) S.online.disabledGames = normalizeDisabled(snap.disabledGames, validGameIds());
    S.mode = 'host'; S.tab = 'online'; S.session = null; S.screen = 'lobby';
    attachHostConn(conn, joined);
    updateURL(saved.code);
    saveHostRoomSnap();
    closeLoading();
    renderLobby();
    toast(`🔁 이전 방 ${saved.code}을 다시 열었어요! 가족이 돌아오면 자동으로 복귀해요`, 'good', 3400);
  } catch (err) {
    clearTimeout(stallTimer);
    if (!isCurrent()) return; // 취소·타임아웃·새 시도로 무효화됨 — 정리는 취소/타이머 쪽에서 이미 함
    closeLoading();          // 어떤 오류든 로딩창은 반드시 닫는다
    const c = timedOut ? 'timeout' : String(err && err.code);
    const gone = c === 'room_not_found' || c === 'ROOM_NOT_FOUND';
    const authBad = c === 'unauthorized' || c === 'SESSION_INVALID' || c === 'AUTH_REQUIRED';
    const invalid = c === 'room_required' || c === 'ROOM_REQUIRED' || c === 'player_mismatch';
    if (gone) {
      clearSavedRoom();
      toast(`이전 방 ${saved.code}은(는) 시간이 지나 사라졌어요. 새 방을 만들어 주세요.`, 'warn', 3600);
    } else if (authBad) {
      clearSavedRoom();
      toast('로그인이 만료돼 이전 방 자동 복귀를 멈췄어요. 지갑에서 다시 로그인해 주세요.', 'warn', 4200);
    } else if (invalid) {
      clearSavedRoom();
      toast(describeNetError(err), 'warn', 4000);
    } else {
      // timeout · network · closed · 예상 외 오류 → 다음에 앱을 열 때 또 붙잡지 않도록 자동 복귀만 끈다 (수동 배너는 유지)
      markSavedRoomNoAutoRestore(saved.code);
      toast(timedOut
        ? `이전 방 ${saved.code} 응답이 없어 자동 복귀를 멈췄어요. 로비의 🔁 이전 방으로 복귀 버튼으로 다시 시도할 수 있어요.`
        : '이전 방에 자동으로 다시 들어가지 못했어요. 로비의 🔁 이전 방으로 복귀 버튼을 눌러 다시 시도해 주세요.', 'warn', 4200);
    }
    if (S.screen === 'lobby') renderLobby(); else renderLobbySafe();
  }
}

function publicRoom() {
  return {
    code: S.online.code, players: S.online.players, wins: S.online.wins,
    bankerId: S.online.bankerId || 'host',
    houseOpts: loadSavedOpts(GAME_BY_ID.gostop), // 은행장·규칙 금액은 방장 설정을 방에 동기화
    disabledGames: (S.online.disabledGames || []).slice(), // fcr-v10: 은행장이 꺼 둔 게임 목록 — 방 전체 실시간 동기화
  };
}
function broadcastRoom() {
  if (S.mode === 'host' && S.online && S.online.hostApi) S.online.hostApi.broadcast({ t: 'room', room: publicRoom() });
  if (S.mode === 'host') saveHostRoomSnap();
}
function applyRoom(room) {
  if (!room) return;
  S.online.players = room.players || [];
  S.online.wins = room.wins || {};
  if (room.code) S.online.code = room.code;
  if (room.bankerId) S.online.bankerId = room.bankerId;
  if (room.houseOpts && typeof room.houseOpts === 'object') S.online.houseOpts = room.houseOpts;
  if (Array.isArray(room.disabledGames)) {
    const next = normalizeDisabled(room.disabledGames, validGameIds());
    const cur = S.online.disabledGames || [];
    if (JSON.stringify(cur) !== JSON.stringify(next)) {
      S.online.disabledGames = next;
      if (S.screen === 'lobby') renderLobbySafe();
      renderGameManagerIfOpen();
    }
  }
}
function updateURL(code) { try { history.replaceState(null, '', `${location.pathname}?room=${code}`); } catch (e) { /* ignore */ } }
function clearRoomParam() { try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ } }

function leaveOnlineRoom(silent = false) {
  const o = S.online;
  clearSavedRoom();   // 방을 직접 나갈 때만 저장된 방 정보를 지운다 (#16)
  if (o) {
    o.leaving = true;
    try {
      if (S.mode === 'host' && o.hostApi) {
        if (S.session) o.hostApi.broadcast({ t: 'lobby' });
        o.hostApi.broadcast({ t: 'roomClosed' });
        o.hostApi.broadcast({ t: 'toast', text: '🚪 방장이 방을 닫았어요', kind: 'warn' });
        if (o.conn) { try { o.conn.leave(); } catch (e) { /* ignore */ } }
        const conn = o.conn; setTimeout(() => { try { conn && conn.close(); } catch (e) { /* ignore */ } }, 400);
      } else if (S.mode === 'guest' && o.guestApi) {
        try { o.guestApi.send({ t: 'leave' }); } catch (e) { /* ignore */ }
        if (o.conn) { try { o.conn.leave(); } catch (e) { /* ignore */ } }
        const conn = o.conn; setTimeout(() => { try { conn && conn.close(); } catch (e) { /* ignore */ } }, 250);
      }
    } catch (e) { /* ignore */ }
  }
  S.online = null; S.mode = 'local'; S.tab = 'local'; S.session = null; S.curtain = false; S.screen = 'lobby';
  clearRoomParam();
  if (!silent) toast('방에서 나왔어요');
  renderLobby();
}

// ---- 서버 WebSocket 방 이벤트 ----
function onRoomMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'relay') {
    if (S.mode === 'host' && S.online) onHostData(msg.from, msg.data);
    else if (S.mode === 'guest' && S.online) onGuestData(msg.data);
    return;
  }
  if (msg.type === 'room') { if (S.online) onServerRoomEvent(msg.room); return; }
  if (msg.type === 'wallet') { if (srv.isOnline()) srv.applyWalletEvent(msg); return; }
  if (msg.type === 'error') {
    if (msg.code === 'rate_limited') toast('메시지를 너무 빠르게 보냈어요. 잠시 후 다시 시도해 주세요.', 'warn', 2600);
    else if (msg.code === 'unauthorized') toast('로그인이 필요해요. 다시 로그인해 주세요.', 'warn', 3200);
    return;
  }
  // state · state_ack · left · pong · joined 는 연결/저장 확인용 — 화면은 앱 메시지(relay)로 그린다
}

// 서버가 알려 주는 방 멤버 변화(접속/끊김/유예 만료)를 방장 화면에 반영
function onServerRoomEvent(roomInfo) {
  if (!roomInfo || !S.online) return;
  if (S.mode === 'host') {
    if (roomInfo.hostId) S.online.hostAccountId = S.online.hostAccountId || roomInfo.hostId;
    const members = new Map((roomInfo.members || []).map((m) => [m.playerId, m]));
    for (const p of [...S.online.players]) {
      if (p.isBot || p.isHost) continue;
      const m = members.get(p.id);
      if (!m) {
        // 5분 유예가 끝나 서버 방에서 빠졌다 → 자리 정리
        onGuestRemove(p.id);
        continue;
      }
      const nowOnline = m.online !== false;
      if (p.connected === false && nowOnline) { p.connected = true; }
      else if (p.connected !== false && !nowOnline) { onGuestLeave(p.id); }
      if (m.name && p.name !== m.name) p.name = m.name;
      if (m.avatar && p.emoji !== m.avatar) p.emoji = m.avatar;
    }
    if (S.screen === 'lobby') renderLobby();
  } else if (S.mode === 'guest') {
    if (roomInfo.hostId) S.online.hostAccountId = roomInfo.hostId;
  }
}

function onRoomConnClosed(info) {
  const o = S.online;
  if (!o || o.leaving) return;
  if (info && info.replaced) {
    toast('📴 다른 기기에서 같은 계정으로 접속해서 이 기기의 연결이 끊겼어요', 'warn', 4200);
    clearSavedRoom();
    S.online = null; S.mode = 'local'; S.tab = 'local'; S.session = null; S.curtain = false; S.screen = 'lobby';
    clearRoomParam();
    renderLobby();
    return;
  }
  if (S.mode === 'host') reconnectHostRoom(o);
  else if (S.mode === 'guest') reconnectGuestRoom(o);
}

// ---- 방장 수신 ----
function onHostData(peerId, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'hello') {
    const prof = msg.profile || {};
    const existing = S.online.players.find((x) => x.id === peerId);
    if (!existing && S.online.players.length >= MAX_ROOM) {
      S.online.hostApi.send(peerId, { t: 'welcome', you: { id: peerId }, room: publicRoom(), full: true });
      return;
    }
    let p = existing;
    if (!p) {
      p = { id: peerId, name: String(prof.name || '가족').slice(0, 16), emoji: prof.emoji || '🙂', handle: String(prof.handle || '').slice(0, 12), coins: Math.max(0, Math.round(Number(prof.balance) || 0)), isHost: false, isBot: false, connected: true };
      S.online.players.push(p);
    } else {
      p.name = String(prof.name || p.name).slice(0, 16); p.emoji = prof.emoji || p.emoji; p.handle = String(prof.handle || p.handle).slice(0, 12);
      p.coins = Math.max(0, Math.round(Number(prof.balance) || 0)); p.connected = true;
    }
    S.online.hostApi.send(peerId, { t: 'welcome', you: { id: peerId }, room: publicRoom() });
    broadcastRoom();
    toast(`👋 ${p.name} 님이 방에 들어왔어요!`, 'good');
    S.online.hostApi.broadcast({ t: 'toast', text: `👋 ${p.name} 님이 방에 들어왔어요!`, kind: 'good' });
    // 돌아온 손님에게 진행 중인 게임 화면을 다시 보내 준다
    if (S.session && S.screen === 'game' && S.session.state) { try { hostSync(S.session); } catch (e) { /* ignore */ } }
    if (S.screen === 'lobby') renderLobby();
    return;
  }
  if (msg.t === 'action') { hostOnAction(peerId, msg.action); return; }
  if (msg.t === 'bankOp') {
    if ((S.online.bankerId || 'host') !== peerId) {
      S.online.hostApi.send(peerId, { t: 'toast', text: '🏦 은행장만 할 수 있어요', kind: 'warn' });
      return;
    }
    const r = hostBankOpApply(msg.op || {});
    if (r && r.error) S.online.hostApi.send(peerId, { t: 'toast', text: '🏦 ' + r.error, kind: 'warn' });
    return;
  }
  if (msg.t === 'balance') {
    const p = S.online.players.find((x) => x.id === peerId);
    if (p) { p.coins = Math.max(0, Math.round(Number(msg.balance) || 0)); broadcastRoom(); if (S.screen === 'lobby') renderLobby(); }
    return;
  }
  if (msg.t === 'chat') { receiveChat(msg); return; }
  if (msg.t === 'transfer') { hostHandleTransfer(peerId, msg); return; }
  if (msg.t === 'gamesDisabled') {
    // fcr-v10: 방의 은행장(손님)만 게임 켜기/끄기 변경 가능 — 방장이 대신 적용하고 방 전체에 방송
    if (!isRoomBankerPid(peerId)) {
      S.online.hostApi.send(peerId, { t: 'toast', text: '🏦 은행장만 게임을 켜고 끌 수 있어요', kind: 'warn' });
      return;
    }
    const list = normalizeDisabled(msg.list, validGameIds());
    S.online.disabledGames = list;
    S.disabledGames = list.slice();
    saveDisabled(localStorage, list);
    broadcastRoom();
    renderLobbySafe(); renderGameManagerIfOpen();
    return;
  }
  if (msg.t === 'rematch') {
    const s = S.session;
    if (gameIsDisabled(s && s.gameId)) {
      S.online.hostApi.send(peerId, { t: 'toast', text: DISABLED_MSG, kind: 'warn' });
      return;
    }
    if (s && s.state && s.state.phase === 'done') startGame(s.gameId, s.opts, { rematch: true });
    return;
  }
  if (msg.t === 'leave') onGuestRemove(peerId);
}

// 손님 연결이 잠깐 끊긴 경우(탭 전환·잠자기) — 자리는 지우지 않고 '연결 끊김' 상태로 남긴다
function onGuestLeave(peerId) {
  if (!S.online) return;
  const p = S.online.players.find((x) => x.id === peerId);
  if (!p) return;
  p.connected = false;
  toast(`📴 ${p.name} 님 연결이 잠시 끊겼어요 — 돌아오면 그 자리로 복귀해요`, 'info');
  broadcastRoom();
  if (S.screen === 'lobby') renderLobby();
  const s = S.session;
  if (s && s.state && s.state.phase !== 'done' && s.game.actorId(s.state) === peerId) {
    try { const a = s.game.bot(s.state); if (a) { s.game.action(s.state, peerId, a); hostSync(s); } } catch (err) { console.error(err); }
  }
}
// 손님이 직접 '방 나가기'를 눌렀을 때만 자리를 지운다
function onGuestRemove(peerId) {
  if (!S.online) return;
  const p = S.online.players.find((x) => x.id === peerId);
  if (!p) return;
  S.online.players = S.online.players.filter((x) => x.id !== peerId);
  toast(`👋 ${p.name} 님이 나갔어요`, 'info');
  broadcastRoom();
  if (S.screen === 'lobby') renderLobby();
  const s = S.session;
  if (s && s.state && s.state.phase !== 'done' && s.game.actorId(s.state) === peerId) {
    try { const a = s.game.bot(s.state); if (a) { s.game.action(s.state, peerId, a); hostSync(s); } } catch (err) { console.error(err); }
  }
}

function hostHandleTransfer(peerId, msg) {
  const players = S.online.players;
  const from = players.find((p) => p.id === peerId);
  const to = players.find((p) => p.id === msg.to);
  const amt = Math.round(Number(msg.amount) || 0);
  if (!from || !to || amt < 1 || amt > (from.coins || 0)) {
    S.online.hostApi.send(peerId, { t: 'toast', text: '송금에 실패했어요 (잔액 부족 등)', kind: 'warn' });
    broadcastRoom();
    return;
  }
  from.coins -= amt; to.coins += amt;
  const hostAcc = wallet.getActive();
  if (to.isHost && hostAcc) {
    wallet.applyExternalReceive(hostAcc.id, amt, from.name, msg.memo || '', 'receive');
    to.coins = wallet.balanceOf(hostAcc.id);
  } else if (!to.isHost && !to.isBot) {
    S.online.hostApi.send(to.id, { t: 'receive', amount: amt, memo: msg.memo || '', fromName: from.name, kind: 'transfer' });
  }
  const text = `💸 ${from.name}님이 ${to.name}님에게 ${fmt(amt)}코인을 보냈어요!`;
  S.online.hostApi.broadcast({ t: 'toast', text, kind: 'good' });
  toast(text, 'good');
  broadcastRoom();
  renderTopbar();
  if (S.screen === 'lobby') renderLobby();
  renderWalletBody();
}

// ---- 게스트 수신 ----
function onGuestData(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'welcome') {
    if (msg.full) { toast(`방이 가득 찼어요 (최대 ${MAX_ROOM}명)`, 'warn', 3500); leaveOnlineRoom(true); return; }
    S.online.meId = msg.you.id;
    S.online.welcomed = true;
    applyRoom(msg.room);
    syncOnlinePlayerCoins();
    const a = wallet.getActive();
    saveRoom({ code: S.online.code, role: 'guest', playerId: msg.you.id, name: a ? a.name : '', avatar: a ? a.emoji : '', handle: a ? a.handle : '' });
    closeLoading();
    if (S.screen === 'game' && S.session) { renderTopbar(); return; } // 재접속 중에는 게임 화면 유지
    toast('🌐 방에 들어왔어요! 방장이 게임을 고르면 시작해요', 'good', 3000);
    renderLobby();
    return;
  }
  if (msg.t === 'room') { applyRoom(msg.room); syncOnlinePlayerCoins(); if (S.screen === 'lobby') renderLobby(); return; }
  if (msg.t === 'roomClosed') {
    toast('🚪 방장이 방을 닫았어요', 'warn', 3500);
    if (S.online) S.online.leaving = true;
    leaveOnlineRoom(true);
    return;
  }
  if (msg.t === 'toast') { toast(msg.text || '', msg.kind || 'info', 3200); return; }
  if (msg.t === 'chat') { receiveChat(msg); return; }
  if (msg.t === 'receive') { guestHandleReceive(msg); return; }
  if (msg.t === 'game') { onGuestGame(msg); return; }
  if (msg.t === 'bankApply') { onGuestBankApply(msg); return; }
  if (msg.t === 'lobby') {
    S.session = null; S.screen = 'lobby'; S.curtain = false;
    renderLobby();
    toast('방장이 로비로 돌아왔어요');
  }
}
function guestHandleReceive(msg) {
  const acc = wallet.getActive(); if (!acc) return;
  const isBonus = msg.kind === 'bonus';
  const r = wallet.applyExternalReceive(acc.id, Number(msg.amount) || 0, msg.fromName || '가족', msg.memo || '', isBonus ? 'bonus' : 'receive');
  if (!r.ok) return;
  toast(isBonus ? `👑 방장 보너스! +${fmt(msg.amount)}코인이 들어왔어요!` : `🎉 ${msg.fromName}님이 ${fmt(msg.amount)}코인을 보냈어요!`, 'good', 3200);
  const meP = S.online && S.online.players.find((p) => p.id === S.online.meId);
  if (meP) meP.coins = r.balance;
  sendBalanceToHost();
  renderTopbar();
  if (S.screen === 'lobby') renderLobby();
  renderWalletBody();
}
function sendBalanceToHost() {
  if (S.mode !== 'guest' || !S.online || !S.online.guestApi) return;
  const a = wallet.getActive();
  S.online.guestApi.send({ t: 'balance', balance: a ? a.balance : 0 });
}

// ============================================================
// 지갑 UI
// ============================================================
function openWalletModal() {
  if (!wallet.getActive()) { openAccountForm(null, { first: true, onDone: () => openWalletModal() }); return; }
  walletTab = 'wallet';
  bankerVerified = false;
  const m = showModal({ title: '가족 지갑', emoji: '💰', className: 'wallet-modal', body: '<div id="wallet-body"></div>', onClose: () => { walletModalCtx = null; walletTab = 'wallet'; bankerVerified = false; } });
  walletModalCtx = m;
  m.el.onclick = (e) => {
    const bt = e.target.closest('[data-bk]');
    if (bt && !bt.disabled) { handleBankClick(bt); return; }
    const t = e.target.closest('[data-w]'); if (!t || t.disabled) return;
    const cmd = t.dataset.w;
    if (cmd === 'tab-wallet') { walletTab = 'wallet'; renderWalletBody(); }
    else if (cmd === 'tab-banker' || cmd === 'banker') tryOpenBankerTab();
    else if (cmd === 'transfer') openTransferModal();
    else if (cmd === 'refill') doRefill();
    else if (cmd === 'backup') openBackupModal();
    else if (cmd === 'newacc') openAccountForm(null, { onDone: () => { renderWalletBody(); renderTopbar(); renderLobbySafe(); } });
    else if (cmd === 'switch') {
      if (S.mode !== 'local' || S.screen === 'game') { toast('온라인 방이나 게임 중에는 계정을 바꿀 수 없어요', 'warn'); return; }
      wallet.setActive(t.dataset.id); renderWalletBody(); renderTopbar(); renderLobbySafe();
      toast(`${wallet.getActive().name}(으)로 계정을 바꿨어요`);
    }
    else if (cmd === 'edit') openAccountForm(t.dataset.id, { onDone: () => { renderWalletBody(); renderTopbar(); renderLobbySafe(); } });
    else if (cmd === 'del') confirmDeleteAccount(t.dataset.id);
    else if (cmd === 'migrate') {
      const b = wallet.localBackupList().find((x) => x.id === t.dataset.id);
      if (b) openMigrateAccountForm(b);
    }
  };
  renderWalletBody();
}
function renderLobbySafe() { if (S.screen === 'lobby') renderLobby(); }

function txTitle(t) {
  if (t.type === 'send') return `${t.peer || '가족'}님에게 보냄${t.memo ? ' · ' + t.memo : ''}`;
  if (t.type === 'receive') return `${t.peer || '가족'}님이 보냄${t.memo ? ' · ' + t.memo : ''}`;
  if (t.type === 'game') return t.memo || '게임 결과';
  if (t.type === 'bonus') return `${t.memo || '보너스'}${t.peer ? ' · ' + t.peer : ''}`;
  if (t.type === 'refill') return '무료 파산 리필';
  if (t.type === 'initial') return '가입 축하 기본 코인';
  if (t.type === 'backup') return t.memo || '백업 복원';
  if (t.type === 'bank_mint') return t.memo || '은행장 지급';
  if (t.type === 'bank_reclaim') return t.memo || '은행장 회수';
  if (t.type === 'bank_adjust') return t.memo || '은행장 조정';
  if (t.type === 'bank_reset') return t.memo || '새 판 초기화';
  return t.memo || '변동';
}
const TX_ICON = { initial: '🎉', send: '📤', receive: '📥', game: '🎮', bonus: '👑', refill: '🎁', backup: '🔑', bank_mint: '🏦', bank_reclaim: '🏦', bank_adjust: '✏️', bank_reset: '🔄' };

function walletTabsHtml() {
  return `<div class="wm-tabs" role="tablist">
    <button class="wm-tab ${walletTab === 'wallet' ? 'on' : ''}" data-w="tab-wallet" role="tab">👛 내 지갑</button>
    <button class="wm-tab ${walletTab === 'banker' ? 'on' : ''}" data-w="tab-banker" role="tab">🏦 은행장</button>
  </div>`;
}

function renderWalletBody() {
  if (!walletModalCtx) return;
  const body = walletModalCtx.body.querySelector('#wallet-body');
  if (!body) return;
  const accs = wallet.accounts(); const acc = wallet.getActive();
  if (!acc) { body.innerHTML = '<div class="empty-note">계정이 없어요.</div>'; return; }
  if (walletTab === 'banker') { body.innerHTML = walletTabsHtml() + bankerPanelHtml(); return; }
  const txs = wallet.txList(acc.id).slice(0, 30);
  const online = srv.isOnline();
  const loggedIn = srv.isLoggedIn();
  const sp = srv.statusInfo();
  const mySrvId = srv.loggedAccountId();
  const whNote = loggedIn
    ? `${sp.text} · <b>@${esc(mySrvId)}</b> 계정으로 로그인됨 — 폰·태블릿이 같은 계정·코인·내역을 써요`
    : (online ? `${sp.text} · 아직 서버 로그인이 안 됐어요 — 닉네임/아이디 + 4자리 숫자 코드(PIN)로 로그인하면 폰·태블릿이 이어져요` : `${sp.text} · 이 기기의 브라우저(localStorage)에만 저장돼요 — 서버 없음`);
  const mismatch = (loggedIn && acc.id !== mySrvId)
    ? `<div class="hint-box warn">ℹ️ 이 기기는 <b>@${esc(mySrvId)}</b> 계정으로 로그인돼 있어요. 서버 송금·리필·은행장은 로그인한 계정으로 처리돼요.</div>` : '';
  const localBak = wallet.localBackupList().filter((b) => !wallet.getAccount(b.id));
  const migBox = localBak.length ? `<div class="hint-box good srv-migrate-box">
      📦 이 기기에만 있는 예전 계정이 있어요 — 서버에 등록하면 이름·코인을 그대로 폰·태블릿에서 이어서 써요.
      <div class="mig-list">${localBak.map((b) => `<div class="mig-row"><span class="acc-av">${esc(b.emoji || '🙂')}</span><span class="acc-txt"><b>${esc(b.name || b.handle)}</b> <i>@${esc(b.handle || b.id)} · 🪙 ${fmt(b.balance)}</i></span><button type="button" class="btn btn-primary sm" data-w="migrate" data-id="${esc(b.id)}">서버에 등록</button></div>`).join('')}</div>
    </div>` : '';
  body.innerHTML = `
    ${walletTabsHtml()}
    <div class="wallet-hero">
      <div class="wh-avatar">${esc(acc.emoji)}</div>
      <div class="wh-info">
        <div class="wh-name">${esc(acc.name)} ${wallet.isBanker(acc.id) ? '<span class="banker-badge" title="은행장">🏦</span> ' : ''}<span class="wh-handle">@${esc(acc.handle)}</span>${acc.pin ? ' 🔒' : (acc.srv ? ' ☁️' : '')}</div>
        <div class="wh-balance">🪙 ${fmt(acc.balance)} <small>코인</small></div>
      </div>
    </div>
    <div class="wh-note">${whNote}</div>
    ${mismatch}
    ${migBox}
    <div class="wh-actions">
      <button class="btn btn-primary" data-w="transfer">💸 코인 보내기</button>
      <button class="btn btn-peach" data-w="banker">🏦 은행장 · 잔액 수정</button>
      <button class="btn btn-sage" data-w="refill" ${wallet.canRefill(acc.id) ? '' : 'disabled'}>🎁 무료 리필 +${fmt(wallet.REFILL_AMOUNT)}</button>
      ${loggedIn ? '' : '<button class="btn btn-ghost" data-w="backup">🔑 백업/복원 코드</button>'}
      <button class="btn btn-ghost" data-w="newacc">＋ 새 가족 아이디 / 로그인</button>
    </div>
    ${wallet.canRefill(acc.id)
      ? '<div class="hint-box good">🎁 잔액이 10,000코인 미만이에요! 무료 리필(+50,000코인)을 받을 수 있어요.</div>'
      : '<div class="wh-refill-note">잔액이 10,000코인 미만이 되면 무료 리필(+50,000코인) 버튼이 켜져요.</div>'}
    <h4 class="w-sec">👨‍👩‍👧‍👦 가족 아이디 <small>탭해서 대표 계정 바꾸기</small></h4>
    <div class="acc-list">
      ${accs.map((a) => `<div class="acc-row ${a.id === acc.id ? 'active' : ''}">
        <button class="acc-pick" data-w="switch" data-id="${esc(a.id)}"><span class="acc-av">${esc(a.emoji)}</span><span class="acc-txt"><b>${esc(a.name)}${wallet.isBanker(a.id) ? ' <span class="banker-badge" title="은행장">🏦</span>' : ''}</b> <i>@${esc(a.handle)}${a.pin ? ' 🔒' : (a.srv ? ' ☁️' : '')}</i></span><span class="acc-bal">🪙 ${fmt(a.balance)}</span></button>
        <button class="icon-btn" data-w="edit" data-id="${esc(a.id)}" title="수정">✏️</button>
        ${a.srv ? '' : `<button class="icon-btn" data-w="del" data-id="${esc(a.id)}" title="삭제">🗑️</button>`}
      </div>`).join('')}
    </div>
    <h4 class="w-sec">📜 입출금 내역 <small>@${esc(acc.handle)} · 최근 ${txs.length}건</small></h4>
    <div class="tx-list">
      ${txs.length ? txs.map((t) => `<div class="tx-row">
          <span class="tx-ic">${TX_ICON[t.type] || '•'}</span>
          <span class="tx-txt"><b>${esc(txTitle(t))}</b><i>${timeAgo(t.ts)} · 잔액 ${fmt(t.bal)}</i></span>
          <span class="tx-amt ${t.delta > 0 ? 'plus' : t.delta < 0 ? 'minus' : ''}">${t.delta > 0 ? '+' : ''}${fmt(t.delta)}</span>
        </div>`).join('') : '<div class="empty-note">아직 내역이 없어요.</div>'}
    </div>`;
}

// ============================================================
// 🏦 은행장 (Banker / Treasurer) 패널
// ============================================================
function onlineBankerId() {
  // 서버 모드에서는 서버 은행장(가장 먼저 가입한 계정)이 방의 은행장
  if (srv.isOnline() && srv.isLoggedIn()) {
    const bid = wallet.getBankerId();
    if (bid) {
      if (S.mode === 'host') {
        const acc = wallet.getActive();
        if (acc && acc.id === bid) return 'host';
      }
      return bid;
    }
  }
  return (S.online && S.online.bankerId) || 'host';
}
function isOnlineBanker() {
  if (srv.isOnline() && srv.isLoggedIn()) return srv.isServerBanker();
  if (S.mode === 'host') return onlineBankerId() === 'host';
  if (S.mode === 'guest' && S.online) return onlineBankerId() === S.online.meId;
  return false;
}
function onlineBankerName() {
  const id = onlineBankerId();
  const p = S.online && S.online.players.find((x) => x.id === id);
  if (p) return p.name;
  const a = wallet.getAccount(id);
  return a ? a.name : '방장';
}
function bankMembers() {
  if (S.mode === 'local') return wallet.accounts().map((a) => ({ id: a.id, name: a.name, emoji: a.emoji, balance: a.balance }));
  if (!S.online) return [];
  if (srv.isOnline() && srv.isLoggedIn()) syncOnlinePlayerCoins();
  return S.online.players.filter((p) => !p.isBot).map((p) => ({
    id: p.id, name: p.name + (p.isHost ? ' (방장)' : ''), emoji: p.emoji, balance: p.coins || 0,
  }));
}
// 은행장 패널에서 고른 대상(로컬 계정 id 또는 방 참가자 id) → 서버 계정 id
function accountIdOfTarget(targetId) {
  if (S.mode === 'local' || !S.online) return targetId;
  const p = S.online.players.find((x) => x.id === targetId);
  return p ? playerAccountId(p) : targetId;
}
function bankerPinAccount() {
  if (srv.isOnline() && srv.isLoggedIn()) return null; // 서버 계정 PIN은 로그인 때만 확인해요
  if (S.mode === 'local') return wallet.getBanker();
  if (isOnlineBanker()) return wallet.getActive();
  return null;
}
function canUseBankerPanel() {
  if (srv.isOnline() && srv.isLoggedIn()) return srv.isServerBanker();
  return S.mode === 'local' || isOnlineBanker();
}
function tryOpenBankerTab() {
  if (!canUseBankerPanel()) { walletTab = 'banker'; renderWalletBody(); return; }
  const need = bankerPinAccount();
  if (need && need.pin && !bankerVerified) {
    modalPin([{ id: need.id, name: need.name }], () => { bankerVerified = true; walletTab = 'banker'; renderWalletBody(); });
    return;
  }
  bankerVerified = true;
  walletTab = 'banker';
  renderWalletBody();
}

// ============================================================
// 🎛️ 게임 관리 (fcr-v10) — 은행장(관리자)만 게임별 ON/OFF 스위치
// ============================================================
function validGameIds() { return GAMES.map((g) => g.id); }
// 지금 이 화면(로컬/온라인 방)에 적용되는 꺼진 게임 목록
function effectiveDisabled() {
  if (S.mode !== 'local' && S.online) return S.online.disabledGames || [];
  return S.disabledGames || [];
}
function gameIsDisabled(id) { return !!id && isDisabledGame(effectiveDisabled(), id); }
// 게임을 켜고 끌 수 있는 사람: 온라인 방 방장 · 방 은행장 · (한 기기) 은행장 계정 · 서버 은행장
function canManageGames() {
  if (S.mode === 'host') return true;
  if (S.mode === 'guest' && S.online) return onlineBankerId() === S.online.meId || isOnlineBanker();
  if (srv.isOnline() && srv.isLoggedIn()) return srv.isServerBanker();
  const a = wallet.getActive();
  return !!(a && wallet.isBanker(a.id));
}
function managerPinAccount() {
  if (srv.isOnline() && srv.isLoggedIn()) return null;   // 서버 계정 PIN은 로그인 때만 확인해요
  if (S.mode === 'local') return wallet.getBanker();
  return null;
}
// 온라인 방에서 이 참가자(pid)가 "방의 은행장"인지 — 서버 로그인 상태면 서버 은행장 계정, 오프라인이면 방 bankerId
function isRoomBankerPid(pid) {
  if (!pid || !S.online) return false;
  if (srv.isOnline() && srv.isLoggedIn()) {
    const bid = wallet.getBankerId();
    if (!bid) return pid === 'host';
    const p = S.online.players.find((x) => x.id === pid);
    const accId = p ? playerAccountId(p) : (pid === 'host' ? S.online.hostAccountId : pid);
    return accId === bid;
  }
  return (S.online.bankerId || 'host') === pid;
}
// 꺼진 게임 목록 저장 + 화면 반영 (+ 온라인 방이면 방 전체에 방송)
function applyDisabledGames(next) {
  const list = normalizeDisabled(next, validGameIds());
  if (S.mode === 'local' && !canManageGames()) return { ok: false, error: '은행장만 게임을 켜고 끌 수 있어요' };
  if (S.mode !== 'local' && S.online) {
    if (S.mode === 'host') {
      S.online.disabledGames = list;
      S.disabledGames = list.slice();
      saveDisabled(localStorage, list);
      broadcastRoom();
      renderLobbySafe(); renderGameManagerIfOpen();
      return { ok: true, list };
    }
    if (S.mode === 'guest' && S.online.guestApi) {
      if (!canManageGames()) return { ok: false, error: '은행장만 게임을 켜고 끌 수 있어요' };
      S.online.guestApi.send({ t: 'gamesDisabled', list });
      return { ok: true, pending: true, list };
    }
    return { ok: false, error: '권한이 없어요' };
  }
  S.disabledGames = list;
  saveDisabled(localStorage, list);
  renderLobbySafe(); renderGameManagerIfOpen();
  return { ok: true, list };
}
function toggleGameDisabled(id) { return applyDisabledGames(toggleDisabled(effectiveDisabled(), id)); }

function gameManagerModalHtml() {
  const disabled = effectiveDisabled();
  const offCount = countDisabled(disabled);
  const rowHtml = (g) => {
    const off = isDisabledGame(disabled, g.id);
    return `<div class="gm-row ${off ? 'off' : ''}" data-gm-row="${esc(g.id)}">
      <span class="gm-emoji">${g.emoji}</span>
      <span class="gm-info"><b>${esc(g.name)}</b><i>${esc(g.cat)} · ${g.minPlayers}~${g.maxPlayers}명${g.badge ? ' · ' + esc(g.badge) : ''}</i></span>
      <button type="button" class="gm-switch ${off ? '' : 'on'}" role="switch" aria-checked="${off ? 'false' : 'true'}" aria-label="${esc(g.name)} ${off ? '켜기' : '끄기'}" data-gm="toggle" data-id="${esc(g.id)}"><span class="gm-knob"></span><span class="gm-state">${off ? '꺼짐' : '켜짐'}</span></button>
    </div>`;
  };
  let listHtml = '';
  if (gmViewMode === 'cat') {
    listHtml = GAME_CATS.map((cat) => {
      const list = GAMES.filter((g) => g.cat === cat);
      const offInCat = list.filter((g) => isDisabledGame(disabled, g.id)).length;
      const allOff = offInCat === list.length;
      return `<div class="gm-cat" data-gm-cat="${esc(cat)}">
        <div class="gm-cat-head"><b>${esc(cat)}</b><small>${list.length}개 중 ${offInCat}개 꺼짐</small>
          <button type="button" class="btn btn-ghost sm" data-gm="${allOff ? 'cat-on' : 'cat-off'}" data-cat="${esc(cat)}">${allOff ? '이 카테고리 모두 켜기' : '이 카테고리 모두 끄기'}</button></div>
        ${list.map(rowHtml).join('')}
      </div>`;
    }).join('');
  } else {
    listHtml = `<div class="gm-list">${GAMES.map(rowHtml).join('')}</div>`;
  }
  return `
    <div class="gm-head">
      <div class="gm-count">켜진 게임 <b>${GAMES.length - offCount}</b> / ${GAMES.length} · 꺼진 게임 <b>${offCount}</b></div>
      <div class="gm-quick">
        <button type="button" class="btn btn-sage sm" data-gm="allon" ${offCount ? '' : 'disabled'}>✅ 모두 켜기</button>
        <button type="button" class="btn btn-ghost sm" data-gm="view">${gmViewMode === 'cat' ? '📋 전체 목록으로' : '🗂 카테고리별 보기'}</button>
      </div>
      <div class="gm-note">🛠 꺼 둔 게임은 로비에서 숨겨지고 시작할 수 없어요. ${S.mode !== 'local' ? '온라인 방에서는 방장·은행장이 바꾸면 모든 폰 로비에 바로 반영돼요.' : '이 기기에 저장돼요(fcr_disabled_games_v1).'}</div>
    </div>
    ${listHtml}`;
}

function renderGameManagerIfOpen() {
  if (!gmCtx || !gmCtx.body || !document.body.contains(gmCtx.body)) return;
  gmCtx.render();
}

function openGameManagerModal(focusId = null) {
  if (!canManageGames()) { toast('🏦 은행장만 게임을 켜고 끌 수 있어요', 'warn', 2400); return; }
  const need = managerPinAccount();
  if (need && need.pin && !gmVerified) {
    modalPin([{ id: need.id, name: need.name }], () => { gmVerified = true; openGameManagerModal(focusId); });
    return;
  }
  gmVerified = true;
  const m = showModal({ title: '🎛️ 게임 관리', body: '<div id="gm-body"></div>', className: 'gm-modal', onClose: () => { gmCtx = null; gmVerified = false; } });
  const body = m.body.querySelector('#gm-body');
  const render = () => {
    body.innerHTML = gameManagerModalHtml();
    if (focusId) { const row = body.querySelector(`[data-gm-row="${focusId}"]`); if (row) row.classList.add('focus'); }
  };
  gmCtx = { body, render };
  render();
  body.onclick = (e) => {
    const t = e.target.closest('[data-gm]'); if (!t || t.disabled) return;
    const cmd = t.dataset.gm;
    if (cmd === 'toggle') { toggleGameDisabled(t.dataset.id); render(); return; }
    if (cmd === 'allon') { applyDisabledGames([]); render(); toast('✅ 모든 게임을 켰어요', 'good', 1600); return; }
    if (cmd === 'view') { gmViewMode = gmViewMode === 'all' ? 'cat' : 'all'; render(); return; }
    if (cmd === 'cat-off' || cmd === 'cat-on') {
      const cat = t.dataset.cat;
      const ids = GAMES.filter((g) => g.cat === cat).map((g) => g.id);
      const cur = effectiveDisabled();
      applyDisabledGames(cmd === 'cat-off' ? [...cur, ...ids] : cur.filter((id) => !ids.includes(id)));
      render(); return;
    }
  };
}

function bankerPanelHtml() {
  const online = S.mode !== 'local';
  const iAmBanker = canUseBankerPanel();
  const bankerAcc = online ? null : wallet.getBanker();
  const bankerId = online ? onlineBankerId() : (bankerAcc ? bankerAcc.id : null);
  const bankerLabel = online ? onlineBankerName() : (bankerAcc ? `${bankerAcc.emoji} ${bankerAcc.name}` : '아직 없음');
  const members = bankMembers();
  const base = wallet.START_BALANCE;
  const rows = members.map((m) => ({ ...m, base, net: m.balance - base }));
  const total = rows.reduce((s, r) => s + r.balance, 0);
  const ledger = wallet.bankLedger(40);
  const opts = (list) => list.map((m) => `<option value="${esc(m.id)}">${esc(m.emoji + ' ' + m.name)} · 🪙 ${fmt(m.balance)}</option>`).join('');
  const quick = (forId) => [1000, 5000, 10000, 50000].map((q) => `<button type="button" class="chip-btn" data-bk="quick" data-for="${forId}" data-amt="${q}">+${fmt(q)}</button>`).join('');
  const dis = iAmBanker ? '' : 'disabled';
  const serverLogged = srv.isOnline() && srv.isLoggedIn();
  const bankerControl = serverLogged
    ? '<div class="bank-note">🏦 서버에서는 가장 먼저 가입한 계정이 은행장이에요. 지급·회수·조정은 서버에 바로 저장되고 폰·태블릿에 실시간으로 퍼져요.</div>'
    : (online
      ? (S.mode === 'host' ? `<div class="bank-row"><label class="opt-label" for="bk-banker">은행장 변경</label><div class="bank-inline"><select id="bk-banker">${members.map((m) => `<option value="${esc(m.id)}" ${m.id === bankerId ? 'selected' : ''}>${esc(m.emoji + ' ' + m.name)}</option>`).join('')}</select><button type="button" class="btn btn-ghost sm" data-bk="setbanker">넘기기</button></div></div>` : '')
      : `<div class="bank-row"><label class="opt-label" for="bk-banker">은행장 변경</label><div class="bank-inline"><select id="bk-banker">${members.map((m) => `<option value="${esc(m.id)}" ${m.id === bankerId ? 'selected' : ''}>${esc(m.emoji + ' ' + m.name)}</option>`).join('')}</select><button type="button" class="btn btn-ghost sm" data-bk="setbanker">지정</button></div></div>`);
  return `
    <div class="bank-head">
      <div class="bank-who">🏦 <b>은행장</b> · ${esc(bankerLabel)}</div>
      <div class="bank-sub">${serverLogged
        ? '서버 은행장만 코인을 찍어 주고(지급)·거둬가고(회수)·잔액을 맞출 수 있어요. 모든 기록은 서버에 저장되고 폰·태블릿에 실시간으로 반영돼요.'
        : (online
          ? '온라인 방에서는 방장이 기본 은행장이에요. 방장이 가족에게 넘겨줄 수 있어요.'
          : '가족이 정한 은행장이 코인을 찍어 주고(지급)·거둬가고(회수)·잔액을 맞춰요. 은행장에게 PIN이 있으면 PIN을 확인한 뒤에만 조작할 수 있어요.')}</div>
      ${bankerControl}
      ${iAmBanker ? '' : '<div class="hint-box warn">🔒 지금은 은행장만 조작할 수 있어요. 정산표·장부는 누구나 볼 수 있어요.</div>'}
    </div>
    <section class="bank-card gm-bank-card">
      <h4>🎛️ 게임 켜기/끄기 <small>은행장(관리자)만 — 꺼 둔 게임은 로비에서 숨겨져요</small></h4>
      <div class="bank-fields">
        <button type="button" class="btn btn-peach" data-bk="gamemanage" ${dis}>🎛️ 게임 관리 열기</button>
        <div class="bank-note">지금 꺼진 게임 <b>${countDisabled(effectiveDisabled())}</b>개 / 전체 ${GAMES.length}개${online ? ' · 온라인 방은 방장·은행장이 바꾸면 모든 폰에 바로 반영돼요.' : ''}</div>
      </div>
    </section>
    <section class="bank-card">
      <h4>🪙 코인 지급 (발행) <small>은행에서 새 코인을 찍어 줘요</small></h4>
      <div class="bank-fields">
        <select id="bk-mint-target"><option value="__all">👥 전체 (모두에게)</option>${opts(members)}</select>
        <div class="quick-row">${quick('bk-mint-amt')}</div>
        <input id="bk-mint-amt" type="number" inputmode="numeric" min="1" step="100" placeholder="금액 (코인)">
        <input id="bk-mint-memo" type="text" maxlength="24" placeholder="메모 (선택 · 예: 판돈 지원)">
        <button type="button" class="btn btn-primary" data-bk="mint" ${dis}>🪙 지급하기</button>
      </div>
    </section>
    <section class="bank-card">
      <h4>🧾 코인 회수 (차감) <small>잔액 한도 안에서 뺏어요</small></h4>
      <div class="bank-fields">
        <select id="bk-take-target">${opts(members)}</select>
        <div class="quick-row">${quick('bk-take-amt')}</div>
        <input id="bk-take-amt" type="number" inputmode="numeric" min="1" step="100" placeholder="금액 (코인)">
        <input id="bk-take-memo" type="text" maxlength="24" placeholder="메모 (선택 · 예: 벌칙금)">
        <button type="button" class="btn btn-peach" data-bk="reclaim" ${dis}>🧾 회수하기</button>
      </div>
    </section>
    <section class="bank-card">
      <h4>✏️ 잔액 수정 <small>가족 누구든(은행장 본인 포함) 원하는 잔액으로 정확히</small></h4>
      <div class="bank-fields">
        <select id="bk-set-target">${opts(members)}</select>
        <input id="bk-set-amt" type="number" inputmode="numeric" min="0" step="100" placeholder="바꿀 잔액 (코인)">
        <button type="button" class="btn btn-primary" data-bk="adjust" ${dis}>✏️ 이 잔액으로 수정</button>
        <div class="bank-note">기록은 ‘은행장 조정’으로 남아요. ${serverLogged ? '서버에 바로 저장되고 폰·태블릿에 실시간으로 반영돼요.' : '온라인 방에서는 모든 폰에 바로 반영돼요.'}</div>
      </div>
    </section>
    <section class="bank-card">
      <h4>📊 가족별 손익 정산표 <small>기본 ${fmt(base)} 대비</small></h4>
      <table class="bank-table">
        <thead><tr><th>가족</th><th>현재 잔액</th><th>손익</th></tr></thead>
        <tbody>
          ${rows.map((r) => `<tr><td>${esc(r.emoji)} ${esc(r.name)}</td><td>🪙 ${fmt(r.balance)}</td><td class="bank-net ${r.net > 0 ? 'up' : r.net < 0 ? 'down' : ''}">${r.net > 0 ? '+' : ''}${fmt(r.net)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty-note">가족이 없어요</td></tr>'}
        </tbody>
        <tfoot><tr><td>합계</td><td>🪙 ${fmt(total)}</td><td class="bank-net">${total - base * rows.length > 0 ? '+' : ''}${fmt(total - base * rows.length)}</td></tr></tfoot>
      </table>
    </section>
    <section class="bank-card">
      <h4>🔄 새 판 초기화 (리셋)</h4>
      <div class="bank-fields">
        <input id="bk-reset-amt" type="number" inputmode="numeric" min="0" step="1000" value="${base}" placeholder="시작 금액">
        <button type="button" class="btn btn-danger" data-bk="reset" ${dis}>🔄 모두 이 금액으로 초기화</button>
        <div class="bank-note">두 번 확인한 뒤 모든 가족 잔액을 이 금액으로 되돌려요. (기본 ${fmt(base)}코인)</div>
      </div>
    </section>
    <section class="bank-card">
      <h4>📜 전체 은행 장부 <small>최근 ${ledger.length}건</small></h4>
      <div class="tx-list bank-ledger">
        ${ledger.length ? ledger.map((t) => `<div class="tx-row">
          <span class="tx-ic">${TX_ICON[t.type] || '•'}</span>
          <span class="tx-txt"><b>${esc(t.name)} · ${esc(txTitle(t))}</b><i>${timeAgo(t.ts)} · 잔액 ${fmt(t.bal)}</i></span>
          <span class="tx-amt ${t.delta > 0 ? 'plus' : t.delta < 0 ? 'minus' : ''}">${t.delta > 0 ? '+' : ''}${fmt(t.delta)}</span>
        </div>`).join('') : '<div class="empty-note">아직 장부 기록이 없어요.</div>'}
      </div>
    </section>`;
}

function readBankInt(id) {
  const el = walletModalCtx && walletModalCtx.body.querySelector('#' + id);
  if (!el) return NaN;
  const raw = String(el.value).trim();
  if (raw === '') return NaN;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

function setBankerOnline(pid) {
  if (S.mode !== 'host' || !S.online) return;
  const p = S.online.players.find((x) => x.id === pid);
  if (!p) return;
  S.online.bankerId = pid;
  const text = `🏦 ${p.name}님이 새 은행장이 되었어요!`;
  S.online.hostApi.broadcast({ t: 'toast', text, kind: 'good' });
  toast(text, 'good', 3000);
  broadcastRoom(); renderLobbySafe(); renderWalletBody();
}

// 온라인 방 방장 기기에서 은행장 요청을 실제로 반영하고 각 폰에 전파
function hostBankOpApply(op) {
  if (!S.online || !S.online.hostApi) return { ok: false, error: '온라인 방이 없어요' };
  const players = S.online.players.filter((p) => !p.isBot);
  const hostAcc = wallet.getActive();
  const applyHost = (p, delta, memo, txType) => {
    if (p.isHost) {
      if (hostAcc && delta !== 0) wallet.applyDelta(hostAcc.id, delta, memo, txType);
      p.coins = hostAcc ? wallet.balanceOf(hostAcc.id) : Math.max(0, (p.coins || 0) + delta);
    } else {
      p.coins = Math.max(0, (p.coins || 0) + delta);
      S.online.hostApi.send(p.id, { t: 'bankApply', delta, memo, txType });
    }
  };
  const kind = op.kind;
  const amount = Math.round(Number(op.amount));
  let msg = '';
  if (kind === 'mint') {
    if (!Number.isFinite(amount) || amount < 1) return { ok: false, error: '지급할 금액을 확인해 주세요' };
    const targets = op.target === '__all' ? players : players.filter((p) => p.id === op.target);
    if (!targets.length) return { ok: false, error: '받을 가족을 골라 주세요' };
    targets.forEach((p) => applyHost(p, amount, op.memo || '은행장 지급', 'bank_mint'));
    msg = `🏦 은행장이 ${targets.map((p) => p.name).join(', ')}에게 ${fmt(amount)}코인씩 지급했어요!`;
  } else if (kind === 'reclaim') {
    if (!Number.isFinite(amount) || amount < 1) return { ok: false, error: '회수할 금액을 확인해 주세요' };
    const p = players.find((x) => x.id === op.target);
    if (!p) return { ok: false, error: '대상을 골라 주세요' };
    const take = Math.min(amount, p.coins || 0);
    applyHost(p, -take, op.memo || '은행장 회수', 'bank_reclaim');
    msg = `🏦 은행장이 ${p.name}에게서 ${fmt(take)}코인을 회수했어요!`;
  } else if (kind === 'adjust') {
    const p = players.find((x) => x.id === op.target);
    if (!p) return { ok: false, error: '대상을 골라 주세요' };
    if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: '잔액을 0 이상으로 입력해 주세요' };
    const delta = amount - (p.coins || 0);
    applyHost(p, delta, '은행장 조정', 'bank_adjust');
    msg = `🏦 은행장이 ${p.name}의 잔액을 ${fmt(amount)}코인으로 맞췄어요!`;
  } else if (kind === 'reset') {
    if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: '시작 금액을 0 이상으로 입력해 주세요' };
    players.forEach((p) => {
      const delta = amount - (p.coins || 0);
      if (delta !== 0) applyHost(p, delta, '새 판 초기화', 'bank_reset');
    });
    msg = `🔄 은행장이 새 판을 시작했어요! 모두 ${fmt(amount)}코인으로 초기화!`;
  } else {
    return { ok: false, error: '알 수 없는 요청' };
  }
  S.online.hostApi.broadcast({ t: 'toast', text: msg, kind: 'good' });
  toast(msg, 'good', 3200);
  broadcastRoom(); renderTopbar(); renderWalletBody(); renderLobbySafe();
  return { ok: true };
}

function onGuestBankApply(msg) {
  const acc = wallet.getActive();
  const delta = Math.round(Number(msg.delta) || 0);
  if (!acc) return;
  if (delta !== 0) {
    wallet.applyDelta(acc.id, delta, msg.memo || '은행장', msg.txType || 'bank_adjust');
    const meP = S.online && S.online.players.find((p) => p.id === S.online.meId);
    if (meP) meP.coins = wallet.balanceOf(acc.id);
    sendBalanceToHost();
  }
  if (msg.memo) toast(`🏦 은행장: ${msg.memo} ${delta >= 0 ? '+' : ''}${fmt(delta)}코인 (잔액 ${fmt(wallet.balanceOf(acc.id))})`, 'good', 3200);
  renderTopbar(); renderWalletBody(); renderLobbySafe();
}

function handleBankClick(bt) {
  const cmd = bt.dataset.bk;
  if (cmd === 'gamemanage') { openGameManagerModal(); return; }
  if (cmd === 'quick') {
    const inp = walletModalCtx.body.querySelector('#' + bt.dataset.for);
    if (inp) { inp.value = bt.dataset.amt; inp.focus(); }
    return;
  }
  if (cmd === 'setbanker') {
    const sel = walletModalCtx.body.querySelector('#bk-banker');
    const id = sel ? sel.value : '';
    if (!id) return;
    if (S.mode === 'local') {
      const r = wallet.setBanker(id);
      if (!r.ok) { toast(r.error, 'warn'); return; }
      const b = wallet.getBanker();
      bankerVerified = false;
      if (b && b.pin) { walletTab = 'wallet'; toast(`🏦 ${b.name}님이 새 은행장이 되었어요. PIN을 확인하면 은행장 패널을 쓸 수 있어요.`, 'good', 3200); }
      else toast(`🏦 ${b ? b.name : ''}님이 새 은행장이 되었어요!`, 'good', 3000);
      renderWalletBody(); renderLobbySafe();
    } else if (S.mode === 'host') {
      setBankerOnline(id);
    }
    return;
  }
  if (!canUseBankerPanel()) { toast('🏦 은행장만 할 수 있어요', 'warn'); return; }
  const need = bankerPinAccount();
  if (need && need.pin && !bankerVerified) { walletTab = 'wallet'; tryOpenBankerTab(); return; }

  const doOp = async (op) => {
    if (srv.isOnline() && srv.isLoggedIn()) {
      try {
        const memoDefault = op.kind === 'mint' ? '은행장 지급' : op.kind === 'reclaim' ? '은행장 회수' : op.kind === 'adjust' ? '은행장 조정' : '새 판 초기화';
        let msg = '';
        if (op.kind === 'mint') {
          if (!Number.isFinite(op.amount) || op.amount < 1) { toast('지급할 금액을 1코인 이상 입력해 주세요.', 'warn'); return; }
          const targets = op.target === '__all'
            ? (S.mode === 'local' ? wallet.accounts() : S.online.players.filter((p) => !p.isBot))
            : (S.mode === 'local' ? wallet.accounts().filter((a) => a.id === op.target) : S.online.players.filter((p) => p.id === op.target));
          if (!targets.length) { toast('받을 가족을 골라 주세요.', 'warn'); return; }
          const names = [];
          for (const t of targets) {
            const accId = (S.mode === 'local') ? t.id : playerAccountId(t);
            if (!accId) continue;
            const res = await api.api.bankerAdjust({ accountId: accId, mode: 'add', amount: op.amount, memo: op.memo || memoDefault });
            srv.mergeAccounts([res.account], res.bankerId);
            names.push(t.name);
          }
          msg = `🏦 ${names.join(', ')}에게 +${fmt(op.amount)}코인 지급!`;
        } else if (op.kind === 'reclaim') {
          if (!Number.isFinite(op.amount) || op.amount < 1) { toast('회수할 금액을 1코인 이상 입력해 주세요.', 'warn'); return; }
          const res = await api.api.bankerAdjust({ accountId: accountIdOfTarget(op.target), mode: 'deduct', amount: op.amount, memo: op.memo || memoDefault });
          srv.mergeAccounts([res.account], res.bankerId);
          msg = `🏦 ${res.account.name}에게서 ${fmt(-res.delta)}코인 회수! (잔액 ${fmt(res.balance)})`;
        } else if (op.kind === 'adjust') {
          if (!Number.isFinite(op.amount) || op.amount < 0) { toast('바꿀 잔액을 0 이상의 숫자로 입력해 주세요.', 'warn'); return; }
          const res = await api.api.bankerAdjust({ accountId: accountIdOfTarget(op.target), mode: 'set', amount: op.amount, memo: memoDefault });
          srv.mergeAccounts([res.account], res.bankerId);
          msg = `✏️ ${res.account.name}의 잔액을 ${fmt(res.balance)}코인으로 맞췄어요 (${res.delta >= 0 ? '+' : ''}${fmt(res.delta)})`;
        } else if (op.kind === 'reset') {
          if (!Number.isFinite(op.amount) || op.amount < 0) { toast('시작 금액을 0 이상의 숫자로 입력해 주세요.', 'warn'); return; }
          const targets = S.mode === 'local' ? wallet.accounts() : S.online.players.filter((p) => !p.isBot);
          for (const t of targets) {
            const accId = (S.mode === 'local') ? t.id : playerAccountId(t);
            if (!accId) continue;
            const res = await api.api.bankerAdjust({ accountId: accId, mode: 'set', amount: op.amount, memo: memoDefault });
            srv.mergeAccounts([res.account], res.bankerId);
          }
          msg = `🔄 새 판 초기화! 모두 ${fmt(op.amount)}코인으로 (${targets.length}명)`;
        }
        srv.refreshLedger();
        if (msg) { toast(msg, 'good', 3200); audio.play(op.kind === 'reclaim' ? 'coin' : 'coinrain', 0); }
        syncOnlinePlayerCoins();
        if (S.mode === 'host') broadcastRoom();
        renderTopbar(); renderWalletBody(); renderLobbySafe();
      } catch (e) {
        toast('🏦 ' + (e && e.message ? e.message : '은행장 요청을 처리하지 못했어요'), 'warn', 3400);
      }
      return;
    }
    if (S.mode === 'local') {
      let msg = '';
      if (op.kind === 'mint') {
        if (!Number.isFinite(op.amount) || op.amount < 1) { toast('지급할 금액을 1코인 이상 입력해 주세요.', 'warn'); return; }
        const targets = op.target === '__all' ? wallet.accounts() : wallet.accounts().filter((a) => a.id === op.target);
        if (!targets.length) { toast('받을 가족을 골라 주세요.', 'warn'); return; }
        targets.forEach((a) => wallet.bankMint(a.id, op.amount, op.memo || '은행장 지급'));
        msg = `🏦 ${targets.map((a) => a.name).join(', ')}에게 +${fmt(op.amount)}코인 지급!`;
      } else if (op.kind === 'reclaim') {
        if (!Number.isFinite(op.amount) || op.amount < 1) { toast('회수할 금액을 1코인 이상 입력해 주세요.', 'warn'); return; }
        const r = wallet.bankReclaim(op.target, op.amount, op.memo || '은행장 회수');
        if (!r.ok) { toast(r.error, 'warn'); return; }
        msg = `🏦 ${r.name}에게서 ${fmt(-r.delta)}코인 회수! (잔액 ${fmt(r.balance)})`;
      } else if (op.kind === 'adjust') {
        if (!Number.isFinite(op.amount) || op.amount < 0) { toast('바꿀 잔액을 0 이상의 숫자로 입력해 주세요.', 'warn'); return; }
        const r = wallet.bankAdjust(op.target, op.amount, '은행장 조정');
        if (!r.ok) { toast(r.error, 'warn'); return; }
        msg = `✏️ ${r.name}의 잔액을 ${fmt(r.balance)}코인으로 맞췄어요 (${r.delta >= 0 ? '+' : ''}${fmt(r.delta)})`;
      } else if (op.kind === 'reset') {
        if (!Number.isFinite(op.amount) || op.amount < 0) { toast('시작 금액을 0 이상의 숫자로 입력해 주세요.', 'warn'); return; }
        const r = wallet.bankReset(op.amount, '새 판 초기화');
        msg = `🔄 새 판 초기화! 모두 ${fmt(op.amount)}코인으로 (${r.count}명 변경)`;
      }
      if (msg) { toast(msg, 'good', 3200); audio.play(op.kind === 'reclaim' ? 'coin' : 'coinrain', 0); }
      renderTopbar(); renderWalletBody(); renderLobbySafe();
      return;
    }
    if (S.mode === 'host') {
      const r = hostBankOpApply(op);
      if (r && r.error) toast('🏦 ' + r.error, 'warn');
    } else if (S.mode === 'guest' && S.online && S.online.guestApi) {
      S.online.guestApi.send({ t: 'bankOp', op });
      toast('🏦 은행장 요청을 보냈어요…', 'info', 1600);
    }
  };

  if (cmd === 'mint') {
    const target = walletModalCtx.body.querySelector('#bk-mint-target').value;
    const amount = readBankInt('bk-mint-amt');
    const memo = (walletModalCtx.body.querySelector('#bk-mint-memo').value || '').trim();
    doOp({ kind: 'mint', target, amount, memo });
  } else if (cmd === 'reclaim') {
    const target = walletModalCtx.body.querySelector('#bk-take-target').value;
    const amount = readBankInt('bk-take-amt');
    const memo = (walletModalCtx.body.querySelector('#bk-take-memo').value || '').trim();
    doOp({ kind: 'reclaim', target, amount, memo });
  } else if (cmd === 'adjust') {
    const target = walletModalCtx.body.querySelector('#bk-set-target').value;
    const amount = readBankInt('bk-set-amt');
    doOp({ kind: 'adjust', target, amount });
  } else if (cmd === 'reset') {
    const amount = readBankInt('bk-reset-amt');
    if (!Number.isFinite(amount) || amount < 0) { toast('시작 금액을 0 이상의 숫자로 입력해 주세요.', 'warn'); return; }
    modalConfirm({ title: '새 판 초기화', text: `모든 가족의 잔액을 ${fmt(amount)}코인으로 되돌릴까요?`, okLabel: '초기화', danger: true, onOk: () => {
      modalConfirm({ title: '정말 초기화할까요?', text: '지금 잔액과 손익이 모두 사라지고 새 판이 시작돼요. 되돌릴 수 없어요.', okLabel: '정말 초기화!', danger: true, onOk: () => doOp({ kind: 'reset', amount }) });
    } });
  }
}

async function doRefill() {
  const acc = wallet.getActive(); if (!acc) return;
  if (srv.isOnline() && srv.isLoggedIn()) {
    if (acc.id !== srv.loggedAccountId()) { toast(`🎁 무료 리필은 이 기기에 로그인한 @${srv.loggedAccountId()} 계정으로만 받을 수 있어요`, 'warn', 3400); return; }
    try {
      const res = await api.api.refill();
      srv.mergeAccounts([res.account], res.bankerId);
      srv.refreshLedger();
      toast(`🎁 무료 리필 +${fmt(res.amount)}코인 도착!`, 'good');
      audio.play('coinrain', 0);
      syncOnlinePlayerCoins();
      renderTopbar(); renderWalletBody(); renderLobbySafe();
    } catch (e) {
      toast('🎁 ' + (e && e.message ? e.message : '리필하지 못했어요'), 'warn', 3200);
    }
    return;
  }
  const r = wallet.claimRefill(acc.id);
  if (!r.ok) { toast(r.error, 'warn'); return; }
  toast(`🎁 무료 리필 +${fmt(r.amount)}코인 도착!`, 'good');
  audio.play('coinrain', 0);
  sendBalanceToHost();
  renderTopbar(); renderWalletBody(); renderLobbySafe();
}

function confirmDeleteAccount(id) {
  const a = wallet.getAccount(id); if (!a) return;
  if (a.srv) { toast('☁️ 서버 계정은 앱에서 삭제할 수 없어요.', 'warn', 3000); return; }
  modalConfirm({ title: `@${a.handle} 아이디를 삭제할까요?`, text: `남은 코인 ${fmt(a.balance)}과 내역이 사라져요. 되돌릴 수 없어요. (백업 코드를 먼저 받아 두면 안전해요)`, okLabel: '삭제', danger: true, onOk: () => {
    S.local.seats = S.local.seats.filter((s) => s.accountId !== id);
    saveLocal();
    wallet.deleteAccount(id);
    if (!wallet.getActive()) { walletModalCtx && walletModalCtx.close(); renderTopbar(); renderLobby(); openAccountForm(null, { first: true, onDone: () => renderLobby() }); return; }
    toast('아이디를 삭제했어요'); renderTopbar(); renderWalletBody(); renderLobbySafe();
  } });
}

function openAccountForm(existingId = null, opts = {}) {
  const existing = existingId ? wallet.getAccount(existingId) : null;
  const online = srv.isOnline();
  const srvEdit = !!(existing && existing.srv && online);
  let emoji = existing ? existing.emoji : '🙂';
  let busy = false;
  const pinLabel = existing
    ? '🔑 내 접속 코드(4자리 PIN · 비우면 없음)'
    : (online ? '🔑 내 접속 코드(4자리 숫자 PIN · 필수)' : '🔑 내 접속 코드(4자리 PIN · 선택 · 코인 지출 보호)');
  const body = `
    ${opts.first ? `<div class="welcome-note">🎉 놀이방에 오신 걸 환영해요!<br>내 아이디를 만들면 <b>기본 100,000코인</b>을 드려요.${online ? '<br>🟢 놀이방 서버에 연결됐어요 — 닉네임/아이디 + 4자리 숫자 코드(PIN)면 폰·태블릿에서 같은 계정·코인으로 이어서 써요.' : ''}</div>` : ''}
    <label class="fld"><span>닉네임/아이디 (자유 변경 · 화면에 보여요)</span><input id="af-name" type="text" maxlength="16" placeholder="예: 아빠" value="${existing ? esc(existing.name) : ''}"></label>
    ${srvEdit
      ? `<div class="fld"><span>로그인 아이디 (처음 만든 그대로)</span><div class="ro-val" id="af-login-id"><b>@${esc(existing.handle)}</b></div></div>`
      : `<label class="fld"><span>로그인 아이디 (한글·영문·숫자 2~12자${existing ? ' · 자유 변경' : ''})</span><input id="af-handle" type="text" maxlength="12" placeholder="예: 아빠, choi" value="${existing ? esc(existing.handle) : ''}"></label>`}
    <div class="fld"><span>프로필 이모지 (자유 변경)</span><div class="emoji-grid" id="af-emojis">${wallet.AVATARS.map((e) => `<button type="button" class="emoji-btn ${e === emoji ? 'sel' : ''}" data-emoji="${e}">${e}</button>`).join('')}</div></div>
    ${srvEdit
      ? `<div class="fld"><span>🔑 내 접속 코드(4자리 PIN)</span><div class="ro-val pin-code" id="af-pin-code"><span class="pin-dots">••••</span><small>로그인할 때 쓰는 숫자 4자리 코드예요</small></div></div>
         <div class="modal-note">✏️ 닉네임/아이디·이모지는 <b>언제든 자유롭게</b> 바꿀 수 있어요. 바꾼 닉네임으로도 로그인돼요!<br>처음 만든 로그인 아이디 <b>@${esc(existing.handle)}</b> · 🪙 코인 · 내역 · 🏦 은행장은 그대로 유지돼요.</div>`
      : `<label class="fld"><span>${pinLabel}</span><input id="af-pin" type="password" inputmode="numeric" maxlength="4" placeholder="예: 1234" value="${existing ? esc(existing.pin || '') : ''}"></label>`}
    ${existing ? '' : `<div class="modal-note">💡 이름은 언제든 바꿀 수 있어요 · 로그인은 아이디(또는 지금 닉네임)와 <b>4자리 숫자 코드</b>만 기억하세요!<br>🔑 이미 만든 아이디가 있으면 그 아이디와 4자리 숫자 코드만 맞추면 그 계정(코인·기록·은행장) 그대로 이어서 써요.${online ? ' 서버에 없던 아이디면 새 계정으로 등록돼요.' : ''}</div>`}
    <div class="form-err" id="af-err"></div>
    <div class="btn-row"><button type="button" class="btn btn-ghost" data-af="cancel">취소</button><button type="button" class="btn btn-primary big" data-af="save">${existing ? '저장' : (online ? '만들기 / 로그인' : '만들기')}</button></div>
    ${opts.first ? '<button type="button" class="link-btn" data-af="skip">건너뛰고 둘러보기</button>' : ''}`;
  const m = showModal({ title: existing ? (srvEdit ? '내 프로필 · 닉네임 바꾸기' : '가족 아이디 수정') : (online ? '가족 아이디 만들기 / 로그인' : '새 가족 아이디 만들기'), emoji: '🪪', body, dismissible: !opts.first, className: 'form-modal', onClose: () => { if (opts.first && !opts._done) { /* 닫기 불가 */ } } });
  $('.modal-x', m.el)?.remove();
  m.body.querySelector('#af-emojis').onclick = (e) => {
    const b = e.target.closest('[data-emoji]'); if (!b) return;
    emoji = b.dataset.emoji;
    m.body.querySelectorAll('.emoji-btn').forEach((x) => x.classList.toggle('sel', x === b));
  };
  m.body.onclick = async (e) => {
    const t = e.target.closest('[data-af]'); if (!t) return;
    const cmd = t.dataset.af;
    if (cmd === 'cancel') { m.close(); opts.onDone && opts.onDone(); return; }
    if (busy) return;
    if (cmd === 'skip') {
      let h = '나' + Math.floor(100 + Math.random() * 900);
      while (wallet.findByHandle(h)) h = '나' + Math.floor(100 + Math.random() * 900);
      const r = wallet.createAccount({ handle: h, name: '나', emoji: '🙂', pin: '' });
      opts._done = true; m.close();
      if (r.ok) wallet.setActive(r.account.id);
      ensureSeatForActive(); renderTopbar(); renderLobby();
      opts.onDone && opts.onDone(r.account);
      return;
    }
    const name = m.body.querySelector('#af-name').value.trim();
    const handleEl = m.body.querySelector('#af-handle');
    const handle = handleEl ? handleEl.value.trim().replace(/^@/, '') : (existing ? existing.handle : '');
    const pin = (m.body.querySelector('#af-pin') ? m.body.querySelector('#af-pin').value : '').trim();
    const errEl = m.body.querySelector('#af-err');
    if (existing) {
      if (!name) { errEl.textContent = '닉네임을 입력해 주세요.'; return; }
      if (srvEdit) {
        busy = true; t.disabled = true;
        try {
          const res = await srv.updateProfile({ name, avatar: emoji });
          refreshMyProfileInRoom();
          opts._done = true;
          m.close();
          toast('✏️ 닉네임·이모지를 바꿨어요 (아이디·코인·내역·은행장 그대로)', 'good', 2800);
          renderTopbar(); renderWalletBody();
          if (S.screen === 'lobby') renderLobby();
          opts.onDone && opts.onDone(wallet.getAccount(existing.id) || res.account);
        } catch (err) {
          errEl.textContent = api.describeApiError(err);
          busy = false; t.disabled = false;
        }
        return;
      }
      const res = wallet.updateAccount(existing.id, { name, handle, emoji, pin });
      if (!res.ok) { errEl.textContent = res.error; return; }
      refreshMyProfileInRoom();
      opts._done = true;
      m.close();
      toast('✏️ 프로필을 저장했어요 (코인·기록·은행장 그대로)', 'good', 2600);
      renderTopbar();
      if (S.screen === 'lobby') renderLobby();
      opts.onDone && opts.onDone(res.account);
      return;
    }
    // ---------- 서버 온라인: 가입 / 로그인 / 기존 로컬 계정 이관 ----------
    if (online) {
      // 닉네임만 적어도 로그인/가입돼요 (로그인 아이디 칸이 비었으면 닉네임을 아이디로)
      if (!name && !handle) { errEl.textContent = '닉네임/아이디를 입력해 주세요.'; return; }
      const ident = handle || name;
      if (!/^[가-힣A-Za-z0-9_]{2,12}$/.test(ident)) { errEl.textContent = '아이디는 한글·영문·숫자 2~12자로 만들어 주세요.'; return; }
      if (!/^\d{4}$/.test(pin)) { errEl.textContent = '서버 계정은 4자리 숫자 코드(PIN)가 꼭 필요해요. (예: 1234)'; return; }
      busy = true; t.disabled = true;
      try {
        const localCur = wallet.findByHandle(handle || ident);
        const localCand = (localCur && !localCur.srv ? localCur : null)
          || wallet.localBackupList().find((x) => String(x.handle || x.id).toLowerCase() === (handle || ident).toLowerCase());
        let res;
        if (localCand) res = await srv.migrateAccount(localCand, { name, emoji, pin });
        else res = await srv.registerOrLogin({ handle: ident, name, emoji, pin });
        const acc = res.account;
        wallet.setActive(acc.id);
        ensureSeatForActive();
        opts._done = true;
        m.close();
        audio.play('coin', 0);
        if (res.mode === 'login') {
          toast(`🔑 @${acc.handle} 계정으로 로그인! 🪙 ${fmt(acc.balance)}코인 · 폰·태블릿이 같은 계정으로 이어져요`, 'good', 3400);
        } else if (res.carried) {
          toast(`🎉 @${acc.handle} 서버 등록 완료! 기존 잔액 ${fmt(acc.balance)}코인을 그대로 옮겼어요`, 'good', 3400);
        } else {
          toast(`🎉 @${acc.handle} 서버 가입 완료! 🪙 ${fmt(acc.balance)}코인 · 폰·태블릿에서 같은 계정으로 로그인해요`, 'good', 3400);
        }
        renderTopbar();
        if (S.screen === 'lobby') renderLobby();
        opts.onDone && opts.onDone(acc);
      } catch (err) {
        errEl.textContent = api.describeApiError(err);
        busy = false; t.disabled = false;
      }
      return;
    }
    // ---------- 오프라인: 기존 로컬 방식 ----------
    // 이미 있는 아이디(또는 닉네임) → 새 계정을 만들지 않고 4자리 숫자 코드만 맞추면 그 계정으로 로그인 (#15)
    const sameName = wallet.accounts().filter((a) => String(a.name || '').toLowerCase() === handle.toLowerCase());
    if (wallet.findByHandle(handle) || sameName.length === 1) {
      const lg = wallet.loginAccount(handle, pin);
      if (!lg.ok) { errEl.textContent = lg.error; return; }
      wallet.setActive(lg.account.id);
      ensureSeatForActive();
      opts._done = true;
      m.close();
      audio.play('coin', 0);
      toast(`🔑 @${lg.account.handle} 계정으로 로그인! 🪙 ${fmt(lg.account.balance)}코인 · 기록 그대로 이어서 써요`, 'good', 3200);
      renderTopbar();
      if (S.screen === 'lobby') renderLobby();
      opts.onDone && opts.onDone(lg.account);
      return;
    }
    if (!name) { errEl.textContent = '닉네임을 입력해 주세요.'; return; }
    let res;
    res = wallet.createAccount({ handle, name, emoji, pin });
    if (!res.ok) { errEl.textContent = res.error; return; }
    opts._done = true;
    wallet.setActive(res.account.id);
    m.close();
    toast(`🎉 @${res.account.handle} 아이디 완성! 기본 ${fmt(wallet.START_BALANCE)}코인 지급!`, 'good', 3000);
    renderTopbar();
    if (S.screen === 'lobby') renderLobby();
    opts.onDone && opts.onDone(res.account);
  };
  if (!opts.first) setTimeout(() => { const el = m.body.querySelector('#af-name'); if (el) el.focus(); }, 60);
}

function modalAccountPicker() {
  const seated = new Set(S.local.seats.map((s) => s.accountId).filter(Boolean));
  const accs = wallet.accounts();
  const body = `<div class="acc-list">
      ${accs.map((a) => {
        const isSeated = seated.has(a.id);
        const dis = isSeated || S.local.seats.length >= MAX_ROOM;
        return `<div class="acc-row"><span class="acc-av">${esc(a.emoji)}</span><span class="acc-txt"><b>${esc(a.name)}${wallet.isBanker(a.id) ? ' <span class="banker-badge" title="은행장">🏦</span>' : ''}</b> <i>@${esc(a.handle)}${a.pin ? ' 🔒' : ''}</i></span><span class="acc-bal">🪙 ${fmt(a.balance)}</span>
          <button class="btn ${isSeated ? 'btn-ghost' : 'btn-primary'} sm" data-pick="${esc(a.id)}" ${dis ? 'disabled' : ''}>${isSeated ? '앉아 있어요' : '앉히기'}</button></div>`;
      }).join('')}
    </div>
    <div class="btn-row"><button class="btn btn-sage" data-pick="__new">＋ 새 아이디 만들고 앉히기</button></div>`;
  const m = showModal({ title: '가족 계정 앉히기', emoji: '🪑', body });
  m.body.onclick = (e) => {
    const t = e.target.closest('[data-pick]'); if (!t || t.disabled) return;
    const v = t.dataset.pick;
    if (v === '__new') {
      m.close();
      openAccountForm(null, { onDone: (acc) => { addSeatForAccount(acc ? acc.id : wallet.getActiveId()); renderLobby(); } });
      return;
    }
    if (addSeatForAccount(v)) toast(`${wallet.getAccount(v).name} 님 자리에 앉았어요! 🪑`, 'good');
    m.close(); renderLobby();
  };
}

function modalPin(locked, onOk) {
  const body = `<div class="modal-note">🔑 4자리 숫자 코드(PIN)를 입력해야 진행할 수 있어요. (가족이 몰래 코인을 쓰지 못하게 보호해요)</div>
    ${locked.map((a) => `<label class="fld"><span>${esc(a.name)} 님의 4자리 코드(PIN)</span><input type="password" inputmode="numeric" maxlength="4" class="pin-input" data-pin="${esc(a.id)}"></label>`).join('')}
    <div class="form-err" id="pin-err"></div>
    <div class="btn-row"><button class="btn btn-ghost" data-pin-act="cancel">취소</button><button class="btn btn-primary big" data-pin-act="ok">확인</button></div>`;
  const m = showModal({ title: '4자리 코드(PIN) 확인', emoji: '🔑', body });
  m.body.onclick = (e) => {
    const t = e.target.closest('[data-pin-act]'); if (!t) return;
    if (t.dataset.pinAct === 'cancel') { m.close(); return; }
    let ok = true;
    m.body.querySelectorAll('[data-pin]').forEach((inp) => { if (!wallet.verifyPin(inp.dataset.pin, inp.value.trim())) ok = false; });
    if (!ok) { m.body.querySelector('#pin-err').textContent = 'PIN이 맞지 않아요. 다시 확인해 주세요.'; return; }
    m.close(); onOk();
  };
}

function openTransferModal(presetTo = null) {
  const acc = wallet.getActive(); if (!acc) return;
  const localMode = S.mode === 'local';
  const recipients = localMode
    ? wallet.accounts().filter((a) => a.id !== acc.id).map((a) => ({ key: 'acc:' + a.id, name: a.name, emoji: a.emoji, sub: '@' + a.handle, coins: a.balance }))
    : S.online.players.filter((p) => p.id !== S.online.meId && !p.isBot).map((p) => ({ key: 'mem:' + p.id, name: p.name, emoji: p.emoji, sub: (p.handle ? '@' + p.handle : (p.isHost ? '방장' : '같은 방')), coins: p.coins || 0 }));
  if (!recipients.length) {
    toast(localMode ? '보낼 가족이 없어요. 지갑에서 가족 아이디를 먼저 만들어 주세요!' : '보낼 수 있는 방 참가자가 없어요', 'warn', 3600);
    return;
  }
  let toKey = presetTo && recipients.some((r) => r.key === presetTo) ? presetTo : recipients[0].key;
  let amount = 0; let memo = '';
  const quick = [1000, 5000, 10000, 50000];
  const memos = ['용돈', '판돈 지원', '커피 ☕', '칭찬해 🥰'];
  const m = showModal({ title: '코인 보내기', emoji: '💸', body: '<div id="tf-wrap"></div>', className: 'form-modal transfer-modal' });
  function render() {
    const wrap = m.body.querySelector('#tf-wrap');
    const cur = wallet.getActive();
    wrap.innerHTML = `
      <div class="tf-bal">보내는 사람: <b>${esc(cur.emoji)} ${esc(cur.name)}</b> · 🪙 ${fmt(cur.balance)}코인</div>
      <div class="fld"><span>받는 사람</span><div class="rcp-list">${recipients.map((r) => `<button type="button" class="rcp ${r.key === toKey ? 'sel' : ''}" data-rcp="${esc(r.key)}"><span class="rcp-av">${esc(r.emoji)}</span><span class="rcp-txt"><b>${esc(r.name)}</b><i>${esc(r.sub)} · 🪙 ${fmt(r.coins)}</i></span></button>`).join('')}</div></div>
      <div class="fld"><span>보낼 금액 (코인)</span>
        <div class="quick-row">${quick.map((q) => `<button type="button" class="chip-btn" data-add="${q}">+${fmt(q)}</button>`).join('')}<button type="button" class="chip-btn" data-add="clear">초기화</button></div>
        <input id="tf-amt" type="number" inputmode="numeric" min="1" step="100" value="${amount || ''}" placeholder="금액 입력">
      </div>
      <div class="fld"><span>메모 (선택)</span>
        <div class="quick-row">${memos.map((mo) => `<button type="button" class="chip-btn ${memo === mo ? 'sel' : ''}" data-memo="${esc(mo)}">${esc(mo)}</button>`).join('')}</div>
        <input id="tf-memo" type="text" maxlength="24" placeholder="예: 용돈" value="${esc(memo)}">
      </div>
      <div class="form-err" id="tf-err"></div>
      <div class="btn-row"><button type="button" class="btn btn-ghost" data-tf="cancel">취소</button><button type="button" class="btn btn-primary big" data-tf="send">💸 보내기</button></div>`;
    wrap.querySelector('#tf-amt').oninput = (ev) => { amount = Math.max(0, Math.floor(Number(ev.target.value) || 0)); };
    wrap.querySelector('#tf-memo').oninput = (ev) => { memo = ev.target.value; };
  }
  render();
  m.body.onclick = (e) => {
    const rcp = e.target.closest('[data-rcp]'); if (rcp) { toKey = rcp.dataset.rcp; render(); return; }
    const add = e.target.closest('[data-add]'); if (add) {
      const v = add.dataset.add;
      const bal = wallet.getActive().balance;
      amount = v === 'clear' ? 0 : Math.max(0, Math.min(bal, (amount || 0) + Number(v)));
      render(); return;
    }
    const mo = e.target.closest('[data-memo]'); if (mo) { memo = mo.dataset.memo; render(); return; }
    const tf = e.target.closest('[data-tf]'); if (!tf) return;
    if (tf.dataset.tf === 'cancel') { m.close(); return; }
    const err = m.body.querySelector('#tf-err');
    const curAcc = wallet.getActive();
    const r = recipients.find((x) => x.key === toKey);
    if (!r) { err.textContent = '받는 사람을 골라 주세요.'; return; }
    if (!Number.isInteger(amount) || amount < 1) { err.textContent = '보낼 금액을 1코인 이상 입력해 주세요.'; return; }
    if (amount > curAcc.balance) { err.textContent = `잔액이 부족해요 (보유 ${fmt(curAcc.balance)}코인)`; return; }
    if(prefs.safe&&amount>=50000&&!window.confirm(r.name+' 님에게 '+fmt(amount)+'코인을 보낼까요?'))return;
    const doSend = async () => {
      if (srv.isOnline() && srv.isLoggedIn()) {
        if (curAcc.id !== srv.loggedAccountId()) { err.textContent = `이 기기는 @${srv.loggedAccountId()} 계정으로 로그인돼 있어요. 그 계정으로만 서버 송금을 할 수 있어요.`; return; }
        const toAccId = localMode ? r.key.slice(4) : accountIdOfTarget(r.key.slice(4));
        if (!toAccId) { err.textContent = '받는 사람을 찾을 수 없어요.'; return; }
        try {
          const res = await api.api.transfer({ to: toAccId, amount, memo });
          srv.mergeAccounts([res.from, res.to], res.bankerId);
          srv.refreshLedger();
          m.close();
          toast(`💸 ${r.name}님에게 ${fmt(amount)}코인을 보냈어요!${memo ? ` (“${memo}”)` : ''}`, 'good', 3000);
          audio.play('coin', 0);
          syncOnlinePlayerCoins();
          if (S.mode === 'host') broadcastRoom();
          renderTopbar(); renderWalletBody(); renderLobbySafe();
        } catch (e2) {
          err.textContent = api.describeApiError(e2);
        }
        return;
      }
      const res = localMode
        ? wallet.transfer({ from: curAcc.id, to: r.key.slice(4), amount, memo })
        : onlineTransfer({ toId: r.key.slice(4), amount, memo });
      if (!res.ok) { err.textContent = res.error || '보내지 못했어요.'; return; }
      m.close();
      toast(`💸 ${r.name}님에게 ${fmt(amount)}코인을 보냈어요!${memo ? ` (“${memo}”)` : ''}`, 'good', 3000);
      audio.play('coin', 0);
      renderTopbar(); renderWalletBody(); renderLobbySafe();
    };
    if (curAcc.pin) modalPin([{ id: curAcc.id, name: curAcc.name }], doSend); else doSend();
  };
}

function onlineTransfer({ toId, amount, memo }) {
  const acc = wallet.getActive(); if (!acc) return { ok: false, error: '계정이 없어요' };
  if (!S.online) return { ok: false, error: '온라인 방이 없어요' };
  const players = S.online.players;
  const meP = players.find((p) => p.id === S.online.meId);
  const toP = players.find((p) => p.id === toId);
  if (!toP) return { ok: false, error: '받는 사람을 찾을 수 없어요.' };
  if (amount > acc.balance) return { ok: false, error: '잔액이 부족해요.' };
  const res = wallet.applyExternalSend(acc.id, amount, toP.name, memo || '코인 보내기');
  if (!res.ok) return res;
  if (meP) meP.coins = wallet.balanceOf(acc.id);
  toP.coins = (toP.coins || 0) + amount;
  if (S.mode === 'host') {
    S.online.hostApi.send(toP.id, { t: 'receive', amount, memo: memo || '', fromName: acc.name, kind: 'transfer' });
    S.online.hostApi.broadcast({ t: 'toast', text: `💸 ${acc.name}님이 ${toP.name}님에게 ${fmt(amount)}코인을 보냈어요!`, kind: 'good' });
    broadcastRoom();
  } else if (S.mode === 'guest') {
    S.online.guestApi.send({ t: 'transfer', to: toP.id, amount, memo: memo || '' });
  }
  return { ok: true };
}

function openBackupModal() {
  const code = wallet.exportBackup();
  const body = `
    <div class="modal-note">📱 다른 폰으로 아이디·PIN·코인을 옮길 때 쓰는 코드예요. 이 코드를 아는 사람은 코인을 가져갈 수 있으니 가족끼리만 나눠 주세요.</div>
    <label class="fld"><span>내 백업 코드 (전체 계정)</span><textarea id="bk-out" class="codebox" rows="4" readonly>${esc(code)}</textarea></label>
    <div class="btn-row"><button type="button" class="btn btn-primary" id="bk-copy">📋 코드 복사</button></div>
    <h4 class="w-sec">🔑 복원하기</h4>
    <label class="fld"><span>다른 폰에서 받은 백업 코드를 붙여넣으세요</span><textarea id="bk-in" class="codebox" rows="4" placeholder="FCRW1-... 로 시작하는 코드"></textarea></label>
    <div class="form-err" id="bk-err"></div>
    <div class="btn-row"><button type="button" class="btn btn-sage big" id="bk-import">🔑 복원하기</button></div>`;
  const m = showModal({ title: '지갑 백업 / 복원', emoji: '🔑', body, className: 'form-modal' });
  m.body.querySelector('#bk-copy').onclick = () => {
    const ta = m.body.querySelector('#bk-out'); ta.select();
    copyText(ta.value, '백업 코드를 복사했어요! 📋');
  };
  m.body.querySelector('#bk-import').onclick = () => {
    const raw = m.body.querySelector('#bk-in').value;
    const res = wallet.importBackup(raw);
    const err = m.body.querySelector('#bk-err');
    if (!res.ok) { err.textContent = res.error; return; }
    err.textContent = '';
    toast(`🔑 복원 완료! 새 아이디 ${res.added.length}개 · 갱신 ${res.updated.length}개`, 'good', 3200);
    renderTopbar(); renderWalletBody(); renderLobbySafe();
    m.close();
    if (S.mode === 'guest') sendBalanceToHost();
  };
}

function openBonusModal() {
  if (S.mode !== 'host' || !S.online) { toast('방장만 보너스를 줄 수 있어요', 'warn'); return; }
  const players = S.online.players.filter((p) => !p.isBot);
  let target = 'all'; let amount = 10000;
  const quick = [10000, 50000, 100000];
  const m = showModal({ title: '방장 보너스 지급', emoji: '👑', body: '<div id="bn-wrap"></div>', className: 'form-modal' });
  function render() {
    const wrap = m.body.querySelector('#bn-wrap');
    wrap.innerHTML = `
      <div class="modal-note">👑 방장이 가족들에게 가상 코인을 쏠 수 있어요! (은행에서 지급 — 내 잔액은 줄지 않아요)</div>
      <div class="fld"><span>받을 사람</span><div class="rcp-list">
        <button type="button" class="rcp ${target === 'all' ? 'sel' : ''}" data-bt="all"><span class="rcp-av">👥</span><span class="rcp-txt"><b>모두에게</b><i>${players.length}명 모두</i></span></button>
        ${players.map((p) => `<button type="button" class="rcp ${target === p.id ? 'sel' : ''}" data-bt="${esc(p.id)}"><span class="rcp-av">${esc(p.emoji)}</span><span class="rcp-txt"><b>${esc(p.name)}${p.isHost ? ' (나)' : ''}</b><i>🪙 ${fmt(p.coins || 0)}</i></span></button>`).join('')}
      </div></div>
      <div class="fld"><span>금액 (코인)</span>
        <div class="quick-row">${quick.map((q) => `<button type="button" class="chip-btn ${amount === q ? 'sel' : ''}" data-ba="${q}">+${fmt(q)}</button>`).join('')}</div>
        <input id="bn-amt" type="number" min="1" step="1000" value="${amount}">
      </div>
      <div class="btn-row"><button type="button" class="btn btn-ghost" data-bn="cancel">취소</button><button type="button" class="btn btn-primary big" data-bn="give">👑 지급하기</button></div>`;
    wrap.querySelector('#bn-amt').oninput = (ev) => { amount = Math.max(0, Math.floor(Number(ev.target.value) || 0)); };
  }
  render();
  m.body.onclick = (e) => {
    const bt = e.target.closest('[data-bt]'); if (bt) { target = bt.dataset.bt; render(); return; }
    const ba = e.target.closest('[data-ba]'); if (ba) { amount = Number(ba.dataset.ba); render(); return; }
    const bn = e.target.closest('[data-bn]'); if (!bn) return;
    if (bn.dataset.bn === 'cancel') { m.close(); return; }
    if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) { toast('금액을 확인해 주세요 (1 ~ 1,000,000코인)', 'warn'); return; }
    const targets = target === 'all' ? players : players.filter((p) => p.id === target);
    grantBonus(targets, amount);
    m.close();
  };
}

function grantBonus(targets, amount) {
  if (srv.isOnline() && srv.isLoggedIn()) {
    (async () => {
      try {
        const names = [];
        for (const p of targets) {
          const accId = playerAccountId(p);
          if (!accId) continue;
          const res = await api.api.bankerBonus({ amount, memo: '방장 보너스', accountId: accId });
          srv.mergeAccounts(res.accounts || [], res.bankerId);
          names.push(p.name);
        }
        srv.refreshLedger();
        const text = `👑 방장 보너스! ${names.join(', ')} +${fmt(amount)}코인`;
        audio.play('coinrain', 0);
        if (S.mode === 'host' && S.online && S.online.hostApi) S.online.hostApi.broadcast({ t: 'toast', text, kind: 'good' });
        toast(text, 'good', 3200);
        syncOnlinePlayerCoins();
        if (S.mode === 'host') broadcastRoom();
        renderTopbar(); renderLobbySafe(); renderWalletBody();
      } catch (e) {
        toast('👑 ' + (e && e.message ? e.message : '보너스를 지급하지 못했어요'), 'warn', 3400);
      }
    })();
    return;
  }
  const hostAcc = wallet.getActive();
  const names = [];
  for (const p of targets) {
    if (p.isHost) { if (hostAcc) { wallet.grant(hostAcc.id, amount, '방장 보너스', 'bonus'); p.coins = wallet.balanceOf(hostAcc.id); } }
    else { p.coins = (p.coins || 0) + amount; S.online.hostApi.send(p.id, { t: 'receive', amount, memo: '방장 보너스', fromName: hostAcc ? hostAcc.name : '방장', kind: 'bonus' }); }
    names.push(p.name);
  }
  const text = `👑 방장 보너스! ${names.join(', ')} +${fmt(amount)}코인`;
  audio.play('coinrain', 0);
  S.online.hostApi.broadcast({ t: 'toast', text, kind: 'good' });
  toast(text, 'good', 3200);
  broadcastRoom(); renderTopbar(); renderLobbySafe(); renderWalletBody();
}

function modalConfirm({ title, text, okLabel = '확인', cancelLabel = '취소', onOk, danger = false, hideCancel = false }) {
  const body = `<div class="modal-note">${esc(text)}</div>
    <div class="btn-row">
      ${hideCancel ? '' : `<button class="btn btn-ghost" data-cf="cancel">${esc(cancelLabel)}</button>`}
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'} big" data-cf="ok">${esc(okLabel)}</button>
    </div>`;
  const m = showModal({ title: esc(title), body, dismissible: !hideCancel });
  m.body.onclick = (e) => {
    const t = e.target.closest('[data-cf]'); if (!t) return;
    m.close();
    if (t.dataset.cf === 'ok' && onOk) onOk();
  };
}

// ============================================================
// 게임 시작 · 진행 · 동기화
// ============================================================
// ============================================================
// 게임 옵션 저장 (우리 집 기본값 — localStorage) · 온라인 방 동기화
// ============================================================
const OPTS_KEY = (gameId) => `fcr_opts_${gameId}_v1`;

function clampOptVal(o, v) {
  if (o.choices) return o.choices.some((c) => c.v === v) ? v : o.def;
  let n = Number(v);
  if (!Number.isFinite(n)) n = o.def;
  n = Math.round(n);
  const min = o.min ?? 0;
  const max = o.max ?? 10000000;
  return Math.max(min, Math.min(max, n));
}
function defaultOpts(game) {
  return Object.fromEntries((game.options || []).map((o) => [o.key, o.def]));
}
function loadSavedOpts(game) {
  const out = defaultOpts(game);
  if (!game || !(game.options || []).length) return out;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(OPTS_KEY(game.id)) || 'null'); } catch (e) { saved = null; }
  if (!saved || typeof saved !== 'object') return out;
  for (const o of game.options || []) {
    if (saved[o.key] !== undefined) out[o.key] = clampOptVal(o, saved[o.key]);
  }
  return out;
}
function saveOpts(game, opts) {
  try { localStorage.setItem(OPTS_KEY(game.id), JSON.stringify(opts)); } catch (e) { /* ignore */ }
}
function resetSavedOpts(game) {
  try { localStorage.removeItem(OPTS_KEY(game.id)); } catch (e) { /* ignore */ }
}

function optionSummary(game, opts) {
  const parts = [];
  for (const o of game.options || []) {
    if (o.house) continue; // 우리 집 규칙 금액은 상단바에 다 적지 않는다
    if (o.hideSummary) continue; // 진행 속도·광팔기 방식 같은 부가 설정은 ⚙️ 버튼으로 확인
    if (o.choices) {
      const c = o.choices.find((x) => x.v === opts[o.key]);
      if (c) parts.push(`${o.label} ${c.label}`);
    } else if (opts[o.key] !== undefined) {
      parts.push(`${o.label} ${fmt(opts[o.key])}${o.unit || '코인'}`);
    }
  }
  return parts.join(' · ');
}

function openGameStartModal(gameId) {
  const game = GAME_BY_ID[gameId];
  if (!game) return;
  if (gameIsDisabled(gameId)) {
    if (canManageGames()) { toast('🛠 꺼 둔 게임이에요 — 게임 관리에서 다시 켤 수 있어요', 'info', 2400); openGameManagerModal(gameId); }
    else toast(DISABLED_MSG, 'warn', 2800);
    return;
  }
  if (S.mode === 'guest') { toast('방장이 게임을 골라요! 잠시만 기다려 주세요 😊', 'info', 2600); return; }
  const opts = loadSavedOpts(game);
  const optDefs = game.options || [];
  const choiceOpts = optDefs.filter((o) => o.choices);
  const houseOpts = optDefs.filter((o) => !o.choices);
  let houseOpen = false;
  const m = showModal({ title: `${game.emoji} ${game.name}`, body: '<div id="gsm-body"></div>', className: 'start-modal', dismissible: true });
  const body = m.body.querySelector('#gsm-body');
  const persist = () => { saveOpts(game, opts); if (S.mode === 'host') broadcastRoom(); };
  const houseSummary = () => houseOpts.map((o) => `${o.label.split(' ')[0]} ${fmt(opts[o.key])}`).join(' · ');
  function renderBody() {
    const members = participants();
    const playable = members.slice(0, game.maxPlayers);
    const canAddBot = (S.mode === 'local' || S.mode === 'host') && members.length < game.maxPlayers && members.length < 6;
    const enough = playable.length >= game.minPlayers;
    body.innerHTML = `
      <button class="chip-btn" data-gsm="star">${prefs.stars.includes(gameId)?'★ 즐겨찾기 해제':'☆ 즐겨찾기 추가'}</button>
      <p class="gsm-desc">${esc(game.desc)}</p>
      <ul class="rules-list">${game.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      ${choiceOpts.length ? `<div class="gsm-opt"><h4>게임 설정</h4>${choiceOpts.map((o) => `<div class="opt-row"><span class="opt-label">${esc(o.label)}</span><div class="opt-choices">${o.choices.map((c) => `<button type="button" class="chip-btn ${opts[o.key] === c.v ? 'sel' : ''}" data-opt="${o.key}" data-val='${esc(JSON.stringify(c.v))}'>${esc(c.label)}</button>`).join('')}</div></div>`).join('')}</div>` : ''}
      ${houseOpts.length ? `<details class="gsm-house" ${houseOpen ? 'open' : ''}>
        <summary>🏠 우리 집 규칙 금액 <small>${esc(houseSummary())}</small></summary>
        <div class="gsm-house-body">
          ${houseOpts.map((o) => `<div class="opt-row house-row"><label class="opt-label" for="opt-${esc(o.key)}">${esc(o.label)}</label><div class="opt-num-wrap"><input id="opt-${esc(o.key)}" class="opt-num" type="number" inputmode="numeric" min="${o.min ?? 0}" max="${o.max ?? 10000000}" step="${o.step ?? 100}" value="${esc(opts[o.key])}" data-optnum="${esc(o.key)}"><span>${esc(o.unit || '코인')}</span></div></div>`).join('')}
          <div class="gsm-house-foot"><span class="gsm-house-note">적어 둔 금액은 이 기기에 저장돼요${S.mode === 'host' ? ' · 온라인 방에서는 방장 설정이 모든 폰에 적용돼요' : ''}.</span><button type="button" class="btn btn-ghost sm" data-gsm="resetopts">기본값 복원</button></div>
        </div>
      </details>` : ''}
      <div class="gsm-players">
        <h4>참가자 (${playable.length}명) ${members.length > game.maxPlayers ? `<small>— 정원 ${game.maxPlayers}명 · 초과 ${members.length - game.maxPlayers}명은 👀 관전 중</small>` : ''}</h4>
        <div class="gsm-plist">${playable.map((p) => `<span class="gsm-chip">${esc(p.emoji)} ${esc(p.name)}${p.isBot ? ' 🤖' : ''}${game.betting && !p.isBot ? `<i>🪙 ${fmt(memberCoins(p))}</i>` : ''}</span>`).join('')}</div>
        ${!enough ? `<div class="hint-box warn">⚠️ ${game.minPlayers}명 이상 필요해요! ${canAddBot ? 'AI 봇을 추가하면 바로 시작할 수 있어요.' : '가족이 들어오기를 기다려 주세요.'}</div>` : ''}
        ${canAddBot ? `<button type="button" class="btn btn-sage sm" data-gsm="addbot">🤖 AI 봇 추가 (${playable.length}/${game.maxPlayers})</button>` : ''}
      </div>
      <p class="gsm-coin-note">${game.betting
        ? `💰 지갑 코인이 오가는 게임이에요${optDefs.length ? ' — 위 설정에 따라 코인 변동이 달라져요.' : '.'} (AI 봇과 하면 코인은 은행에서 나와요)`
        : `🎁 1등에게 우승 보너스 +${fmt(wallet.WIN_BONUS)}코인 (지갑으로 들어와요)`}</p>
      <div class="btn-row"><button type="button" class="btn btn-ghost" data-gsm="cancel">취소</button><button type="button" class="btn btn-primary big" data-gsm="start" ${enough ? '' : 'disabled'}>🚀 시작!</button></div>`;
  }
  renderBody();
  body.addEventListener('toggle', (e) => { if (e.target && e.target.classList && e.target.classList.contains('gsm-house')) houseOpen = e.target.open; }, true);
  const syncHouseSummary = () => { const sm = body.querySelector('.gsm-house summary small'); if (sm) sm.textContent = houseSummary(); };
  body.oninput = (e) => {
    const inp = e.target.closest('[data-optnum]'); if (!inp) return;
    const o = houseOpts.find((x) => x.key === inp.dataset.optnum); if (!o) return;
    const raw = String(inp.value).trim();
    if (raw === '') return; // 비운 채 입력 중이면 기다린다
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return;
    opts[o.key] = clampOptVal(o, n);
    persist(); syncHouseSummary();
  };
  body.onchange = (e) => {
    const inp = e.target.closest('[data-optnum]'); if (!inp) return;
    const o = houseOpts.find((x) => x.key === inp.dataset.optnum); if (!o) return;
    opts[o.key] = clampOptVal(o, inp.value);
    inp.value = String(opts[o.key]);
    persist(); syncHouseSummary();
  };
  body.onclick = (e) => {
    const t = e.target.closest('[data-opt],[data-gsm]'); if (!t || t.disabled) return;
    if (t.dataset.opt) { opts[t.dataset.opt] = JSON.parse(t.dataset.val); persist(); renderBody(); return; }
    const cmd = t.dataset.gsm;
    if(cmd==='star'){
      prefs.stars=prefs.stars.includes(gameId)?prefs.stars.filter(k=>k!==gameId):[gameId,...prefs.stars];
      saveDisplay();renderBody();renderLobby();return;
    }
    if (cmd === 'addbot') {
      if (S.mode === 'host') addBotHost(); else addBotLocal();
      renderBody();
    } else if (cmd === 'resetopts') {
      Object.assign(opts, defaultOpts(game));
      resetSavedOpts(game);
      if (S.mode === 'host') broadcastRoom();
      renderBody();
      toast('🏠 기본값으로 되돌렸어요', 'good');
    } else if (cmd === 'cancel') m.close();
    else if (cmd === 'start') { m.close(); requestStart(gameId, { ...opts }); }
  };
}

function requestStart(gameId, opts) {
  const game = GAME_BY_ID[gameId];
  if (S.mode === 'local') {
    const members = localMembers().slice(0, game.maxPlayers).filter((m) => !m.isBot && m.accountId);
    const locked = members.map((m) => ({ id: m.accountId, name: m.name, pin: wallet.getAccount(m.accountId)?.pin })).filter((x) => x.pin);
    if (locked.length) modalPin(locked, () => startGame(gameId, opts)); else startGame(gameId, opts);
  } else if (S.mode === 'host') {
    const acc = wallet.getActive();
    if (acc && acc.pin) modalPin([{ id: acc.id, name: acc.name }], () => startGame(gameId, opts)); else startGame(gameId, opts);
  }
}

function startGame(gameId, opts = {}, meta = {}) {
  const game = GAME_BY_ID[gameId];
  if (!game) return;
  if (gameIsDisabled(gameId)) { toast(DISABLED_MSG, 'warn', 2800); return; }
  const membersAll = participants();
  const chosenBase = membersAll.slice(0, game.maxPlayers);
  if (chosenBase.length < game.minPlayers) { toast('인원이 부족해요!', 'warn'); return; }
  const prev = S.session;
  // fcr-v8: 새 판(로비에서 게임 시작·첫 판·새 방)은 참가자 순서를 무작위로 섞는다 — 매번 같은 사람이 선이 되지 않게!
  // 연속 판(한 판 더)은 전 판 순서를 유지하고 전 판 승자를 선(startSeat)으로 한다.
  let chosen;
  if (meta.rematch && prev && Array.isArray(prev.order) && prev.order.length) {
    const byId = new Map(chosenBase.map((m) => [m.id, m]));
    chosen = prev.order.map((id) => byId.get(id)).filter(Boolean);
    for (const m of chosenBase) if (!chosen.includes(m)) chosen.push(m);
  } else {
    chosen = shuffle(chosenBase.slice());
  }
  const players = chosen.map((m) => ({ id: m.id, name: m.name, emoji: m.emoji, isBot: !!m.isBot }));
  const bench = membersAll.slice(game.maxPlayers).map((m) => ({ id: m.id, name: m.name, emoji: m.emoji, isBot: !!m.isBot }));
  const balances = {};
  for (const m of chosen) balances[m.id] = memberCoins(m);
  const round = meta.rematch && prev ? (prev.round || 0) + 1 : 0;
  // 연속 게임: 전 판에 한 명이 이겼으면 그 승자가 선(먼저 시작/딜러)으로! 무승부·나가리면 기본(기존 순서 유지/순환)
  let startSeat;
  if (meta.rematch && prev && prev.state && prev.state.result) {
    const ws = prev.state.result.winners || [];
    if (ws.length === 1) {
      const idx = chosen.findIndex((m) => m.id === ws[0]);
      if (idx >= 0) startSeat = idx;
    }
  }
  const createOpts = { ...opts, balances, round };
  if (startSeat != null) createOpts.startSeat = startSeat;
  let state;
  try { state = game.create(players, createOpts); }
  catch (err) { console.error(err); toast('게임을 시작하지 못했어요: ' + err.message, 'warn', 4000); return; }
  const s = {
    sid: ++sidSeq, gameId, game, startCoins:{...balances}, opts: { ...opts }, round, state, view: null,
    order: players.map((p) => p.id),
    spectators: bench,
    viewerId: null, unveiledId: null, resultApplied: false, resultModalShown: false, botTimer: null, revealTimer: null, pauseTimer: null, curtainDelayDone: false, flipPauseKey: null, sfxSeq: -1,
  };
  entering(s.gameId); S.session = s; S.screen = 'game'; S.curtain = false;
  audio.play('shuffle', 0);
  closeAllModals();
  if (S.mode === 'local') localSync();
  else if (S.mode === 'host') hostSync(s);
}

// ---------- 고스톱 진행 속도 프리셋 (fcr-v8) ----------
// slow = 🐢 아주 느리게(부모님 모드, 기본의 ×1.5) / normal = 🌸 여유 있게(기본) / fast = ⚡ 빠르게(fcr-v7 정도)
//  flipPause: 뒤집은 패로 먹은 턴 멈춤 / botTurn: 봇 손패 내고 뒤집기 사이 / botDecision: 봇 pick·고/스톱·광팔기 선택 / curtainDelay: 다음 사람 가림막 전 잠깐 보기
export const GOSTOP_PACE = {
  slow:   { flipPause: 6300, botTurn: 3525, botDecision: 3675, curtainDelay: 2700 },
  normal: { flipPause: 4200, botTurn: 2350, botDecision: 2450, curtainDelay: 1800 },
  fast:   { flipPause: 2200, botTurn: 1250, botDecision: 1250, curtainDelay: 1250 },
};
function speedOf(s) {
  const sp = s && s.opts && s.opts.speed;
  return GOSTOP_PACE[sp] ? sp : 'normal';
}
function gostopPace(s) {
  return GOSTOP_PACE[speedOf(s)] || GOSTOP_PACE.normal;
}
function botDelay(s, st) {
  const factor=s.gameId==='gostop'?1:1.55;
  return Math.round(baseBotDelay(s,st)*factor);
}
function baseBotDelay(s, st) {
  if(s?.gameId==='croc')return st.bite?1650:prefs.large?1450:840;
  if(s?.gameId==='travel')return prefs.large?2900:st.fx?.kind==='roll'?2350:1600;
  if(['pool','flick'].includes(s?.gameId))return prefs.large?2350:1600;

  if(prefs.large&&s?.gameId!=='gostop')return 1700;
  if (s && s.gameId === 'gostop') {
    const pace = gostopPace(s);
    const ph = st && st.phase;
    if (ph === 'pick' || ph === 'goStop' || ph === 'gwangSell') return pace.botDecision;
    return pace.botTurn;
  }
  // fcr-v9 신규 5종 봇 텀
  if (s && s.gameId === 'drawquiz') return st && st.phase === 'draw' ? 1400 : 1000;
  if (s && s.gameId === 'chosung') return 1100;
  if (s && s.gameId === 'liar') return 950;
  if (s && (s.gameId === 'minesweeper' || s.gameId === 'connect4')) return 820;
  if (s && s.gameId === 'yutnori') return 1100;
  return 780;
}

// 봇 행동 실행 — 실패(거부)하면 안전한 대체 행동을 시도해 절대 멈추지 않게 한다.
function runBotAction(s, game, st, actorId) {
  const key = `${st.phase}|${st.curIdx ?? ''}|${actorId}|${JSON.stringify(st.turnIdx ?? '')}|${(st.log || []).length}`;
  const before = { phase: st.phase, actor: game.actorId(st), logN: (st.log || []).length };
  const progressed = () => st.phase !== before.phase || game.actorId(st) !== before.actor || (st.log || []).length !== before.logN;
  let a = null;
  try { a = game.bot(st); } catch (err) { console.warn('[botError]', game.id, err); }
  if (a) {
    let r = null; let threw = null;
    try { r = game.action(st, actorId, a); } catch (err) { console.warn('[botThrow]', game.id, err); threw = err; r = { error: String(err && err.message) }; }
    if (r && r.ok !== false && !r.error) { s.botFailKey = null; s.botFails = 0; return true; }
    // 반환값이 undefined여도 판이 실제로 진행됐으면(재경기 재딜 등) 성공으로 본다
    if (!threw && (r === undefined || r === null) && progressed()) { s.botFailKey = null; s.botFails = 0; return true; }
    console.warn('[botActionRejected]', game.id, r && r.error, JSON.stringify(a), 'phase=' + st.phase);
  }
  // 연속 실패 시 대체 행동으로 넘어가기 (무한 반복 방지)
  if (s.botFailKey === key) s.botFails = (s.botFails || 0) + 1; else { s.botFailKey = key; s.botFails = 1; }
  if (st.phase === 'gwangSell') {
    // 광팔기 선택 안전망: 봇이 어떤 이유로든 거부되면 무조건 '치기'로 진행 (멈춤 방지)
    try {
      const r3 = game.action(st, actorId, { type: 'gwangsel', choice: 'play' });
      if (r3 && r3.ok !== false && !r3.error) { s.botFailKey = null; s.botFails = 0; return true; }
    } catch (e) { /* next */ }
  }
  const fallbacks = [{ type: 'draw' }, { type: 'fold' }, { type: 'check' }, { type: 'call' }, { type: 'pass' }, { type: 'stand' }, { type: 'bank' }, { type: 'declare' }, { type: 'done' }];
  for (const fb of fallbacks) {
    try {
      const r2 = game.action(st, actorId, fb);
      if (r2 && r2.ok !== false && !r2.error) { s.botFailKey = null; s.botFails = 0; return true; }
    } catch (e) { /* next */ }
  }
  // 그래도 안 되면 이 판을 접고 로비로 (교착 방지)
  console.warn('[botStuck]', game.id, '판을 종료합니다');
  try { toast('봇이 행동을 찾지 못해 이 판을 마무리했어요', 'warn'); } catch (e) { /* ignore */ }
  if (S.session === s) { S.session = null; S.screen = 'lobby'; S.curtain = false; renderLobby(); }
  return false;
}

// 페이지가 백그라운드/절전에서 돌아와 예약된 봇 타이머가 사라진 경우를 스스로 복구하는 감시기
setInterval(() => {
  if (S.screen !== 'game' || !S.session) return;
  const s = S.session;
  if (S.mode !== 'local' && S.mode !== 'host') return;
  const st = s.state; if (!st || st.phase === 'done' || !s.view) return;
  const actorId = s.game.actorId(st); if (!actorId) return;
  const members = S.mode === 'local' ? localMembers() : (S.online ? S.online.players : []);
  const m = members.find((x) => x.id === actorId);
  const thinking = S.mode === 'local' ? s.botThinking : s.botPendingActor;
  if (m && m.isBot && thinking && Date.now() - (s.botScheduledAt || 0) > botDelay(s, st) + 1400) {
    s.botThinking = S.mode === 'local' ? null : s.botThinking; s.botPendingActor = null;
    runBotAction(s, s.game, st, actorId);
    if (S.mode === 'local') localSync(); else hostSync(s);
  }
}, 2000);

// ---- 로컬(한 기기) 동기화 ----
function localSync() {
  const s = S.session; if (!s || S.mode !== 'local') return;
  clearTimeout(s.botTimer);
  const st = s.state, game = s.game;
  if (st.phase === 'done') {
    s.viewerId = s.unveiledId;
    s.view = game.view(st, s.viewerId);
    S.curtain = false;
    applyResultLocal(s);
    renderGameScreen();
    showResultModal(s);
    return;
  }
  const actorId = game.actorId(st);
  // 짝맞추기 등: 틀린 두 장을 잠깐 보여 주는 reveal 단계 — 1.8초 뒤 자동으로 뒤집고 다음 차례로
  if (st.phase === 'reveal' && st.reveal) {
    const rp = st.reveal.pid;
    s.botThinking = null; s.botPendingActor = null;
    s.viewerId = rp; s.view = game.view(st, rp); S.curtain = false;
    renderGameScreen();
    if (!s.revealTimer) {
      s.revealTimer = setTimeout(() => {
        s.revealTimer = null;
        if (S.session !== s || S.screen !== 'game' || S.mode !== 'local' || S.session.state !== st) return;
        game.action(st, rp, { type: 'resolve' });
        localSync();
      }, st.revealMs || 1200);
    }
    return;
  }
  // 고스톱: 방금 턴이 '뒤집은(두 번째) 패로 먹은 턴'이면 다음 차례 전에 2.2초 동안 판(뒤집은 패 + 먹은 결과)을 그대로 보여 준다
  // (봇 턴·사람 턴 모두 — 두 번째 카드가 무엇을 먹었는지 볼 시간을 준다)
  const gsLa = game.id === 'gostop' ? st.lastAction : null;
  const gsFlipAte = !!(gsLa && gsLa.drawCard && gsLa.drawTook && gsLa.drawTook.length);
  const flipKey = gsFlipAte ? `${st.turnIdx}|${st.log.length}|${gsLa.pid}` : null;
  if (flipKey && st.phase !== 'done' && s.flipPauseKey !== flipKey) {
    s.flipPauseKey = flipKey;
    s.curtainDelayDone = true;
    s.botThinking = null; s.botPendingActor = null;
    s.viewerId = null; s.view = game.view(st, null); S.curtain = false;
    renderGameScreen();
    clearTimeout(s.pauseTimer);
    s.pauseTimer = setTimeout(() => {
      if (S.session !== s || S.screen !== 'game' || S.mode !== 'local') return;
      localSync();
    }, gostopPace(s).flipPause);
    return;
  }
  // 고스톱: 다음 사람 가림막을 띄우기 전에 방금 판(낸 패 → 뒤집은 패 → 먹은 패)을 1.25초 천천히 보여 준다
  if (s.unveiledId && s.unveiledId !== actorId && !s.curtainDelayDone && game.id === 'gostop' && st.phase !== 'done') {
    s.curtainDelayDone = true;
    s.botThinking = null; s.botPendingActor = null;
    s.viewerId = null; s.view = game.view(st, null); S.curtain = false;
    renderGameScreen();
    clearTimeout(s.pauseTimer);
    s.pauseTimer = setTimeout(() => {
      if (S.session !== s || S.screen !== 'game' || S.mode !== 'local') return;
      localSync();
    }, gostopPace(s).curtainDelay);
    return;
  }
  if (s.unveiledId === actorId) s.curtainDelayDone = false;
  const members = localMembers();
  const member = members.find((m) => m.id === actorId);
  if (!member) { console.warn('actor not found', actorId); return; }
  if (member.isBot) {
    if (s.botThinking === member.name && s.botPendingActor === actorId) return; // 이미 예약된 봇 차례
    s.viewerId = null; s.view = game.view(st, null); S.curtain = false;
    s.botThinking = member.name; s.botPendingActor = actorId; s.botScheduledAt = Date.now();
    renderGameScreen();
    maybeBotTurnChat(s, actorId);
    s.botTimer = setTimeout(() => {
      if (S.session !== s || S.screen !== 'game' || S.mode !== 'local') return;
      s.botThinking = null; s.botPendingActor = null;
      runBotAction(s, game, st, actorId);
      localSync();
    }, botDelay(s, st));
    return;
  }
  s.botThinking = null;
  if (game.publicTurns) s.unveiledId=actorId;
  if (s.unveiledId !== actorId) {
    s.curtainDelayDone = false;
    s.unveiledId = actorId; s.viewerId = actorId; s.view = game.view(st, actorId);
    S.curtain = true;
    renderGameScreen();
    return;
  }
  s.viewerId = actorId; s.view = game.view(st, actorId); S.curtain = false;
  renderGameScreen();
}

function applyResultLocal(s) {
  if (s.resultApplied) return;
  s.resultApplied = true;
  const result = s.state.result; if (!result) return;
  const members = localMembers();
  const memo = `${s.game.name} 결과`;
  for (const m of members) {
    const d = result.deltas[m.id] || 0;
    if (!m.isBot && m.accountId && d !== 0) wallet.applyDelta(m.accountId, d, memo, 'game');
  }
  for (const w of result.winners || []) {
    const m = members.find((x) => x.id === w);
    if (m && !m.isBot && m.accountId) {
      const rec = S.local.wins[m.accountId] || { total: 0, byGame: {} };
      rec.total = (rec.total || 0) + 1; rec.byGame = rec.byGame || {}; rec.byGame[s.gameId] = (rec.byGame[s.gameId] || 0) + 1;
      S.local.wins[m.accountId] = rec;
    }
  }
  saveLocal();
  renderTopbar();
}

// ---- 온라인 방장 동기화 ----
function hostSync(s) {
  const game = s.game, st = s.state;
  clearTimeout(s.botTimer);
  if (st.phase === 'done') {
    applyResultHost(s);
    broadcastViews(s);
    s.view = game.view(st, 'host');
    renderGameScreen();
    showResultModal(s);
    return;
  }
  broadcastViews(s);
  const actorId = game.actorId(st);
  if (st.phase === 'reveal' && st.reveal) {
    const rp = st.reveal.pid;
    s.view = game.view(st, 'host');
    renderGameScreen();
    if (!s.revealTimer) {
      s.revealTimer = setTimeout(() => {
        s.revealTimer = null;
        if (S.session !== s || S.screen !== 'game' || S.mode !== 'host' || S.session.state !== st) return;
        game.action(st, rp, { type: 'resolve' });
        hostSync(s);
      }, st.revealMs || 1200);
    }
    return;
  }
  const p = S.online.players.find((x) => x.id === actorId);
  s.view = game.view(st, 'host');
  renderGameScreen();
  if (p && p.isBot) {
    if (s.botPendingActor === actorId && s.botTimer) return; // 이미 예약됨
    s.botPendingActor = actorId; s.botScheduledAt = Date.now();
    clearTimeout(s.botTimer);
    maybeBotTurnChat(s, actorId);
    s.botTimer = setTimeout(() => {
      if (S.session !== s || S.screen !== 'game' || S.mode !== 'host') return;
      s.botPendingActor = null;
      runBotAction(s, game, st, actorId);
      hostSync(s);
    }, botDelay(s, st));
  }
}

function broadcastViews(s) {
  if (S.mode !== 'host' || !S.online || !S.online.hostApi) return;
  const st = s.state, game = s.game;
  for (const p of S.online.players) {
    if (p.isHost || p.isBot) continue;
    const view = game.view(st, p.id);
    if (st.phase === 'done' && st.result) view.myDelta = st.result.deltas[p.id] || 0;
    S.online.hostApi.send(p.id, { t: 'game', sid: s.sid, gameId: s.gameId, view, opts: s.opts });
  }
}

function applyResultHost(s) {
  if (s.resultApplied) return;
  s.resultApplied = true;
  const result = s.state.result; if (!result) return;
  const hostAcc = wallet.getActive();
  for (const p of S.online.players) {
    const d = result.deltas[p.id] || 0;
    if (p.isHost) {
      if (hostAcc && d !== 0) wallet.applyDelta(hostAcc.id, d, `${s.game.name} 결과`, 'game');
      p.coins = hostAcc ? wallet.balanceOf(hostAcc.id) : Math.max(0, (p.coins || 0) + d);
    } else {
      p.coins = Math.max(0, (p.coins || 0) + d);
    }
  }
  for (const w of result.winners || []) {
    const rec = S.online.wins[w] || { total: 0, byGame: {} };
    rec.total = (rec.total || 0) + 1; rec.byGame = rec.byGame || {}; rec.byGame[s.gameId] = (rec.byGame[s.gameId] || 0) + 1;
    S.online.wins[w] = rec;
  }
  broadcastRoom();
  renderTopbar();
}

// ---- 게스트 게임 수신 ----
function onGuestGame(msg) {
  const game = GAME_BY_ID[msg.gameId];
  if (!game || !S.online) return;
  let s = S.session;
  if (!s || s.sid !== msg.sid) {
    s = { sid: msg.sid, gameId: msg.gameId, game, opts: msg.opts || {}, round: 0, state: null, view: msg.view, viewerId: msg.view ? msg.view.me : null, resultApplied: false, resultModalShown: false, botTimer: null, sfxSeq: -1 };
    entering(s.gameId); S.session = s; S.screen = 'game'; S.curtain = false; S.tab = 'online';
    closeAllModals();
  }
  if (msg.opts) s.opts = msg.opts;
  if (!msg.view) return;
  s.view = msg.view; s.viewerId = msg.view.me;
  if (msg.view.phase === 'done' && msg.view.result && !s.resultApplied) {
    s.resultApplied = true;
    const acc = wallet.getActive();
    const d = msg.view.myDelta;
    if (acc && typeof d === 'number' && d !== 0) wallet.applyDelta(acc.id, d, `${game.name} 결과`, 'game');
    const meP = S.online.players.find((p) => p.id === S.online.meId);
    if (meP) meP.coins = acc ? wallet.balanceOf(acc.id) : Math.max(0, (meP.coins || 0) + (d || 0));
    sendBalanceToHost();
    renderTopbar();
  }
  renderGameScreen();
  if (msg.view.phase === 'done' && msg.view.result) showResultModal(s);
}

function sendGameAction(action,confirmed=false) {
  const table=S.session?.view;
  const allBet=action.type==='bet'&&action.amount>0&&action.amount===table?.stack?.[table.me];
  if(!confirmed&&prefs.safe&&(['allin','stop'].includes(action.type)||allBet)){
    const session=S.session,view=session?.view;
    modalConfirm({title:action.type==='allin'||allBet?'올인할까요?':'스톱할까요?',text:'선택하면 되돌릴 수 없어요.',onOk:()=>{
      if(session&&S.session===session&&session.view===view)sendGameAction(action,true);
    }});return;
  }
  const s = S.session; if (!s) return;
  if(s.game.publicTurns&&S.mode==='local'&&!['pool','flick'].includes(s.gameId)){
    const now=performance.now();
    if(s.lastInput&&now-s.lastInput<260&&s.lastPid!==s.viewerId)return;
    s.lastPid=s.viewerId;s.lastInput=now;
  }
  if (S.mode === 'local') {
    if (!s.viewerId) return;   // 봇 생각 중 보드(관전자 뷰)에서는 입력 무시
    const r = s.game.action(s.state, s.viewerId, action);
    if (r && r.error) { toast('⚠️ ' + r.error, 'warn'); return; }
    localSync();
  } else if (S.mode === 'host') {
    const r = s.game.action(s.state, 'host', action);
    if (r && r.error) { toast('⚠️ ' + r.error, 'warn'); return; }
    hostSync(s);
  } else if (S.mode === 'guest') {
    // 원카드! 외치기/잡기 · 고스톱 광팔기 선택 · anyAct 게임 액션(그림 퀴즈 정답·지뢰 깃발 등)은 차례와 무관하게 보낼 수 있다
    const anyoneCall = s.gameId === 'onecard' && action.type === 'onecard';
    const anyoneGwangSell = action && action.type === 'gwangsel';
    const anyoneAct = !!(action && action.anyAct);
    if ((!s.view || s.view.actorId !== S.online.meId) && !anyoneCall && !anyoneGwangSell && !anyoneAct) { toast('지금 차례가 아니에요', 'warn'); return; }
    S.online.guestApi.send({ t: 'action', action });
  }
}

function hostOnAction(peerId, action) {
  const s = S.session;
  if (!s || !s.state || S.screen !== 'game') return;
  if(['race','croc'].includes(s.gameId)&&action?.type==='resolve')return; // 방장 타이머 전용
  const r = s.game.action(s.state, peerId, action);
  if (r && r.error) { if (S.online && S.online.hostApi) S.online.hostApi.send(peerId, { t: 'toast', text: '⚠️ ' + r.error, kind: 'warn' }); return; }
  hostSync(s);
}

// ============================================================
// 💬 빠른 이모티콘 · 한 줄 채팅 (fcr-v7)
//  - 게임 화면(보드 아래)과 온라인 방(로비의 방 패널 안)에 붙는 컴팩트 바 — 보드/손패를 가리지 않는다
//  - 온라인 방: WS relay(t:'chat') 로 방 전체(관전자 포함)에 즉시 방송 · 로컬: 이 화면에만 표시
//  - 받으면 위쪽에 말풍선 팝(3초 뒤 사라짐 · pointer-events:none) + 바 안의 작은 티커에 최근 3줄 + 톡 소리
// ============================================================
const CHAT_EMOJIS = ['😂', '🔥', '👏', '😱', '😭', '🎉'];
const CHAT_MAX_LEN = 30;
const CHAT_SEND_GAP_MS = 220;   // 도배 방지(서버 WS 도배 제한 보호)
const CHAT_POP_MS = 3000;       // 말풍선이 떠 있는 시간
const CHAT_TICK_MS = 6000;      // 티커 한 줄이 남아 있는 시간
const chatState = { seq: 0, lastSentAt: 0, seen: new Set(), ticks: [], bound: false };

// 위쪽 말풍선 레이어는 화면과 무관하게 하나만 (body 끝에 고정, pointer-events:none)
function ensureChatPopRoot() {
  if (document.getElementById('chat-pop-root')) return;
  const pop = document.createElement('div');
  pop.id = 'chat-pop-root';
  pop.className = 'chat-pop-root';
  pop.setAttribute('aria-live', 'polite');
  document.body.appendChild(pop);
}

// 그림 퀴즈(fcr-v9): 정답을 맞힐 차례인 사람은 채팅 입력창으로 정답을 보낸다
function drawQuizGuessActive() {
  const s = S.session;
  return !!(s && S.screen === 'game' && s.gameId === 'drawquiz' && s.view && s.view.canGuess);
}

// 화면(게임·온라인 방) 안에 끼워 넣는 채팅 바 마크업
function chatBarHtml() {
  const ph = drawQuizGuessActive() ? '🎨 정답을 여기에 입력! (그림 퀴즈)' : `한 줄 응원 한마디 (최대 ${CHAT_MAX_LEN}자)`;
  return `<section class="chat-dock" id="chat-dock" aria-label="이모티콘 · 한 줄 채팅">
      <div class="chat-ticker" id="chat-ticker" aria-live="polite"></div>
      <div class="chat-emojis" role="group" aria-label="빠른 이모티콘">
        ${CHAT_EMOJIS.map((e) => `<button type="button" class="chat-emoji" data-chat-emoji="${e}" aria-label="${e} 보내기">${e}</button>`).join('')}
      </div>
      <form class="chat-input-row" id="chat-form" autocomplete="off">
        <input id="chat-input" class="chat-input" type="text" maxlength="${CHAT_MAX_LEN}" placeholder="${esc(ph)}" enterkeyhint="send" aria-label="짧은 채팅 입력" value="${esc(S.chatDraft || '')}">
        <button type="submit" class="chat-send" id="chat-send" data-chat-send>보내기</button>
      </form>
    </section>`;
}

// 화면을 통째로 다시 그려도 채팅 바가 살아 있도록 문서 단위 이벤트 위임 (한 번만)
function bindChatUi() {
  if (chatState.bound) return;
  chatState.bound = true;
  document.addEventListener('click', (e) => {
    const eb = e.target && e.target.closest ? e.target.closest('[data-chat-emoji]') : null;
    if (!eb) return;
    e.preventDefault();
    sendChat({ emoji: eb.dataset.chatEmoji });
  });
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (!f || f.id !== 'chat-form') return;
    e.preventDefault();
    const inp = f.querySelector('#chat-input');
    const text = ((inp && inp.value) || '').trim();
    // 그림 퀴즈: 정답을 맞힐 차례인 사람이 채팅창으로 보내면 채팅 대신 게임 액션(guess)으로!
    if (drawQuizGuessActive()) {
      if (!text) { if (inp) inp.focus(); return; }
      sendGameAction({ type: 'guess', text, anyAct: true });
      if (inp) inp.value = '';
      S.chatDraft = '';
      return;
    }
    if (!text) { if (inp) inp.focus(); return; }
    if (sendChat({ text })) { if (inp) inp.value = ''; S.chatDraft = ''; }
  });
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'chat-input') S.chatDraft = e.target.value || '';
  });
  setInterval(pruneChatTicker, 500);
}

// 화면을 다시 그리기 전에 채팅 입력칸의 포커스·커서 위치를 기억
function captureChatFocus() {
  const a = document.activeElement;
  if (!a || a.id !== 'chat-input') return null;
  try { return { start: a.selectionStart, end: a.selectionEnd }; } catch (e) { return {}; }
}

// 화면을 다시 그린 뒤: 말풍선 레이어 준비 + 티커 복원 + 입력칸 포커스/커서 복원
function restoreChatBar(focus) {
  ensureChatPopRoot();
  bindChatUi();
  renderChatTicker();
  if (!focus) return;
  const inp = document.getElementById('chat-input');
  if (!inp) return;
  try {
    inp.focus({ preventScroll: true });
    if (focus.start != null) inp.setSelectionRange(focus.start, focus.end);
  } catch (e) { /* ignore */ }
}

function chatTickHtml(t) {
  const out = (Date.now() - t.at) >= CHAT_TICK_MS ? ' out' : '';
  return `<div class="chat-tick${out}" data-chat-tick="${esc(t.id)}" data-at="${t.at}"><span class="ct-av">${esc(t.emoji)}</span><span class="ct-name">${esc(t.name)}</span><span class="ct-text">${esc(t.text)}</span></div>`;
}

function renderChatTicker() {
  const tk = document.getElementById('chat-ticker');
  if (!tk) return;
  const now = Date.now();
  chatState.ticks = chatState.ticks.filter((t) => now - t.at < CHAT_TICK_MS + 500);
  tk.innerHTML = chatState.ticks.map(chatTickHtml).join('');
}

function pruneChatTicker() {
  const tk = document.getElementById('chat-ticker');
  if (!tk) return;
  const now = Date.now();
  [...tk.children].forEach((el) => {
    const age = now - Number(el.dataset.at || 0);
    if (age >= CHAT_TICK_MS) el.classList.add('out');
    if (age >= CHAT_TICK_MS + 500) el.remove();
  });
}

function chatSpeaker() {
  const acc = wallet.getActive();
  if (S.online && (S.mode === 'host' || S.mode === 'guest')) {
    const meP = S.online.players.find((p) => p.id === S.online.meId);
    return {
      id: S.online.meId,
      name: (meP && meP.name) || (acc ? acc.name : '가족'),
      emoji: (meP && meP.emoji) || (acc ? acc.emoji : '🙂'),
    };
  }
  return { id: 'local', name: acc ? acc.name : '나', emoji: acc ? acc.emoji : '🙂' };
}

function cleanChatText(raw) {
  return String(raw || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LEN);
}
function cleanChatEmoji(raw) {
  return Array.from(String(raw || '').replace(/\s+/g, '')).slice(0, 4).join('');
}

function sendChat({ emoji, text } = {}) {
  const sp = chatSpeaker();
  let kind, body;
  if (emoji) { kind = 'emoji'; body = cleanChatEmoji(emoji); }
  else { kind = 'text'; body = cleanChatText(text); }
  if (!body) return false;
  const now = Date.now();
  if (now - chatState.lastSentAt < CHAT_SEND_GAP_MS) return false;
  chatState.lastSentAt = now;
  chatState.seq += 1;
  const msg = { t: 'chat', id: `${now.toString(36)}-${chatState.seq}`, from: sp.id, name: sp.name, emoji: sp.emoji, kind, text: body, ts: now };
  // 온라인 방: 받는 사람 지정 없는 relay → 서버가 방 전체(관전자 포함)에 방송(보낸 내 소켓은 제외)
  if (S.online && S.online.conn && typeof S.online.conn.chat === 'function' && S.online.conn.isOpen()) {
    try { S.online.conn.chat(msg); } catch (e) { /* ignore */ }
  }
  showChat(msg);
  return true;
}

// 서버 relay 로 들어온 남의 채팅 (내가 보낸 건 서버가 돌려주지 않지만 한 번 더 거른다)
function receiveChat(msg) {
  if (!msg || msg.t !== 'chat') return;
  if (S.online && msg.from === S.online.meId) return;
  showChat(msg);
}

function showChat(msg) {
  if (!msg || typeof msg !== 'object') return;
  const id = String(msg.id || '');
  if (id) {
    if (chatState.seen.has(id)) return;
    chatState.seen.add(id);
    if (chatState.seen.size > 80) chatState.seen = new Set([...chatState.seen].slice(-40));
  }
  ensureChatPopRoot();
  const name = String(msg.name || '가족').slice(0, 16);
  const avatar = cleanChatEmoji(msg.emoji) || '🙂';
  const kind = msg.kind === 'emoji' ? 'emoji' : 'text';
  const text = kind === 'emoji' ? cleanChatEmoji(msg.text) : cleanChatText(msg.text);
  if (!text) return;
  // 1) 위쪽에 떠 있는 말풍선 (pointer-events:none — 터치를 절대 막지 않음)
  const popRoot = document.getElementById('chat-pop-root');
  if (popRoot) {
    const prev = popRoot.querySelectorAll('.chat-pop');
    if (prev.length >= 3) prev[0].remove();
    const el = document.createElement('div');
    el.className = `chat-pop ${kind}`;
    el.dataset.chatPop = '1';
    el.dataset.from = String(msg.from || '');
    el.innerHTML = `<span class="cp-av">${esc(avatar)}</span><span class="cp-name">${esc(name)}</span><span class="cp-body">${esc(text)}</span>`;
    popRoot.appendChild(el);
    setTimeout(() => el.classList.add('out'), CHAT_POP_MS - 300);
    setTimeout(() => el.remove(), CHAT_POP_MS + 150);
  }
  // 2) 바 안의 작은 티커 (최근 3줄 — 상태에 쌓아 두어 화면을 다시 그려도 유지)
  chatState.ticks.push({ id: id || `${Date.now().toString(36)}-t`, name, emoji: avatar, text, at: Date.now() });
  while (chatState.ticks.length > 3) chatState.ticks.shift();
  renderChatTicker();
  // 3) 아주 가벼운 '톡' 소리
  audio.play('chatpop', 0);
}

// ============================================================
// 🤖 AI 봇 랜덤 대사 (fcr-v8) — 기존 말풍선/티커(showChat) 재사용
//  - 게임 로그의 새 줄에서 상황(뻑·쪽/쓸·고/스톱·비상·대통령·광팔기·원카드·공격·큰 족보·승리/무승부)을 감지해
//    가끔(확률 + 쿨다운) 그 게임에 있는 AI 봇 한 명이 짧은 대사+이모티콘을 던진다.
//  - 온라인 방에서는 방장만 만들고 WS relay(t:'chat')로 방송 → 전원이 같은 말풍선을 본다.
// ============================================================
const BOT_CHAT_MIN_GAP_MS = 6000;
const BOT_CHAT_LINES = [
  { re: /뻑|쌌|바닥에 쌓였/, lines: ['으악! 쌌다 😭', '아 내 패... 😱', '헉 뻑이야 💦'] },
  { re: /쪽!|따닥|쓸!|폭탄|싹쓸이/, lines: ['나이스! 🔥', '오예 싹쓸이 🎉', '아싸! 👏'] },
  { re: /원고!|투고!|쓰리고!|님 고!|고!/, lines: ['한 번 더 간다! 🔥', '고! 승부다 😎'] },
  { re: /스톱!|스톱 승리|님 스톱/, lines: ['안전하게 스톱~ 👏', '여기까지! 😊'] },
  { re: /비상/, lines: ['어라 비상?! 😱', '조심하세요~ 👀'] },
  { re: /대통령/, lines: ['대통령이다!! 🎉'] },
  { re: /광팔기/, lines: ['이번 판은 구경할게요 👀', '난 다음 판에 낄게요 😆'] },
  { re: /원카드!|원카드 잡았어요/, lines: ['원카드! 🎉', '한 장 남았어요! 😱'] },
  { re: /공격!|받아쳤어요|공격을 받아/, lines: ['받아라! 🔥', '으악 너무해 😭'] },
  { re: /광땡|장땡|땡!|로열|스트레이트 플래시|포카드|풀하우스|블랙잭|21점|5목|올인/, lines: ['가자!! 🔥', '대박! 👏'] },
  { re: /승리|먼저 카드를 다 냈어요|다 나갔|이겼|우승|4개 연결/, lines: ['이겼다! 🎉', '운이 좋았네요 😆'] },
  { re: /지뢰|펑!/, lines: ['으악 펑! 💥', '지뢰였어 😱', '조심했어야지 💦'] },
  { re: /라이어|지목됐어요/, lines: ['수상한데? 👀', '바로 너야! 🕵️'] },
  { re: /정답!|초성|그림 완성/, lines: ['아 이거 알아! 🙋', '생각났다! ✨'] },
  { re: /나가리|무승부/, lines: ['아깝다 😭', '다음 판엔 이긴다!'] },
  { re: /윷!|모! 한 번 더|빽도/, lines: ['윷이다!! 🐮', '모 나왔다! 🐴', '빽도라니 😱'] },
  { re: /잡았다!|업기!|완주!/, lines: ['잡았다! 💥', '업어서 간다! 🏇', '완주! 🏁'] },
];
const BOT_CHAT_IDLE = ['음... 🤔', '갑니다!', '기다려봐요~'];

function botMembersOf() {
  const members = S.mode === 'local' ? localMembers() : (S.online ? S.online.players : []);
  return members.filter((m) => m.isBot);
}
function botChatSay(bot, text) {
  if (!bot || !text) return;
  const now = Date.now();
  chatState.seq += 1;
  const msg = { t: 'chat', id: `bot-${now.toString(36)}-${chatState.seq}`, from: bot.id, name: bot.name, emoji: bot.emoji, kind: 'text', text, ts: now };
  showChat(msg);
  if (S.mode === 'host' && S.online && S.online.hostApi) {
    try { S.online.hostApi.broadcast({ ...msg }); } catch (e) { /* ignore */ }
  }
}
function botChatCanSpeak(s) {
  if (!s || S.mode === 'guest') return false;
  return Date.now() >= (s.botChatQuietAt || 0);
}
function maybeBotChat(s, view) {
  if (!botChatCanSpeak(s) || !view) return;
  const log = view.log || [];
  if (!log.length) return;
  const lastT = log[log.length - 1].t;
  if (lastT === s.botChatLastT) return;
  const prevT = s.botChatLastT;
  s.botChatLastT = lastT;
  if (!prevT) return;   // 첫 렌더는 기준만 잡는다
  const texts = log.map((l) => l.t);
  let idx = -1;
  for (let i = texts.length - 1; i >= 0; i--) if (texts[i] === prevT) { idx = i; break; }
  const fresh = texts.slice(idx + 1);
  if (!fresh.length) return;
  const joined = fresh.join(' | ');
  const pool = [];
  for (const g of BOT_CHAT_LINES) if (g.re.test(joined)) pool.push(...g.lines);
  if (!pool.length) return;
  if (Math.random() > 0.5) return;   // 상황이 와도 절반쯤만 말한다 (너무 시끄럽지 않게)
  const bots = botMembersOf();
  if (!bots.length) return;
  const bot = bots[Math.floor(Math.random() * bots.length)];
  s.botChatQuietAt = Date.now() + BOT_CHAT_MIN_GAP_MS;
  botChatSay(bot, pool[Math.floor(Math.random() * pool.length)]);
}
function maybeBotTurnChat(s, actorId) {
  if (!botChatCanSpeak(s)) return;
  const members = S.mode === 'local' ? localMembers() : (S.online ? S.online.players : []);
  const m = members.find((x) => x.id === actorId);
  if (!m || !m.isBot) return;
  if (Math.random() > 0.14) return;
  s.botChatQuietAt = Date.now() + BOT_CHAT_MIN_GAP_MS;
  botChatSay(m, BOT_CHAT_IDLE[Math.floor(Math.random() * BOT_CHAT_IDLE.length)]);
}

// ============================================================
// 게임 화면
// ============================================================
function curtainHtml(s) {
  const members = participants();
  const m = members.find((x) => x.id === s.unveiledId) || members.find((x) => x.id === s.viewerId);
  const name = m ? m.name : '';
  const emoji = m ? m.emoji : '🙂';
  return `<div class="curtain" data-g="curtain" role="button" aria-label="준비됐어요, 시작">
    <div class="curtain-emoji">🙈</div>
    <div class="curtain-title">${esc(emoji)} ${esc(name)}님 차례예요!</div>
    <div class="curtain-sub">기기를 ${esc(name)}님께 넘겨주고<br>화면을 터치하세요</div>
    <div class="curtain-names">다른 사람은 이 화면을 볼 수 없어요 🙊</div>
    <button class="btn btn-primary big curtain-btn" data-g="curtain">준비됐어요! 시작 👉</button>
  </div>`;
}

// ── 효과음 (#1·#7): 게임 엔진이 기록한 효과음(고스톱 view.sfx) 또는 직전 뷰와의 차이로 합성음·진동을 재생한다 ──
const SFX_PRIORITY = ['win', 'bisang', 'steal', 'ppeok', 'special', 'match', 'slap', 'flip', 'bonus', 'go', 'stop', 'prompt', 'naga'];
const SFX_GENERIC_VIB = ['win', 'coinrain', 'joker', 'ppeok', 'wrong', 'alert', 'special', 'ding', 'match', 'attack', 'streak', 'deal', 'draw', 'chip', 'coin', 'fold', 'slap', 'flip', 'tap', 'stone', 'pop', 'boop', 'bisang', 'steal'];
function emitSfx(evs, vibList) {
  if (!evs || !evs.length) return;
  for (const [name, delay, param] of evs) {
    if (name === 'say') {   // 한국어 짧은 외침 (speechSynthesis)
      const ms = delay || 0;
      if (ms > 0) setTimeout(() => { try { audio.speak(param); } catch (e) { /* ignore */ } }, ms);
      else { try { audio.speak(param); } catch (e) { /* ignore */ } }
      continue;
    }
    audio.play(name, (delay || 0) / 1000, param);
  }
  const top = (vibList || []).find((n) => evs.some((e) => e[0] === n));
  if (top) audio.vibrateFor(top);
}
function playViewSfx(s, view) {
  if (!view) return;
  if (s.gameId === 'gostop') {
    const sfx = view.sfx;
    if (!sfx) return;
    if (s.sfxSeq === sfx.seq) return;
    const prev = s.sfxSeq;
    s.sfxSeq = sfx.seq;
    if (prev === undefined) return;
    emitSfx(sfx.ev || [], SFX_PRIORITY);
    return;
  }
  // 그 외 8개 게임: 뷰 스냅샷을 비교해 소리를 고른다
  const sig = JSON.stringify(view);
  if (s.sfxSig === sig) return;
  const prev = s.sfxPrev;
  s.sfxSig = sig;
  s.sfxPrev = JSON.parse(sig);
  if (!prev) return;
  playGameSfx(s.gameId, prev, view);
}
function logDelta(prevLog, log) {
  const o = prevLog || [], nl = log || [];
  if (!o.length || !nl.length) return [];
  const lastT = o[o.length - 1] && o[o.length - 1].t;
  for (let i = nl.length - 1; i >= 0; i--) if (nl[i].t === lastT) return nl.slice(i + 1);
  return nl.slice(-1);
}
function playGameSfx(gameId, prev, view) {
  if(['travel','race','croc'].includes(gameId))return;
  if(GAME_BY_ID[gameId]?.publicTurns&&prev.seq!==view.seq){
    const sound=view.bite?'attack':view.phase==='done'?'win':({travel:'coin',flick:'stone',pool:'chip',croc:'pop'})[gameId];
    audio.play(sound);audio.vibrateFor(sound);return;
  }
  const evs = [];
  const add = (n, d = 0, p) => evs.push([n, d, p]);
  const txt = logDelta(prev.log, view.log).map((l) => l.t).join(' | ');
  const has = (re) => re.test(txt);
  const doneNow = view.phase === 'done' && prev.phase !== 'done';
  const winOrLose = () => {
    const r = view.result;
    if (r && r.winners && r.winners.length) add('win', 70);
    else add('wrong', 70);
  };
  if (gameId === 'seotda') {
    if (has(/판돈 .*님부터 베팅|다시 칩니다/)) { add('shuffle', 0); add('slap', 120); }
    if (has(/10을 들고 다이/)) add('wrong', 0);
    else if (has(/다이!/)) add('fold', 0);
    if (has(/올인/)) { add('chip', 0); add('special', 90); }
    else if (has(/하프 레이즈|콜|베팅/)) add('chip', 0);
    if (has(/체크/)) add('tap', 0);
    if (doneNow) {
      const rows = (view.showdown && view.showdown.rows) || [];
      const mine = rows.find((r) => r.pid === view.me);
      const e = mine && mine.eval;
      if (e && (e.kind === 'gwang38' || e.kind === 'gwang18' || e.kind === 'gwang13' || e.kind === 'ttang')) add('coinrain', 40);
      winOrLose();
    }
  } else if (gameId === 'onecard') {
    const a = prev.discardTop3 || []; const b = view.discardTop3 || [];
    const played = a[a.length - 1] !== b[b.length - 1];
    if (has(/원카드!|잡았다/)) add('alert', 0);
    if (has(/원카드!|원카드 잡았어요/)) add('say', 80, '원카드!');
    if (has(/무늬를 .*바꿨어요/)) add('prompt', 0);
    if (has(/공격!|받아쳤어요/)) add('attack', 0);
    else if (has(/공격을 받아/)) add('wrong', 0);
    if (has(/카드를 뽑았어요/)) add('draw', 0);
    if (has(/Q!/)) add('special', 0);
    if (has(/J!/)) add('streak', 0, 3);
    if (has(/K!/)) add('go', 0);
    if (played && !has(/공격!|받아쳤어요|Q!|J!|K!|무늬를/)) add('slap', 0);
    if (doneNow) winOrLose();
  } else if (gameId === 'oldmaid') {
    const hasJ = (view.myHand || []).includes('BJ');
    const hadJ = (prev.myHand || []).includes('BJ');
    if (has(/짝을 버렸어요/)) add('ding', 0, 1);
    if (has(/카드 한 장을 뽑았어요/)) add('draw', 0);
    if (hasJ && !hadJ) add('joker', 40);
    if (has(/골인!/)) add('streak', 0, 2);
    if (doneNow) { add('joker', 0); winOrLose(); }
  } else if (gameId === 'blackjack') {
    if (has(/카드를 나눠 줬어요/)) { add('deal', 0); add('deal', 140); }
    if (has(/코인 베팅/)) add('chip', 0);
    if (has(/버스트/)) add('wrong', 0);
    if (has(/히트/)) add('flip', 0);
    if (has(/스탠드/)) add('tap', 0);
    if (has(/더블다운/)) { add('chip', 0); add('flip', 70); }
    if (has(/블랙잭!|21점!/)) add('alert', 40);
    if (has(/딜러:/)) add('flip', 0);
    if (doneNow) {
      if (has(/블랙잭!|승리/)) add('coinrain', 40);
      winOrLose();
    }
  } else if (gameId === 'highlow') {
    if (has(/하이로우 시작/)) { add('shuffle', 0); add('flip', 100); }
    if (has(/적중!/)) add('streak', 0, Math.max(0, (Number(view.streak) || 1) - 1));
    if (has(/실패/)) add('wrong', 0);
    if (has(/뱅크!/)) add('coin', 0);
    if (has(/새 덱을 섞었어요/)) add('shuffle', 0);
    if (doneNow) winOrLose();
  } else if (gameId === 'holdem') {
    if (has(/폴드/)) add('fold', 0);
    if (has(/올인/)) { add('chip', 0); add('special', 80); }
    else if (has(/레이즈|콜|베팅|적은 금액/)) add('chip', 0);
    if (has(/체크/)) add('tap', 0);
    const bd = (view.board || []).length - (prev.board || []).length;
    for (let k = 0; k < Math.max(0, bd); k++) add('flip', 30 + k * 90);
    if (has(/쇼다운!/)) add('flip', 0);
    if (has(/팟을 가져갔어요/)) add('coinrain', 30);
    if (doneNow) winOrLose();
  } else if (gameId === 'indianpoker') {
    if (has(/10을 들고 다이/)) add('wrong', 0);
    else if (has(/다이/)) add('fold', 0);
    if (has(/올인/)) { add('chip', 0); add('special', 80); }
    else if (has(/하프 레이즈|콜/)) add('chip', 0);
    if (has(/체크/)) add('tap', 0);
    if (doneNow) { add('flip', 0); winOrLose(); }
  } else if (gameId === 'memory') {
    const nowOpen = (view.cards || []).filter((c, i) => c.open && !(prev.cards[i] && prev.cards[i].open)).length;
    for (let k = 0; k < nowOpen; k++) add('flip', k * 70);
    if (has(/짝 맞춤/)) add('ding', 80, Math.min(4, (Number(view.pairs && view.pairs[view.me]) || 1) - 1));
    if (has(/틀렸어요/)) add('boop', 90);
    if (has(/선: .*부터 시작/)) { add('shuffle', 0); add('deal', 120); }
    if (doneNow) add('win', 80);
  } else if (gameId === 'hula') {
    if (has(/훌라 시작/)) { add('shuffle', 0); add('deal', 120); }
    if (has(/덱에서 1장 뽑았어요/)) add('draw', 0);
    if (has(/버린 패 .*가져왔어요/)) add('flip', 0);
    if (has(/님이 .*냈어요|붙이기!/)) add('match', 0);
    if (has(/버렸어요/)) add('slap', 0);
    if (has(/훌라!!|스톱!/)) add('special', 0);
    if (doneNow) { add('coinrain', 50); winOrLose(); }
  } else if (gameId === 'sevenpoker') {
    if (has(/세븐포커 시작/)) { add('shuffle', 0); add('deal', 100); add('deal', 220); }
    if (has(/— [4-7]구 —/)) { add('flip', 0); add('deal', 110); }
    if (has(/폴드/)) add('fold', 0);
    if (has(/올인/)) { add('chip', 0); add('special', 80); }
    else if (has(/레이즈|콜|베팅/)) add('chip', 0);
    if (has(/체크/)) add('tap', 0);
    if (has(/쇼다운!/)) add('flip', 0);
    if (has(/팟을 가져갔어요/)) add('coinrain', 30);
    if (doneNow) winOrLose();
  } else if (gameId === 'omok') {
    const added = (Number(view.moves) || 0) - (Number(prev.moves) || 0);
    if (added > 0) add('stone', 0);
    else if (added < 0) add('draw', 0);   // 무르기
    if (view.winLine && !prev.winLine) { add('stone', 0); add('win', 120); }
    if (has(/5목 승리|무승부/)) add('coinrain', 60);
    if (doneNow) winOrLose();
  } else if (gameId === 'ataxx') {
    const mv = (Number(view.moves) || 0) - (Number(prev.moves) || 0);
    if (mv > 0) { add('pop', 0); if (view.lastMove && view.lastMove.converted >= 2) add('streak', 80, Math.min(4, view.lastMove.converted - 1)); }
    if (has(/건너뛰/)) add('tap', 0);
    if (doneNow) { add('win', 80); }
  } else if (gameId === 'minesweeper') {
    // fcr-v9: 지뢰찾기 배틀 — 펑(지뢰)·안전 칸 열기·연쇄 오픈
    const opened = (Number(view.revealedCount) || 0) - (Number(prev.revealedCount) || 0);
    if (has(/펑!|지뢰를 밟/)) { add('wrong', 0); add('special', 90, 0); }
    else if (opened > 0) { add('pop', 0); if (opened >= 3) add('streak', 80, Math.min(4, opened - 2)); }
    if (has(/깃발을/)) add('tap', 0);
    if (doneNow) add('win', 80);
  } else if (gameId === 'connect4') {
    if ((Number(view.moves) || 0) > (Number(prev.moves) || 0)) add('stone', 0);
    if (has(/4개 연결/)) { add('win', 80); add('coinrain', 200); }
    else if (has(/무승부/)) add('naga', 0);
    if (doneNow) add('coinrain', 60);
  } else if (gameId === 'liar') {
    if (has(/힌트를 주세요|역할 확인 완료/)) add('prompt', 0);
    else if (has(/: .+/)) add('tap', 0);
    if (has(/투표 결과/)) add('prompt', 0);
    if (has(/지목됐어요/)) add('alert', 0);
    if (has(/정답! 역전|역전 승리|시민 승리|라이어 .* 승리/)) add('win', 80);
    if (has(/빗나갔어요|땡/)) add('boop', 0);
    if (doneNow) add('coinrain', 80);
  } else if (gameId === 'chosung') {
    if (has(/힌트를 열었어요/)) add('prompt', 0);
    if (has(/정답!/)) { add('ding', 0, 1); add('coin', 80); }
    if (has(/땡!|패스|아쉽게 못 맞혔어요/)) add('boop', 0);
    if (has(/번째 문제/)) add('flip', 0);
    if (doneNow) add('win', 80);
  } else if (gameId === 'drawquiz') {
    if (has(/그림 완성/)) add('prompt', 0);
    if (has(/정답!/)) { add('ding', 0, 1); add('coin', 80); }
    if (has(/땡!|패스|아쉽게 못 맞혔어요/)) add('boop', 0);
    if (has(/번째 그림/)) add('flip', 0);
    if (doneNow) add('win', 80);
  } else if (gameId === 'yutnori') {
    // fcr-v10: 윷놀이 — 윷가락 결과 외침(도! 개! 걸! 윷! 모! 빽도!) · 잡았다! · 업기! · 완주
    const rolled = (Number(view.rollSeq) || 0) > (Number(prev.rollSeq) || 0);
    if (rolled && view.lastRoll) {
      const lab = { do: '도!', gae: '개!', geol: '걸!', yut: '윷!', mo: '모!', backdo: '빽도!' }[view.lastRoll.result] || '';
      const land=matchMedia('(prefers-reduced-motion: reduce)').matches?0:Math.round(720+5.8*view.lastRoll.power);
      add('shuffle',0);
      add('slap',Math.round(.72*land));
      add('tap',land);
      if (lab) add('say', land+40, lab);
      if (['yut','mo'].includes(view.lastRoll.result)) add('special', land+190);
    }
    if (has(/잡았다/)) { add('attack', 0); add('say', 120, '잡았다!'); }
    if (has(/업기!|업혔어요/)) { add('ding', 0, 1); add('say', 140, '업기!'); }
    if (has(/완주!/)) add('coin', 0);
    if (doneNow) { add('win', 80); add('coinrain', 220); }
  }
  emitSfx(evs, SFX_GENERIC_VIB);
}

// 포커 족보(텍사스 홀덤 · 세븐포커) — 높은 순 10단계, 미니 카드 예시 + 쉬운 설명
const POKER_GUIDE = [
  ['👑', '로열 스트레이트 플러시', ['10S', 'JS', 'QS', 'KS', 'AS'], '같은 무늬로 10·J·Q·K·A가 연속으로 5장 — 최강의 패!'],
  ['🌈', '스트레이트 플러시', ['5H', '6H', '7H', '8H', '9H'], '같은 무늬로 숫자가 연속인 5장'],
  ['🃏', '포카드', ['7S', '7H', '7D', '7C', '2S'], '같은 숫자 4장 (예: 7이 네 장)'],
  ['🏠', '풀하우스', ['9S', '9H', '9D', '4C', '4H'], '같은 숫자 3장 + 같은 숫자 2장'],
  ['💧', '플러시', ['AD', 'JD', '8D', '5D', '2D'], '같은 무늬 5장 (숫자는 제각각)'],
  ['🪜', '스트레이트', ['4C', '5D', '6H', '7S', '8C'], '무늬는 상관없이 숫자가 연속인 5장'],
  ['🎯', '트리플', ['QC', 'QH', 'QS', 'KD', '3S'], '같은 숫자 3장'],
  ['✌️', '투페어', ['JS', 'JH', '6D', '6C', 'AS'], '같은 숫자 2장이 두 쌍'],
  ['👥', '원페어', ['10H', '10S', 'AD', '7C', '2S'], '같은 숫자 2장'],
  ['🔝', '하이카드', ['AS', 'QD', '9C', '6H', '3S'], '아무 족보도 없을 때 가장 높은 숫자 1장으로 승부'],
];
function openPokerGuide() {
  const rows = POKER_GUIDE.map(([icon, name, cards, desc], i) => `<div class="pg-row pg-top${i === 0 ? ' pg-best' : ''}">
      <div class="pg-rank">${i + 1}위</div>
      <div class="pg-main">
        <div class="pg-name">${icon} ${esc(name)}</div>
        <div class="pg-cards">${cards.map((c) => pCard(c, { cls: 'xs' })).join('')}</div>
        <div class="pg-desc">${esc(desc)}</div>
      </div>
    </div>`).join('');
  showModal({
    title: '📖 포커 족보 (높은 순)',
    body: `<div class="pg-list">${rows}</div>
      <div class="pg-foot">같은 족보끼리는 숫자가 높은 쪽이 이겨요 (A가 가장 높음). 숫자까지 같으면 무늬 ♠ &gt; ♥ &gt; ♦ &gt; ♣ 순서!</div>`,
    className: 'poker-guide-modal',
  });
}

// 고스톱: 아무 플레이어의 먹은 패나 상대 바닥(먹은 패)을 눌렀을 때 — 광·열끗·띠·피(쌍피·보너스)로 묶어 크게 보여 주는 모달
function openGostopInspect(s, pid) {
  const v = s && s.view; if (!v) return;
  const p = (v.players || []).find((x) => x.id === pid); if (!p) return;
  const sc = (v.scores && v.scores[pid]) || {};
  const mode = ((v.gukjinMode || {})[pid]) || 'yeol';
  const cards = ((v.taken || {})[pid]) || [];
  const groups = { gwang: [], yeol: [], tti: [], pi: [] };
  for (const c of cards) {
    const h = getHwatu(c); if (!h) continue;
    if (c === '9-0' && mode === 'ssangpi') groups.pi.push(c);
    else if (h.kind === 'gwang') groups.gwang.push(c);
    else if (h.kind === 'yeol') groups.yeol.push(c);
    else if (h.kind === 'tti') groups.tti.push(c);
    else groups.pi.push(c);
  }
  const keyOf = (c) => { const h = getHwatu(c); return (h.m || 99) * 10 + (h.idx != null ? h.idx : 0); };
  for (const k of Object.keys(groups)) groups[k].sort((a, b) => keyOf(a) - keyOf(b));
  const cardHtml = (c) => `<span class="gs-inspect-card">${hwatuSVG(getHwatu(c))}<small>${esc(getHwatu(c).label || '')}</small></span>`;
  const boxes = [
    ['🃏 광', groups.gwang, `${sc.gwang != null ? sc.gwang : groups.gwang.length}장`],
    ['🌸 열끗', groups.yeol, `${sc.yeol != null ? sc.yeol : groups.yeol.length}장`],
    ['🎗 띠', groups.tti, `${sc.ttiCount != null ? sc.ttiCount : groups.tti.length}장`],
    ['💧 피 (쌍피·보너스 포함)', groups.pi, `${sc.pi != null ? sc.pi : 0}점`],
  ];
  const bs = ((v.bisang || {})[pid]) || [];
  const body = `
    <div class="gs-inspect-head">${esc(p.emoji || '🙂')} <b>${esc(p.name)}</b> 님 먹은 패 · 현재 <b>${sc.total != null ? sc.total : 0}점</b></div>
    ${bs.length ? `<div class="gs-inspect-bisang">${bs.map((l) => `<span class="gs-bisang-badge">🚨 ${esc(l)}</span>`).join('')}</div>` : ''}
    ${sc.parts && sc.parts.length ? `<div class="gs-parts">${esc(sc.parts.join(' + '))}</div>` : ''}
    ${(v.gukjinSwitched || {})[pid] ? `<div class="gs-inspect-note">🃏 9월 국진은 ${mode === 'ssangpi' ? '쌍피(2피)' : '열끗'}으로 계산 중</div>` : ''}
    ${cards.length ? boxes.map(([label, arr, cnt]) => `<div class="gs-inspect-group">
        <div class="gs-inspect-label">${label} <b>${cnt}</b></div>
        <div class="gs-inspect-cards">${arr.length ? arr.map(cardHtml).join('') : '<span class="empty-note">없음</span>'}</div>
      </div>`).join('') : '<div class="empty-note">아직 먹은 패가 없어요</div>'}`;
  showModal({ title: `🔍 ${p.name} 님 먹은 패`, body, className: 'gs-inspect-modal' });
}

// 게임 로그함은 항상 가장 최신 메시지(맨 아래)가 보이도록 자동 스크롤 (13개 게임 공통)
function scrollGameLogs(scope) {
  const scroller = (el) => { try { el.scrollTop = el.scrollHeight; } catch (e) { /* ignore */ } };
  try {
    scope.querySelectorAll('.gamelog').forEach(scroller);
    requestAnimationFrame(() => { try { scope.querySelectorAll('.gamelog').forEach(scroller); } catch (e) { /* ignore */ } });
  } catch (e) { /* ignore */ }
}

function renderGameScreen() {
  if (S.screen !== 'game' || !S.session) return;
  const chatFocus = captureChatFocus();
  const s = S.session;
  const scr = $('#screen');
  const view = s.view;
  const sum = view ? optionSummary(s.game, s.opts) : '';
  if (!view) {
    scr.innerHTML = `<div class="game-screen"><div class="panel waiting-box"><div class="spinner"></div><p>게임을 준비하는 중…</p></div></div>`;
    return;
  }
  scr.innerHTML = `
    <div class="game-screen">
      <div class="game-topbar">
        <button class="btn btn-ghost sm" data-g="back">← 방</button>
        <div class="game-heading"><span class="gh-emoji">${s.game.emoji}</span><span class="gh-name">${esc(s.game.name)}</span>${sum ? `<span class="gh-opts">${esc(sum)}</span>` : ''}</div>
        ${s.gameId === 'gostop' ? `<button class="btn btn-ghost sm" data-g="gset" aria-label="⚙️ 진행 속도·광팔기 설정" title="진행 속도·광팔기 설정">⚙️</button>` : ''}
        <button class="btn btn-ghost sm vx-settings" data-g="display" aria-label="화면 설정">☰</button>
        <button class="btn btn-ghost sm" data-g="rules">📖 규칙</button>
      </div>
      <div id="game-root"></div>
      <div id="game-foot"></div>
      ${chatBarHtml()}
      ${S.curtain ? curtainHtml(s) : ''}
    </div>`;
  const root = scr.querySelector('#game-root');
  const ctx = { root, view, me: view.me ?? null, send: (action) => sendGameAction(action) };
  try {
    s.game.render(view, ctx);
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="panel error-box">화면을 그리는 중 문제가 생겼어요.<br><small>${esc(err.message)}</small></div>`;
  }
  // 정원을 넘는 참가자는 👀 관전 중 — 게임 보드는 그대로, 맨 위에 관전자 줄만 붙인다
  const bench = s.spectators || [];
  if (bench.length) {
    const strip = document.createElement('div');
    strip.className = 'gs-spectators game-spectators';
    strip.innerHTML = `👀 관전 중 (${bench.length}명): ${bench.map((m) => `<span class="gs-bench-chip">${esc(m.emoji)} ${esc(m.name)}${m.isBot ? ' 🤖' : ''}</span>`).join(' ')} <small>이 게임 정원 ${s.game.maxPlayers}명 · 구경만 해요</small>`;
    root.insertBefore(strip, root.firstChild);
  }
  // 포커 족보 보기 버튼 (텍사스 홀덤 · 세븐포커)
  if (s.gameId === 'holdem' || s.gameId === 'sevenpoker') {
    const gr = document.createElement('div');
    gr.className = 'guide-row';
    gr.innerHTML = `<button type="button" class="btn btn-ghost sm guide-btn" data-pokerguide="1">📖 족보 보기</button>`;
    root.insertBefore(gr, root.firstChild);
  }
  if(prefs.voice&&view.phase!=='reveal'&&view.actorId&&view.actorId===view.me&&!S.curtain&&s.spoken!==view.actorId){
    audio.speak((st_nm(view,view.me)||'내')+' 차례입니다');s.spoken=view.actorId;
  }
  if(view.actorId!==s.spoken)s.spoken=null;
  if(s.gameId==='omok'&&prefs.aim){
    let pending=null;
    root.addEventListener('click',e=>{
      const cell=e.target.closest('.ok-cell:not(:disabled)');if(!cell||cell===pending)return;
      e.stopImmediatePropagation();pending?.classList.remove('vx-aim');pending=cell;cell.classList.add('vx-aim');
      toast('같은 칸을 한 번 더 누르면 착수합니다.','info',1100);
    },true);
  }
  if(s.gameId==='drawquiz'){
    const board=root.querySelector('.dq-board');
    if(board){
      const zoom=document.createElement('button');
      zoom.className='chip-btn vx-expand';
      function resize(){board.classList.toggle('vx-wide',!!s.wide);zoom.textContent=s.wide?'기본 크기':'그림판 확대'}
      zoom.onclick=()=>{s.wide=!s.wide;resize()};resize();
      board.querySelector('.dq-head').append(zoom);
    }
  }
  if(s.gameId==='liar')root.querySelectorAll('.liar-vote-btn').forEach((el,i)=>el.prepend((i+1)+'. '));
  for(const node of scr.querySelectorAll('#chat-dock,.gamelog,.hu-melds:has(.hu-meld)')){
    const melds=node.classList.contains('hu-melds');
    const label=node.id?'채팅':melds?'등록한 카드 ('+node.childElementCount+')':'게임 기록';
    const wrap=document.createElement('details');wrap.className='vx-fold';
    const key=node.id?'chatOpen':melds?'meldsOpen':'logsOpen';
    wrap.open=s[key]??(melds||!prefs.focus);
    wrap.innerHTML='<summary>'+label+'</summary>';node.before(wrap);wrap.append(node);
    wrap.ontoggle=()=>{if(wrap.isConnected){s[key]=wrap.open;if(wrap.open)scrollGameLogs(wrap)}};
  }
  const bets=root.querySelector(".bet-main-row");
  if(bets){const wrap=document.createElement("div");wrap.className="vx-bets";const quick=bets.nextElementSibling;bets.before(wrap);wrap.append(bets);if(quick?.matches(".bet-quick-wrap"))wrap.append(quick);}
  scrollGameLogs(scr);
  playViewSfx(s, view);
  if (s.botThinking && S.mode === 'local' && view.phase !== 'done') {
    const line = root.querySelector('.turn-line');
    if (line) line.innerHTML = `🤖 <b>${esc(s.botThinking)}</b> 봇이 생각 중…`;
  }
  const foot = scr.querySelector('#game-foot');
  if (view.phase === 'done') {
    foot.innerHTML = `<div class="btn-row done-bar">
      <button class="btn btn-primary" data-g="rematch">🔄 한 판 더${S.mode === 'guest' ? ' (요청)' : ''}</button>
      <button class="btn btn-ghost" data-g="result">📋 결과 보기</button>
      <button class="btn btn-ghost" data-g="back">🏠 방으로</button>
    </div>`;
  }
  scr.onclick = (e) => {
    // fcr-v9: ⇄ 카드 정리 버튼 (내 화면 표시용 정렬만 토글 — 게임 엔진/온라인 무관)
    const sortBtn = e.target.closest('[data-sort-toggle]');
    if (sortBtn) {
      const gid = sortBtn.getAttribute('data-sort-toggle');
      cycleSortMode(gid);
      toast(`⇄ 정리: ${sortModeLabel(gid)}`, 'info', 1200);
      renderGameScreen();
      return;
    }
    // 포커 족보 보기
    if (e.target.closest('[data-pokerguide]')) { openPokerGuide(); return; }
    // 고스톱: 먹은 패 누르면 크게 보기 모달
    const ins = e.target.closest('[data-gsinspect]');
    if (ins) { openGostopInspect(s, ins.getAttribute('data-gsinspect')); return; }
    // 베팅 직접 입력(섯다·홀덤·세븐포커·인디언포커) — 같은 .bet-custom 칸의 숫자를 읽어 레이즈로 보낸다
    const bc = e.target.closest('[data-bet-custom]');
    if (bc) {
      const wrap = bc.closest('.bet-custom');
      const inp = wrap && wrap.querySelector('input');
      const amt = Math.round(Number(inp && inp.value) || 0);
      if (amt < 1) { toast('레이즈 금액을 입력해 주세요', 'warn'); if (inp) inp.focus(); return; }
      sendGameAction({ type: 'raise', amount: amt });
      return;
    }
    const t = e.target.closest('[data-g]'); if (!t) return;
    const g = t.dataset.g;
    if(g==='display')displayOptions();
    else if (g === 'back') confirmBackToLobby();
    else if (g === 'rules') modalRules(s.game);
    else if (g === 'gset') openGostopQuickSettings(s);
    else if (g === 'curtain') { S.curtain = false; renderGameScreen(); }
    else if (g === 'rematch') rematch();
    else if (g === 'result') { s.resultModalShown = false; showResultModal(s); }
  };
  restoreChatBar(chatFocus);
  maybeBotChat(s, view);
}

function modalRules(game) {
  showModal({ title: `${game.emoji} ${game.name} 규칙`, body: `<ul class="rules-list">${game.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><div class="modal-note">${esc(game.desc)}</div>` });
}

// ⚙️ 고스톱 빠른 설정 (게임 중 상단바) — 진행 속도(즉시 적용) · 광팔기 방식(다음 판부터)
function openGostopQuickSettings(s) {
  const game = GAME_BY_ID.gostop;
  const speedOpt = game.options.find((o) => o.key === 'speed');
  const gsOpt = game.options.find((o) => o.key === 'gwangSellMode');
  const m = showModal({ title: '⚙️ 고스톱 설정', body: '<div id="qs-body"></div>', className: 'form-modal' });
  const wrap = m.body.querySelector('#qs-body');
  const apply = (key, v) => {
    const saved = loadSavedOpts(game);
    saved[key] = v; saveOpts(game, saved);
    s.opts[key] = v;
    if (s.state && s.state.opts) s.state.opts[key] = v;
    if (S.mode === 'host') { broadcastRoom(); if (S.session === s) broadcastViews(s); }
  };
  const render = () => {
    const cur = s.opts || {};
    wrap.innerHTML = `
      <div class="qset-row">
        <h4>${esc(speedOpt.label)} <small style="font-weight:700;color:#9a7a5a">— 지금 바로 적용</small></h4>
        <div class="opt-choices">${speedOpt.choices.map((c) => `<button type="button" class="chip-btn ${(cur.speed || 'normal') === c.v ? 'sel' : ''}" data-qset="speed" data-val="${c.v}">${esc(c.label)}</button>`).join('')}</div>
        <div class="qset-note">🌸 여유 있게(기본): 뒤집은 패 확인 4.2초 · 봇 차례 2.35초 · 봇 선택 2.45초<br>🐢 아주 느리게: 그보다 1.5배 더 천천히 (부모님 모드)<br>⚡ 빠르게: 예전(fcr-v7) 속도</div>
      </div>
      <div class="qset-row">
        <h4>${esc(gsOpt.label)}</h4>
        <div class="opt-choices">${gsOpt.choices.map((c) => `<button type="button" class="chip-btn ${(cur.gwangSellMode || 'select') === c.v ? 'sel' : ''}" data-qset="gwangSellMode" data-val="${c.v}">${esc(c.label)}</button>`).join('')}</div>
        <div class="qset-note">4인 이상일 때 적용돼요. 바꾼 방식은 <b>다음 판(한 판 더 / 새 게임)부터</b> 적용돼요.${S.mode === 'host' ? ' · 온라인 방은 방장 설정을 모두가 따라요' : ''}</div>
      </div>`;
  };
  render();
  wrap.onclick = (e) => {
    const t = e.target.closest('[data-qset]'); if (!t) return;
    apply(t.dataset.qset, t.dataset.val);
    render();
    toast(t.dataset.qset === 'speed' ? '⚙️ 진행 속도를 바꿨어요' : '⚙️ 광팔기 방식을 바꿨어요 (다음 판부터)', 'good', 2000);
    if (S.session === s) renderGameScreen();
  };
}

function rematch() {
  const s = S.session; if (!s) return;
  if (S.mode === 'local' || S.mode === 'host') startGame(s.gameId, s.opts, { rematch: true });
  else if (S.mode === 'guest') { S.online.guestApi.send({ t: 'rematch' }); toast('🔄 방장에게 한 판 더 요청을 보냈어요!'); }
}

function confirmBackToLobby() {
  const s = S.session;
  if (!s || !s.view || s.view.phase === 'done') { backToLobby(); return; }
  modalConfirm({ title: '게임을 나갈까요?', text: S.mode === 'host' ? '진행 중인 판이 끝나고 가족들도 로비로 돌아가요.' : '진행 중인 판은 처음부터 다시 해야 해요.', okLabel: '나가기', onOk: backToLobby });
}

function backToLobby() {
  const s = S.session;
  if (s) { clearTimeout(s.botTimer); clearTimeout(s.revealTimer); clearTimeout(s.pauseTimer); }
  if (S.mode === 'host' && S.online && S.online.hostApi) {
    S.online.hostApi.broadcast({ t: 'lobby' });
    S.online.hostApi.broadcast({ t: 'toast', text: '🏠 방장이 로비로 돌아왔어요', kind: 'info' });
  }
  S.session = null; S.screen = 'lobby'; S.curtain = false;
  renderLobby();
  window.scrollTo(0,lobbyY);
}

function showResultModal(s) {
  if(['flick','pool','croc','race','travel'].includes(s.gameId)&&!s.animated){
    s.animated=true;
    setTimeout(()=>{if(S.session===s&&S.screen==='game')showResultModal(s)},s.gameId==='travel'?3800:s.gameId==='race'?800:s.gameId==='croc'?2000:2400);
    return;
  }
  if (s.resultModalShown) return;
  const view = s.view; const result = view && view.result;
  if (!result) return;
  s.resultModalShown = true;
  const members = participants();
  const nameOf = (id) => members.find((m) => m.id === id)?.name || st_nm(view, id) || '알 수 없음';
  const emojiOf = (id) => members.find((m) => m.id === id)?.emoji || '';
  const winnerNames = (result.winners || []).map(nameOf);
  let title;
  if (result.customTitle && result.title) title = result.title;
  else if (winnerNames.length === 0) title = result.title || '무승부!';
  else if (winnerNames.length === 1) title = `${winnerNames[0]} 승리!`;
  else title = `${winnerNames.join(' · ')} 공동 우승!`;
  if(!s.tally){
    s.tally={};
    const today=new Date().toLocaleDateString('sv-SE');
    if(prefs.day!==today){prefs.day=today;prefs.stats={}}
    for(const m of members){
      if(m.isBot||!Object.hasOwn(result.deltas,m.id))continue;
      const key=JSON.stringify([S.mode,m.accountId||m.name]);
      const stat=prefs.stats[key]||{wins:0,run:0};
      if(result.winners.includes(m.id)){stat.wins++;stat.run++}else stat.run=0;
      prefs.stats[key]=stat;s.tally[m.id]=stat.wins+'승 · '+stat.run+'연승';
    }
    saveDisplay();
  }
  const rows = members.filter((m) => result.deltas && m.id in result.deltas).map((m) => {
    const d = result.deltas[m.id] || 0;
    const after=m.accountId&&wallet.getAccount(m.accountId)?wallet.balanceOf(m.accountId):null;
    const balance=S.mode==='local'&&after!=null&&s.startCoins?.[m.id]!=null?fmt(s.startCoins[m.id])+' → '+fmt(after):'';
    return `<div class="rd-row"><span class="rd-name">${result.winners.includes(m.id)?'🏆 ':''}${esc(m.emoji)} ${esc(m.name)}${m.isBot ? ' 🤖' : ''}${m.id === (S.mode === 'guest' ? S.online.meId : S.mode === 'host' ? 'host' : null) ? ' <i>(나)</i>' : ''}<small class="vx-tally">${balance} ${s.tally[m.id]?'오늘 '+s.tally[m.id]:''}</small></span><span class="rd-amt ${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}">${d > 0 ? '+' : ''}${fmt(d)} 코인</span></div>`;
  }).join('');
  const body = `
    <div class="result-hero"><span class="result-emoji">${result.emoji || '🏆'}</span><h3 class="result-title">${esc(title)}</h3></div>
    ${result.lines && result.lines.length ? `<ul class="result-lines">${result.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
    <div class="result-deltas">${rows}</div>
    <div class="result-note">코인 변동은 각자의 가족 지갑에 바로 저장됐어요.</div>
    <div class="btn-row">
      <button class="btn btn-primary big" data-res="rematch">🔄 한 판 더${S.mode === 'guest' ? ' 요청' : ''}</button>
      <button class="btn btn-ghost big" data-res="lobby">🏠 방으로</button>
    </div>`;
  const m = showModal({ title: `${s.game.emoji} ${s.game.name} 결과`, body, className: 'result-modal' });
  m.body.onclick = (e) => {
    const t = e.target.closest('[data-res]'); if (!t) return;
    m.close();
    if (t.dataset.res === 'rematch') rematch(); else backToLobby();
  };
}
function st_nm(view, id) { return view.players && view.players.find((p) => p.id === id)?.name; }

// ============================================================
// 첫 실행 온보딩 · 초기화 · 서비스워커
// ============================================================
function ensureSeatForActive() {
  const a = wallet.getActive();
  if (!a) return;
  if (S.local.seats.length === 0) { addSeatForAccount(a.id); }
  else if (!localMembers().some((m) => !m.isBot)) addSeatForAccount(a.id);
}

function maybeOnboard() {
  if (wallet.accounts().length > 0) return;
  openAccountForm(null, { first: true, onDone: () => { ensureSeatForActive(); renderTopbar(); renderLobby(); if (S.pendingJoinCode) { const c = S.pendingJoinCode; S.pendingJoinCode = null; setTimeout(() => openJoinConfirm(c), 300); } } });
}

function openJoinConfirm(code) {
  const acc = wallet.getActive();
  const body = `<div class="modal-note">🌐 <b>${esc(code)}</b> 방에 초대받았어요!<br>${acc ? `현재 아이디 <b>${esc(acc.name)}</b> (@${esc(acc.handle)}) · 🪙 ${fmt(acc.balance)}코인으로 참여해요.` : '먼저 가족 아이디를 만들어요.'}</div>
    <div class="btn-row"><button class="btn btn-ghost" data-jc="cancel">나중에</button><button class="btn btn-primary big" data-jc="join">방 들어가기 🚪</button></div>`;
  const m = showModal({ title: '놀이방 초대', emoji: '💌', body });
  m.body.onclick = (e) => {
    const t = e.target.closest('[data-jc]'); if (!t) return;
    m.close();
    if (t.dataset.jc === 'join') joinOnlineRoom(code);
  };
}

// ============================================================
// 폰 뒤로가기 버튼(하드웨어·제스처) — 앱을 바로 닫지 않고 안에서 한 단계씩 되돌아간다
// ============================================================
// 가드 히스토리 항목을 하나 얹어 두면, 뒤로가기가 앱 밖으로 나가기 전에 popstate가 먼저 온다.
//   ① 열린 모달이 있으면 → 맨 위 모달만 닫기
//   ② 게임 중이면 → 로비(← 방)로 돌아가기
//   ③ 로비면 → "한 번 더 누르면 놀이방이 닫혀요" 토스트, 2초 안에 한 번 더 누르면 실제로 나가기
const NAV_GUARD_STATE = { fcrGuard: true };
let lastLobbyBackAt = 0;

function pushNavGuard() {
  try { history.pushState(NAV_GUARD_STATE, '', location.href); } catch (e) { /* ignore */ }
}

function onBackPressed() {
  // ① 모달이 열려 있으면 맨 위 모달만 닫고 가드 복구 (닫을 수 없는 온보딩·로딩 모달은 그대로 둔다)
  if (hasOpenModal()) {
    lastLobbyBackAt = 0;
    closeTopModal();
    pushNavGuard();
    return;
  }
  // ② 게임 중이면 로비로 (방·자리·온라인 연결은 그대로 유지)
  if (S.screen === 'game') {
    lastLobbyBackAt = 0;
    toast('🏠 방으로 돌아왔어요', 'info', 1600);
    backToLobby();
    pushNavGuard();
    return;
  }
  // ③ 로비에서 — 두 번 누르면 나가기
  const now = Date.now();
  if (lastLobbyBackAt && now - lastLobbyBackAt <= 2000) {
    lastLobbyBackAt = 0;
    // 가드가 빠진 기본 항목에 서 있으므로 한 단계 더 나가면 탭/앱이 닫힌다
    try { history.back(); } catch (e) { /* ignore */ }
    return;
  }
  lastLobbyBackAt = now;
  toast('한 번 더 누르면 놀이방이 닫혀요', 'info', 2000);
  pushNavGuard();
}

function initBackNavigation() {
  if (!history.state || !history.state.fcrGuard) pushNavGuard();
  window.addEventListener('popstate', onBackPressed);
}

// ============================================================
// 🛰️ 서버 연결 · 계정 이관(마이그레이션) 모달
// ============================================================
function openServerModal() {
  const sp = srv.statusInfo();
  const online = srv.isOnline();
  const loggedIn = srv.isLoggedIn();
  const mine = loggedIn ? wallet.getAccount(srv.loggedAccountId()) : null;
  const base = api.getBase();
  const localBak = wallet.localBackupList().filter((b) => !wallet.getAccount(b.id));
  const hasLocal = wallet.accounts().some((a) => !a.srv) || localBak.length > 0;
  const body = `
    <div class="srv-hero srv-${sp.cls}">
      <div class="srv-state">${sp.text}</div>
      <div class="srv-url">${base ? esc(base) : '서버 주소 없음 (로컬 전용)'}</div>
    </div>
    ${online
      ? (loggedIn && mine
        ? `<div class="srv-acc"><span class="acc-av">${esc(mine.emoji)}</span><span class="acc-txt"><b>${esc(mine.name)}${wallet.isBanker(mine.id) ? ' <span class="banker-badge" title="은행장">🏦</span>' : ''}</b> <i>@${esc(mine.handle)} · 🪙 ${fmt(mine.balance)}코인 · 이 기기에 로그인됨</i></span></div>`
        : '<div class="modal-note">🟢 서버에 연결됐지만 아직 로그인하지 않았어요. 닉네임/아이디 + 4자리 숫자 코드(PIN)로 계정을 만들거나 로그인하면 폰·태블릿이 같은 계정·코인·내역을 써요.</div>')
      : '<div class="modal-note">⚪ 지금은 서버에 연결되지 않아 이 기기에만 저장돼요. 한 기기에서 돌려가며 노는 건 그대로 잘 돼요. 인터넷 연결을 확인하고 다시 연결해 보세요.</div>'}
    <div class="btn-row" style="margin-top:10px">
      ${online ? '<button type="button" class="btn btn-sage" data-sv="sync">🔄 지금 동기화</button>' : '<button type="button" class="btn btn-sage" data-sv="retry">🔄 다시 연결</button>'}
      ${online ? '<button type="button" class="btn btn-primary" data-sv="login">🔐 계정 만들기 / 로그인</button>' : ''}
      ${online && hasLocal ? '<button type="button" class="btn btn-peach" data-sv="migrate">📦 기존 계정 서버에 등록/로그인</button>' : ''}
      ${loggedIn ? '<button type="button" class="btn btn-ghost" data-sv="logout">🚪 서버 로그아웃</button>' : ''}
    </div>
    <div class="modal-note" style="margin-top:10px">🟢 서버 모드: 송금·무료 리필·은행장 조정/보너스·프로필 변경·입출금 내역이 서버에 저장되고 폰·태블릿에 실시간으로 퍼져요.<br>⚪ 오프라인 모드: 서버에 닿지 않으면 자동으로 이 기기 지갑으로 동작해요.</div>`;
  const m = showModal({ title: '서버 연결', emoji: '🛰️', body, className: 'form-modal' });
  m.body.onclick = async (e) => {
    const t = e.target.closest('[data-sv]'); if (!t || t.disabled) return;
    const cmd = t.dataset.sv;
    if (cmd === 'retry') {
      t.disabled = true;
      const st = await srv.reconnect();
      m.close();
      toast(st === 'online' ? '🟢 서버에 연결됐어요!' : '⚪ 아직 서버에 닿지 않아요 (오프라인 모드)', st === 'online' ? 'good' : 'warn', 2600);
      renderTopbar(); renderLobbySafe();
    } else if (cmd === 'sync') {
      t.disabled = true;
      try { await srv.syncAll(); const a = wallet.getActive(); toast(`🔄 서버와 동기화했어요${a ? ` · 🪙 ${fmt(a.balance)}코인` : ''}`, 'good', 2600); }
      catch (err) { toast(api.describeApiError(err), 'warn', 3200); }
      m.close(); renderTopbar(); renderLobbySafe(); renderWalletBody();
    } else if (cmd === 'login') {
      m.close(); openAccountForm(null, { onDone: () => { renderWalletBody(); renderTopbar(); renderLobbySafe(); } });
    } else if (cmd === 'migrate') {
      m.close(); openMigrateModal();
    } else if (cmd === 'logout') {
      t.disabled = true;
      await srv.logout();
      m.close(); toast('🚪 서버에서 로그아웃했어요. 이 기기 지갑은 그대로 남아 있어요', 'info', 3000);
      renderTopbar(); renderLobbySafe(); renderWalletBody();
    }
  };
}

function openServerRequiredModal(mode, code) {
  const online = srv.isOnline();
  const body = `<div class="modal-note">${online
    ? '🌐 온라인 방은 놀이방 서버에 로그인한 계정으로 만들어요.<br>닉네임/아이디 + 4자리 숫자 코드(PIN)로 로그인하면 폰·태블릿이 같은 계정으로 방에 들어와요.'
    : '⚪ 지금은 서버에 연결되지 않았어요.<br>온라인 방은 놀이방 서버(card.soocare.kr)에 연결돼야 만들 수 있어요. 지금은 한 기기에서 돌려가며 즐겨 주세요!'}</div>
    <div class="btn-row">
      <button type="button" class="btn btn-ghost" data-sr="close">닫기</button>
      ${online ? '<button type="button" class="btn btn-primary big" data-sr="login">🔐 계정 만들기 / 로그인</button>' : '<button type="button" class="btn btn-sage big" data-sr="retry">🔄 다시 연결</button>'}
    </div>`;
  const m = showModal({ title: online ? '서버 로그인이 필요해요' : '서버 연결이 필요해요', emoji: '🛰️', body });
  m.body.onclick = async (e) => {
    const t = e.target.closest('[data-sr]'); if (!t) return;
    if (t.dataset.sr === 'close') { m.close(); return; }
    if (t.dataset.sr === 'login') {
      m.close();
      openAccountForm(null, { onDone: () => { if (mode === 'create') createOnlineRoom(); else if (mode === 'join' && code) joinOnlineRoom(code); } });
      return;
    }
    if (t.dataset.sr === 'retry') {
      t.disabled = true;
      const st = await srv.reconnect();
      m.close();
      if (st === 'online') toast('🟢 서버에 연결됐어요!', 'good', 2400);
      else toast('⚪ 아직 서버에 닿지 않아요 (오프라인 모드)', 'warn', 2600);
      renderTopbar(); renderLobbySafe();
    }
  };
}

function migrateCandidates() {
  const list = [];
  const seen = new Set();
  for (const a of wallet.accounts()) {
    if (a.srv || seen.has(a.id)) continue;
    seen.add(a.id); list.push({ id: a.id, handle: a.handle, name: a.name, emoji: a.emoji, balance: a.balance, pin: a.pin || '' });
  }
  for (const b of wallet.localBackupList()) {
    if (seen.has(b.id) || wallet.getAccount(b.id)) continue;
    seen.add(b.id); list.push({ id: b.id, handle: b.handle || b.id, name: b.name || b.id, emoji: b.emoji || '🙂', balance: b.balance || 0, pin: b.pin || '' });
  }
  return list;
}

function openMigrateModal() {
  const cands = migrateCandidates();
  const body = cands.length ? `
    <div class="modal-note">📦 이 기기에만 있던 계정을 놀이방 서버에 등록하면 폰·태블릿에서 같은 아이디·4자리 숫자 코드(PIN)로 이어서 써요. 코인은 사라지지 않아요.</div>
    <div class="acc-list">
      ${cands.map((c) => `<div class="acc-row"><span class="acc-av">${esc(c.emoji || '🙂')}</span><span class="acc-txt"><b>${esc(c.name)}</b> <i>@${esc(c.handle)} · 🪙 ${fmt(c.balance)}</i></span><button type="button" class="btn btn-primary sm" data-mg="${esc(c.id)}">서버에 등록/로그인</button></div>`).join('')}
    </div>` : '<div class="empty-note">이 기기에만 있는 기존 계정이 없어요.<br>“🔐 계정 만들기 / 로그인”으로 새 아이디를 만들면 서버에 등록돼요.</div>';
  const m = showModal({ title: '기존 계정 서버에 등록/로그인', emoji: '📦', body, className: 'form-modal' });
  m.body.onclick = (e) => {
    const t = e.target.closest('[data-mg]'); if (!t) return;
    const c = cands.find((x) => x.id === t.dataset.mg);
    if (!c) return;
    m.close();
    openMigrateAccountForm(c);
  };
}

function openMigrateAccountForm(cand) {
  let emoji = cand.emoji || '🙂';
  let busy = false;
  const prePin = /^\d{4}$/.test(String(cand.pin || '')) ? cand.pin : '';
  const body = `
    <div class="modal-note">📦 <b>@${esc(cand.handle || cand.id)}</b> 기존 계정을 서버에 등록해요.<br>서버에 이미 같은 아이디가 있으면 4자리 숫자 코드(PIN)로 로그인돼요.</div>
    <label class="fld"><span>닉네임/아이디 (자유 변경 · 화면에 보여요)</span><input id="mg-name" type="text" maxlength="16" value="${esc(cand.name || cand.handle || cand.id)}"></label>
    <label class="fld"><span>로그인 아이디 (기존 계정 아이디 그대로)</span><input id="mg-handle" type="text" value="${esc(cand.handle || cand.id)}" readonly></label>
    <div class="fld"><span>프로필 이모지 (자유 변경)</span><div class="emoji-grid" id="mg-emojis">${wallet.AVATARS.map((e) => `<button type="button" class="emoji-btn ${e === emoji ? 'sel' : ''}" data-emoji="${e}">${e}</button>`).join('')}</div></div>
    <label class="fld"><span>🔑 내 접속 코드(4자리 숫자 PIN)</span><input id="mg-pin" type="password" inputmode="numeric" maxlength="4" placeholder="예: 1234" value="${esc(prePin)}"></label>
    <div class="modal-note">🪙 기존 잔액 <b>${fmt(cand.balance)}코인</b>은 서버에 처음 등록하는 계정(은행장)이면 그대로 옮겨져요. 이미 다른 가족이 은행장이면 서버 잔액 기준으로 시작해요.</div>
    <div class="form-err" id="mg-err"></div>
    <div class="btn-row"><button type="button" class="btn btn-ghost" data-mgact="cancel">취소</button><button type="button" class="btn btn-primary big" data-mgact="go">서버에 등록/로그인</button></div>`;
  const m = showModal({ title: '기존 계정 서버에 등록', emoji: '📦', body, className: 'form-modal' });
  m.body.querySelector('#mg-emojis').onclick = (e) => {
    const b = e.target.closest('[data-emoji]'); if (!b) return;
    emoji = b.dataset.emoji;
    m.body.querySelectorAll('.emoji-btn').forEach((x) => x.classList.toggle('sel', x === b));
  };
  m.body.onclick = async (e) => {
    const t = e.target.closest('[data-mgact]'); if (!t) return;
    if (t.dataset.mgact === 'cancel') { m.close(); return; }
    if (busy) return;
    const name = m.body.querySelector('#mg-name').value.trim();
    const pin = m.body.querySelector('#mg-pin').value.trim();
    const errEl = m.body.querySelector('#mg-err');
    if (!name) { errEl.textContent = '닉네임을 입력해 주세요.'; return; }
    if (!/^\d{4}$/.test(pin)) { errEl.textContent = '서버 계정은 4자리 숫자 코드(PIN)가 꼭 필요해요. (예: 1234)'; return; }
    busy = true; t.disabled = true;
    try {
      const res = await srv.migrateAccount(cand, { name, emoji, pin });
      wallet.setActive(res.account.id);
      ensureSeatForActive();
      m.close();
      audio.play('coin', 0);
      toast(res.carried
        ? `🎉 @${res.account.handle} 서버 등록 완료! 기존 잔액 ${fmt(res.account.balance)}코인을 그대로 옮겼어요`
        : (res.mode === 'login'
          ? `🔑 @${res.account.handle} 서버 계정으로 로그인했어요 · 🪙 ${fmt(res.account.balance)}코인`
          : `🎉 @${res.account.handle} 서버 등록 완료! 🪙 ${fmt(res.account.balance)}코인 · 폰·태블릿에서 이어서 써요`), 'good', 3400);
      renderTopbar(); renderWalletBody(); renderLobbySafe();
    } catch (err) {
      errEl.textContent = api.describeApiError(err);
      busy = false; t.disabled = false;
    }
  };
}

function boot() {
  saveDisplay();
  loadLocal();
  ensureSeatForActive();
  renderTopbar();
  renderLobby();
  initBackNavigation();
  // 공통 UI 탭 소리 (#7): 게임 조작 버튼(#game-root)은 게임별 효과음이 따로 난다
  document.addEventListener('pointerdown', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('button, [role="button"], .cardbtn, .chip-btn, .acc-pick') : null;
    if (!b || b.disabled) return;
    if (b.closest('#game-root')) return;
    if (b.closest('#chat-dock')) return;   // 채팅 이모지·보내기는 자체 톡 소리(chatpop)가 난다
    audio.play('tap', 0);
  }, true);
  wallet.onChange(() => { renderTopbar(); if (S.screen === 'lobby') renderLobby(); });
  srv.onChange(() => {
    renderTopbar();
    syncOnlinePlayerCoins();
    if (S.screen === 'lobby') renderLobby();
    renderWalletBody();
  });
  // 초대 링크(?room=CODE)
  const params = new URLSearchParams(location.search);
  const inviteCode = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // 서버 확인(최대 2.5초) → 세션 복원이 끝난 뒤에 온보딩·초대·방 복귀를 진행한다
  srv.init().catch(() => {}).finally(() => {
    ensureSeatForActive();
    renderTopbar();
    if (inviteCode.length === 6) { S.tab = 'online'; renderLobby(); }
    maybeOnboard();
    const savedRoom = loadSavedRoom();
    const sameSaved = !!(savedRoom && savedRoom.code === inviteCode);
    if (inviteCode.length === 6 && !sameSaved) {
      if (wallet.accounts().length === 0) S.pendingJoinCode = inviteCode; // 아이디부터 만든 뒤 초대 확인
      else setTimeout(() => openJoinConfirm(inviteCode), 350);
    } else if (savedRoom && savedRoom.autoRestore !== false && wallet.accounts().length > 0) {
      // 이전에 들어와 있던 온라인 방으로 자동 복귀 (#16 · fcr-v16: 자동 복귀가 한 번 실패한 방은 건너뛴다 — 수동 배너로만 복귀)
      setTimeout(() => restoreSavedRoom(savedRoom), 700);
    }
  });
  // 탭이 다시 보일 때: 방 연결이 끊겨 있으면 자동 재접속
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (S.online && !S.online.leaving) {
      const conn = S.online.conn;
      if (!conn || typeof conn.isOpen !== 'function' || !conn.isOpen()) {
        if (S.mode === 'host') reconnectHostRoom(S.online);
        else if (S.mode === 'guest') reconnectGuestRoom(S.online);
      }
    }
  });
  // PWA 서비스워커
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* ignore */ }); });
  }
}

boot();

// 디버그/테스트용 핸들(라이브 검증에서 사용)
window.__fcr = {
  S, wallet, GAME_BY_ID, GAMES, GAME_CATS, audio, srv, api,
  cycleSortMode, sortModeLabel,
  startGame, backToLobby, openGameStartModal, openWalletModal, openTransferModal, openBonusModal,
  effectiveDisabled, gameIsDisabled, canManageGames, toggleGameDisabled, applyDisabledGames, openGameManagerModal, renderGameManagerIfOpen,
  hostBankOpApply, setBankerOnline, onGuestBankApply, onGuestGame, loadSavedOpts, saveOpts,
  localSync, hostSync, renderGameScreen, GOSTOP_PACE,
  createOnlineRoom, joinOnlineRoom, leaveOnlineRoom, restoreSavedRoom, saveHostRoomSnap,
  openServerModal, openMigrateModal, openAccountForm, syncOnlinePlayerCoins, playerAccountId,
  sendChat, receiveChat, showChat, chatBarHtml, restoreChatBar, CHAT_EMOJIS, CHAT_MAX_LEN,
  maybeBotChat, botChatSay, botChatCanSpeak,
};

// UI 토스트가 HTML을 해석하지 않도록 안전 처리
function toastSafe() {}
