import type { Backend } from './backend'
import type { Assignment, Class, ClassroomData, Membership, Profile, TestSummary } from '../domain/classroom'
import { loadPages } from './load-pages.ts'

const markColumns = 'test_id,student_id,submitted_marks,approved_marks,submitted_at,approved_at,absent_at,group_id,group_label,group_kind'

export function loadAssignments(client: Backend, signal: AbortSignal, scope: string) {
  const [, kind, id] = scope.split('/')
  return loadPages<Assignment>((from, to) => {
    const query = kind === 'classes'
      ? client.from('assignments').select(`${markColumns},tests!inner()`).eq('tests.class_id', id)
      : client.from('assignments').select(markColumns).eq(kind === 'tests' ? 'test_id' : 'student_id', id)
    return query.order('test_id').order('student_id').range(from, to).abortSignal(signal)
  }, signal)
}

export async function loadClassroom(client: Backend, signal: AbortSignal, userId: string): Promise<ClassroomData> {
  const [classes, memberships, profiles, tests, assignments] = await Promise.all([
    loadPages<Class>((from, to) =>
      client.from('classes').select('id,name,avatar_key').order('name').order('id')
        .range(from, to).abortSignal(signal), signal),
    loadPages<Membership>((from, to) =>
      client.from('memberships').select('class_id,user_id,role,display_name')
        .order('class_id').order('user_id').range(from, to).abortSignal(signal), signal),
    loadPages<Profile>((from, to) =>
      client.from('profiles').select('user_id,display_name,avatar_key')
        .order('user_id').range(from, to).abortSignal(signal), signal),
    loadPages<TestSummary>((from, to) =>
      client.from('test_summaries').select('*').order('created_at', { ascending: false }).order('id')
        .range(from, to).abortSignal(signal), signal),
    loadAssignments(client, signal, '/students/' + userId),
  ])
  const profileNames = new Map(profiles.map(profile => [profile.user_id, profile.display_name]))
  return {
    classes,
    memberships: memberships
      .map(member => ({
        ...member,
        display_name: profileNames.get(member.user_id) ?? member.display_name,
      }))
      .sort((first, second) => first.display_name.localeCompare(second.display_name)),
    profiles,
    tests,
    assignments,
  }
}
