import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { transformWithOxc } from 'vite'

const source = await readFile(new URL('../src/app/app.tsx', import.meta.url), 'utf8')
const transformed = (await transformWithOxc(source, 'app.tsx', { jsx: { runtime: 'automatic' } })).code
const executable = transformed
  .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g, (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
  .replace(/import\s*["'][^"']+["'];?/g, '')
  .replace(/import\.meta\.env\.VITE_SUPABASE_URL/g, JSON.stringify('https://project.supabase.co'))
  .replace(/export function App/, 'function App')
  .replace(/export\s*\{\s*App\s*\};?/, '')

function harness() {
  let online = false
  let saved = { userId: 'me', data: { classes: [] }, expiresAt: Date.now() + 10000 }
  let authChanged
  let cursor = 0
  const hooks = []
  let pending = []
  const timers = new Map()
  const cleared = []
  const window = new EventTarget()
  window.location = { origin: 'https://chalkpost.example', hash: '#/tests' }
  window.setTimeout = callback => { const key = {}; timers.set(key, callback); return key }
  window.clearTimeout = key => timers.delete(key)
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const backend = { auth: { onAuthStateChange(callback) { authChanged = callback; return { data: { subscription: { unsubscribe() {} } } } } } }
  const specific = {
    react: {
      lazy: () => 'AddTeacher',
      useState(initial) {
        const index = cursor++
        if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
        return [hooks[index], next => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next }]
      },
      useRef(initial) { const index = cursor++; return hooks[index] ??= { current: initial } },
      useMemo: callback => callback(),
      useEffect(effect, deps) {
        const index = cursor++
        const old = hooks[index]
        if (!old || deps.some((dep, n) => dep !== old.deps[n])) pending.push(() => {
          old?.cleanup?.()
          hooks[index] = { deps, cleanup: effect() }
        })
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    '../data/backend': { backend },
    '../offline/use-online': { useOnline: () => online },
    '../offline/persisted-reader': { readPersistedClassroom: () => saved },
    '../offline/classroom-cache': { clearOfflineClassroom: user => cleared.push(user) },
    '../features/tests/editor-recovery': { clearDeviceEditorRecovery() {} },
    '../../supabase/functions/_shared/super-admin': { isSuperAdmin: user => user?.app_metadata?.chalkpost_role === 'super_admin' },
  }
  specific.react.useLayoutEffect = specific.react.useEffect
  const imports = new Proxy(specific, { get: (target, path) => target[path] ?? new Proxy({}, { get: (_target, name) => String(name) }) })
  const App = vm.runInNewContext(executable + '\nApp', { imports, window, Date })
  function render() { cursor = 0; pending = []; const tree = App(); for (const effect of pending) effect(); return tree }
  return { render, cleared, timers, window,
    online: value => { online = value },
    saved: value => { saved = value },
    auth: (event, value) => authChanged(event, value),
  }
}

test('offline cold start mounts isolated reader while session refresh is pending, without a backend client', () => {
  const app = harness()
  const tree = app.render()
  assert.equal(tree.type, 'PersistedWorkspace')
  assert.equal(tree.props.userId, 'me')
  assert.equal('client' in tree.props, false)
  app.auth('INITIAL_SESSION', null)
  assert.equal(app.render().type, 'PersistedWorkspace')
})

test('reconnection cannot mount the saved-data reader or online workspace before authentication', () => {
  const app = harness()
  app.render()
  app.online(true)
  assert.notEqual(app.render().type, 'PersistedWorkspace')
  app.auth('INITIAL_SESSION', null)
  assert.equal(app.render().type, 'SignIn')
  app.auth('SIGNED_IN', { user: { id: 'me' } })
  assert.equal(app.render().type, 'WorkspaceNotifications')
})

test('sign-out revokes the reader even if persisted storage incorrectly remains and purges local data', () => {
  const app = harness()
  app.render()
  app.auth('SIGNED_OUT', null)
  assert.equal(app.render().type, 'main')
  assert.deepEqual(app.cleared, ['me'])
})

test('account switch clears recovered data and cannot pass it into another authenticated workspace', () => {
  const app = harness()
  app.render()
  app.auth('SIGNED_IN', { user: { id: 'other' } })
  assert.equal(app.render().props.children.props.userId, 'other')
  assert.deepEqual(app.cleared, ['me'])
})

test('snapshot expiry and cross-tab removal trigger recovery re-evaluation', () => {
  const app = harness()
  app.render()
  assert.equal(app.timers.size, 1)
  app.saved(null)
  for (const expire of app.timers.values()) expire()
  app.window.dispatchEvent(new Event('storage'))
  assert.equal(app.render().type, 'main')
  assert.equal(app.timers.size, 0)
})

test('promotion to super admin drops saved classroom access', () => {
  const app = harness()
  app.render()
  app.auth('USER_UPDATED', { user: { id: 'me', app_metadata: { chalkpost_role: 'super_admin' } } })
  assert.equal(app.render().props.children.type, 'AddTeacher')
  assert.deepEqual(app.cleared, ['me'])
})

test('a cross-tab account switch still purges the prior copy when storage arrives before auth', () => {
  const app = harness()
  app.render()
  app.saved({ userId: 'other', data: { classes: [] }, expiresAt: Date.now() + 10000 })
  app.window.dispatchEvent(new Event('storage'))
  assert.equal(app.render().props.userId, 'other')
  app.auth('SIGNED_IN', { user: { id: 'other' } })
  assert.equal(app.render().props.children.props.userId, 'other')
  assert.deepEqual(app.cleared, ['me'])
})
