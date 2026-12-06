import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { transformWithOxc } from 'vite'

const source = await readFile(new URL('../src/features/tests/teacher-tests.tsx', import.meta.url), 'utf8')
const transformed = (await transformWithOxc(source, 'teacher-tests.tsx', { jsx: { runtime: 'automatic' } })).code
const executable = transformed
  .replace(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?/g, (_, names, path) => `const { ${names.replace(/\bas\b/g, ':')} } = imports[${JSON.stringify(path)}];`)
  .replace(/import\s*["'][^"']+["'];?/g, '')
  .replace(/export function TeacherTests/, 'function TeacherTests')
  .replace(/export\s*\{\s*TeacherTests\s*\};?/, '')
const jsx = (type, props) => ({ type, props: props ?? {} })
let mobile = false
const specific = {
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
  react: { useRef: () => ({ current: null }), useState: value => [value, () => {}] },
  '../../hooks/use-mobile': { useIsMobile: () => mobile },
  './filters': { pendingByTest: () => new Map(), matchesTest: () => true },
  '../../lib/paginate': { paginate: rows => ({ rows, total: rows.length, pageCount: 1 }) },
  './test-link': { teacherTestPath: id => '/tests/' + id + '/review', duplicateTestPath: id => '/tests/new?copy=' + id },
}
const imports = new Proxy(specific, { get: (values, name) => values[name] ?? new Proxy({}, { get: (_, component) => component }) })
const TeacherTests = vm.runInNewContext(executable + '\nTeacherTests', { imports })
const data = { classes: [], tests: [{ id: 'test-a', title: 'Motion', subject: 'Physics', max_marks: 20,
  published_at: '2026-12-06T00:00:00Z', pending_count: 0, reviewed_count: 0, assignment_count: 1 }] }
function links(node) {
  if (!node || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(links)
  return [...(node.props?.href ? [node.props.href] : []), ...Object.values(node.props ?? {}).flatMap(links)]
}

test('persisted offline teacher overview has summary links and no creation or duplication actions', () => {
  for (mobile of [false, true]) {
    const page = TeacherTests({ data, offline: true, allowLocalDraft: false })
    assert.deepEqual([...new Set(links(page))], ['#/tests/test-a/review'])
  }
})

test('online teacher overview retains creation and duplication actions', () => {
  const page = TeacherTests({ data })
  assert.ok(links(page).includes('#/tests/new'))
  assert.ok(links(page).includes('#/tests/new?copy=test-a'))
})
