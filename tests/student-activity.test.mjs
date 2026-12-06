import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTestActivity } from '../src/features/tests/student-activity.ts'

test('mobile summary prioritizes outstanding marks and omits zero-count details', () => {
  assert.deepEqual(nextTestActivity({ open: 2, pending: 0, results: 1 }), {
    view: 'open', count: 2, label: 'Awaiting your marks', detail: '1 approved',
  })
  assert.equal(nextTestActivity({ open: 1, pending: 2, results: 1 }).detail, '2 in review · 1 approved')
  assert.equal(nextTestActivity({ open: 1, pending: 0, results: 0 }).view, 'open')
})
test('summary follows review, approved and no actionable activity states', () => {
  assert.equal(nextTestActivity({ open: 0, pending: 2, results: 1 }).view, 'pending')
  assert.equal(nextTestActivity({ open: 0, pending: 0, results: 1 }).label, 'Approved result')
  assert.equal(nextTestActivity({ open: 0, pending: 0, results: 3 }).count, 3)
  assert.equal(nextTestActivity({ open: 0, pending: 0, results: 0 }), null)
})
