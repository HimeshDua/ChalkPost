import { deepEqual, equal } from 'node:assert/strict'
import { test } from 'node:test'
import { gradeResult, marksStatus } from '../src/domain/classroom.ts'

test('assigns the Sindh grade at each lower threshold', () => {
  const thresholds = [
    [96, 'A++'], [91, 'A+'], [86, 'A'], [81, 'B++'], [76, 'B+'],
    [71, 'B'], [61, 'C+'], [51, 'C'], [40, 'D'], [39.99, 'U'],
  ]
  for (const [percentage, grade] of thresholds) {
    deepEqual(gradeResult(percentage, 100), { percentage, grade })
  }
  deepEqual(gradeResult(18, 25), { percentage: 72, grade: 'B' })
})

test('treats zero as an entered or approved mark', () => {
  const assignment = {
    test_id: 'test',
    student_id: 'student',
    submitted_marks: null,
    approved_marks: null,
    submitted_at: null,
    approved_at: null,
    absent_at: null,
  }
  equal(marksStatus(assignment), 'Awaiting marks')
  equal(marksStatus({ ...assignment, submitted_marks: 0 }), 'Pending review')
  equal(marksStatus({ ...assignment, approved_marks: 0 }), 'Approved')
  equal(marksStatus({ ...assignment, submitted_marks: 0, absent_at: '2026-12-05T00:00:00Z' }), 'Absent')
})
