import { marksStatus } from '../../domain/classroom.ts'
import type { Assignment, TestSummary } from '../../domain/classroom.ts'

export type TeacherView = 'all' | 'assigned' | 'pending' | 'drafts'
export type StudentView = 'all' | 'open' | 'pending' | 'results'

export function pendingByTest(tests: Pick<TestSummary, 'id' | 'pending_count'>[]) {
  return new Map(tests.filter(test => test.pending_count > 0).map(test => [test.id, test.pending_count]))
}

export function matchesTest(
  test: TestSummary,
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

export function filterStudentTests<T extends {
  test: Pick<TestSummary, 'title' | 'subject'>
  assignment: Pick<Assignment, 'group_label'>
}>(rows: T[], subject: string, search: string) {
  const query = search.trim().toLowerCase()
  if (!subject && !query) return rows
  return rows.filter(({ test, assignment }) =>
    (!subject || test.subject === subject) &&
    [test.title, test.subject, assignment.group_label].some(text => text?.toLowerCase().includes(query)),
  )
}
