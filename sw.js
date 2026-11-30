// 改动 index.html 的 ?v= 时，同步修改下面的 V 和 CACHE_NAME。
// guide.html 没有 ?v=，改教程内容时必须递增 CACHE_NAME，否则老用户看到的是旧教程。
const V = "22";
const CACHE_NAME = "cizhe-shell-v24";
const APP_SHELL = [
  "./",
  "./index.html",
  `./styles.css?v=${V}`,
  `./app.js?v=${V}`,
  `./vendor/supabase.js?v=${V}`,
  `./vendor/cloud-adapter.js?v=${V}`,
  `./cloud.config.js?v=${V}`,
  "./guide.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-180.png",
  "./icon-512.png"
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
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // 只缓存成功响应，避免把 404 或临时故障写进缓存
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      });
    })
  );
});
