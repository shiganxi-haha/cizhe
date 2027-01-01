// 遮词 · reader · 离线文件列表
const APP = "reader";
const VERSION = "102";
const SHELL = [
  "./index.html",
  "./manifest.webmanifest",
  "../icon.svg",
  "../icon-180.png",
  "./styles.css?v=102",
  "./reading.css?v=102",
  "../vendor/recall.css?v=63",
  "../vendor/selection-translate.css?v=64",
  "../vendor/supabase.js?v=102",
  "../cloud.config.js?v=102",
  "../vendor/cloud-adapter.js?v=102",
  "../vendor/learning.js?v=63",
  "../vendor/library.js?v=63",
  "../vendor/recall.js?v=63",
  "../vendor/selection-translate.js?v=64",
  "./app.js?v=102",
  "./sync.js?v=102",
  "./onboard-steps.js?v=102",
  "../vendor/onboard.js?v=102",
  "../icon-512.png"
];
// 只操作当前目录、当前应用自己的缓存。资源变更时同步更新 HTML 与版本号。
const SCOPE = new URL(self.registration.scope);
const PREFIX = "cizhe:" + APP + ":" + encodeURIComponent(SCOPE.pathname) + ":v";
const NAME = PREFIX + VERSION;
const site = new URL(APP === "reader" ? "../" : "./", SCOPE);
const absolute = relative => new URL(relative, SCOPE).href;
const page = absolute("./index.html");
const pages = new Map([[SCOPE.pathname, page], [new URL(page).pathname, page]]);
if (APP === "home") pages.set(new URL("guide.html", SCOPE).pathname, absolute("guide.html"));
const books = ["gaokao", "cet4", "cet6", "kaoyan", "medical", "exam-frequency"]
  .map(name => new URL("data/wordbooks/" + name + ".txt", site).href);
const assets = new Set([...SHELL.map(absolute), ...books]);
const allowedPaths = new Set([...assets].map(url => new URL(url).pathname));
allowedPaths.add(SCOPE.pathname);

async function removeOlder(name) {
  // 新旧标签同时安装时，不碰较新的版本。
  if (name.startsWith(PREFIX)) {
    const version = name.slice(PREFIX.length);
    if (/^\d+$/.test(version) && Number(version) < Number(VERSION)) await caches.delete(name);
    return;
  }
  // 旧版缓存名未按路径隔离。仅在确实含当前首页、所有请求归属可确认时清理。
  const legacy = APP === "home" ? /^cizhe-shell-v(\d+)$/ : /^cizhe-reader-v(\d+)$/;
  const match = name.match(legacy);
  if (!match || Number(match[1]) > (APP === "home" ? 64 : 100)) return;
  const old = await caches.open(name);
  if (!await old.match(page)) return;
  const entries = await old.keys();
  if (entries.every(req => {
    const url = new URL(req.url);
    return url.origin === SCOPE.origin && allowedPaths.has(url.pathname);
  })) await caches.delete(name);
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(NAME);
    await cache.addAll(SHELL.map(path => new Request(absolute(path), {cache:"reload"})));
    // 词表偶尔不可用时仍可安装，联网查词时会单独补齐。
    await Promise.allSettled(books.map(url => cache.add(new Request(url, {cache:"reload"}))));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).map(removeOlder));
    await self.clients.claim();
  })());
});

async function localAsset(request) {
  const cache = await caches.open(NAME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && !response.redirected) await cache.put(request, response.clone()).catch(()=>{});
  return response;
}
async function navigation(request, key) {
  // 仅将安装时的一整套静态文件用于离线恢复。带有文档参数或登录回调的地址不写缓存。
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
    return await (await caches.open(NAME)).match(key) || response;
  } catch (error) {
    const cached = await (await caches.open(NAME)).match(key);
    if (cached) return cached;
    throw error;
  }
}
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin) return;
  if (req.mode === "navigate") {
    if (pages.has(url.pathname)) event.respondWith(navigation(req, pages.get(url.pathname)));
    return;
  }
  if (assets.has(url.href)) event.respondWith(localAsset(req));
});
