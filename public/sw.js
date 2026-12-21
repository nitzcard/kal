// Offline support: keeps the app shell so Kal opens without a connection. Never touches /api or other origins.
const CACHE = 'kal-shell-v3'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add('/')))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  // Pages: network first so a deploy shows up at once; the cached shell only when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Only the app's own page: not an error page, a file opened by its address, or a study's page (its own title).
          const isApp = res.ok && (res.headers.get('content-type') || '').includes('text/html')
          if (isApp && !/^\/research\/\d/.test(url.pathname)) {
            const copy = res.clone()
            void caches.open(CACHE).then((c) => c.put('/', copy))
          }
          return res
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  // Built files and icons: cache first, filled on first use (hashed names never change).
  // A deleted file comes back as the SPA's index.html (200, text/html): never cache that as a script or style.
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) {
            const copy = res.clone()
            void caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
