// Service Worker for PWA offline support
const CACHE_PREFIX = 'daymate-cache-';
const CACHE_NAME = `${CACHE_PREFIX}v7`;

// Install event - 預先快取應用程式首頁，確保首次離線時仍有可載入的內容
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        const appShellUrl = new URL('./', self.registration.scope).toString();
        return cache.add(appShellUrl);
      })
      .catch((error) => {
        // 預快取失敗時仍允許 Service Worker 啟用，避免阻斷線上使用
        console.warn('Service Worker 預快取失敗:', error);
      })
      .then(() => self.skipWaiting())
  );
});

// Activate event - 清理舊版本快取
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          // GitHub Pages 的專案共用同一個網域，只清自己的，才不會刪到其他網站的離線快取
          if (cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

/**
 * 快取優先：只給 /_next/static/ 用。
 * 這些檔名帶有內容 hash，內容一改檔名就會變，直接拿快取不會看到舊版，開啟時也不用等網路。
 */
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.status === 200 && response.type === 'basic') {
    const copy = response.clone();
    caches.open(CACHE_NAME)
      .then((cache) => cache.put(request, copy))
      .catch((error) => console.warn('靜態檔寫入快取失敗:', error));
  }
  return response;
}

/** 換頁最多等網路多久；超過就先開上次的頁面，新版會在背景存好，下次開啟生效 */
const NAVIGATION_TIMEOUT_MS = 1200;

/** 快取優先、背景更新：給圖示與頭像用，不必每次開啟都等圖片 */
async function staleWhileRevalidate(event) {
  const cached = await caches.match(event.request);
  const update = fetchAndCache(event.request);
  if (!cached) return update;

  event.waitUntil(update.catch(() => { /* 離線時沿用快取就好 */ }));
  return cached;
}

async function fetchAndCache(request) {
  const response = await fetch(request);
  if (response.status === 200 && response.type === 'basic') {
    const copy = response.clone();
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, copy);
  }
  return response;
}

/** 開啟頁面：網路夠快就用最新版，太慢就先給快取，訊號差時才不會卡在白畫面 */
async function navigate(event) {
  const network = fetchAndCache(event.request);
  event.waitUntil(network.catch(() => { /* 離線時改用快取，下面會處理 */ }));

  const cached = await caches.match(event.request);
  if (cached) {
    const timeout = new Promise((resolve) => {
      setTimeout(() => resolve(cached), NAVIGATION_TIMEOUT_MS);
    });
    return Promise.race([network.catch(() => cached), timeout]);
  }

  return network.catch(async () => {
    const appShellUrl = new URL('./', self.registration.scope).toString();
    return (await caches.match(appShellUrl)) || Response.error();
  });
}

// Fetch event - 網路優先、快取備援 (Network First)
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // 僅處理同源 GET 請求，忽略 Firebase、Google Auth 及非 HTTP/HTTPS 請求
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

  if (url.pathname.includes('/_next/static/')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(navigate(event));
    return;
  }

  if (request.destination === 'image') {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }

  event.respondWith(
    fetchAndCache(request).catch(async () => (await caches.match(request)) || Response.error())
  );
});
