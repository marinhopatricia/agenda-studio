const CACHE_NAME = "agenda-studio-v1";
const ASSETS = [
  "/",
  "/static/styles.css",
  "/static/app.js",
  "/static/admin.js",
  "/admin",
  "/static/manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // network-first para API; cache-first para estáticos
  if (req.url.includes("/api/")) return;

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});
