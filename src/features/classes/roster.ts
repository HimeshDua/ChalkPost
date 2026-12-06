import { paginate } from '../../lib/paginate.ts'
import { marksStatus } from '../../domain/classroom.ts'
import { aggregateGrades } from './student-record.ts'
import type { Assignment, Membership, StudentLogin, Test } from '../../domain/classroom.ts'

export type RosterFilter = 'all' | 'pending' | 'assigned' | 'unassigned'

export type StudentCounts = {
  assigned: number
  pending: number
  overall: ReturnType<typeof aggregateGrades>['overall']
}

export function classStudentCounts(assignments: Assignment[], tests: Pick<Test, 'id' | 'max_marks'>[]) {
  const maxima = new Map(tests.map(test => [test.id, test.max_marks]))
  const scores = new Map<string, { marks: number; maximum: number }[]>()
  const countsByStudent = new Map<string, StudentCounts>()
  for (const assignment of assignments) {
    const maximum = maxima.get(assignment.test_id)
    if (maximum === undefined) continue
    const counts = countsByStudent.get(assignment.student_id) ?? { assigned: 0, pending: 0, overall: null }
    counts.assigned++
    if (marksStatus(assignment) === 'Pending review') counts.pending++
    if (assignment.approved_marks !== null && assignment.absent_at === null) {
      const approved = scores.get(assignment.student_id) ?? []
      approved.push({ marks: assignment.approved_marks, maximum })
      scores.set(assignment.student_id, approved)
    }
    countsByStudent.set(assignment.student_id, counts)
  }
  for (const [id, approved] of scores) countsByStudent.get(id)!.overall = aggregateGrades(approved).overall
  return countsByStudent
}

export function rosterPage({
  students,
  studentLogins,
  countsByStudent,
  search,
  filter,
  page,
}: {
  students: Membership[]
  studentLogins: Map<string, StudentLogin>
  countsByStudent: Map<string, StudentCounts>
  search: string
  filter: RosterFilter
  page: number
}) {
  const query = search.trim().toLocaleLowerCase()
  const filtered = students.filter((student): boolean => {
    const login = studentLogins.get(student.user_id)?.username ?? ''
    const searchable = `${student.display_name} ${login}`.toLocaleLowerCase()
    if (!searchable.includes(query)) return false

    switch (filter) {
      case 'all': return true
      case 'pending': return (countsByStudent.get(student.user_id)?.pending ?? 0) > 0
      case 'assigned': return countsByStudent.has(student.user_id)
      case 'unassigned': return !countsByStudent.has(student.user_id)
    }
  })
  filtered.sort((a, b) => a.display_name.localeCompare(b.display_name, undefined, { sensitivity: 'base' }))

  return paginate(filtered, page)
}
