import { useState, type FormEvent } from 'react'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { Notice } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import {
  errorMessage,
  renameClassStudent,
  resetClassStudentPassword,
  type Backend,
} from '../../data/backend'
import { Field, FieldGroup, FieldLabel, FieldError } from '../../components/ui/field'
import { PasswordFields } from '../accounts/password-fields'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { accountLimits, passwordResetSchema, studentNameSchema } from '../accounts/validation'

export type EditorMode = 'name' | 'password'

export function StudentEditor({
  client,
  classId,
  studentId,
  studentName,
  mode,
  busy,
  setBusy,
  refresh,
  onClose,
}: {
  client: Backend
  classId: string
  studentId: string
  studentName: string
  mode: EditorMode
  busy: boolean
  setBusy: (busy: boolean) => void
  refresh: () => Promise<boolean>
  onClose: (mode: EditorMode) => void
}) {
  const toast = useWorkspaceToast()
  const [message, setMessage] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const element = event.currentTarget
    const form = new FormData(element)
    const parsed =
      mode === 'name'
        ? studentNameSchema.safeParse({ name: form.get('name') })
        : passwordResetSchema.safeParse({
            password: form.get('password'),
            confirmPassword: form.get('confirmPassword'),
          })
    setMessage(null)
    if (!parsed.success) {
      const errors = collectFieldErrors(parsed.error)
      setFieldErrors(errors)
      const invalid = element.elements.namedItem(Object.keys(errors)[0] ?? 'name')
      if (invalid instanceof HTMLElement) requestAnimationFrame(() => invalid.focus())
      return
    }
    setFieldErrors({})
    setBusy(true)
    try {
      if ('name' in parsed.data) {
        await renameClassStudent(client, classId, studentId, parsed.data.name)
        const refreshed = await refresh()
        toast.success(
          refreshed ? 'Student name saved.' : 'Name saved. Refresh to see the updated name.',
        )
      } else {
        await resetClassStudentPassword(client, classId, studentId, parsed.data.password)
        toast.success('Password reset. Share the new password privately.')
      }
      onClose(mode)
    } catch (cause) {
      setMessage(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="people-inline-form" onSubmit={save} noValidate>
      <div className="people-inline-heading">
        <h3>{mode === 'name' ? 'Edit display name' : 'Set a new password'}</h3>
        <p>
          {mode === 'name'
            ? 'The login username stays the same.'
            : `Use at least ${accountLimits.passwordMin} characters and share the password privately.`}
        </p>
      </div>
      <FieldGroup>
        {mode === 'name' ? (
          <Field data-invalid={Boolean(fieldErrors.name)} data-disabled={busy}>
            <FieldLabel htmlFor={'student-name-' + studentId}>Display name</FieldLabel>
            <Input
              id={'student-name-' + studentId}
              name="name"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'name-error-' + studentId : undefined}
              onChange={(event) => {
                setMessage(null)
                const parsed = studentNameSchema.safeParse({ name: event.target.value })
                setFieldErrors(parsed.success ? {} : collectFieldErrors(parsed.error))
              }}
              defaultValue={studentName}
              maxLength={accountLimits.name}
              required
              disabled={busy}
              autoFocus
            />
            {fieldErrors.name && (
              <FieldError id={`name-error-${studentId}`}>{fieldErrors.name}</FieldError>
            )}
          </Field>
        ) : (
          <PasswordFields
            busy={busy}
            errors={fieldErrors}
            clear={() => {
              setFieldErrors({})
              setMessage(null)
            }}
          />
        )}
      </FieldGroup>
      {message && <Notice error>{message}</Notice>}
      <div className="people-actions">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : mode === 'name' ? 'Save name' : 'Set new password'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            setMessage(null)
            onClose(mode)
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
