// Offline support: keep the game files cached; online rooms always go to the network.
const CACHE = "mishak-hamilim-v2";
const FILES = ["./", "index.html", "dict.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-180.png", "fonts/fonts.css", "fonts/rubik-hebrew.woff2", "fonts/rubik-latin.woff2", "fonts/secularone-hebrew.woff2", "fonts/secularone-latin.woff2"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.includes("/api/")) return;
  // network first, so updates arrive; fall back to the cache when offline
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok && url.origin === location.origin) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match("index.html")))
  );
});
