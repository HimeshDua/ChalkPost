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
    const events = assignedDate ? [{
      id: `assigned:${test.id}:${assignedDate}`,
      testId: test.id,
      title: 'New test assigned',
      detail: test.title,
      date: assignedDate,
    }] : []
    if (assignment.absent_at === null && assignment.approved_marks !== null && assignment.approved_at) {
      events.push({
        id: `approved:${test.id}:${assignment.approved_at}`,
        testId: test.id,
        title: 'Marks approved',
        detail: `${test.title} · ${assignment.approved_marks} / ${test.max_marks} marks`,
        date: assignment.approved_at,
      })
    }
    return events
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id))
  return { record, assigned, notifications }
}
