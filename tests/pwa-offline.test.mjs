import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')
const version = 'test-build'
const cacheName = 'chalkpost-public-shell-' + version
const urls = ['/index.html', '/offline.html', '/assets/app-a.js', '/assets/app-a.css', '/assets/inter-a.woff2', '/dot/icon-192.png', '/class-emblems/oak.svg']
const mime = path => path.endsWith('.html') ? 'text/html' : path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.png') ? 'image/png' : path.endsWith('.svg') ? 'image/svg+xml' : 'font/woff2'

function worker({ offline = false, cacheUnavailable = false, failPath, badType, badStatus, failWrite, manifest = { version, urls }, stores = new Map() } = {}) {
  const handlers = new Map()
  const writes = []
  const deleted = []
  const fetched = []
  let claimed = false
  let skipped = false
  vm.runInNewContext(source.replace('const PRECACHE_MANIFEST = null', 'const PRECACHE_MANIFEST = ' + JSON.stringify(manifest)), {
    URL, Response, Set,
    self: {
      location: { origin: 'https://chalkpost.example' },
      clients: { claim: async () => { claimed = true } },
      skipWaiting: async () => { skipped = true },
      addEventListener: (name, handler) => handlers.set(name, handler),
    },
    fetch: async (request, options) => {
      const path = typeof request === 'string' ? request : new URL(request.url).pathname
      fetched.push({ path, options })
      if (offline || path === failPath) throw new Error('Network unavailable')
      return new Response('network:' + path, { status: path === badStatus ? 503 : 200, headers: { 'Content-Type': path === badType ? 'text/html' : mime(path) } })
    },
    caches: {
      open: async name => {
        if (cacheUnavailable) throw new Error('Storage unavailable')
        if (!stores.has(name)) stores.set(name, new Map())
        const values = stores.get(name)
        return {
          put: async (path, response) => {
            if (path === failWrite) throw new Error('Storage quota exceeded')
            values.set(path, response.clone())
            writes.push(path)
          },
          keys: async () => [...values.keys()].map(path => new Request('https://chalkpost.example' + path)),
          match: async path => values.get(path)?.clone(),
        }
      },
      keys: async () => [...stores.keys()],
      delete: async name => { deleted.push(name); return stores.delete(name) },
    },
  })
  return {
    writes, deleted, fetched, stores, claimed: () => claimed, skipped: () => skipped,
    readiness: async () => {
      let result, reply
      handlers.get('message')({ data: { type: 'CHECK_OFFLINE_SHELL' }, ports: [{ postMessage: value => { reply = value } }],
        waitUntil: promise => { result = promise } })
      await result
      return reply
    },
    lifecycle: name => {
      let result
      handlers.get(name)({ waitUntil: promise => { result = promise } })
      return result
    },
    request: (overrides = {}) => {
      let result
      handlers.get('fetch')({ request: { url: 'https://chalkpost.example/', headers: new Headers(), mode: 'navigate', method: 'GET', ...overrides }, respondWith: promise => { result = promise } })
      return result
    },
  }
}

function cached(entries = urls) {
  return new Map([[cacheName, new Map(entries.map(path => [path, new Response('cached:' + path)]))]])
}

test('manifest declares standalone installation and real 192/512 icons', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/site.webmanifest', import.meta.url), 'utf8'))
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.id, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.prefer_related_applications ?? false, false)
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(item => item.sizes === `${size}x${size}`)
    assert.ok(icon)
    const png = await readFile(new URL('../public/' + icon.src, import.meta.url))
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
})

test('install precaches only manifest public resources without credentials or redirects', async () => {
  const sw = worker()
  await sw.lifecycle('install')
  assert.deepEqual(sw.writes, urls)
  assert.ok(sw.fetched.every(item => item.options.credentials === 'omit' && item.options.redirect === 'error'))
  for (const { path, options } of sw.fetched) {
    assert.equal(options.cache, path.startsWith('/assets/') ? 'default' : 'reload')
  }
  assert.equal(sw.skipped(), false)
  assert.equal(sw.claimed(), false)
})

test('unbuilt or unsafe manifest never installs', async () => {
  for (const manifest of [null, { version, urls: [...urls, '/rest/v1/tests'] }, { version, urls: [...urls, 'https://other.example/assets/app.js'] }, { version, urls: [...urls, '/assets/../auth.js'] }]) {
    const sw = worker({ manifest })
    await assert.rejects(sw.lifecycle('install'), /manifest/)
    assert.deepEqual(sw.writes, [])
  }
})

test('partial downloads, invalid MIME, HTTP failures and quota failures discard only the pending cache', async () => {
  for (const failure of [{ failPath: urls[2] }, { badType: urls[2] }, { badStatus: urls[2] }, { failWrite: urls[2] }]) {
    const stores = new Map([['chalkpost-public-shell-previous', new Map([['/index.html', new Response('previous app')]])]])
    const sw = worker({ ...failure, stores })
    await assert.rejects(sw.lifecycle('install'))
    assert.deepEqual(sw.deleted, [cacheName])
    assert.equal(stores.has(cacheName), false)
    assert.equal(await stores.get('chalkpost-public-shell-previous').get('/index.html').text(), 'previous app')
  }
})

test('offline navigation opens the app shell and all allowlisted public assets', async () => {
  const sw = worker({ offline: true, stores: cached() })
  assert.equal(await (await sw.request()).text(), 'cached:/index.html')
  for (const path of urls.slice(2)) {
    const response = await sw.request({ url: 'https://chalkpost.example' + path, mode: 'cors' })
    assert.equal(await response.text(), 'cached:' + path)
  }
  assert.deepEqual(sw.fetched, [])
  assert.deepEqual(sw.writes, [])
})

test('an active version serves a consistent shell even when a deployment is online', async () => {
  const sw = worker({ stores: cached() })
  assert.equal(await (await sw.request()).text(), 'cached:/index.html')
  assert.deepEqual(sw.fetched, [])
  assert.equal(sw.skipped(), false)
})

test('evicted shell falls back to offline document and then a recoverable 503', async () => {
  const fallback = worker({ offline: true, stores: cached(['/offline.html']) })
  assert.equal(await (await fallback.request()).text(), 'cached:/offline.html')
  const evicted = worker({ offline: true })
  assert.equal((await evicted.request()).status, 503)
})

test('cache read failures still allow online app navigation', async () => {
  const online = worker({ cacheUnavailable: true })
  assert.equal(await (await online.request()).text(), 'network:/')
  const offline = worker({ cacheUnavailable: true, offline: true })
  assert.equal((await offline.request()).status, 503)
})

test('worker leaves API/auth/student materials, mutations, unknown assets, query URLs and cross-origin traffic untouched', () => {
  const sw = worker({ stores: cached() })
  for (const overrides of [
    { mode: 'cors', url: 'https://chalkpost.example/rest/v1/tests' },
    { url: 'https://chalkpost.example/auth/v1/callback' },
    { url: 'https://chalkpost.example/materials/notes.pdf' },
    { url: 'https://chalkpost.example/storage/v1/object/private/student.pdf' },
    { method: 'POST' },
    { url: 'https://chalkpost.example/assets/unknown.js', mode: 'cors' },
    { url: 'https://chalkpost.example/assets/app-a.js?token=private', mode: 'cors' },
    { url: 'https://chalkpost.example/?code=private' },
    { url: 'https://other.example/assets/app-a.js', mode: 'cors' },
    { headers: new Headers({ Authorization: 'Bearer private' }) },
  ]) assert.equal(sw.request(overrides), undefined)
  assert.deepEqual(sw.fetched, [])
  assert.deepEqual(sw.writes, [])
})

test('network fallback never writes responses into public caches', async () => {
  const sw = worker()
  assert.equal(await (await sw.request()).text(), 'network:/')
  assert.equal(await (await sw.request({ url: 'https://chalkpost.example/assets/app-a.js', mode: 'cors' })).text(), 'network:/assets/app-a.js')
  assert.deepEqual(sw.writes, [])
})

test('activation claims the first open page after the shell is cached and removes old owned caches', async () => {
  const stores = cached()
  stores.set('chalkpost-public-shell-previous', new Map())
  stores.set('chalkpost-public-offline-v2', new Map())
  stores.set('another-app', new Map())
  const sw = worker({ stores })
  await sw.lifecycle('activate')
  assert.deepEqual(sw.deleted, ['chalkpost-public-shell-previous', 'chalkpost-public-offline-v2'])
  assert.ok(stores.has(cacheName))
  assert.ok(stores.has('another-app'))
  assert.equal(sw.claimed(), true)
  assert.equal(sw.skipped(), false)
})

test('ready requires every public asset in the active cache', async () => {
  assert.equal(await worker({ stores: cached() }).readiness(), true)
  assert.equal(await worker({ stores: cached(urls.slice(0, -1)) }).readiness(), false)
  assert.equal(await worker({ cacheUnavailable: true }).readiness(), false)
})
