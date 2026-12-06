import { test } from 'node:test'
import { equal, deepEqual } from 'node:assert/strict'
import { matchesAssignment, matchesTest, pendingByTest } from '../src/features/tests/filters.ts'

const open = { test_id: 'one', approved_marks: null, submitted_marks: null, absent_at: null }
const pending = { ...open, submitted_marks: 0 }
const approved = { ...pending, approved_marks: 0 }
const absent = { ...open, absent_at: 'today' }
const paper = { id: 'one', title: 'Chapter Three', subject: 'Physics', class_id: 'a', published_at: 'today' }

test('review counts omit tests without pending submissions', () => {
  const counts = pendingByTest([{ id: 'one', pending_count: 2 }, { id: 'two', pending_count: 1 }, { id: 'three', pending_count: 0 }])
  deepEqual([...counts], [['one', 2], ['two', 1]])
})

test('teacher filters combine status, class, and case-insensitive subject or title', () => {
  const counts = pendingByTest([{ id: 'one', pending_count: 1 }])
  equal(matchesTest(paper, 'pending', counts, 'a', ' PHYS '), true)
  equal(matchesTest(paper, 'assigned', counts, 'all', 'three'), true)
  equal(matchesTest(paper, 'pending', counts, 'b', ''), false)
  equal(matchesTest(paper, 'pending', new Map(), 'all', ''), false)
  equal(matchesTest(paper, 'drafts', counts, 'all', ''), false)
  equal(matchesTest({ ...paper, published_at: null }, 'drafts', counts, 'all', ''), true)
})

test('students can find pending and approved zeroes while absences remain in all tests', () => {
  for (const [item, expected] of [[open, 'open'], [pending, 'pending'], [approved, 'results'], [absent, null]]) {
    equal(matchesAssignment(item, 'all'), true)
    for (const view of ['open', 'pending', 'results']) equal(matchesAssignment(item, view), view === expected)
  }
})
