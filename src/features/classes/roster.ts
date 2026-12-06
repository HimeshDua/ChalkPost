import { paginate } from '../../lib/paginate.ts'
import { marksStatus } from '../../domain/classroom.ts'
import type { Assignment, Membership, StudentLogin } from '../../domain/classroom.ts'

export type RosterFilter = 'all' | 'pending' | 'assigned' | 'unassigned'

export function rosterPage({
  students,
  studentLogins,
  assignments,
  assignedTests,
  search,
  filter,
  page,
}: {
  students: Membership[]
  studentLogins: Map<string, StudentLogin>
  assignments: Assignment[]
  assignedTests: Set<string>
  search: string
  filter: RosterFilter
  page: number
}) {
  const assignedStudents = new Set<string>()
  const pendingStudents = new Set<string>()
  for (const assignment of assignments) {
    if (!assignedTests.has(assignment.test_id)) continue
    assignedStudents.add(assignment.student_id)
    if (marksStatus(assignment) === 'Pending review') pendingStudents.add(assignment.student_id)
  }

  const query = search.trim().toLocaleLowerCase()
  const filtered = students.filter((student): boolean => {
    const login = studentLogins.get(student.user_id)?.username ?? ''
    const searchable = `${student.display_name} ${login}`.toLocaleLowerCase()
    if (!searchable.includes(query)) return false

    switch (filter) {
      case 'all': return true
      case 'pending': return pendingStudents.has(student.user_id)
      case 'assigned': return assignedStudents.has(student.user_id)
      case 'unassigned': return !assignedStudents.has(student.user_id)
    }
  })
  filtered.sort((a, b) => a.display_name.localeCompare(b.display_name, undefined, { sensitivity: 'base' }))

  return paginate(filtered, page)
}
