import { equal, deepEqual } from 'node:assert/strict'
import { test } from 'node:test'
import { performanceSummary, resultRows, resultsCsv } from '../src/features/tests/result-report.ts'

const tests = [
  { id: 'a', class_id: 'class', title: 'Math', subject: 'Math', max_marks: 50 },
  { id: 'b', class_id: 'class', title: 'Science', subject: 'Science', max_marks: 100 },
]
const assignment = (test_id, student_id, approved_marks, extra = {}) => ({
  test_id, student_id, approved_marks, submitted_marks: null, absent_at: null, ...extra,
})

test('class performance normalizes test maxima and excludes absent, pending and unrelated results', () => {
  const summary = performanceSummary([
    assignment('a', 'one', 40), assignment('b', 'two', 0),
    assignment('a', 'three', null, { submitted_marks: 45 }),
    assignment('b', 'four', null, { absent_at: '2026-12-06' }),
    assignment('other', 'one', 100),
  ], tests)
  equal(summary.average, 40)
  equal(summary.passRate, 50)
  equal(summary.approved, 2)
  equal(summary.assigned, 4)
  equal(summary.absent, 1)
  equal(summary.pending, 1)
  deepEqual(summary.bands.map(band => band.count), [1, 0, 0, 1])
  equal(performanceSummary([], tests).average, null)
})

test('chart buckets run lowest to highest and include scores on each boundary exactly once', () => {
  const scores = [0, 39.99, 40, 59.99, 60, 79.99, 80, 90, 100]
  const rows = scores.map((marks, index) => assignment('b', String(index), marks))
  const { bands } = performanceSummary(rows, tests)
  deepEqual(bands.map(({ axisLabel, count }) => [axisLabel, count]), [
    ['<40%', 2], ['40–<60%', 2], ['60–<80%', 2], ['80%+', 3],
  ])
})

test('exports show zero marks but leave pending and absent grades empty', () => {
  const rows = resultRows({
    assignments: [assignment('a', 'zero', 0), assignment('a', 'pending', null, { submitted_marks: 30 }), assignment('a', 'absent', null, { absent_at: '2026-12-06' })],
    memberships: [
      { class_id: 'class', user_id: 'zero', display_name: 'Zero' },
      { class_id: 'class', user_id: 'pending', display_name: 'Pending' },
    ],
  }, tests)
  equal(rows.find(row => row.studentId === 'zero').marks, 0)
  equal(rows.find(row => row.studentId === 'zero').grade, 'U')
  equal(rows.find(row => row.studentId === 'pending').percentage, null)
  equal(rows.find(row => row.studentId === 'absent').grade, '')
})

test('CSV preserves Unicode and escapes formulas, quotes and multiline names', () => {
  const csv = resultsCsv([{ student: '=1+1,"علی"\nName', studentId: 'id', test: '@formula', subject: 'Math', status: 'Approved', marks: 0, maximum: 100, percentage: 0, grade: 'U' }])
  equal(csv.startsWith('\uFEFF'), true)
  equal(csv.includes('"\'=1+1,""علی""\nName"'), true)
  equal(csv.includes('"\'@formula"'), true)
  equal(csv.includes('"0","100","0"'), true)
})
