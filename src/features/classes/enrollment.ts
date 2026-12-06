import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Backend } from '../../data/backend'
import type { EnrollmentInput } from './enrollment-validation'

export async function enrollStudent(client: Backend, input: EnrollmentInput) {
  const { classId, name, email, password } = input
  const { data, error } = await client.functions.invoke('create-student', {
    body: { classId, name, email, password },
  })
  if (
    error instanceof FunctionsHttpError &&
    error.context instanceof Response
  ) {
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
  if (error)
    throw new Error(
      'Could not confirm enrollment. Reopen the class and check the roster before trying again.',
    )
  if (!data?.ok || typeof data.studentId !== 'string') {
    throw new Error(
      'Could not confirm enrollment. Reopen the class and check the roster before trying again.',
    )
  }
  return data.studentId
}

