// 가족 카드방 서비스워커 — 오프라인에서도 한 기기 모드가 돌아가도록 앱 셸을 캐시합니다.
// 네트워크 우선(최신 코드 유지) → 실패 시 캐시 사용.
const VERSION = 'fcr-v1';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './src/core.js', './src/ui.js', './src/hwatu.js', './src/cards.js', './src/qr.js', './src/wallet.js',
  './src/betting.js', './src/net.js', './src/app.js',
  './src/games/index.js', './src/games/gostop.js', './src/games/seotda.js', './src/games/onecard.js',
  './src/games/oldmaid.js', './src/games/blackjack.js', './src/games/highlow.js', './src/games/holdem.js',
  './src/games/indianpoker.js', './src/games/memory.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 외부 CDN(PeerJS 등)은 그대로 통과
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') return caches.match('./index.html');
          return undefined;
        })
      )
  );
});
