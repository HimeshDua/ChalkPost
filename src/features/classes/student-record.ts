import { gradeResult, type ClassroomData } from '../../domain/classroom.ts'
import { studentTestPath, teacherTestPath } from '../tests/test-link.ts'

export function studentPath(id: string) {
  return '/students/' + encodeURIComponent(id)
}

export function aggregateGrades(scores: readonly { marks: number; maximum: number }[]) {
  // Sum hundredths so decimal scores cannot drift across a grade boundary.
  const earned = scores.reduce((n, s) => n + Math.round(s.marks * 100), 0) / 100
  const possible = scores.reduce((n, s) => n + Math.round(s.maximum * 100), 0) / 100
  return { earned, possible, overall: possible ? gradeResult(earned, possible) : null }
}

// Only pass the signed-in user's scoped workspace. A profile alone never grants access.
export function studentRecord(data: ClassroomData, id: string, teacher: boolean) {
  const memberships = data.memberships.filter(m => m.role === 'student' && m.user_id === id)
  const classes = data.classes.filter(c => memberships.some(m => m.class_id === c.id))
  if (!classes.length) return null
  const profile = data.profiles.find(p => p.user_id === id)
  const names = new Map(classes.map(c => [c.id, c.name]))
  const assigned = new Map(data.assignments.filter(a => a.student_id === id).map(a => [a.test_id, a]))
  const history = data.tests.flatMap(test => {
    const assignment = assigned.get(test.id)
    if (!assignment || !test.published_at || !names.has(test.class_id)) return []
    return [{
      id: test.id, title: test.title, subject: test.subject, date: test.published_at,
      classroom: names.get(test.class_id), maximum: test.max_marks, assignment,
      href: '#' + (teacher ? teacherTestPath(test.id, true) : studentTestPath(test.id)),
    }]
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const scores = history.flatMap(row => {
    const { approved_marks, absent_at } = row.assignment
    return approved_marks === null || absent_at !== null ? [] : [{ ...row, marks: approved_marks }]
  }).reverse()
  return {
    id, name: profile?.display_name || memberships[0].display_name || 'Student',
    avatar: profile?.avatar_key, history, scores, ...aggregateGrades(scores),
    classes: classes.map(c => ({
      ...c,
      teachers: data.memberships.filter(m => m.class_id === c.id && m.role === 'teacher')
        .map(m => m.display_name).filter(Boolean),
    })),
  }
}

export function scoresBySubject<T extends { subject: string }>(scores: readonly T[]) {
  const subjects = new Map<string, T[]>()
  for (const score of scores) {
    const subject = score.subject.trim() || 'Other'
    const rows = subjects.get(subject) ?? []
    rows.push(score)
    subjects.set(subject, rows)
  }
  return [...subjects].sort(([a], [b]) => a.localeCompare(b))
}
