import type { ClassroomData } from '../domain/classroom.ts'

// Supabase policies enforce access. Keep search and page routing on the same visible subset.
export function workspaceData(data: ClassroomData, userId: string, teacher: boolean): ClassroomData {
  const role = teacher ? 'teacher' : 'student'
  const classIds = new Set(
    data.memberships
      .filter(member => member.user_id === userId && member.role === role)
      .map(member => member.class_id),
  )
  const assignments = teacher
    ? data.assignments
    : data.assignments.filter(item => item.student_id === userId)
  const assignedIds = teacher ? null : new Set(assignments.map(item => item.test_id))
  const tests = data.tests.filter(
    test => classIds.has(test.class_id) && (!assignedIds || (test.published_at && assignedIds.has(test.id))),
  )
  const testIds = new Set(tests.map(test => test.id))
  return {
    classes: data.classes.filter(group => classIds.has(group.id)),
    memberships: data.memberships.filter(
      member => classIds.has(member.class_id) && (teacher || member.user_id === userId),
    ),
    profiles: data.profiles,
    tests,
    assignments: assignments.filter(item => testIds.has(item.test_id)),
  }
}
