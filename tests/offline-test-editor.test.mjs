import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { runBatchAssignment } from '../src/features/tests/batch-assignment.ts'
import { transformWithOxc } from 'vite'

const source = await readFile(new URL('../src/features/tests/test-editor.tsx', import.meta.url), 'utf8')
const transformed = (await transformWithOxc(source, 'test-editor.tsx', { jsx: { runtime: 'automatic' } })).code
const executable = transformed
  .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g, (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
  .replace(/import\s*["'][^"']+["'];?/g, '')
  .replace(/export function TestEditor/, 'function TestEditor')
  .replace(/export\s*\{\s*TestEditor\s*\};?/, '')

function harness({ offline = false, draftRequest, publishRequest, existing = false, invalid = false } = {}) {
  const hooks = []
  let cursor = 0
  let effects = []
  let cleanups = []
  let tree
  const calls = []
  const recovery = []
  const notices = []
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const toast = Object.fromEntries(['loading', 'success', 'error', 'dismiss'].map(name => [name, (...args) => { notices.push({ name, args }); return 'notification' }]))
  const specific = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    react: {
      useState(value) {
        const index = cursor++
        if (!(index in hooks)) hooks[index] = typeof value === 'function' ? value() : value
        return [hooks[index], next => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next }]
      },
      useRef(value) {
        const index = cursor++
        if (!(index in hooks)) hooks[index] = { current: value }
        return hooks[index]
      },
      useEffect(effect) { cursor++; effects.push(effect) },
    },
    '../../components/workspace-notifications': { useWorkspaceToast: () => toast },
    '../../hooks/use-unsaved-changes': { useUnsavedChanges() {} },
    '../../domain/subjects': { matchingSubject: value => value, testSubjects: [{ id: 'Physics', name: 'Physics' }] },
    '../ai/generation': { kinds: { mcq: 'Multiple choice', short: 'Short answer' } },
    './question-text': {
      readQuestion: text => ({ text }), optionLabels: ['A', 'B', 'C', 'D'],
      formatQuestion: text => text, hasQuestionContent: question => Boolean(question.text.trim()), isQuestionTypeLocked: () => false,
    },
    '../../lib/field-errors': { collectFieldErrors: () => ({ title: 'Enter a title.' }) },
    './validation': {
      testLimits: { title: 160, questions: 100, question: 4000 }, optionalAttemptCount: () => null,
      testEditorSchema: () => ({ safeParse: value => invalid ? { success: false, error: {} } : ({ success: true, data: { draft: value, recipients: ['student'] } }) }),
    },
    './editor-recovery': {
      recoveryKey: (user, key) => user + ':' + key, readRecovery: () => null,
      clearRecovery: () => calls.push('clearRecovery'), writeRecovery: (_storage, _key, value) => { recovery.push(value); return true },
    },
    '../../data/backend': {
      saveDraft: async (...args) => { calls.push('saveDraft'); return draftRequest ? draftRequest(...args) : { id: 'saved', revision: 1 } },
      publishTest: async (...args) => { calls.push('publishTest'); return publishRequest?.(...args) },
      errorMessage: error => error.message,
    },
    '../../lib/haptics': { feedbackForAction: origin => {
      const route = window.location.hash
      let used = false
      return outcome => {
        if (!used && origin?.isConnected && window.location.hash === route) calls.push('pulse:' + outcome)
        used = true
      }
    } },
    './batch-assignment': { runBatchAssignment },
    './test-link': { teacherTestPath: () => '/tests/saved' },
  }
  const imports = new Proxy(specific, { get: (target, path) => target[path] ?? new Proxy({}, { get: (_target, name) => String(name) }) })
  class SubmitEvent { constructor(submitter) { this.submitter = submitter } }
  class HTMLButtonElement { constructor(value) { this.value = value } }
  const form = { isConnected: true }
  const window = { location: { hash: '#/tests/new' } }
  const Editor = vm.runInNewContext(executable + '\nTestEditor', {
    imports, window, SubmitEvent, HTMLButtonElement,
    requestAnimationFrame: callback => callback(),
    document: { getElementById: () => null, querySelector: () => null },
  })
  const props = {
    client: {}, userId: 'teacher', offline,
    data: { classes: [{ id: 'class', name: 'Physics class' }], memberships: [{ class_id: 'class', user_id: 'student', display_name: 'Sam', role: 'student' }], tests: [], profiles: [], assignments: [] },
    refresh: async () => { calls.push('refresh'); return true },
    ...(existing ? { test: { id: 'existing', revision: 1, draft_student_ids: null, class_id: 'class', title: 'Old draft', subject: 'Physics', max_marks: 20, questions: [{ text: 'Question?' }], attempt_count: null, published_at: null } } : {}),
  }
  function render(changes = {}) {
    Object.assign(props, changes)
    cursor = 0
    effects = []
    tree = Editor(props)
    return tree
  }
  function nodes(node) {
    if (Array.isArray(node)) return node.flatMap(item => nodes(item))
    if (!node || typeof node !== 'object' || !node.props) return []
    return [node, ...nodes(node.props.children)]
  }
  render()
  return {
    form, calls, recovery, notices, render, nodes: () => nodes(tree), window,
    effects: () => effects.forEach(effect => { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) }),
    unmount: () => cleanups.forEach(cleanup => cleanup()),
    field: id => nodes(tree).find(node => node.props.id === id),
    submit: (value = 'draft') => nodes(tree).find(node => node.type === 'form').props.onSubmit({ currentTarget: form, preventDefault() {}, nativeEvent: new SubmitEvent(new HTMLButtonElement(value)) }),
  }
}

test('offline editor keeps manual fields and cached roster while removing network-backed tools', () => {
  const editor = harness({ offline: true })
  const nodes = editor.nodes()
  assert.ok(editor.field('test-title'))
  assert.ok(editor.field('question-0'))
  assert.ok(nodes.some(node => node.props['aria-label'] === 'Cached class roster'))
  assert.equal(nodes.some(node => ['GenerateQuestions', 'QuestionBank', 'StudentProfileLink'].includes(node.type)), false)
  assert.ok(nodes.filter(node => node.type === 'Button' && ['draft', 'publish'].includes(node.props.value)).every(node => node.props.disabled))
  assert.equal(nodes.find(node => node.type === 'RadioGroup').props.disabled, true)
})

test('offline submit handlers block draft and publish requests even when invoked directly', async () => {
  const editor = harness({ offline: true })
  await editor.submit('draft')
  await editor.submit('publish')
  editor.nodes().find(node => node.type === 'Button' && node.props['aria-haspopup'] === 'dialog').props.onClick()
  assert.deepEqual(editor.calls, [])
  editor.render()
  assert.ok(editor.nodes().some(node => String(node.props.children).includes('Reconnect to save this draft')))
  assert.equal(editor.nodes().find(node => node.type === 'Dialog').props.open, false)
})

test('manual edits use tab recovery and remain in the same editor after reconnection', () => {
  const editor = harness({ offline: true })
  editor.field('test-title').props.onChange({ target: { value: 'Offline lesson' } })
  editor.field('question-0').props.onChange({ target: { value: 'Explain current.' } })
  editor.render()
  editor.effects()
  assert.equal(editor.recovery.at(-1).title, 'Offline lesson')
  assert.equal(editor.recovery.at(-1).questions[0].text, 'Explain current.')
  editor.render({ offline: false })
  assert.equal(editor.field('test-title').props.value, 'Offline lesson')
  assert.equal(editor.field('question-0').props.value, 'Explain current.')
  assert.ok(editor.nodes().some(node => node.type === 'GenerateQuestions'))
  assert.ok(editor.nodes().some(node => node.type === 'QuestionBank'))
})

test('connection loss while saving prevents the later publish and refresh steps', async () => {
  let complete
  const editor = harness({ draftRequest: () => new Promise(resolve => { complete = resolve }) })
  const pending = editor.submit('publish')
  editor.render({ offline: true })
  complete({ id: 'saved', revision: 1 })
  await pending
  assert.deepEqual(editor.calls, ['saveDraft', 'pulse:error'])
})

test('confirmed publication stays successful if the connection drops before refresh', async () => {
  let complete
  let publishing
  const started = new Promise(resolve => { publishing = resolve })
  const editor = harness({ publishRequest: () => new Promise(resolve => { complete = resolve; publishing() }) })
  const pending = editor.submit('publish')
  await started
  editor.render({ offline: true })
  complete()
  await pending
  assert.deepEqual(editor.calls, ['saveDraft', 'publishTest', 'clearRecovery', 'clearRecovery', 'pulse:success'])
  assert.equal(editor.window.location.hash, '/tests')
})

test('connection loss during failed save never triggers the conflict roster refresh', async () => {
  let fail
  const editor = harness({ existing: true, draftRequest: () => new Promise((_resolve, reject) => { fail = reject }) })
  const pending = editor.submit('draft')
  editor.render({ offline: true })
  fail(new Error('Connection lost'))
  await pending
  assert.deepEqual(editor.calls, ['saveDraft', 'pulse:error'])
})

test('online save and publish preserve their existing network flow', async () => {
  for (const action of ['draft', 'publish']) {
    const editor = harness()
    await editor.submit(action)
    assert.deepEqual(editor.calls, action === 'publish'
      ? ['saveDraft', 'publishTest', 'clearRecovery', 'clearRecovery', 'pulse:success', 'refresh']
      : ['saveDraft', 'clearRecovery', 'clearRecovery', 'pulse:success', 'refresh'])
  }
})

function chooseBatches(editor, ids, empty = false) {
  const classes = ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase() }))
  const memberships = classes.filter(c => !(empty && c.id === 'c')).map(c => ({ class_id: c.id, role: 'student', user_id: c.id, display_name: c.name }))
  editor.render({data: { classes, memberships, tests: [], profiles: [], assignments: [] }})
  editor.nodes().find(node => node.type === 'BatchPicker').props.onChange(ids)
  editor.render()
}

test('selected batches receive identical content, separate drafts, and their whole rosters', async () => {
  const saves = [], publications = []
  const editor = harness({
    draftRequest: async (_client, id, draft, recipients) => {
      saves.push([id, draft.class_id, draft.title, recipients])
      return {id: 'test-' + draft.class_id, revision: 3}
    },
    publishRequest: async (_client, id, recipients, draft, revision) => publications.push([id, recipients, draft.class_id, revision]),
  })
  chooseBatches(editor, ['a', 'c'])
  editor.field('test-title').props.onChange({target: {value: 'Shared paper'}})
  editor.render()
  await editor.submit('publish')
  assert.deepEqual(saves, [[null,'a','Shared paper',null], [null,'c','Shared paper',null]])
  assert.deepEqual(editor.calls.filter(call => call.startsWith('pulse:')), ['pulse:success'])
  assert.deepEqual(publications, [['test-a',null,'a',3], ['test-c',null,'c',3]])
})

test('a completed publish cannot pulse after the originating form is removed', async () => {
  const started = Promise.withResolvers()
  const result = Promise.withResolvers()
  const editor = harness({ publishRequest: () => { started.resolve(); return result.promise } })
  const request = editor.submit('publish')
  await started.promise
  editor.form.isConnected = false
  result.resolve()
  await request
  assert.deepEqual(editor.calls.filter(call => call.startsWith('pulse:')), [])
})

test('partial assignment and rejected publication each signal one error', async () => {
  for (const multiple of [false, true]) {
    const editor = harness({ publishRequest: async (_client, _id, _recipients, draft) => {
      if (!multiple || draft.class_id === 'b') throw new Error('Could not assign')
    } })
    if (multiple) chooseBatches(editor, ['a', 'b'])
    await editor.submit('publish')
    assert.equal(editor.calls.includes('publishTest'), true)
    assert.deepEqual(editor.calls.filter(call => call.startsWith('pulse:')), ['pulse:error'])
  }
})

test('failed batch submit stops and cannot repeat earlier writes', async () => {
  const writes = []
  const editor = harness({draftRequest: async (_client, _id, draft) => {
    writes.push(draft.class_id)
    if (draft.class_id === 'b') throw new Error('Lost response')
    return {id:'saved',revision:1}
  }})
  chooseBatches(editor, ['a','b','c'])
  await editor.submit()
  editor.render()
  await editor.submit()
  assert.deepEqual(writes, ['a','b'])
  assert.match(editor.recovery.at(-1).batchNotice, /Already saved: A.*Check B.*Not started: C/)
})

test('empty selected roster prevents all publication while drafts remain available', async () => {
  const editor = harness()
  chooseBatches(editor, ['a','c'], true)
  await editor.submit('publish')
  assert.equal(editor.calls.includes('saveDraft'), false)
  await editor.submit()
  assert.equal(editor.calls.filter(e => e === 'saveDraft').length, 2)
})

test('unmount during a batch write cannot publish, continue to the next class, or recreate signed-out recovery', async () => {
  let finish
  const editor = harness({draftRequest: () => new Promise(resolve => { finish = resolve })})
  chooseBatches(editor, ['a','c'])
  editor.effects()
  const request = editor.submit('publish')
  const before = editor.recovery.length
  editor.unmount()
  finish({id:'saved',revision:1})
  await request
  assert.equal(editor.recovery.length, before)
  assert.equal(editor.calls.filter(e => e === 'saveDraft').length, 1)
  assert.equal(editor.calls.includes('publishTest'), false)
  assert.equal(editor.calls.includes('refresh'), false)
})

test('assignment confirmation names every selected batch and excludes unselected ones', () => {
  const editor = harness()
  chooseBatches(editor, ['a','c'])
  const description = editor.field('confirm-assignment-audience')
  assert.equal(description.props.children[0], 'A, C')
})

test('editing an invalid form stays quiet until an explicit submit', async () => {
  const editor = harness({ invalid: true })
  editor.field('test-title').props.onChange({ target: { value: ' ' } })
  editor.render()
  assert.deepEqual(editor.calls, [])
  await editor.submit('draft')
  assert.deepEqual(editor.calls, ['pulse:error'])
})

test('a confirmed draft still succeeds when the phone goes offline', async () => {
  const result = Promise.withResolvers()
  const editor = harness({ draftRequest: () => result.promise })
  const pending = editor.submit('draft')
  editor.render({ offline: true })
  result.resolve({ id: 'saved', revision: 1 })
  await pending
  assert.deepEqual(editor.calls, ['saveDraft', 'clearRecovery', 'clearRecovery', 'pulse:success'])
  assert.equal(editor.window.location.hash, '/tests')
})
