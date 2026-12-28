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
export function openRoomSocket(handlers = {}, opts = {}) {
  return new Promise((resolve, reject) => {
    const url = api.wsUrl();
    if (!url) { reject(netErr('offline', '서버 주소가 없어요.')); return; }
    const openTimeoutMs = Number(opts.openTimeoutMs) > 0 ? Number(opts.openTimeoutMs) : OPEN_TIMEOUT_MS;
    const signal = opts.signal || null;
    if (signal && signal.aborted) { reject(netErr('cancelled', '취소했어요.')); return; }
    let ws;
    try { ws = new WebSocket(url); } catch (e) { reject(netErr('ws-failed', '실시간 연결을 만들지 못했어요.')); return; }

    let opened = false;
    let settled = false;
    const waiters = []; // { type, resolve, reject, timer, cleanup }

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
      // fcr-v16: timeoutMs · signal(취소) 지원 — 취소하면 대기 중인 요청을 즉시 'cancelled'로 실패시킨다
      waitFor(type, sendFn, timeoutMs = REQUEST_TIMEOUT_MS, waitSignal) {
        return new Promise((res, rej) => {
          if (waitSignal && waitSignal.aborted) { rej(netErr('cancelled', '취소했어요.')); return; }
          const w = { type, resolve: res, reject: rej, timer: null, cleanup: null };
          const onAbort = () => {
            const i = waiters.indexOf(w);
            if (i >= 0) waiters.splice(i, 1);
            clearTimeout(w.timer);
            rej(netErr('cancelled', '취소했어요.'));
          };
          if (waitSignal) {
            w.cleanup = () => { try { waitSignal.removeEventListener('abort', onAbort); } catch (e) { /* ignore */ } };
            waitSignal.addEventListener('abort', onAbort, { once: true });
          }
          w.timer = setTimeout(() => {
            const i = waiters.indexOf(w);
            if (i >= 0) waiters.splice(i, 1);
            if (w.cleanup) w.cleanup();
            rej(netErr('timeout', '서버 응답 시간이 초과됐어요.'));
          }, timeoutMs);
          waiters.push(w);
          try { if (sendFn) sendFn(); }
          catch (e) {
            const i = waiters.indexOf(w); if (i >= 0) waiters.splice(i, 1);
            clearTimeout(w.timer); if (w.cleanup) w.cleanup(); rej(e);
          }
        });
      },
    };

    const openTimer = setTimeout(() => {
      if (opened || settled) return;
      settled = true;
      try { ws.close(); } catch (e) { /* ignore */ }
      reject(netErr('timeout', '서버 연결 시간이 초과됐어요.'));
    }, openTimeoutMs);

    function rejectAllWaiters(err) {
      while (waiters.length) {
        const w = waiters.shift();
        clearTimeout(w.timer);
        if (w.cleanup) w.cleanup();
        w.reject(err);
      }
    }

    // 취소(abort) — 열려 있거나 열리는 중인 소켓을 닫고 대기 요청을 즉시 실패시킨다
    const onAbort = () => {
      if (!settled) {
        settled = true; clearTimeout(openTimer);
        try { ws.close(); } catch (e) { /* ignore */ }
        rejectAllWaiters(netErr('cancelled', '취소했어요.'));
        reject(netErr('cancelled', '취소했어요.'));
      } else {
        rejectAllWaiters(netErr('cancelled', '취소했어요.'));
        try { ws.close(); } catch (e) { /* ignore */ }
      }
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    function settleWaiters(type, msg) {
      if (!waiters.length) return false;
      // fcr-v16: 서버 오류(type:'error')는 어느 대기 요청(joined 등)이든 즉시 실패시킨다
      //  (이전에는 w.type==='error' 대기만 찾아서 joined 대기가 10초 타임아웃까지 멈췄다)
      const hit = type === 'error'
        ? waiters.filter((w) => w.type === 'error' || w.type === 'joined')
        : waiters.filter((w) => w.type === type);
      if (!hit.length) return false;
      for (const w of hit) {
        const i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        clearTimeout(w.timer);
        if (w.cleanup) w.cleanup();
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
      if (signal) { try { signal.removeEventListener('abort', onAbort); } catch (e) { /* ignore */ } }
      rejectAllWaiters(netErr('closed', '서버 연결이 끊겼어요.'));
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
export async function createRoomOverWs(token, handlers = {}, opts = {}) {
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : REQUEST_TIMEOUT_MS;
  const conn = await openRoomSocket(handlers, { openTimeoutMs: timeoutMs, signal: opts.signal });
  try {
    const joined = await conn.waitFor('joined', () => conn.send({ type: 'create', token: token || api.getToken() }), timeoutMs, opts.signal);
    conn.code = (joined.room && joined.room.code) || null;
    conn.joined = joined; conn.roomInfo = joined.room || null; conn.you = joined.you || null;
    return { conn, joined };
  } catch (e) {
    conn.close();
    throw e;
  }
}

/** 방 참여·재접속(WS join) → { conn, joined } */
export async function joinRoomOverWs(code, token, handlers = {}, opts = {}) {
  const room = String(code || '').trim().toUpperCase();
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : REQUEST_TIMEOUT_MS;
  const conn = await openRoomSocket(handlers, { openTimeoutMs: timeoutMs, signal: opts.signal });
  try {
    if (opts.signal && opts.signal.aborted) throw netErr('cancelled', '취소했어요.');
    const joined = await conn.waitFor('joined', () => conn.send({ type: 'join', room, token: token || api.getToken() }), timeoutMs, opts.signal);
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
  if (code === 'cancelled') return '취소했어요.';
  if (code === 'network' || code === 'ws-failed' || code === 'closed') return '인터넷 연결이 불안정해요. 잠시 후 다시 시도해 주세요.';
  return `연결에 문제가 생겼어요 (${code}). 잠시 후 다시 시도해 주세요.`;
}
