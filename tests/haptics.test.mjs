import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { outcomeFeedback } from '../src/lib/haptics.ts'

function global(t, name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globalThis[name]
  })
}

function browser(t, { visibility = 'visible', reducedMotion = false, vibrate } = {}) {
  global(t, 'window', { matchMedia: () => ({ matches: reducedMotion }) })
  global(t, 'document', { visibilityState: visibility })
  global(t, 'navigator', { vibrate })
}

test('mark feedback uses distinct short success and error pulses', t => {
  const calls = []
  browser(t, { vibrate(pattern) { calls.push(pattern); assert.equal(this, navigator); return true } })
  outcomeFeedback('success')
  outcomeFeedback('error')
  assert.deepEqual(calls, [10, [20, 35, 20]])
})

test('mark feedback respects reduced motion', t => {
  browser(t, { reducedMotion: true, vibrate: () => assert.fail('vibration must be skipped') })
  outcomeFeedback('success')
  outcomeFeedback('error')
})

test('mark feedback skips background documents', t => {
  browser(t, { visibility: 'hidden', vibrate: () => assert.fail('vibration must be skipped') })
  outcomeFeedback('success')
  outcomeFeedback('error')
})

test('mark feedback tolerates missing vibration support', t => {
  browser(t)
  assert.doesNotThrow(() => outcomeFeedback('success'))
})

test('mark feedback tolerates denied vibration', t => {
  browser(t, { vibrate: () => false })
  assert.doesNotThrow(() => outcomeFeedback('success'))
})

test('mark feedback tolerates platform exceptions', t => {
  browser(t, { vibrate: () => { throw new Error('Permission denied') } })
  assert.doesNotThrow(() => outcomeFeedback('error'))
})

test('mark feedback tolerates server rendering without browser globals', t => {
  global(t, 'window', undefined)
  assert.doesNotThrow(() => outcomeFeedback('success'))
})

test('Android WebView declares vibration permission', () => {
  const manifest = readFileSync(new URL('../android/AndroidManifest.xml', import.meta.url), 'utf8')
  assert.match(manifest, /<uses-permission android:name="android\.permission\.VIBRATE"\s*\/>/)
})
