import { workspaceData } from '../src/app/workspace-data.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { breadcrumbParents, destinations, searchDestinations, studentReviewRedirect } from '../src/app/destinations.ts'

const data = {
  profiles: [],
  classes: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ],
  memberships: [
    { user_id: 'teacher', class_id: 'a', role: 'teacher' },
    { user_id: 'teacher', class_id: 'b', role: 'student' },
    { user_id: 'student', class_id: 'a', role: 'student' },
  ],
  tests: [
    { id: 'one', class_id: 'a', title: 'Geometry', published_at: 'today' },
    { id: 'two', class_id: 'a', title: 'Fractions', published_at: null },
    { id: 'three', class_id: 'b', title: 'Reading', published_at: 'today' },
    { id: 'four', class_id: 'a', title: 'Writing', published_at: 'today' },
  ],
  assignments: [
    { student_id: 'student', test_id: 'one' },
    { student_id: 'peer', test_id: 'four' },
  ],
}
const links = (id, teacher) =>
  destinations(workspaceData(data, id, teacher), teacher).map(item => item.href)

test('teacher search separates roster, review and draft destinations by teaching membership', () => {
  assert.deepEqual(links('teacher', true), [
    '/tests',
    '/tests/new',
    '/classes',
    '/library',
    '/providers',
    '/classes/a',
    '/profile',
    '/tests/one/review',
    '/tests/two/edit',
    '/tests/four/review',
    '/students/student',
  ])
})
test('student search only includes their own published assignments', () => {
  assert.deepEqual(links('student', false), ['/my-tests', '/my-progress', '/profile', '/my-tests/one'])
})
test('search groups shortcuts before records and matches words across fields in any order', () => {
  const pages = destinations(workspaceData(data, 'teacher', true), true)
  const search = query => searchDestinations(pages, query).map(page => page.href)
  assert.deepEqual(search('  DRAFT   fractions '), ['/tests/two/edit'])
  assert.deepEqual(search('student A'), ['/students/student'])
  assert.deepEqual(search('unknown'), [])
  assert.deepEqual(search(''), [
    '/tests', '/tests/new', '/classes', '/library', '/providers', '/profile',
    '/classes/a', '/tests/one/review', '/tests/two/edit', '/tests/four/review', '/students/student',
  ])
})
test('search carries the saved class and student avatars only for visible destinations', () => {
  const scoped = workspaceData(data, 'teacher', true)
  const pages = destinations({ ...scoped, classes: [{ ...scoped.classes[0], avatar_key: 'oak' }],
    profiles: [{ user_id: 'student', avatar_key: 'fox' }, { user_id: 'peer', avatar_key: 'owl' }] }, true)
  assert.equal(pages.find(p => p.href === '/classes/a').classroom.avatar_key, 'oak')
  assert.equal(pages.find(p => p.href === '/students/student').avatar, 'fox')
  assert.equal(pages.some(p => p.avatar === 'owl'), false)
})
test('after sign-in a review URL opens only the assigned student view', () => {
  const path = '/tests/one/review'
  const student = workspaceData(data, 'student', false)
  assert.equal(studentReviewRedirect(path, null, false), null)
  assert.equal(studentReviewRedirect(path, student, false), '/my-tests/one')
  assert.equal(studentReviewRedirect(path, workspaceData(data, 'teacher', true), true), null)
  for (const other of ['/my-tests/one', '/tests/one/edit', '/tests/two/review', '/tests/three/review', '/tests/four/review']) {
    assert.equal(studentReviewRedirect(other, student, false), null)
  }
})
test('loading and unassigned accounts have no classroom shortcuts', () => {
  assert.deepEqual(links('unknown', false), ['/profile'])
  assert.deepEqual(
    destinations(null, true).map(item => item.href),
    ['/profile'],
  )
})

test('direct student pages receive only published tests assigned in their own class', () => {
  const extra = ['two', 'three'].map(test_id => ({ student_id: 'student', test_id }))
  const scoped = workspaceData(
    { ...data, assignments: [...data.assignments, ...extra] },
    'student',
    false,
  )
  assert.deepEqual(
    scoped.tests.map(test => test.id),
    ['one'],
  )
  assert.deepEqual(scoped.assignments, [{ student_id: 'student', test_id: 'one' }])
  assert.deepEqual(
    scoped.memberships.map(member => member.user_id),
    ['student'],
  )
})

test('teacher pages exclude classes where the same account is a student', () => {
  const scoped = workspaceData(data, 'teacher', true)
  assert.deepEqual(
    scoped.classes.map(group => group.id),
    ['a'],
  )
  assert.deepEqual(
    scoped.tests.map(test => test.id),
    ['one', 'two', 'four'],
  )
})

test('header links use visible parents and avoid guessing a shared student roster', () => {
  const pages = destinations(data, true)
  const parents = (path, source = data) => breadcrumbParents(path, pages, source).map(p => p.href)
  assert.deepEqual(parents('/tests/one/review'), ['/tests'])
  assert.deepEqual(parents('/tests/new'), ['/tests'])
  assert.deepEqual(parents('/tests/new?copy=one'), ['/tests'])
  assert.deepEqual(parents('/classes'), [])
  assert.deepEqual(parents('/students/student'), ['/classes', '/classes/a'])
  assert.deepEqual(parents('/students/unknown'), ['/classes'])
  const shared = { ...data, memberships: [...data.memberships, { role: 'student', user_id: 'student', class_id: 'b' }] }
  assert.deepEqual(parents('/students/student', shared), ['/classes'])
  assert.deepEqual(breadcrumbParents('/my-tests/one', destinations(data, false), data).map(p => p.href), ['/my-tests'])
})
