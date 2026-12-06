import type { ClassroomData } from '../../domain/classroom.ts'
import { studentRecord } from '../classes/student-record.ts'

export function studentDashboard(data: ClassroomData, studentId: string) {
  const record = studentRecord(data, studentId, false)
  const tests = new Map(data.tests.map(test => [test.id, test]))
  const assigned = (record?.history ?? []).flatMap(row => {
    const test = tests.get(row.id)
    return test ? [{ test, assignment: row.assignment }] : []
  })
  const notifications = assigned.flatMap(({ test, assignment }) => {
    const assignedDate = test.published_at
    const events: StudentNotification[] = assignedDate ? [{
      id: `assigned:${test.id}:${assignedDate}`,
      testId: test.id,
      testTitle: test.title,
      subject: test.subject,
      kind: 'assigned',
      title: 'New test assigned',
      detail: test.title,
      date: assignedDate,
    }] : []
    if (assignment.absent_at === null && assignment.approved_marks !== null && assignment.approved_at) {
      events.push({
        id: `approved:${test.id}:${assignment.approved_at}`,
        testId: test.id,
        testTitle: test.title,
        subject: test.subject,
        kind: 'approved',
        marks: assignment.approved_marks,
        maximum: test.max_marks,
        title: 'Marks approved',
        detail: `${test.title} · ${assignment.approved_marks} / ${test.max_marks} marks`,
        date: assignment.approved_at,
      })
    }
    return events
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id))
  return { record, assigned, notifications }
}

type StudentNotification = {
  id: string
  testId: string
  testTitle: string
  subject: string
  title: string
  detail: string
  date: string
} & (
  | { kind: 'assigned' }
  | { kind: 'approved'; marks: number; maximum: number }
)

export function notificationDays(items: StudentNotification[], readToExclude?: ReadonlySet<string>) {
  const format = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })
  const groups = new Map<string, StudentNotification[]>()
  for (const item of items) {
    if (readToExclude?.has(item.id)) continue
    const day = format.format(new Date(item.date))
    const group = groups.get(day)
    if (group) group.push(item)
    else groups.set(day, [item])
  }
  return Array.from(groups)
}
