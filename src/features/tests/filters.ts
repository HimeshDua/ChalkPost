import { marksStatus } from '../../domain/classroom.ts'
import type { Assignment, Test } from '../../domain/classroom.ts'

export type TeacherView = 'all' | 'assigned' | 'pending' | 'drafts'
export type StudentView = 'all' | 'open' | 'pending' | 'results'

export function pendingByTest(assignments: Assignment[]) {
  const counts = new Map<string, number>()
  for (const item of assignments) {
    if (marksStatus(item) === 'Pending review') {
      counts.set(item.test_id, (counts.get(item.test_id) ?? 0) + 1)
    }
  }
  return counts
}

export function matchesTest(
  test: Test,
  view: TeacherView,
  pending: Map<string, number>,
  classId: string,
  search: string,
) {
  if (classId !== 'all' && test.class_id !== classId) return false
  if (view === 'assigned' && !test.published_at) return false
  if (view === 'drafts' && test.published_at) return false
  if (view === 'pending' && !pending.has(test.id)) return false
  return [test.title, test.subject].some(value =>
    value.toLowerCase().includes(search.trim().toLowerCase()),
  )
}

export function matchesAssignment(item: Assignment, view: StudentView) {
  if (view === 'all') return true
  const labels = { open: 'Awaiting marks', pending: 'Pending review', results: 'Approved' }
  return marksStatus(item) === labels[view]
}
