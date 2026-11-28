const CACHE_NAME = "cizhe-reader-v17";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./styles.css?v=2",
  "./styles.css?v=3",
  "./styles.css?v=4",
  "./styles.css?v=5",
  "./styles.css?v=6",
  "./styles.css?v=7",
  "./styles.css?v=8",
  "./styles.css?v=9",
  "./styles.css?v=11",
  "./styles.css?v=13",
  "./styles.css?v=14",
  "./styles.css?v=15",
  "./styles.css?v=16",
  "./styles.css?v=17",
  "./app.js",
  "./app.js?v=2",
  "./app.js?v=3",
  "./app.js?v=4",
  "./app.js?v=5",
  "./app.js?v=6",
  "./app.js?v=7",
  "./app.js?v=8",
  "./app.js?v=9",
  "./app.js?v=10",
  "./app.js?v=11",
  "./app.js?v=12",
  "./app.js?v=13",
  "./app.js?v=14",
  "./app.js?v=15",
  "./app.js?v=16",
  "./app.js?v=17",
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
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      });
    })
  );
});
