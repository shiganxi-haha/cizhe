// 改动 index.html 的 ?v= 时，同步修改下面的 V 和 CACHE_NAME。
// guide.html 没有 ?v=，靠导航时的网络优先策略拿新版，不必再递增 CACHE_NAME。
const V = "33";
const CACHE_NAME = "cizhe-shell-v35";
const APP_SHELL = [
  "./",
  "./index.html",
  `./styles.css?v=${V}`,
  `./app.js?v=${V}`,
  `./vendor/onboard.js?v=${V}`,
  `./vendor/supabase.js?v=${V}`,
  `./vendor/cloud-adapter.js?v=${V}`,
  `./cloud.config.js?v=${V}`,
  "./data/wordbooks/exam-frequency.txt",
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

  // 页面导航走网络优先：发布新版本后刷新一次即可生效。
  // 之前这里是缓存优先，./ 一旦入缓存就会一直把旧 HTML 喂给用户，新版本永远上不来。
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
