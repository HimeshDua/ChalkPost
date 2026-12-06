import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { feedbackForAction, hapticsEnabled, outcomeFeedback, setHapticsEnabled, subscribeHaptics } from '../src/lib/haptics.ts'

function global(t, name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globalThis[name]
  })
}

function browser(t, { visibility = 'visible', reducedMotion = false, vibrate } = {}) {
  const store = new Map()
  global(t, 'window', { location: { hash: '#/editor' }, localStorage: { getItem: key => store.get(key), setItem: (k,v) => store.set(k,v) }, matchMedia: () => ({ matches: reducedMotion }) })
  global(t, 'document', { visibilityState: visibility })
  global(t, 'navigator', { vibrate })
}

test('mark feedback uses distinct short success and error pulses', t => {
  const calls = []
  browser(t, {
    vibrate(pattern) {
      calls.push({ receiver: this, pattern })
      return true
    },
  })
  outcomeFeedback('success')
  outcomeFeedback('error')
  assert.deepEqual(calls.map(({ pattern }) => pattern), [25, [30, 50, 30]])
  for (const { receiver } of calls) assert.equal(receiver, navigator)
})

test('mark feedback respects reduced motion', t => {
  const vibrate = t.mock.fn()
  browser(t, { reducedMotion: true, vibrate })
  outcomeFeedback('success')
  outcomeFeedback('error')
  assert.equal(vibrate.mock.callCount(), 0)
})

test('mark feedback skips background documents', t => {
  const vibrate = t.mock.fn()
  browser(t, { visibility: 'hidden', vibrate })
  outcomeFeedback('success')
  outcomeFeedback('error')
  assert.equal(vibrate.mock.callCount(), 0)
})

test('mark feedback tolerates missing vibration support', t => {
  browser(t)
  assert.equal(outcomeFeedback('success'), 'unavailable')
})

test('mark feedback tolerates denied vibration', t => {
  browser(t, { vibrate: () => false })
  assert.equal(outcomeFeedback('success'), 'blocked')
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

test('an action has one outcome even if a later refresh fails', t => {
  const vibrate = t.mock.fn(() => true)
  browser(t, { vibrate })
  const feedback = feedbackForAction({ isConnected: true })
  feedback('success')
  feedback('error')
  assert.deepEqual(vibrate.mock.calls.map(c => c.arguments), [[25]])
})

test('leaving the form, dismissing a dialog or hiding it drops pending feedback', t => {
  const vibrate = t.mock.fn(() => true)
  browser(t, { vibrate })
  const stale = feedbackForAction({ isConnected: true })
  window.location.hash = '#/profile'
  stale('error')
  for (const origin of [null, { isConnected: false }, { isConnected: true, closest: () => ({}) }, { isConnected: true, checkVisibility: () => false }]) {
    feedbackForAction(origin)('success')
  }
  assert.equal(vibrate.mock.callCount(), 0)
})

test('turning off vibration also suppresses already pending actions', t => {
  const vibrate = t.mock.fn(() => true)
  browser(t, { vibrate })
  const pending = feedbackForAction({ isConnected: true })
  assert.equal(setHapticsEnabled(false), true)
  assert.equal(hapticsEnabled(), false)
  assert.equal(outcomeFeedback('success'), 'disabled')
  pending('error')
  assert.equal(vibrate.mock.callCount(), 0)
  setHapticsEnabled(true)
  assert.equal(outcomeFeedback('success'), 'requested')
})

test('denied storage keeps the preference for this session', t => {
  browser(t, { vibrate: () => true })
  const store = window.localStorage
  window.localStorage = {}
  assert.equal(setHapticsEnabled(false), false)
  assert.equal(outcomeFeedback('success'), 'disabled')
  window.localStorage = store
  setHapticsEnabled(true)
})

test('settings follow this tab and other tabs without vibrating', t => {
  const vibrate = t.mock.fn()
  browser(t, { vibrate })
  const events = new EventTarget()
  window.addEventListener = events.addEventListener.bind(events)
  window.removeEventListener = events.removeEventListener.bind(events)
  const states = []
  const stop = subscribeHaptics(() => states.push(hapticsEnabled()))
  setHapticsEnabled(false)
  const changed = key => events.dispatchEvent(Object.assign(new Event('storage'), {key}))
  changed('unrelated-key')
  window.localStorage.setItem('chalkpost:haptics', 'on')
  changed('chalkpost:haptics')
  changed(null)
  stop()
  setHapticsEnabled(false)
  changed(null)
  assert.deepEqual(states, [false, true, true])
  assert.equal(vibrate.mock.callCount(), 0)
})
