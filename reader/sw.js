// 改版本时只需同步 reader/index.html 里的 8 处 ?v= 和下面的 READER_VERSION。
// CACHE_NAME 和预缓存 URL 都由 READER_VERSION 推出，不要再单独改。
const READER_VERSION = "100";
const CACHE_NAME = `cizhe-reader-v${READER_VERSION}`;
const APP_SHELL = [
  "./",
  "./index.html",
  `./styles.css?v=${READER_VERSION}`,
  `./app.js?v=${READER_VERSION}`,
  `./sync.js?v=${READER_VERSION}`,
  `./onboard-steps.js?v=${READER_VERSION}`,
  `../vendor/onboard.js?v=${READER_VERSION}`,
  `../vendor/supabase.js?v=${READER_VERSION}`,
  `../vendor/cloud-adapter.js?v=${READER_VERSION}`,
  `../cloud.config.js?v=${READER_VERSION}`,
  "./manifest.webmanifest",
  "../icon.svg",
  "../icon-180.png",
  "../icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME && key.startsWith("cizhe-reader-"))
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航走网络优先：发布新版本后刷新一次即可生效。
  // 之前这里是缓存优先，./ 一旦入缓存就会一直把旧 HTML 喂给用户。
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request)
          .then((cached) => cached || caches.match("./index.html")))
    );
    return;
  }

  // 带 ?v= 的静态资源内容由版本号保证唯一，缓存优先是安全的
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // 只缓存成功响应，避免把 403/404 写进缓存后一直发给用户
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      });
    })
  );
});
