import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { transformWithOxc } from 'vite'
import { z } from 'zod'

const source = await readFile(new URL('../src/features/ai/answer-key.tsx', import.meta.url), 'utf8')
const js = (await transformWithOxc(source, 'answer-key.tsx', { jsx: { runtime: 'automatic' } })).code
  .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g, (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
  .replace(/import\s*["'][^"']+["'];?/g, '')
  .replace(/export function AnswerKey/, 'function AnswerKey')
  .replace(/export\s*\{\s*AnswerKey\s*\};?/, '')

function mount(db, ai) {
  const hooks = [], effects = [], feedback = []
  const origin = {}
  let cursor = 0, tree
  const jsx = (type, props) => ({ type, props })
  const imports = new Proxy({
    zod: { z },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useId: () => 'answer-key',
      useState(v) {
        const i = cursor++
        if (!(i in hooks)) hooks[i] = v
        return [hooks[i], value => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value }]
      },
      useRef(v) { return hooks[cursor++] ??= { current: v } },
      useEffect(fn) { const i = cursor++; if (!hooks[i]) { hooks[i] = true; effects.push(fn) } },
    },
    './api': { readGenerationStatus: async () => ({ providers: ['gemini'] }), names: { gemini: 'Gemini' }, invoke: (_, __, body) => ai(body) },
    '../../lib/haptics': {
      feedbackForAction(element) {
        assert.equal(element, origin)
        return outcome => feedback.push(outcome)
      },
    },
    './answer-key-store': {
      readAnswerKey: async () => db.key,
      writeAnswerKey: async (_, __, ___, answers, provider, signal, expected) => {
        signal.throwIfAborted()
        assert.deepEqual(Array.from(expected), db.key?.answers ?? [])
        if (db.failWrite) throw Error('Could not save.')
        db.key = { answers: Array.from(answers), provider }
      },
    },
  }, { get: (o,k) => o[k] ?? new Proxy({}, { get: (_,name) => name }) })
  const component = vm.runInNewContext(js + '\nAnswerKey', { imports, AbortController, TextEncoder, Error })
  function render() {
    cursor = 0
    tree = component({ client: {}, testId: 'physics', questions: Array.from({ length: 6 }, (_,i) => 'Q' + i) })
  }
  function nodes(node) {
    if (Array.isArray(node)) return node.flatMap(nodes)
    return node?.props ? [node, ...nodes(node.props.children)] : []
  }
  render()
  effects.forEach(fn => fn())
  return {
    feedback,
    click() { return this.button().onClick({ currentTarget: origin }) },
    async ready() { await new Promise(resolve => setImmediate(resolve)); render() },
    button() { render(); return nodes(tree).find(n => n.type === 'Button' && n.props.onClick)?.props },
  }
}
const generate = async body => ({ answers: body.questions.map(q => 'Answer ' + q) })

test('generation checkpoints batches and reload restores the completed key', async () => {
  const db = {}
  const ui = mount(db, generate)
  await ui.ready()
  await ui.click()
  assert.equal(db.key.answers.length, 6)
  assert.deepEqual(ui.feedback, ['success'])
  const restored = mount(db, () => assert.fail('mount must not call AI'))
  await restored.ready()
  assert.ok(restored.button().children.includes('Recheck with AI'))
  assert.deepEqual(restored.feedback, [])
})

test('failed recheck keeps the entire original key; failed save retries without AI', async () => {
  const old = Array.from({ length: 6 }, (_,i) => 'old' + i)
  const db = { key: { provider: 'gemini', answers: old } }
  let failLast = true, calls = 0
  const ui = mount(db, async body => {
    calls++
    assert.equal(body.priorAnswers.length, body.questions.length)
    if (failLast && body.questions.length === 1) throw Error('Provider unavailable')
    return generate(body)
  })
  await ui.ready()
  await ui.click()
  assert.deepEqual(db.key.answers, old)
  failLast = false
  db.failWrite = true
  await ui.click()
  assert.deepEqual(db.key.answers, old)
  assert.ok(ui.button().children.includes('Retry saving'))
  db.failWrite = false
  await ui.click()
  assert.equal(calls, 4)
  assert.equal(db.key.answers[5], 'Answer Q5')
  assert.deepEqual(ui.feedback, ['error', 'error', 'success'])
})

test('stopping generation stays quiet when an in-flight provider request completes', async () => {
  const db = {}
  const { promise, resolve } = Promise.withResolvers()
  const ui = mount(db, () => promise)
  await ui.ready()
  const running = ui.click()
  assert.ok(ui.button().children.includes('Stop'))
  ui.click()
  resolve({ answers: Array(5).fill('Late answer') })
  await running
  assert.equal(db.key, undefined)
  assert.deepEqual(ui.feedback, [])
})
