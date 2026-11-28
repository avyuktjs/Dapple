/* Self-destructing service worker: clears old Dapple/Sonora caches and unregisters. */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch {}
      try {
        await self.registration.unregister();
      } catch {}
      try {
        const clients = await self.clients.matchAll({ type: "window" });
        for (const client of clients) {
          try { await client.navigate(client.url); } catch {}
        }
      } catch {}
    })()
  );
});
