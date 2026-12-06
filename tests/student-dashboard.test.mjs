import assert from 'node:assert/strict'
import test from 'node:test'
import { studentDashboard } from '../src/features/tests/student-dashboard.ts'

const fixture = {
  classes: [{ id: 'class', name: 'Class' }],
  memberships: [{ class_id: 'class', user_id: 'student', role: 'student', display_name: 'Sam' }],
  profiles: [],
  tests: ['approved', 'pending', 'absent', 'draft', 'peer', 'outside'].map(id => ({
    id, class_id: id === 'outside' ? 'outside' : 'class', title: id, subject: 'Math',
    max_marks: 20, questions: [], published_at: id === 'draft' ? null : '2026-12-01T10:00:00Z',
  })),
  assignments: ['approved', 'pending', 'absent', 'draft', 'peer', 'outside'].map(id => ({
    test_id: id, student_id: id === 'peer' ? 'other' : 'student',
    submitted_marks: id === 'pending' ? 18 : null,
    approved_marks: id === 'approved' || id === 'absent' ? 0 : null,
    approved_at: id === 'approved' || id === 'absent' ? '2026-12-03T10:00:00Z' : null,
    absent_at: id === 'absent' ? '2026-12-02T10:00:00Z' : null,
  })),
}

test('dashboard only includes published tests assigned to the student in their classes', () => {
  const dashboard = studentDashboard(fixture, 'student')
  assert.deepEqual(dashboard.assigned.map(row => row.test.id).sort(), ['absent', 'approved', 'pending'])
  assert.deepEqual(dashboard.record.scores.map(row => row.id), ['approved'])
  assert.equal(dashboard.record.overall.percentage, 0)
  assert.deepEqual(studentDashboard(fixture, 'other').assigned, [])
})

test('approval notifications include zero marks and sort above earlier assignments', () => {
  const { notifications } = studentDashboard(fixture, 'student')
  assert.equal(notifications.length, 4)
  assert.equal(notifications[0].title, 'Marks approved')
  assert.equal(notifications[0].detail, 'approved · 0 / 20 marks')
  assert.equal(notifications.filter(item => item.title === 'New test assigned').length, 3)
  assert.equal(notifications.some(item => item.id.startsWith('approved:absent:')), false)
})
