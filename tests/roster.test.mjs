import { deepEqual, equal } from 'node:assert/strict'
import { test } from 'node:test'
import { classStudentCounts, rosterPage } from '../src/features/classes/roster.ts'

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
  countsByStudent: new Map(),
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
  const countsByStudent = classStudentCounts(assignments, [{ id: 'published', max_marks: 20 }, { id: 'second-published', max_marks: 80 }])
  deepEqual(countsByStudent.get('pending'), { assigned: 2, pending: 1, overall: null })
  deepEqual(countsByStudent.get('absent'), { assigned: 1, pending: 0, overall: null })
  deepEqual(countsByStudent.get('approved').overall, { percentage: 0, grade: 'U' })
  equal(countsByStudent.has('other-class'), false)

  for (const [filter, expected] of [
    ['pending', ['pending']],
    ['assigned', ['pending', 'approved', 'absent', 'open']],
    ['unassigned', ['other-class', 'draft']],
  ]) {
    const result = rosterPage({ ...inputs, students, countsByStudent, filter })
    deepEqual(result.rows.map((row) => row.user_id), expected)
  }
})

test('roster grades use approved points from this class only', () => {
  const rows = [
    assignment('a', { approved_marks: 20 }),
    assignment('a', { test_id: 'second', approved_marks: 60 }),
    assignment('a', { test_id: 'absent', approved_marks: 12, absent_at: 'today' }),
    assignment('a', { test_id: 'pending', submitted_marks: 8 }),
    assignment('a', { test_id: 'another-class', approved_marks: 0 }),
  ]
  const tests = [['published', 20], ['second', 80], ['absent', 20], ['pending', 10]]
    .map(([id, max_marks]) => ({ id, max_marks }))
  deepEqual(classStudentCounts(rows, tests).get('a').overall, { percentage: 80, grade: 'B+' })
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
