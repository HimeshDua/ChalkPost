import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { setImmediate as settle } from 'node:timers/promises'
import { jsx, jsxs } from 'react/jsx-runtime'
import { transformWithOxc } from 'vite'
import { marksValidator } from '../src/features/tests/validation.ts'
import { groupSchema, visibleGroupErrors } from '../src/features/tests/group-validation.ts'
import { collectFieldErrors } from '../src/lib/field-errors.ts'

async function executable(path) {
  const source = await readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const { code } = await transformWithOxc(source, path, { jsx: { runtime: 'automatic' } })
  return code
    .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g,
      (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
    .replace(/import\s*["'][^"']+["'];?/g, '')
    .replace(/export\s*\{[^}]+\};?/g, '')
    .replace(/export (?=function )/g, '')
}

const [rowCode, studentCode, bulkCode, groupCode, hapticsCode] = await Promise.all([
  executable('features/tests/marks-review.tsx'),
  executable('features/tests/student-tests.tsx'),
  executable('features/tests/bulk-marks.tsx'),
  executable('features/tests/group-marks.tsx'),
  executable('lib/haptics.ts'),
])

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes)
  return node?.props ? [node, ...nodes(node.props.children)] : []
}

function mockImports(overrides) {
  return new Proxy(overrides, { get: (target, path) => target[path] ?? new Proxy({}, { get: (_, name) => name }) })
}

function componentState() {
  const hooks = []
  let cursor = 0
  return {
    reset: () => { cursor = 0 },
    react: {
      useState(initial) {
        const index = cursor++
        if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
        return [hooks[index], value => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }]
      },
      useRef(initial) {
        const index = cursor++
        hooks[index] ??= { current: initial }
        return hooks[index]
      },
      useMemo: fn => fn(),
      useEffect() {},
    },
  }
}

function browser(pulses, document, location) {
  const context = vm.createContext({
    document,
    window: { location, matchMedia: () => ({ matches: false }) },
    navigator: { vibrate: pattern => pulses.push(typeof pattern === 'number' ? 'success' : 'error') },
    requestAnimationFrame: fn => fn(),
  })
  const haptics = vm.runInContext('(() => {' + hapticsCode + '\nreturn { feedbackForAction, outcomeFeedback } })()', context)
  return { context, haptics }
}

// Run the real row handlers with the classroom write, focus and haptics as observable boundaries.
function mount({ submit = async () => {}, attendance = async () => {}, refresh = async () => true } = {}) {
  const calls = [], pulses = [], conflicts = []
  const state = componentState()
  let tree
  let assignment = { student_id: 'sam', test_id: 'quiz', submitted_at: 'v1', submitted_marks: 7, approved_marks: null, absent_at: null }
  const imports = mockImports({
    'react/jsx-runtime': { jsx, jsxs },
    react: state.react,
    '../../components/workspace-notifications': { useWorkspaceToast: () => ({ loading() {}, success() {}, error() {} }) },
    './validation': { marksValidator },
    '../../data/backend': {
      approveMarks: (_client, snapshot, score) => {
        calls.push([snapshot.submitted_at, score])
        return submit()
      },
      needsAssignmentRefresh: error => error?.code === '40001',
      errorMessage: error => error.message,
      setAssignmentAbsence: attendance,
    },
    '../../domain/classroom': { marksStatus: () => 'Pending review' },
  })

  const location = { hash: '#/tests/quiz' }
  const dom = new Map()
  const document = { visibilityState: 'visible', body: {}, getElementById: id => dom.get(id) ?? null }
  function element(id) {
    const el = { id, isConnected: true, closest: () => null, matches: () => false, focus: () => { document.activeElement = el } }
    dom.set(id, el)
    return el
  }
  const input = element('marks-sam'), next = element('marks-zoe'), origin = element('review-row-sam')
  origin.querySelector = () => null
  const heading = element('marks-heading')
  heading.closest = selector => selector === 'section' ? { querySelectorAll: () => [input, next] } : null
  const { context, haptics } = browser(pulses, document, location)
  imports['../../lib/haptics'] = haptics
  context.imports = imports
  const renderRow = vm.runInContext(rowCode + '\nReviewRow', context)
  input.focus()
  function render(change = {}) {
    assignment = { ...assignment, ...change }
    state.reset()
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
    notice() { return find(node => node.type === 'Notice' && node.props.error) },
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
    assert.deepEqual(row.pulses, ['error'])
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
  assert.deepEqual(row.pulses, ['error'])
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

test('a failed refresh preserves a successful individual approval and advances focus', async () => {
  const row = mount({ refresh: async () => { throw new Error('Refresh failed.') } })
  row.enter()
  await settle()
  row.render()
  assert.deepEqual(row.pulses, ['success'])
  assert.equal(row.document.activeElement, row.next)
  assert.equal(row.notice(), undefined)
})

function mountForm(code, component, { write = async () => {}, refresh = async () => true } = {}) {
  const state = componentState()
  const pulses = [], calls = [], toasts = []
  const assignment = student_id => ({ student_id, test_id: 'quiz', submitted_at: 'v1', submitted_marks: 7, approved_marks: null, absent_at: null })
  const assignments = ['sam', 'zoe'].map(assignment)
  const origin = { isConnected: true, closest: () => null, querySelector: () => null }
  const location = { hash: '#/tests/quiz' }
  const document = { visibilityState: 'visible', getElementById: () => null, querySelector: () => null }
  const toast = Object.fromEntries(['loading', 'success', 'error'].map(kind => [kind, message => toasts.push([kind, message])]))
  let tree
  let score = '7'
  const { context, haptics } = browser(pulses, document, location)
  context.FormData = class { get() { return score } }
  context.crypto = { randomUUID: () => 'group-id' }
  context.HTMLFieldSetElement = class {}
  context.imports = mockImports({
    'react/jsx-runtime': { jsx, jsxs },
    react: state.react,
    '../../components/workspace-notifications': { useWorkspaceToast: () => toast },
    '../../lib/haptics': haptics,
    '../../lib/field-errors': { collectFieldErrors },
    './validation': { marksValidator },
    './group-validation': { groupSchema, visibleGroupErrors },
    '../../data/backend': {
      submitMarks: (_client, id, marks) => { calls.push([id, marks]); return write(id) },
      approveMarks: (_client, row, marks) => { calls.push([row.student_id, marks]); return write(row.student_id) },
      needsAssignmentRefresh: cause => cause === conflict,
      errorMessage: cause => cause.message,
    },
    '../../domain/classroom': { marksStatus: () => 'Pending review' },
  })
  const renderForm = vm.runInContext(code + '\n' + component, context)
  const props = {
    assignment: assignments[0], assignments,
    client: {
      async rpc(name, body) {
        calls.push([name, body.p_marks])
        return { error: await write(name) }
      },
    },
    refresh,
    test: { id: 'quiz', title: 'Quiz', max_marks: 10, questions: [] },
    avatars: new Map(),
    roster: new Map(assignments.map(row => [row.student_id, { display_name: row.student_id }])),
  }
  function render() {
    state.reset()
    tree = renderForm(props)
  }
  render()
  const find = predicate => nodes(tree).find(predicate)?.props
  const fields = {
    edit(id, value) {
      score = value
      find(node => node.props.id === id).onChange({ target: { value } })
      render()
    },
    blur(id) { find(node => node.props.id === id).onBlur({ target: { value: score } }); render() },
  }
  return {
    calls, pulses, toasts, render, find, ...fields,
    async save() {
      await find(node => node.type === 'form').onSubmit({ currentTarget: origin, preventDefault() {} })
      render()
    },
    selectMembers() {
      find(node => node.type === 'Dialog').onOpenChange(true)
      render()
      for (const row of assignments) {
        const option = nodes(tree).find(node => node.type === 'CheckOption' &&
          nodes(node).some(child => child.props.children === row.student_id))
        option.props.onChange(true)
        render()
      }
    },
  }
}

test('student marks signal submit validation, failed writes and successful retries', async () => {
  let first = true
  const form = mountForm(studentCode, 'StudentTest', {
    write: async () => { if (first) { first = false; throw new Error('Unable to save.') } },
    refresh: async () => { throw new Error('Refresh failed.') },
  })
  await form.save()
  form.edit('student-marks', '11')
  form.blur('student-marks')
  assert.deepEqual(form.pulses, [])
  await form.save()
  form.edit('student-marks', '8')
  await form.save()
  await form.save()
  assert.deepEqual(form.calls, [['quiz', 8], ['quiz', 8]])
  assert.deepEqual(form.pulses, ['error', 'error', 'success'])
  assert.deepEqual(form.toasts.map(([kind]) => kind), ['loading', 'error', 'loading', 'success'])
})

test('bulk approval signals a partial failure once and only retries the remaining marks', async () => {
  let interrupted = true
  const form = mountForm(bulkCode, 'BulkMarks', {
    write: async id => {
      if (id === 'zoe' && interrupted) {
        interrupted = false
        throw new Error('Unable to save.')
      }
    },
    refresh: async () => false,
  })
  form.edit('bulk-zoe', '11')
  form.blur('bulk-zoe')
  assert.deepEqual(form.pulses, [])
  await form.save()
  assert.deepEqual(form.calls, [])
  form.edit('bulk-zoe', '6')
  await form.save()
  await form.save()
  assert.deepEqual(form.calls, [['sam', 7], ['zoe', 6], ['zoe', 6]])
  assert.deepEqual(form.pulses, ['error', 'error', 'success'])
  assert.match(form.find(node => node.props.role === 'status').children, /1 result approved. Refresh/)
})

test('group approval keeps the review step quiet and signals the result of the confirmed write', async () => {
  let first = true
  const form = mountForm(groupCode, 'GroupMarks', {
    write: async () => {
      if (first) { first = false; return new Error('Unable to save.') }
    },
    refresh: async () => false,
  })
  form.selectMembers()
  await form.save()
  form.edit('shared-name', 'Lab group')
  form.edit('shared-score', '8')
  await form.save()
  assert.deepEqual(form.pulses, ['error'])
  assert.deepEqual(form.calls, [])
  await form.save()
  await form.save()
  await form.save()
  assert.deepEqual(form.calls, [['approve_group_marks', 8], ['approve_group_marks', 8]])
  assert.deepEqual(form.pulses, ['error', 'error', 'success'])
  assert.deepEqual(form.toasts.map(([kind]) => kind), ['loading', 'error', 'loading', 'success'])
})

test('a failed attendance update gives one error cue', async () => {
  const row = mount({ attendance: async () => { throw new Error('Attendance could not be saved') } })
  row.absent()
  await settle()
  assert.deepEqual(row.pulses, ['error'])
})
