import assert from 'node:assert/strict'
import test from 'node:test'
import { dismissAndroidOverlay } from '../src/app/android-back.ts'

test('Android Back navigates normally with no visible overlay; inline lists do not consume Back', () => {
  const doc = { querySelectorAll(selector) {
    assert.ok(!selector.includes('role="listbox"'))
    return [{ getClientRects: () => [] }, { getClientRects: () => [1], closest: () => ({}) }]
  } }
  assert.equal(dismissAndroidOverlay(doc), false)
})

test('Android Back dismisses only the top overlay and honors a cancelled native close', t => {
  class Dialog {}
  class Key extends Event { constructor(type, init) { super(type, init); this.key = init.key } }

  const originals = [globalThis.HTMLDialogElement, globalThis.KeyboardEvent]
  globalThis.HTMLDialogElement = Dialog
  globalThis.KeyboardEvent = Key
  t.after(() => {
    for (const [i, name] of ['HTMLDialogElement', 'KeyboardEvent'].entries()) {
      if (originals[i]) globalThis[name] = originals[i]
      else delete globalThis[name]
    }
  })
  const visible = { getClientRects: () => [1], closest: () => null }
  const events = []
  const focus = { dispatchEvent: e => events.push([e.type, e.key, e.bubbles]) }
  const native = Object.assign(new Dialog(), visible, {
    dispatchEvent(e) { assert.equal(e.type, 'cancel'); return false },
    close() { assert.fail('A cancelled close must leave the dialog open') },
  })
  const popup = { ...visible, contains: el => el === focus }
  assert.equal(dismissAndroidOverlay({ activeElement: focus, querySelectorAll: () => [native, popup] }), true)
  assert.deepEqual(events, [['keydown', 'Escape', true]])
  assert.equal(dismissAndroidOverlay({ activeElement: focus, querySelectorAll: () => [native] }), true)
})
