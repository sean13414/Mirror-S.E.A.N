/* Offline-asset Service Worker for Standalone iPad / Cloudflare MIRROR PWA.
 * Caches heavy static assets (Three.js + 4.5MB sean.glb) so subsequent Home Screen launches open instantly.
 */
const CACHE_NAME = "sean-mirror-pwa-v24";
const PRECACHE_URLS = [
  "./",
  "./static/style.css?v=21",
  "./static/standalone_api.js?v=10",
  "./static/avatar.js?v=23",
  "./static/models/bedroom.glb",
  "./static/assets/bedroom_cycles_env.png",
  "./static/music_diagrams.js?v=5",
  "./static/music_audio.js?v=4",
  "./static/music_vision.js?v=1",
  "./static/music_helper.js?v=7",
  "./static/app.js?v=20",
  "./static/assets/studio_room_bg.jpg",
  "./static/vendor/three.min.js",
  "./static/vendor/GLTFLoader.js",
  "./static/models/sean.glb",
  "./static/icons/mirror_web.png",
  "./manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML navigation so updates roll out cleanly; cache fallback if offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put("./", copy));
          return res;
        })
        .catch(() => caches.match("./"))
    );
    return;
  }

  // Cache-first for static assets (Three.js, sean.glb, CSS, icons)
  event.respondWith(
    caches.match(req, { ignoreSearch: false }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
