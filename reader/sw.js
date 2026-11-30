// 改版本时只需同步 reader/index.html 里的三处 ?v=（styles / app / sync）和下面的 READER_VERSION。
// CACHE_NAME 和预缓存 URL 都由 READER_VERSION 推出，不要再单独改。
const READER_VERSION = "62";
const CACHE_NAME = `cizhe-reader-v${READER_VERSION}`;
const APP_SHELL = [
  "./",
  "./index.html",
  `./styles.css?v=${READER_VERSION}`,
  `./app.js?v=${READER_VERSION}`,
  `./sync.js?v=${READER_VERSION}`,
  "../vendor/supabase.js?v=62",
  "../vendor/cloud-adapter.js?v=62",
  "../cloud.config.js?v=62",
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
