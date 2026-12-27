// net.js — 놀이방 서버(card.soocare.kr) WebSocket(/ws) 로 가족 폰끼리 실시간 연결
//  - 방 만들기: {type:'create', token} → joined (6자리 방 코드 · 방장 · 자리 · state)
//  - 방 참여:   {type:'join', room, token} → joined (재접속하면 원래 자리·방장·state 그대로)
//  - 메시지:    {type:'relay', data, to?}  → 방 전체 또는 특정 참가자에게만 전달 (가린 뷰 보호)
//  - 방장 상태: {type:'state', state} → 서버에 스냅샷 저장 + 방송, 재접속한 손님이 joined.state 로 받는다
import * as api from './api.js';

const REQUEST_TIMEOUT_MS = 10000;
const OPEN_TIMEOUT_MS = 10000;

function netErr(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

/**
 * WS 연결 하나를 열고, 서버 메시지를 dispatcher 로 넘긴다.
 * 반환: conn { isOpen, send, relay, sendState, leave, close, waitFor, code, joined, roomInfo, you, ws }
 */
export function openRoomSocket(handlers = {}) {
  return new Promise((resolve, reject) => {
    const url = api.wsUrl();
    if (!url) { reject(netErr('offline', '서버 주소가 없어요.')); return; }
    let ws;
    try { ws = new WebSocket(url); } catch (e) { reject(netErr('ws-failed', '실시간 연결을 만들지 못했어요.')); return; }

    let opened = false;
    let settled = false;
    const waiters = []; // { type, resolve, reject, timer }

    const conn = {
      ws,
      code: null,
      joined: null,
      roomInfo: null,
      you: null,
      isOpen() { return opened && ws.readyState === 1; },
      send(obj) {
        if (!conn.isOpen()) return false;
        try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
      },
      relay(data, to) {
        const m = { type: 'relay', data };
        if (to !== undefined && to !== null && to !== '') m.to = to;
        return conn.send(m);
      },
      // fcr-v7: 짧은 채팅·이모티콘 — 받는 사람을 지정하지 않아 방 전체(관전자 포함)에 방송된다
      chat(data) { return conn.relay(data); },
      sendState(state) { return conn.send({ type: 'state', state }); },
      leave() { return conn.send({ type: 'leave' }); },
      ping(ts) { return conn.send({ type: 'ping', ts: ts ?? Date.now() }); },
      close(code) { try { ws.close(code || 1000); } catch (e) { /* ignore */ } },
      waitFor(type, sendFn, timeoutMs = REQUEST_TIMEOUT_MS) {
        return new Promise((res, rej) => {
          const w = { type, resolve: res, reject: rej, timer: null };
          w.timer = setTimeout(() => {
            const i = waiters.indexOf(w);
            if (i >= 0) waiters.splice(i, 1);
            rej(netErr('timeout', '서버 응답 시간이 초과됐어요.'));
          }, timeoutMs);
          waiters.push(w);
          try { if (sendFn) sendFn(); }
          catch (e) { const i = waiters.indexOf(w); if (i >= 0) waiters.splice(i, 1); clearTimeout(w.timer); rej(e); }
        });
      },
    };

    const openTimer = setTimeout(() => {
      if (opened || settled) return;
      settled = true;
      try { ws.close(); } catch (e) { /* ignore */ }
      reject(netErr('timeout', '서버 연결 시간이 초과됐어요.'));
    }, OPEN_TIMEOUT_MS);

    function settleWaiters(type, msg) {
      if (!waiters.length) return false;
      const hit = waiters.filter((w) => w.type === type);
      if (!hit.length) return false;
      for (const w of hit) {
        const i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        clearTimeout(w.timer);
        if (type === 'error') w.reject(netErr(msg.code || 'error', msg.message || '서버 오류'));
        else w.resolve(msg);
      }
      return true;
    }

    ws.onopen = () => {
      if (settled) return;
      opened = true; settled = true; clearTimeout(openTimer);
      resolve(conn);
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'error') {
        const consumed = settleWaiters('error', msg);
        if (!consumed && handlers.onMessage) { try { handlers.onMessage(msg, conn); } catch (e) { console.error(e); } }
        return;
      }
      const consumed = settleWaiters(msg.type, msg);
      if (!consumed && handlers.onMessage) { try { handlers.onMessage(msg, conn); } catch (e) { console.error(e); } }
    };
    ws.onerror = () => {
      if (!settled) {
        settled = true; clearTimeout(openTimer);
        try { ws.close(); } catch (e) { /* ignore */ }
        reject(netErr('network', '서버에 연결하지 못했어요.'));
      }
    };
    ws.onclose = (ev) => {
      opened = false;
      while (waiters.length) {
        const w = waiters.shift();
        clearTimeout(w.timer);
        w.reject(netErr('closed', '서버 연결이 끊겼어요.'));
      }
      if (!settled) {
        settled = true; clearTimeout(openTimer);
        reject(netErr('network', '서버에 연결하지 못했어요.'));
        return;
      }
      if (handlers.onClose) {
        try { handlers.onClose({ code: ev.code, reason: ev.reason, replaced: ev.code === 4001 }, conn); }
        catch (e) { console.error(e); }
      }
    };
  });
}

/** 방 만들기(WS create) → { conn, joined } */
export async function createRoomOverWs(token, handlers = {}) {
  const conn = await openRoomSocket(handlers);
  try {
    const joined = await conn.waitFor('joined', () => conn.send({ type: 'create', token: token || api.getToken() }));
    conn.code = (joined.room && joined.room.code) || null;
    conn.joined = joined; conn.roomInfo = joined.room || null; conn.you = joined.you || null;
    return { conn, joined };
  } catch (e) {
    conn.close();
    throw e;
  }
}

/** 방 참여·재접속(WS join) → { conn, joined } */
export async function joinRoomOverWs(code, token, handlers = {}) {
  const room = String(code || '').trim().toUpperCase();
  const conn = await openRoomSocket(handlers);
  try {
    const joined = await conn.waitFor('joined', () => conn.send({ type: 'join', room, token: token || api.getToken() }));
    conn.code = (joined.room && joined.room.code) || room;
    conn.joined = joined; conn.roomInfo = joined.room || null; conn.you = joined.you || null;
    return { conn, joined };
  } catch (e) {
    conn.close();
    throw e;
  }
}

export function describeNetError(err) {
  const code = String((err && (err.code || err.type || err.message)) || 'unknown');
  if (code === 'offline' || code === 'OFFLINE') return '놀이방 서버에 연결되지 않았어요. 인터넷 연결을 확인하거나, 한 기기에서 돌려가며 하기로 즐겨 주세요.';
  if (code === 'room_not_found' || code === 'ROOM_NOT_FOUND') return '방을 찾을 수 없어요. 방 코드 6자리를 확인해 주세요.';
  if (code === 'unauthorized' || code === 'SESSION_INVALID' || code === 'AUTH_REQUIRED') return '로그인이 만료됐어요. 아이디와 PIN으로 다시 로그인해 주세요.';
  if (code === 'room_required' || code === 'ROOM_REQUIRED') return '방 코드를 입력해 주세요.';
  if (code === 'player_mismatch') return '로그인한 계정으로만 방에 들어갈 수 있어요.';
  if (code === 'peer_offline' || code === 'peer_not_found') return '상대가 지금 접속 중이 아니에요.';
  if (code === 'not_host') return '방장만 할 수 있어요.';
  if (code === 'message_too_large' || code === 'rate_limited' || code === 'RATE_LIMITED') return '전송이 너무 빠르거나 커요. 잠시 후 다시 시도해 주세요.';
  if (code === 'replaced') return '다른 기기에서 같은 계정으로 접속했어요.';
  if (code === 'timeout') return '서버 응답 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.';
  if (code === 'network' || code === 'ws-failed' || code === 'closed') return '인터넷 연결이 불안정해요. 잠시 후 다시 시도해 주세요.';
  return `연결에 문제가 생겼어요 (${code}). 잠시 후 다시 시도해 주세요.`;
}
