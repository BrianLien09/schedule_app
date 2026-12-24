// 舊站已搬家，這支只負責讓裝過舊版的裝置退場：清快取、解除註冊、轉到新站
const NEW_ORIGIN = 'https://schedule-app.brianlien09.workers.dev';
const CACHE_PREFIX = 'daymate-cache-';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // 同網域還有其他 GitHub Pages 專案，只清 DayMate 自己的快取
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(CACHE_PREFIX))
        .map((name) => caches.delete(name))
    );

    // 先接手再轉址，還停在舊快取畫面的分頁才導得動
    await self.clients.claim();
    const basePath = new URL(self.registration.scope).pathname;
    const windows = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();

    await Promise.all(windows.map((client) => {
      const url = new URL(client.url);
      const path = '/' + url.pathname.slice(basePath.length);
      return client.navigate(NEW_ORIGIN + path + url.search + url.hash)
        .catch((error) => console.warn('轉到新站失敗，下次開啟會再轉:', error));
    }));
  })());
});
