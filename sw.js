// 가족 카드방 서비스워커 — 오프라인에서도 한 기기 모드가 돌아가도록 앱 셸을 캐시합니다.
// 네트워크 우선(최신 코드 유지) → 실패 시 캐시 사용.
const VERSION = 'fcr-v11';
const ASSETS = [
  './src/games/race.js',
  './src/games/travel.js',
  './src/games/flick.js',
  './src/games/yacht.js',
  './src/games/croc.js',
  './src/games/pool.js',
  './src/games/family.js',
  './src/games/table.js',

  './', './index.html', './styles.css', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './src/core.js', './src/ui.js', './src/audio.js', './src/hwatu.js', './src/cards.js', './src/cardsort.js', './src/gamemanage.js', './src/qr.js', './src/wallet.js', './src/api.js', './src/server.js',
  './src/betting.js', './src/net.js', './src/app.js',
  './src/games/index.js', './src/games/gostop.js', './src/games/seotda.js', './src/games/onecard.js',
  './src/games/oldmaid.js', './src/games/blackjack.js', './src/games/highlow.js', './src/games/holdem.js',
  './src/games/indianpoker.js', './src/games/memory.js',
  './src/games/hula.js', './src/games/sevenpoker.js', './src/games/omok.js', './src/games/ataxx.js',
  // fcr-v9 신규 5종 — 지뢰찾기 배틀 · 사목 · 라이어 게임 · 초성 퀴즈 · 그림 퀴즈
  './src/games/minesweeper.js', './src/games/connect4.js', './src/games/liar.js', './src/games/chosung.js', './src/games/drawquiz.js',
  // fcr-v10 신규 — 전통 윷놀이(19번째 게임) · 은행장 게임 켜기/끄기(gamemanage.js)
  './src/games/yutnori.js',
  // 전통 화투패 48장 + 보너스 쌍피 3장 (assets/hwatu)
  './assets/hwatu/b-0.svg', './assets/hwatu/b-1.svg', './assets/hwatu/b-2.svg', './assets/hwatu/m01-gwang.svg', './assets/hwatu/m01-pi1.svg',
  './assets/hwatu/m01-pi2.svg', './assets/hwatu/m01-tti.svg', './assets/hwatu/m02-pi1.svg', './assets/hwatu/m02-pi2.svg', './assets/hwatu/m02-tti.svg',
  './assets/hwatu/m02-yeol.svg', './assets/hwatu/m03-gwang.svg', './assets/hwatu/m03-pi1.svg', './assets/hwatu/m03-pi2.svg', './assets/hwatu/m03-tti.svg',
  './assets/hwatu/m04-pi1.svg', './assets/hwatu/m04-pi2.svg', './assets/hwatu/m04-tti.svg', './assets/hwatu/m04-yeol.svg', './assets/hwatu/m05-pi1.svg',
  './assets/hwatu/m05-pi2.svg', './assets/hwatu/m05-tti.svg', './assets/hwatu/m05-yeol.svg', './assets/hwatu/m06-pi1.svg', './assets/hwatu/m06-pi2.svg',
  './assets/hwatu/m06-tti.svg', './assets/hwatu/m06-yeol.svg', './assets/hwatu/m07-pi1.svg', './assets/hwatu/m07-pi2.svg', './assets/hwatu/m07-tti.svg',
  './assets/hwatu/m07-yeol.svg', './assets/hwatu/m08-gwang.svg', './assets/hwatu/m08-pi1.svg', './assets/hwatu/m08-pi2.svg', './assets/hwatu/m08-yeol.svg',
  './assets/hwatu/m09-pi1.svg', './assets/hwatu/m09-pi2.svg', './assets/hwatu/m09-tti.svg', './assets/hwatu/m09-yeol.svg', './assets/hwatu/m10-pi1.svg',
  './assets/hwatu/m10-pi2.svg', './assets/hwatu/m10-tti.svg', './assets/hwatu/m10-yeol.svg', './assets/hwatu/m11-gwang.svg', './assets/hwatu/m11-pi1.svg',
  './assets/hwatu/m11-pi2.svg', './assets/hwatu/m11-ssang.svg', './assets/hwatu/m12-gwang.svg', './assets/hwatu/m12-ssang.svg', './assets/hwatu/m12-tti.svg',
  './assets/hwatu/m12-yeol.svg',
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
