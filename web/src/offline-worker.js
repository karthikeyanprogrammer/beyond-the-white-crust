const cachePrefix = 'beyond-white-crust-'
const cacheName = cachePrefix + __APP_VERSION__
const localFiles = new Set(__APP_FILES__.map((path) => new URL(path, self.registration.scope).href))
const indexPage = new URL('index.html', self.registration.scope).href

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([...localFiles])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName)
      return await cache.match(indexPage) ?? Response.error()
    }))
    return
  }
  if (localFiles.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      return await cache.match(request.url) ?? fetch(request)
    })())
  }
})
