export type Class = { id: string; name: string; avatar_key?: string | null }
export type Membership = {
  class_id: string
  user_id: string
  role: 'teacher' | 'student'
  display_name: string
}
export type Profile = { user_id: string; display_name: string; avatar_key: string }
export type StudentLogin = {
  student_id: string
  username: string | null
  can_manage: boolean
  can_reset_password: boolean
}
export type Question = { text: string }
export type Test = {
  revision: number
  id: string
  class_id: string
  title: string
  subject: string
  questions: Question[]
  max_marks: number
  attempt_count: number | null
  created_at: string
  created_by: string
  draft_student_ids: string[] | null
  published_at: string | null
}
// Older saved team results recorded attribution before question points were supported.
export type GroupAnswer = { question_index: number; student_id: string; points?: number }
export type GroupResult = {
  group_id: string
  label: string
  kind: 'group' | 'team'
  marks: number
  student_ids: string[]
  answers: GroupAnswer[]
  approved_at: string
}
export function sharedLabel(item: Assignment) {
  return item.group_label ? (item.group_kind === 'team' ? 'Team · ' : 'Group · ') + item.group_label : ''
}
export type Assignment = {
  group_id: string | null
  group_label: string | null
  group_kind: 'group' | 'team' | null
  test_id: string
  student_id: string
  submitted_marks: number | null
  approved_marks: number | null
  submitted_at: string | null
  approved_at: string | null
  absent_at: string | null
}
export type TestHeader = Omit<Test, 'questions' | 'draft_student_ids'>
export type TestSummary = TestHeader & {
  recipient_count: number | null
  pending_count: number
  assignment_count: number
  reviewed_count: number
}
export type ClassroomData = {
  classes: Class[]
  memberships: Membership[]
  profiles: Profile[]
  tests: TestSummary[]
  assignments: Assignment[]
}
export type Draft = Pick<Test, 'class_id' | 'title' | 'subject' | 'questions' | 'max_marks' | 'attempt_count'>

export function marksStatus(assignment: Assignment) {
  if (assignment.absent_at !== null) return 'Absent'
  if (assignment.approved_marks !== null) return 'Approved'
  if (assignment.submitted_marks !== null) return 'Pending review'
  return 'Awaiting marks'
}

const gradeThresholds = [
  [96, 'A++'],
  [91, 'A+'],
  [86, 'A'],
  [81, 'B++'],
  [76, 'B+'],
  [71, 'B'],
  [61, 'C+'],
  [51, 'C'],
  [40, 'D'],
] as const

export function gradeResult(marks: number, maximum: number) {
  // Marks have two decimal places. Divide last so exact halfway scores round up.
  const percentage = Math.round(Math.round(marks * 100) * 10_000 / Math.round(maximum * 100)) / 100
  // Use the same capped decimal precision for the grade and displayed percentage.
  const grade = gradeThresholds.find(([threshold]) => percentage >= threshold)?.[1] ?? 'U'
  return { percentage, grade }
}

export function dateLabel(date: string) {
  return new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(date),
  )
}
