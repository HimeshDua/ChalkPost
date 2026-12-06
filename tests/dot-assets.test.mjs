import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const asset = path => readFile(new URL('../public/' + path, import.meta.url))

test('home screen and browser icons have the declared dimensions', async () => {
  const manifest = JSON.parse(await asset('site.webmanifest'))
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const icons = [...manifest.icons, ...[32, 180].map(size => {
    const src = 'dot/icon-' + size + '.png'
    assert.ok(html.includes('href="/' + src + '"'))
    return { src, sizes: size + 'x' + size }
  })]
  for (const icon of icons) {
    const png = await asset(icon.src)
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes)
  }
})

test('Dot expressions have transparent-capable PNGs sized for small UI placements', async () => {
  for (const pose of ['peek', 'sleep', 'search', 'wait', 'think', 'cheer']) {
    const png = await asset('dot/' + pose + '.png')
    assert.equal(png[25], 6, pose)
    assert.equal(png.readUInt32BE(16), 256, pose)
    assert.ok(png.length < 100000, pose)
  }
})
