import { gradeResult, marksStatus } from '../../domain/classroom.ts'
import type { Assignment, ClassroomData, TestHeader } from '../../domain/classroom.ts'

export function resultRows(data: ClassroomData, tests: TestHeader[]) {
  const byTest = new Map(tests.map(test => [test.id, test]))
  const names = new Map<string, Map<string, string>>()
  for (const member of data.memberships) {
    let roster = names.get(member.class_id)
    if (!roster) {
      roster = new Map()
      names.set(member.class_id, roster)
    }
    roster.set(member.user_id, member.display_name)
  }
  return data.assignments.flatMap(assignment => {
    const test = byTest.get(assignment.test_id)
    if (!test) return []
    const student = names.get(test.class_id)?.get(assignment.student_id)
    const result = assignment.approved_marks !== null && !assignment.absent_at
      ? gradeResult(assignment.approved_marks, test.max_marks) : null
    return [{
      student: student ?? 'Former student',
      studentId: assignment.student_id,
      test: test.title,
      subject: test.subject,
      status: marksStatus(assignment),
      marks: result ? assignment.approved_marks : null,
      maximum: test.max_marks,
      percentage: result?.percentage ?? null,
      grade: result?.grade ?? '',
    }]
  }).sort((a, b) => a.student.localeCompare(b.student) || a.test.localeCompare(b.test))
}

export type ResultRow = ReturnType<typeof resultRows>[number]

export function performanceSummary(assignments: Assignment[], tests: TestHeader[]) {
  const byTest = new Map(tests.map(test => [test.id, test]))
  let approved = 0
  let assigned = 0
  let absent = 0
  let pass = 0
  let pending = 0
  let total = 0
  const bands = [
    { label: 'Below 40%', axisLabel: '<40%', count: 0 },
    { label: '40% to under 60%', axisLabel: '40–<60%', count: 0 },
    { label: '60% to under 80%', axisLabel: '60–<80%', count: 0 },
    { label: '80% and above', axisLabel: '80%+', count: 0 },
  ]
  for (const assignment of assignments) {
    const test = byTest.get(assignment.test_id)
    if (!test) continue
    assigned++
    if (assignment.absent_at !== null) {
      absent++
    } else if (assignment.approved_marks !== null) {
      approved++
      const percentage = gradeResult(assignment.approved_marks, test.max_marks).percentage
      total += percentage
      if (percentage >= 40) pass++
      const band = percentage < 40 ? 0 : percentage < 60 ? 1 : percentage < 80 ? 2 : 3
      bands[band].count++
    } else if (assignment.submitted_marks !== null) {
      pending++
    }
  }
  return {
    average: approved ? Math.round(total / approved * 100) / 100 : null,
    approved, assigned, absent, pending,
    passRate: approved ? Math.round(pass / approved * 100) : null,
    bands,
  }
}

function csvCell(value: string | number | null) {
  const text = String(value ?? '')
  // Quoting alone does not stop spreadsheet formulas in names or test titles.
  const safe = /^[\s]*[=+\-@]/u.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function csvDocument(rows: (string | number | null)[][]) {
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function resultsCsv(rows: ResultRow[]) {
  const header = ['Student', 'Student ID', 'Test', 'Subject', 'Status', 'Approved marks', 'Maximum marks', 'Percentage', 'Grade']
  return csvDocument([header, ...rows.map(row => [row.student, row.studentId, row.test, row.subject, row.status, row.marks, row.maximum, row.percentage, row.grade])])
}
