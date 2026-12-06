import assert from 'node:assert/strict'
import test from 'node:test'
import { aggregateGrades, studentPath, studentRecord } from '../src/features/classes/student-record.ts'
import { workspaceData } from '../src/app/workspace-data.ts'
import { destinations } from '../src/app/destinations.ts'

const data = {
  classes: [{ id: 'a', name: 'Math' }, { id: 'b', name: 'Science' }, { id: 'c', name: 'Private' }],
  memberships: [
    ...['a', 'b'].map(class_id => ({ class_id, user_id: 't', role: 'teacher', display_name: 'Teacher' })),
    ...['a', 'b', 'c'].map(class_id => ({ class_id, user_id: 's', role: 'student', display_name: 'Sam' })),
    { class_id: 'c', user_id: 'other', role: 'student', display_name: 'Private student' },
  ],
  profiles: [{ user_id: 'other', display_name: 'Hidden' }],
  tests: ['zero', 'full', 'pending', 'absent', 'draft', 'private', 'peer'].map((id, i) => ({
    id, title: id, subject: 'Math', max_marks: i === 1 ? 80 : 20,
    class_id: id === 'private' ? 'c' : i === 1 ? 'b' : 'a',
    published_at: id === 'draft' ? null : '2026-01-0' + (i + 1),
  })),
  assignments: ['zero', 'full', 'pending', 'absent', 'draft', 'private', 'peer'].map((test_id, i) => ({
    test_id, student_id: test_id === 'peer' ? 'other' : 's',
    approved_marks: [0, 80, null, null, 20, 20, 20][i],
    submitted_marks: i === 2 ? 18 : null, absent_at: i === 3 ? '2026-01-05' : null,
  })),
}

test('overall grade weights approved marks, including zero, across visible classes', () => {
  const scoped = workspaceData(data, 't', true)
  const result = studentRecord(scoped, 's', true)
  assert.deepEqual(result.overall, { percentage: 80, grade: 'B+' })
  assert.deepEqual(result.history.map(row => row.id), ['absent', 'pending', 'full', 'zero'])
  assert.deepEqual(result.scores.map(row => row.id), ['zero', 'full'])
  assert.equal(result.scores[0].href, '#/tests/zero/review')
  assert.deepEqual(result.classes.map(c => c.teachers), [['Teacher'], ['Teacher']])
  assert.equal(studentRecord(scoped, 'other', true), null)
  assert.deepEqual(destinations(scoped, true).filter(p => p.href.startsWith('/students/')).map(p => p.href), [studentPath('s')])
})

test('student view links only to own assigned tests and hides peer records', () => {
  const scoped = workspaceData(data, 's', false)
  assert.equal(studentRecord(scoped, 'other', false), null)
  assert.equal(studentRecord(scoped, 's', false).scores[0].href, '#/my-tests/zero')
  assert.equal(destinations(scoped, false).some(p => p.href.startsWith('/students/')), false)
})

test('no approved work has no grade, and decimal marks sum exactly', () => {
  const scoped = workspaceData(data, 't', true)
  assert.equal(studentRecord({ ...scoped, assignments: [] }, 's', true).overall, null)
  const assignments = scoped.assignments.slice(0, 2).map((a, i) => ({ ...a, approved_marks: [0.1, 0.2][i] }))
  assert.equal(studentRecord({ ...scoped, assignments }, 's', true).earned, 0.3)
})

test('subject and overall totals round halfway scores at the same grade boundary', () => {
  const result = aggregateGrades([{ marks: 0.01, maximum: 100 }, { marks: 79.98, maximum: 100 }])
  assert.deepEqual(result, { earned: 79.99, possible: 200, overall: { percentage: 40, grade: 'D' } })
})
