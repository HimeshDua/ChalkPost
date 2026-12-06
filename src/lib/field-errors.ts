import type { ZodError } from 'zod'

export type FieldErrors = Record<string, string | undefined>

export function collectFieldErrors(error: ZodError): FieldErrors {
  const messages: FieldErrors = {}
  for (const issue of error.issues) {
    messages[issue.path.join('.')] ??= issue.message
  }
  return messages
}
