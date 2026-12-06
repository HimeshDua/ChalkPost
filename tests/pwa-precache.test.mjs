import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { offlinePrecache } from '../pwa-precache.mjs'

const worker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')

async function fixture(t, overrides = {}) {
  const root = await mkdtemp(join(tmpdir(), 'chalkpost-precache-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const files = {
    'index.html': '<html>public app shell</html>',
    'offline.html': '<html>offline fallback</html>',
    'sw.js': worker,
    'chalk.svg': '<svg/>',
    'assets/app-a.js': 'app',
    'assets/app-a.css': 'style',
    'assets/inter-latin-wght-a.woff2': 'font',
    'assets/editor-a.js': 'lazy app route',
    'assets/pdf-worker-a.mjs': 'public worker',
    'assets/pdf-a.js': 'parser',
    'assets/export-a.js': 'export',
    'assets/inter-greek-wght-a.woff2': 'optional font',
    'dot/icon-192.png': 'install icon',
    'dot/icon-96.png': 'sidebar logo',
    'dot/think.png': 'mascot',
    'class-emblems/oak.svg': '<svg>emblem</svg>',
    'avatars/cat.svg': '<svg>avatar</svg>',
    'materials/student.pdf': 'private material must never enter cache',
    'auth/session.json': 'private auth must never enter cache',
    'assets/debug.json': 'not an app asset',
    '.vite/manifest.json': JSON.stringify({
      'index.html': { file: 'assets/app-a.js', css: ['assets/app-a.css'], assets: ['assets/inter-latin-wght-a.woff2', 'materials/student.pdf', 'https://other.example/tracker.js'] },
      'node_modules/pdfjs-dist/build/pdf.worker.min.mjs': { file: 'assets/pdf-worker-a.mjs' },
      'node_modules/pdfjs-dist/build/pdf.mjs': { file: 'assets/pdf-a.js' },
      'src/features/tests/results-pdf.ts': { file: 'assets/export-a.js' },
      'editor.tsx': { file: 'assets/editor-a.js' },
    }),
    ...overrides,
  }
  for (const [path, body] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true })
    await writeFile(join(root, path), body)
  }
  const plugin = offlinePrecache()
  plugin.configResolved({ root, base: '/', build: { outDir: '.' } })
  const bundle = Object.fromEntries(Object.keys(files).map(path => [path, {}]))
  return {
    root, plugin,
    generate: async () => {
      await plugin.writeBundle({}, bundle)
      const result = await readFile(join(root, 'sw.js'), 'utf8')
      return JSON.parse(result.split('\n')[0].replace('const PRECACHE_MANIFEST = ', ''))
    },
  }
}

test('build plugin emits a public-only manifest with offline routes but without PDF tools, install icons or extra fonts', async t => {
  const build = await fixture(t)
  const manifest = await build.generate()
  assert.match(manifest.version, /^[a-f0-9]{24}$/)
  assert.deepEqual(manifest.urls, [
    '/assets/app-a.css', '/assets/app-a.js', '/assets/editor-a.js', '/assets/inter-latin-wght-a.woff2',
    '/avatars/cat.svg', '/chalk.svg', '/class-emblems/oak.svg', '/dot/icon-96.png', '/dot/think.png', '/index.html', '/offline.html',
  ])
  assert.equal(manifest.urls.some(path => /student|session|debug|https:/.test(path)), false)
})

test('precache version is reproducible and changes when shell, public assets or worker logic changes', async t => {
  const first = await fixture(t)
  const original = await first.generate()
  const same = await fixture(t)
  assert.equal((await same.generate()).version, original.version)
  for (const overrides of [
    { 'index.html': '<html>new app shell</html>' },
    { 'dot/think.png': 'new mascot' },
    { 'sw.js': worker + '\n// new worker behavior\n' },
  ]) {
    const changed = await fixture(t, overrides)
    assert.notEqual((await changed.generate()).version, original.version)
  }
})

test('missing required output prevents generation rather than publishing a partial shell', async t => {
  const build = await fixture(t)
  await rm(join(build.root, 'assets/inter-latin-wght-a.woff2'))
  await assert.rejects(build.generate(), /ENOENT/)
  assert.equal(await readFile(join(build.root, 'sw.js'), 'utf8'), worker)
})

test('missing manifest, missing worker marker and unsupported bases fail visibly', async t => {
  const missing = await fixture(t)
  await rm(join(missing.root, '.vite/manifest.json'))
  await assert.rejects(missing.generate(), /ENOENT/)
  const invalid = await fixture(t, { 'sw.js': 'unexpected worker' })
  await assert.rejects(invalid.generate(), /marker/)
  assert.throws(() => offlinePrecache().configResolved({ base: '/nested/' }), /root base path/)
})
