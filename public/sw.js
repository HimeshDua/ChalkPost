const OFFLINE_CACHE = 'chalkpost-public-offline-v1'
const OFFLINE_PAGE = '/offline.html'

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(OFFLINE_PAGE, { cache: 'reload', credentials: 'omit', redirect: 'error' })
    if (response.status !== 200 || response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'text/html') throw new Error('Offline page unavailable')
    const cache = await caches.open(OFFLINE_CACHE)
    await cache.put(OFFLINE_PAGE, response)
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith('chalkpost-public-offline-') && name !== OFFLINE_CACHE)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  // Never cache authenticated pages, API responses, files, assets or mutations.
  const url = new URL(request.url)
  if (url.pathname !== '/' && url.pathname !== '/index.html') return
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin) return
  event.respondWith((async () => {
    try {
      return await fetch(request)
    } catch {
      const cache = await caches.open(OFFLINE_CACHE)
      return await cache.match(OFFLINE_PAGE) ?? new Response('You are offline. Reconnect and try again.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }
  })())
})
