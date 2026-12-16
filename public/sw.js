// Service worker for the FoodTracker PWA build: offline support via runtime caching.
// Navigations are network-first (so new deploys are picked up), cached assets are cache-first.

// The build hash is injected by vite.config.js at build time; every deploy
// with changed assets gets a new cache name, and activate below deletes all
// caches with a different name.
const CACHE_NAME = "foodtracker-__BUILD_HASH__";
const INDEX_URL = new URL("index.html", self.location.href);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll([INDEX_URL]))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    // Fresh HTML from the network when online, cached copy as offline fallback.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(INDEX_URL)))
    );
  } else {
    // Static assets: serve from cache when present, fill the cache on miss.
    event.respondWith(
      caches.match(req).then((hit) =>
        hit ||
        fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
      )
    );
  }
});
