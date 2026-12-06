const PRECACHE_MANIFEST = null
const CACHE_PREFIX = 'chalkpost-public-shell-'
const OFFLINE_CACHE = CACHE_PREFIX + (PRECACHE_MANIFEST?.version ?? 'unbuilt')
const OFFLINE_PAGE = '/offline.html'
const SHELL_PAGE = '/index.html'
const publicAsset = /^\/(?:assets\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:js|mjs|css|woff2?|ttf|otf)|dot\/[a-zA-Z0-9_-]+\.png|(?:class-emblems|avatars)\/[a-zA-Z0-9_-]+\.svg|chalk\.svg)$/
const precacheUrls = PRECACHE_MANIFEST?.urls ?? []
const allowedAssets = new Set(precacheUrls.filter(path => publicAsset.test(path)))

async function readCached(path) {
  try {
    const cache = await caches.open(OFFLINE_CACHE)
    return await cache.match(path)
  } catch {
    return undefined
  }
}

function validResponse(response, path) {
  if (response.status !== 200 || response.redirected || response.type === 'opaque') return false
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (path === SHELL_PAGE || path === OFFLINE_PAGE) return type === 'text/html'
  if (/\.m?js$/.test(path)) return type === 'application/javascript' || type === 'text/javascript'
  if (path.endsWith('.css')) return type === 'text/css'
  if (path.endsWith('.png')) return type === 'image/png'
  if (path.endsWith('.svg')) return type === 'image/svg+xml'
  return /^(?:font\/|application\/(?:font|x-font)|application\/octet-stream)/.test(type ?? '')
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (!PRECACHE_MANIFEST || !precacheUrls.includes(SHELL_PAGE) || !precacheUrls.includes(OFFLINE_PAGE) ||
      precacheUrls.some(path => path !== SHELL_PAGE && path !== OFFLINE_PAGE && !publicAsset.test(path))) {
      throw new Error('Public app shell manifest is unavailable or invalid.')
    }
    try {
      const cache = await caches.open(OFFLINE_CACHE)
      for (const path of precacheUrls) {
        // Vite fingerprints bundled files. Reuse fresh downloads across page load and install.
        const mode = path.startsWith('/assets/') ? 'default' : 'reload'
        const response = await fetch(path, { cache: mode, credentials: 'omit', redirect: 'error' })
        if (!validResponse(response, path)) throw new Error('Public app shell asset unavailable: ' + path)
        await cache.put(path, response)
      }
    } catch (error) {
      await caches.delete(OFFLINE_CACHE)
      throw error
    }
    // Let this version wait until all pages using the previous worker have closed.
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name =>
      (name.startsWith(CACHE_PREFIX) || name.startsWith('chalkpost-public-offline-')) && name !== OFFLINE_CACHE)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', event => {
  if (event.data?.type !== 'CHECK_OFFLINE_SHELL' || !event.ports[0]) return
  event.waitUntil((async () => {
    let ready = false
    try {
      const cache = await caches.open(OFFLINE_CACHE)
      const urls = new Set((await cache.keys()).map(request => request.url))
      ready = precacheUrls.length > 0 && precacheUrls.every(path => urls.has(new URL(path, self.location.origin).href))
    } catch { /* Cache Storage may be unavailable. */ }
    event.ports[0].postMessage(ready)
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search || request.headers.has('authorization')) return
  const navigation = request.mode === 'navigate' && (url.pathname === '/' || url.pathname === SHELL_PAGE)
  const asset = allowedAssets.has(url.pathname)
  if (!navigation && !asset) return
  event.respondWith((async () => {
    const cached = await readCached(navigation ? SHELL_PAGE : url.pathname)
    if (cached) return cached
    try {
      return await fetch(request)
    } catch {
      return (navigation && await readCached(OFFLINE_PAGE)) || new Response('You are offline. Reconnect and try again.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }
  })())
})
