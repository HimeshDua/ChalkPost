import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')

function worker({ offline = false, offlinePage = true, installStatus = 200, contentType = "text/html" } = {}) {
  const handlers = new Map()
  const writes = []
  const deleted = []
  const fetched = []
  let claimed = false
  vm.runInNewContext(source, {
    URL, Response,
    self: { location: { origin: 'https://chalkpost.example' }, clients: { claim: async () => { claimed = true } }, addEventListener: (name, handler) => handlers.set(name, handler) },
    fetch: async (request, options) => {
      fetched.push({ request, options })
      if (offline) throw new Error('Network unavailable')
      return new Response(typeof request === 'string' ? 'Public offline page' : 'Private classroom page', { status: installStatus, headers: { "Content-Type": contentType } })
    },
    caches: {
      open: async () => ({
        put: async (url, response) => writes.push({ url, body: await response.text() }),
        match: async () => offlinePage ? new Response('Public offline page') : undefined,
      }),
      keys: async () => ['chalkpost-public-offline-v0', 'chalkpost-public-offline-v1', 'another-app'],
      delete: async name => { deleted.push(name); return true },
    },
  })
  return {
    writes, deleted, fetched, claimed: () => claimed,
    lifecycle: name => {
      let result
      handlers.get(name)({ waitUntil: promise => { result = promise } })
      return result
    },
    request: (overrides = {}) => {
      let result
      handlers.get('fetch')({ request: { url: 'https://chalkpost.example/', mode: 'navigate', method: 'GET', ...overrides }, respondWith: promise => { result = promise } })
      return result
    },
  }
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

test('install only caches the public offline document without credentials', async () => {
  const sw = worker()
  await sw.lifecycle('install')
  assert.deepEqual(sw.writes, [{ url: '/offline.html', body: 'Public offline page' }])
  assert.equal(sw.fetched[0].options.credentials, 'omit')
  assert.equal(sw.fetched[0].options.redirect, 'error')
  const invalid = worker({ contentType: 'application/json' })
  await assert.rejects(invalid.lifecycle('install'), /Offline page unavailable/)
  assert.deepEqual(invalid.writes, [])
  const failure = worker({ installStatus: 500 })
  await assert.rejects(failure.lifecycle('install'), /Offline page unavailable/)
  assert.deepEqual(failure.writes, [])
})

test('navigation uses network without storing private HTML and falls back safely offline', async () => {
  const online = worker()
  assert.equal(await (await online.request()).text(), 'Private classroom page')
  assert.deepEqual(online.writes, [])
  const offline = worker({ offline: true })
  assert.equal(await (await offline.request()).text(), 'Public offline page')
  const evicted = worker({ offline: true, offlinePage: false })
  assert.equal((await evicted.request()).status, 503)
})

test('worker leaves API calls, mutations, assets and cross-origin traffic untouched', () => {
  const sw = worker()
  for (const request of [
    { mode: 'cors', url: 'https://chalkpost.example/rest/v1/tests' },
    { mode: 'navigate', url: 'https://chalkpost.example/materials/notes.pdf' },
    { mode: 'navigate', method: 'POST' },
    { mode: 'no-cors', url: 'https://chalkpost.example/assets/app.js' },
    { mode: 'navigate', url: 'https://private-api.example/' },
  ]) assert.equal(sw.request(request), undefined)
  assert.deepEqual(sw.fetched, [])
  assert.deepEqual(sw.writes, [])
})

test('activation deletes only old ChalkPost offline caches', async () => {
  const sw = worker()
  await sw.lifecycle('activate')
  assert.deepEqual(sw.deleted, ['chalkpost-public-offline-v0'])
  assert.equal(sw.claimed(), true)
})
