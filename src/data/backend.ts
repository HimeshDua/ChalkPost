import { loadPages } from './load-pages'
import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import type { Assignment, Draft, StudentLogin } from '../domain/classroom'

import type { Database } from './database.types'

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const backend = url && key ? createClient<Database>(url, key) : null
export type Backend = NonNullable<typeof backend>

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
  expectedRevision: number | null,
) {
  const { data, error } = await client.rpc('save_test', {
    p_student_ids: recipients,
    p_expected_student_ids: expectedRecipients,
    p_expected_revision: expectedRevision,
    p_test_id: id,
    p_class_id: draft.class_id,
    ...testContent(draft),
  })
  if (error) throw error
  return data
}

export async function publishTest(client: Backend, id: string, students: string[] | null, draft: Draft, revision: number) {
  const { error } = await client.rpc('publish_test', {
    p_test_id: id,
    p_student_ids: students,
    p_expected_revision: revision,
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

export function listClassStudentLogins(client: Backend, classId: string, signal?: AbortSignal, studentId?: string) {
  return loadPages<StudentLogin>((from, to) => {
    const query = client.rpc('list_class_student_logins', { p_class_id: classId, p_student_id: studentId })
      .order('student_id').range(from, to)
    return signal ? query.abortSignal(signal) : query
  }, signal)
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
