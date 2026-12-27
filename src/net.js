// net.js — PeerJS(WebRTC P2P) 로 가족 폰끼리 실시간 연결. 서버 비용 0원, API 키 없음.
// 방 코드(6자) → PeerJS ID 'fcr1-<CODE>' 로 1:1 매핑. 방장 기기가 서버 역할(권위 상태 보관).
const PEER_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const PEER_PREFIX = 'fcr1-';

export const peerIdForRoom = (code) => PEER_PREFIX + String(code || '').toUpperCase().trim();

let loadPromise = null;
export function ensurePeer() {
  if (typeof window !== 'undefined' && window.Peer) return Promise.resolve(window.Peer);
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PEER_CDN;
    s.async = true;
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(Object.assign(new Error('연결 도구를 불러오는 데 시간이 오래 걸려요.'), { code: 'cdn-timeout' }));
    }, 15000);
    s.onload = () => {
      if (done) return;
      done = true; clearTimeout(timer);
      if (window.Peer) resolve(window.Peer);
      else reject(Object.assign(new Error('연결 도구를 사용할 수 없어요.'), { code: 'cdn-failed' }));
    };
    s.onerror = () => {
      if (done) return;
      done = true; clearTimeout(timer);
      reject(Object.assign(new Error('인터넷에서 연결 도구를 불러오지 못했어요.'), { code: 'cdn-failed' }));
    };
    document.head.appendChild(s);
  }).catch((err) => { loadPromise = null; throw err; });
  return loadPromise;
}

export async function startHost(code, handlers = {}) {
  const Peer = await ensurePeer();
  return new Promise((resolve, reject) => {
    let settled = false;
    let peer;
    try { peer = new Peer(peerIdForRoom(code), { debug: 0 }); }
    catch (err) { reject(err); return; }
    const conns = new Map();
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { peer.destroy(); } catch (e) { /* ignore */ }
      reject(Object.assign(new Error('방 개설 시간이 초과됐어요.'), { code: 'timeout' }));
    }, 15000);

    const api = {
      code,
      isHost: true,
      peer,
      send(peerId, msg) { const c = conns.get(peerId); if (c && c.open) { try { c.send(msg); } catch (e) { /* ignore */ } } },
      broadcast(msg) { for (const [, c] of conns) { if (c && c.open) { try { c.send(msg); } catch (e) { /* ignore */ } } } },
      count() { return conns.size; },
      destroy() { try { peer.destroy(); } catch (e) { /* ignore */ } conns.clear(); },
    };

    peer.on('open', () => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      resolve(api);
    });
    peer.on('connection', (conn) => {
      conn.on('open', () => { conns.set(conn.peer, conn); });
      conn.on('data', (data) => { if (handlers.onData) handlers.onData(conn.peer, data); });
      const drop = () => {
        if (!conns.has(conn.peer)) return;
        conns.delete(conn.peer);
        if (handlers.onLeave) handlers.onLeave(conn.peer);
      };
      conn.on('close', drop);
      conn.on('error', drop);
    });
    peer.on('disconnected', () => {
      if (handlers.onStatus) handlers.onStatus('reconnecting');
      try { peer.reconnect(); } catch (e) { /* ignore */ }
    });
    peer.on('error', (err) => {
      if (!settled) {
        settled = true; clearTimeout(timer);
        try { peer.destroy(); } catch (e) { /* ignore */ }
        reject(err);
        return;
      }
      if (handlers.onError) handlers.onError(err);
    });
  });
}

export async function joinRoom(code, handlers = {}, opts = {}) {
  const Peer = await ensurePeer();
  return new Promise((resolve, reject) => {
    let settled = false;
    let peer;
    try { peer = opts && opts.peerId ? new Peer(opts.peerId, { debug: 0 }) : new Peer({ debug: 0 }); }
    catch (err) { reject(err); return; }
    let conn = null;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { peer.destroy(); } catch (e) { /* ignore */ }
      reject(Object.assign(new Error('방을 찾는 시간이 초과됐어요.'), { code: 'timeout' }));
    }, 15000);
    const fail = (err) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      try { peer.destroy(); } catch (e) { /* ignore */ }
      reject(err);
    };
    const api = {
      code,
      isHost: false,
      peer,
      get myPeerId() { return peer.id; },
      isAlive() { try { return !!(conn && conn.open && peer && !peer.destroyed); } catch (e) { return false; } },
      send(msg) { if (conn && conn.open) { try { conn.send(msg); } catch (e) { /* ignore */ } } },
      destroy() { try { peer.destroy(); } catch (e) { /* ignore */ } },
    };
    peer.on('open', () => {
      conn = peer.connect(peerIdForRoom(code), { reliable: true, metadata: { v: 1 } });
      conn.on('open', () => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        resolve(api);
      });
      conn.on('data', (data) => { if (handlers.onData) handlers.onData(data); });
      conn.on('close', () => { if (settled) { if (handlers.onClose) handlers.onClose(); } else fail(Object.assign(new Error('방장과 연결이 끊겼어요.'), { code: 'closed' })); });
      conn.on('error', (err) => { if (!settled) fail(err); else if (handlers.onError) handlers.onError(err); });
    });
    peer.on('error', (err) => {
      if (!settled) fail(err);
      else if (handlers.onError) handlers.onError(err);
    });
  });
}

export function describeNetError(err) {
  const code = err && (err.code || err.type || err.message) || 'unknown';
  const c = String(code);
  if (c === 'unavailable-id' || c === 'unavailable-id-error') return '이미 쓰이고 있는 방 코드예요. 다시 한 번 만들어 주세요.';
  if (c === 'peer-unavailable') return '방을 찾을 수 없어요. 방 코드 6자리를 확인해 주세요.';
  if (c === 'cdn-failed' || c === 'cdn-timeout') return '인터넷에서 연결 도구를 불러오지 못했어요. 인터넷 연결을 확인하거나, 한 기기에서 돌려가며 하기로 즐겨 주세요.';
  if (c === 'timeout') return '연결 시간이 초과됐어요. 같은 Wi-Fi에 연결해 다시 시도해 보시고, 그래도 안 되면 한 기기 모드로 즐겨 주세요.';
  if (c === 'browser-incompatible') return '이 브라우저는 실시간 연결을 지원하지 않아요. 크롬·사파리 최신 버전을 써 보세요.';
  if (c === 'webrtc' || c === 'negotiation-failed' || c === 'ice-connection-failed') return '두 폰 사이의 직접 연결이 어려워요(이동통신 NAT 등). 같은 Wi-Fi에서 다시 시도하거나 한 기기 모드로 즐겨 주세요.';
  if (c === 'network' || c === 'server-error' || c === 'socket-error' || c === 'socket-closed' || c === 'lost') return '인터넷 연결이 불안정해요. 잠시 후 다시 시도해 주세요.';
  return `연결에 문제가 생겼어요 (${c}). 같은 Wi-Fi에서 다시 시도하거나 한 기기 모드로 즐겨 주세요.`;
}
