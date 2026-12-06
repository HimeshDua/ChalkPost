import test from 'node:test'
import assert from 'node:assert/strict'

test('offline readiness tracks the first install, failures and the bundled Android shell', async t => {
  const events = new EventTarget()
  const installing = Object.assign(new EventTarget(), { state: 'installing' })
  const registration = Object.assign(new EventTarget(), { installing })
  events.register = async () => registration
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const location = { origin: 'https://chalkpost.example' }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: events } })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } })
  t.after(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
    else delete globalThis.navigator
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else delete globalThis.window
  })
  const shell = await import('../src/offline/shell-status.ts?web')
  await shell.registerOfflineShell()
  assert.equal(shell.getShellStatus(), 'preparing')
  installing.state = 'redundant'
  installing.dispatchEvent(new Event('statechange'))
  assert.equal(shell.getShellStatus(), 'unavailable')
  const checkController = async (ready, expected) => {
    const reported = new Promise(resolve => {
      const unsubscribe = shell.subscribeShellStatus(() => {
        if (shell.getShellStatus() === expected) { unsubscribe(); resolve() }
      })
    })
    events.controller = { postMessage({ type }, [port]) {
      assert.equal(type, 'CHECK_OFFLINE_SHELL')
      port.postMessage(ready)
      port.close()
    } }
    events.dispatchEvent(new Event('controllerchange'))
    await reported
  }
  await checkController(false, 'unavailable')
  await checkController(true, 'ready')

  events.controller = null
  registration.active = { postMessage(_message, [port]) { port.postMessage(true); port.close() } }
  const bypassed = await import('../src/offline/shell-status.ts?hard-refresh')
  const activeReady = new Promise(resolve => {
    const unsubscribe = bypassed.subscribeShellStatus(() => {
      if (bypassed.getShellStatus() === 'ready') { unsubscribe(); resolve() }
    })
  })
  await bypassed.registerOfflineShell()
  await activeReady

  location.origin = 'https://appassets.androidplatform.net'
  events.controller = null
  let attempts = 0
  events.register = async () => { attempts++; throw new Error() }
  const bundled = await import('../src/offline/shell-status.ts?android')
  await bundled.registerOfflineShell()
  assert.equal(bundled.getShellStatus(), 'ready')
  assert.equal(attempts, 0)
})
