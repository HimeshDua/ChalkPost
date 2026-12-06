import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import type { Assignment, ClassroomData, Draft, Test } from '../domain/classroom'

import type { Database } from './database.types'

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const backend = url && key ? createClient<Database>(url, key) : null
export type Backend = NonNullable<typeof backend>

export async function verifyCurrentPassword(client: Backend, password: string) {
  const { data: { user } } = await client.auth.getUser()
  if (!url || !key || !user?.email) return false
  // Keep verification separate so it cannot replace the active classroom session.
  const verifier = createClient(url, key, {
    auth: {
      storageKey: 'chalkpost-password-check',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
  const result = await verifier.auth.signInWithPassword({ email: user.email, password })
  if (result.error || !result.data.session) return false
  try {
    return result.data.user.id === user.id
  } finally {
    await verifier.auth.signOut({ scope: 'local' })
  }
}

async function loadPages<Row>(
  query: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: Row[] | null
    error: unknown
  }>,
) {
  const size = 500
  const rows: Row[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await query(from, from + size - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < size) return rows
  }
}

export async function loadClassroom(client: Backend): Promise<ClassroomData> {
  const [classes, memberships, profiles, tests, assignments] = await Promise.all([
    client.from('classes').select('*').order('name'),
    client.from('memberships').select('*').order('display_name'),
    client.from('profiles').select('*'),
    loadPages<Test>((from, to) =>
      client
        .from('tests')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    loadPages<Assignment>((from, to) =>
      client.from('assignments').select('*').order('test_id').order('student_id').range(from, to),
    ),
  ])
  const error = classes.error ?? memberships.error ?? profiles.error
  if (error) throw error
  const profileNames = new Map(profiles.data?.map(profile => [profile.user_id, profile.display_name]))
  return {
    classes: classes.data ?? [],
    memberships: (memberships.data ?? [])
      .map(member => ({
        ...member,
        display_name: profileNames.get(member.user_id) ?? member.display_name,
      }))
      .sort((first, second) => first.display_name.localeCompare(second.display_name)),
    profiles: profiles.data ?? [],
    tests: tests.map(test => ({ ...test, attempt_count: test.attempt_count ?? null })),
    assignments,
  }
}

function testContent(draft: Draft) {
  return {
    p_title: draft.title,
    p_subject: draft.subject,
    p_questions: draft.questions,
    p_max_marks: draft.max_marks,
    p_attempt_count: draft.attempt_count ?? null,
  }
}

export async function saveDraft(
  client: Backend,
  id: string | null,
  draft: Draft,
  recipients: string[] | null,
  expectedRecipients: string[] | null,
) {
  const { data, error } = await client.rpc('save_test', {
    p_student_ids: recipients,
    p_expected_student_ids: expectedRecipients,
    p_test_id: id,
    p_class_id: draft.class_id,
    ...testContent(draft),
  })
  if (error) throw error
  return data
}

export async function publishTest(client: Backend, id: string, students: string[] | null, draft: Draft) {
  const { error } = await client.rpc('publish_test', {
    p_test_id: id,
    p_student_ids: students,
    ...testContent(draft),
  })
  if (error) throw error
}

export async function submitMarks(client: Backend, id: string, marks: number) {
  const { error } = await client.rpc('submit_marks', { p_test_id: id, p_marks: marks })
  if (error) throw error
}

export async function approveMarks(client: Backend, assignment: Assignment, marks: number) {
  const { error } = await client.rpc('approve_marks', {
    p_test_id: assignment.test_id,
    p_student_id: assignment.student_id,
    p_marks: marks,
    p_submitted_at: assignment.submitted_at,
  })
  if (error) throw error
}

export async function setAssignmentAbsence(client: Backend, assignment: Assignment, absent: boolean) {
  const { error } = await client.rpc('set_assignment_absence', {
    p_test_id: assignment.test_id,
    p_student_id: assignment.student_id,
    p_absent: absent,
    p_submitted_at: assignment.submitted_at,
  })
  if (error) throw error
}

export function needsAssignmentRefresh(error: unknown) {
  return (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    (error.code === '40001' || error.code === '22023' || error.code === '42501')
  )
}

export async function updateMyProfile(client: Backend, name: string | null, avatar: string | null) {
  const { error } = await client.rpc('update_my_profile', { p_display_name: name, p_avatar_key: avatar })
  if (error) throw error
}

export async function renameClassStudent(
  client: Backend,
  classId: string,
  studentId: string,
  name: string,
) {
  const { error } = await client.rpc('rename_class_student', {
    p_class_id: classId,
    p_student_id: studentId,
    p_display_name: name,
  })
  if (error) throw error
}

export async function listClassStudentLogins(client: Backend, classId: string) {
  const { data, error } = await client.rpc('list_class_student_logins', { p_class_id: classId })
  if (error) throw error
  return data
}

export async function resetClassStudentPassword(
  client: Backend,
  classId: string,
  studentId: string,
  password: string,
) {
  const { error } = await client.functions.invoke('reset-student-password', {
    body: { classId, studentId, password },
  })
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    const details: unknown = await error.context.json().catch(() => null)
    if (
      details &&
      typeof details === 'object' &&
      'error' in details &&
      typeof details.error === 'string'
    ) {
      throw new Error(details.error)
    }
  }
  if (error) throw error
}

export function errorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    if (error.message === 'Failed to fetch')
      return 'Could not connect. Check your connection and try again.'
    return error.message
  }
  return 'Something went wrong. Try again.'
}
