// Minimal Service Worker (tanpa fetch passthrough listener agar 0 overhead navigasi,
// sambil menjaga kompatibilitas PWA installability untuk PwaInstallBanner).
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
