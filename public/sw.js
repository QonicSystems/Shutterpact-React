/* global self, caches, fetch, URL */
const version = 'sp-public-v3'
const offline = '/offline'
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      const response = await fetch('/')
      if (!response.ok) throw Error('Offline shell unavailable')
      const html = await response.clone().text()
      const assets = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      await cache.addAll([
        ...assets,
        '/favicon.svg',
        '/icon-192.png',
        '/icon-512.png',
        '/images/brand.svg',
        '/images/brand-stacked.svg',
        '/images/service-wedding.jpg',
        '/images/service-drone.jpg',
        '/images/service-portrait.jpg',
        '/images/hero_wedding.png',
        '/images/cinema_rig.png',
      ])
      await cache.put(offline, response)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('sp-public-') && key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search) return
  if (event.request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(event.request).catch(() => caches.match(offline)))
    return
  }
  if (!/^\/(assets|images|favicon\.svg$|icon-\d+\.png$)(?:\/|$)/.test(url.pathname)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      const saved = await cache.match(event.request)
      if (saved && url.pathname.startsWith('/assets/')) return saved
      try {
        const r = await fetch(event.request)
        if (r.ok) await cache.put(event.request, r.clone())
        return r
      } catch (e) {
        if (saved) return saved
        throw e
      }
    })(),
  )
})
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data.json()
  } catch {
    data.body = event.data?.text()
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'ShutterPact', {
      body: data.body,
      icon: '/icon-192.png',
      data: { url: data.url },
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/dashboard', self.location.origin)
  event.waitUntil(self.clients.openWindow(url.origin === self.location.origin ? url.href : '/dashboard'))
})
