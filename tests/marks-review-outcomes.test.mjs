import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { setImmediate as settle } from 'node:timers/promises'
import { jsx, jsxs } from 'react/jsx-runtime'
import { transformWithOxc } from 'vite'
import { marksValidator } from '../src/features/tests/validation.ts'

const source = await readFile(new URL('../src/features/tests/marks-review.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'marks-review.tsx', { jsx: { runtime: 'automatic' } })
const rowCode = code
  .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g,
    (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
  .replace(/import\s*["'][^"']+["'];?/g, '')
  .replace(/export function MarksReview/, 'function MarksReview')
  .replace(/export\s*\{\s*MarksReview\s*\};?/, '')

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes)
  return node?.props ? [node, ...nodes(node.props.children)] : []
}

// Run the real row handlers with the classroom write, focus and haptics as observable boundaries.
function mount({ submit = async () => {}, refresh = async () => true } = {}) {
  const calls = [], pulses = [], conflicts = [], hooks = []
  let cursor, tree
  let assignment = { student_id: 'sam', test_id: 'quiz', submitted_at: 'v1', submitted_marks: 7, approved_marks: null, absent_at: null }
  const imports = new Proxy({
    'react/jsx-runtime': { jsx, jsxs },
    react: {
      useState(initial) {
        const index = cursor++
        if (!(index in hooks)) hooks[index] = initial
        return [hooks[index], value => { hooks[index] = value }]
      },
      useMemo: fn => fn(),
    },
    '../../components/workspace-notifications': { useWorkspaceToast: () => ({ loading() {}, success() {}, error() {} }) },
    './validation': { marksValidator },
    '../../lib/haptics': { outcomeFeedback: outcome => pulses.push(outcome) },
    '../../data/backend': {
      approveMarks: (_client, snapshot, score) => {
        calls.push([snapshot.submitted_at, score])
        return submit()
      },
      needsAssignmentRefresh: error => error?.code === '40001',
      errorMessage: error => error.message,
      setAssignmentAbsence: async () => {},
    },
    '../../domain/classroom': { marksStatus: () => 'Pending review' },
  }, { get: (target, path) => target[path] ?? new Proxy({}, { get: (_, name) => name }) })

  const location = { hash: '#/tests/quiz' }
  const dom = new Map()
  const document = { body: {}, getElementById: id => dom.get(id) ?? null }
  function element(id) {
    const el = { id, isConnected: true, closest: () => null, matches: () => false, focus: () => { document.activeElement = el } }
    dom.set(id, el)
    return el
  }
  const input = element('marks-sam'), next = element('marks-zoe'), origin = element('review-row-sam')
  origin.querySelector = () => null
  const heading = element('marks-heading')
  heading.closest = selector => selector === 'section' ? { querySelectorAll: () => [input, next] } : null
  const renderRow = vm.runInNewContext(rowCode + '\nReviewRow', { imports, document, window: { location }, requestAnimationFrame: fn => fn() })
  input.focus()
  function render(change = {}) {
    assignment = { ...assignment, ...change }
    cursor = 0
    tree = renderRow({ visible: true, assignment, student: { display_name: 'Sam' }, test: { max_marks: 10 },
      client: {}, refresh, reportConflict: message => conflicts.push(message) })
  }
  render()
  const find = predicate => nodes(tree).find(predicate)?.props
  const field = () => find(node => node.type === 'MarksInput')
  const enter = (event = {}) => field().onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {}, ...event })
  return {
    calls, pulses, conflicts, location, document, origin, input, next, render, field, enter,
    edit(value) { field().onChange({ target: { value } }); render() },
    save() { find(node => node.type === 'form').onSubmit({ preventDefault() {} }) },
    absent() { find(node => node.props['aria-label'] === 'Mark absent for Sam').onClick() },
    disabled() { return find(node => node.props.type === 'submit').disabled },
    description() { return find(node => node.props.id === field()['aria-describedby']) },
    unmount() { for (const el of dom.values()) el.isConnected = false; dom.clear() },
  }
}

test('a refreshed submission replaces the old draft and keeps focus on the same row', async () => {
  const row = mount()
  row.edit('8')
  row.render({ submitted_at: 'v2', submitted_marks: 9 })
  assert.equal(row.field().value, '9')
  assert.match(row.description().children, /Review the updated score/)
  assert.equal(row.document.activeElement, row.input)
  row.save()
  await settle()
  assert.deepEqual(row.calls, [['v2', 9]])
  assert.deepEqual(row.pulses, ['success'])
})

test('a submission with the same timestamp retains its edit, including across renders', async () => {
  const row = mount()
  row.edit('0')
  row.render()
  assert.equal(row.field().value, '0')
  row.enter()
  await settle()
  assert.deepEqual(row.calls, [['v1', 0]])
  assert.deepEqual(row.pulses, ['success'])
  assert.equal(row.document.activeElement, row.next)
})

const conflict = Object.assign(new Error('Review the latest marks.'), { code: '40001' })
test('a rejected approval keeps the row busy during refresh and retries with the reviewed submission', async () => {
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  let first = true
  const row = mount({
    submit: async () => { if (first) { first = false; throw conflict } },
    refresh: () => pending,
  })
  row.edit('8')
  row.enter()
  await settle()
  row.render({ submitted_at: 'v2', submitted_marks: 9 })
  assert.equal(row.disabled(), true)
  row.enter()
  assert.deepEqual(row.calls, [['v1', 8]])
  finish(true)
  await settle()
  row.render()
  assert.equal(row.document.activeElement, row.input)
  assert.equal(row.field().value, '9')
  row.enter()
  await settle()
  assert.deepEqual(row.calls, [['v1', 8], ['v2', 9]])
  assert.deepEqual(row.pulses, ['error', 'success'])
})

test('after a conflict, a failed refresh blocks the stale revision until new marks arrive', async () => {
  const row = mount({ submit: async () => { throw conflict }, refresh: async () => false })
  row.edit('8')
  row.save()
  await settle()
  row.render()
  assert.equal(row.disabled(), true)
  assert.match(row.description().children, /Reload this test/)
  row.enter()
  assert.deepEqual(row.calls, [['v1', 8]])
  row.render({ submitted_at: 'v2', submitted_marks: 9 })
  assert.equal(row.disabled(), false)
  assert.equal(row.field().value, '9')
})

test('explicit Enter on a blank or incomplete score focuses the field and explains the validation failure', () => {
  for (const value of ['', '.']) {
    const row = mount()
    row.edit(value)
    assert.equal(row.disabled(), true)
    row.document.activeElement = row.document.body
    row.enter()
    row.render()
    assert.equal(row.field()['aria-invalid'], true)
    assert.equal(row.description().children, marksValidator(10)(value).message)
    assert.equal(row.document.activeElement, row.input)
    assert.deepEqual(row.calls, [])
    assert.deepEqual(row.pulses, [])
    row.edit('8')
    assert.equal(row.field()['aria-invalid'], false)
    assert.equal(row.disabled(), false)
  }
})

test('a rejected edit cannot submit the previous number and the next submission clears its error', () => {
  const row = mount()
  row.field().onRejectedValue('Use a number.')
  row.render()
  row.enter()
  assert.equal(row.disabled(), true)
  assert.match(row.description().children, /Re-enter the score/)
  row.render({ submitted_at: 'v2', submitted_marks: 9 })
  assert.equal(row.field()['aria-invalid'], false)
  assert.equal(row.disabled(), false)
  assert.deepEqual(row.calls, [])
})

test('late approval outcomes stay quiet after leaving the route or unmounting the signed-in row', async () => {
  for (const leave of [row => { row.location.hash = '#/classes' }, row => row.unmount(), row => { row.origin.closest = () => ({ hidden: true }) }]) {
    for (const result of ['success', 'error']) {
      const { promise, resolve, reject } = Promise.withResolvers()
      const row = mount({ submit: () => promise })
      row.enter()
      leave(row)
      if (result === 'success') resolve()
      else reject(new Error('Unable to save.'))
      await settle()
      assert.deepEqual(row.pulses, [])
    }
  }
})

test('typing, auto-repeated Enter, input composition and attendance do not vibrate', async () => {
  const row = mount()
  row.edit('8')
  row.enter({ repeat: true })
  row.enter({ nativeEvent: { isComposing: true } })
  row.absent()
  await settle()
  assert.deepEqual(row.pulses, [])
  assert.deepEqual(row.calls, [])
})
