import { gradeResult, marksStatus } from '../../domain/classroom.ts'
import type { Assignment, ClassroomData, Test } from '../../domain/classroom.ts'

export function resultRows(data: ClassroomData, tests: Test[]) {
  const byTest = new Map(tests.map(test => [test.id, test]))
  return data.assignments.flatMap(assignment => {
    const test = byTest.get(assignment.test_id)
    if (!test) return []
    const student = data.memberships.find(member => member.class_id === test.class_id && member.user_id === assignment.student_id)
    const result = assignment.approved_marks !== null && !assignment.absent_at
      ? gradeResult(assignment.approved_marks, test.max_marks) : null
    return [{
      student: student?.display_name ?? 'Former student',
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

export function performanceSummary(assignments: Assignment[], tests: Test[]) {
  const byTest = new Map(tests.map(test => [test.id, test]))
  const percentages = assignments.flatMap(assignment => {
    const test = byTest.get(assignment.test_id)
    return test && assignment.approved_marks !== null && !assignment.absent_at
      ? [gradeResult(assignment.approved_marks, test.max_marks).percentage] : []
  })
  const relevant = assignments.filter(assignment => byTest.has(assignment.test_id))
  const average = percentages.length
    ? Math.round(percentages.reduce((sum, value) => sum + value, 0) / percentages.length * 100) / 100 : null
  return {
    average,
    approved: percentages.length,
    assigned: relevant.length,
    absent: relevant.filter(assignment => assignment.absent_at !== null).length,
    passRate: percentages.length ? Math.round(percentages.filter(value => value >= 40).length / percentages.length * 100) : null,
    bands: [
      { label: '80% and above', count: percentages.filter(value => value >= 80).length },
      { label: '60% to under 80%', count: percentages.filter(value => value >= 60 && value < 80).length },
      { label: '40% to under 60%', count: percentages.filter(value => value >= 40 && value < 60).length },
      { label: 'Below 40%', count: percentages.filter(value => value < 40).length },
    ],
  }
}

function csvCell(value: string | number | null) {
  const text = String(value ?? '')
  // Quoting alone does not stop spreadsheet formulas in names or test titles.
  const safe = /^[\s]*[=+\-@]/u.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function resultsCsv(rows: ResultRow[]) {
  const header = ['Student', 'Student ID', 'Test', 'Subject', 'Status', 'Approved marks', 'Maximum marks', 'Percentage', 'Grade']
  return '\uFEFF' + [header, ...rows.map(row => [row.student, row.studentId, row.test, row.subject, row.status, row.marks, row.maximum, row.percentage, row.grade])]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
}
