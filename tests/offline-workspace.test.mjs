import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { transformWithOxc } from 'vite'

const source = await readFile(new URL('../src/offline/offline-workspace.tsx', import.meta.url), 'utf8')
const transformed = (await transformWithOxc(source, 'offline-workspace.tsx', { jsx: { runtime: 'automatic' } })).code
const executable = transformed
  .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g, (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
  .replace(/export function OfflineWorkspace/, 'function OfflineWorkspace')
  .replace(/export\s*\{\s*OfflineWorkspace\s*\};?/, '')
const jsx = (type, props) => ({ type, props: props ?? {} })
const imports = new Proxy({ 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
  '../features/classes/student-record': { studentPath: id => '/students/' + id } }, {
  get: (values, name) => values[name] ?? new Proxy({}, { get: (_, component) => component }),
})
const OfflineWorkspace = vm.runInNewContext(executable + '\nOfflineWorkspace', { imports })
const library = { type: 'saved-library' }
const props = { userId: 'teacher-a', data: null, teacher: false, profileSettings: null, library }

test('saved library remains reachable when classroom metadata has expired', () => {
  const page = OfflineWorkspace({ ...props, route: '/library' })
  assert.equal(page.props.children, library)
})

test('missing classroom overview provides a route to independent saved library copies', () => {
  const page = OfflineWorkspace({ ...props, route: '/my-tests' })
  assert.equal(page.props.action.props.href, '#/library')
  assert.equal(page.props.action.props.children, 'Open offline library')
})

test('teacher list stays rich while persisted offline mode suppresses local drafts', () => {
  const page = OfflineWorkspace({ ...props, teacher: true, data: { tests: [] }, route: '/tests', allowLocalDraft: false })
  assert.equal(page.type, 'TeacherTests')
  assert.equal(page.props.offline, true)
  assert.equal(page.props.allowLocalDraft, false)
  assert.equal('client' in page.props, false)
})

test('classes use the normal directory with offline headings', () => {
  const page = OfflineWorkspace({ ...props, teacher: true, data: { tests: [] }, route: '/classes' })
  assert.equal(page.type, 'Classes')
  assert.equal(page.props.offline, true)
  assert.equal('client' in page.props, false)
})

test('a saved roster never presents missing student assignment history as zero results', () => {
  const options = { ...props, teacher: true, route: '/students/s', data: {
    classes: [], tests: [], memberships: [{ role: 'student', user_id: 's', display_name: 'Sam' }],
  } }
  const incomplete = OfflineWorkspace(options)
  assert.equal(incomplete.type, 'PageState')
  assert.equal(incomplete.props.title, 'Sam')
  assert.match(incomplete.props.description, /Reconnect/)
  assert.equal(incomplete.props.action.props.href, '#/classes')
  const loaded = OfflineWorkspace({ ...options, loadedStudentRecord: true })
  assert.equal(loaded.type, 'OfflineStudentRecord')
  assert.equal(loaded.props.id, 's')
})

test('offline student details lead back to the roster without guessing between classes', () => {
  const classesForStudent = [{ id: 'a' }, { id: 'b' }]
  const memberships = classesForStudent.map(group => ({ class_id: group.id, role: 'student', user_id: 's' }))
  const open = classes => OfflineWorkspace({ ...props, teacher: true, route: '/students/s',
    data: { classes, tests: [], memberships } })
  assert.equal(open(classesForStudent.slice(0, 1)).props.action.props.href, '#/classes/a')
  assert.equal(open(classesForStudent).props.action.props.href, '#/classes')
})
