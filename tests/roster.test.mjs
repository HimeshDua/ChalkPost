import { deepEqual, equal } from 'node:assert/strict'
import { test } from 'node:test'
import { rosterPage } from '../src/features/classes/roster.ts'

const student = (id, name) => ({
  class_id: 'class',
  user_id: id,
  role: 'student',
  display_name: name,
})

const assignment = (id, fields = {}) => ({
  group_id: null,
  group_label: null,
  group_kind: null,
  test_id: 'published',
  student_id: id,
  submitted_marks: null,
  approved_marks: null,
  submitted_at: null,
  approved_at: null,
  absent_at: null,
  ...fields,
})

const inputs = {
  students: [],
  studentLogins: new Map(),
  assignments: [],
  assignedTests: new Set(['published']),
  search: '',
  filter: 'all',
  page: 1,
}

test('search matches names and logins regardless of case', () => {
  const students = [student('a', 'Amira Khan'), student('b', 'Bilal')]
  const studentLogins = new Map([['b', {
    student_id: 'b',
    username: 'B17.class',
    can_manage: false,
    can_reset_password: false,
  }]])

  for (const [search, expected] of [[' KHAN ', 'a'], ['b17.CLASS', 'b']]) {
    const result = rosterPage({ ...inputs, students, studentLogins, search })
    deepEqual(result.rows.map((row) => row.user_id), [expected])
  }
})

test('roster filters use assignments from the published class tests', () => {
  const students = [
    student('pending', 'Amira'),
    student('approved', 'Bilal'),
    student('absent', 'Hana'),
    student('open', 'Leila'),
    student('other-class', 'Omar'),
    student('draft', 'Zara'),
  ]
  const assignments = [
    assignment('pending', { submitted_marks: 0 }),
    assignment('pending', { test_id: 'second-published' }),
    assignment('approved', { submitted_marks: 0, approved_marks: 0 }),
    assignment('absent', { submitted_marks: 0, absent_at: 'today' }),
    assignment('open'),
    assignment('other-class', { test_id: 'other-class-test', submitted_marks: 3 }),
    assignment('draft', { test_id: 'draft-test', submitted_marks: 3 }),
  ]
  const assignedTests = new Set(['published', 'second-published'])

  for (const [filter, expected] of [
    ['pending', ['pending']],
    ['assigned', ['pending', 'approved', 'absent', 'open']],
    ['unassigned', ['other-class', 'draft']],
  ]) {
    const result = rosterPage({ ...inputs, students, assignments, assignedTests, filter })
    deepEqual(result.rows.map((row) => row.user_id), expected)
  }
})

test('pagination sorts before slicing and clamps the requested page', () => {
  const students = [
    student('l', 'Lina'), student('j', 'Junaid'), student('i', 'Iqra'), student('h', 'Hana'),
    student('g', 'Gul'), student('f', 'Farah'), student('e', 'Emad'), student('d', 'Dania'),
    student('c', 'Chanda'), student('b', 'Bilal'), student('a', 'amira'), student('a2', 'Amira'),
  ]
  const first = rosterPage({ ...inputs, students, page: 0 })
  deepEqual(first.rows.map((row) => row.user_id), ['a', 'a2', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
  deepEqual([first.page, first.pageCount, first.start, first.end, first.total], [1, 2, 1, 10, 12])

  const last = rosterPage({ ...inputs, students, page: 99 })
  deepEqual(last.rows.map((row) => row.user_id), ['j', 'l'])
  deepEqual([last.page, last.pageCount, last.start, last.end], [2, 2, 11, 12])
  equal(students[0].user_id, 'l')
})

test('the page adjusts when a filter narrows the results', () => {
  const students = [student('a', 'Amira'), student('b', 'Bilal')]
  const result = rosterPage({ ...inputs, students, page: 2, search: 'not enrolled' })
  deepEqual(result, { rows: [], total: 0, page: 1, pageCount: 1, start: 0, end: 0 })
})
