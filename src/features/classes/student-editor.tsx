import { useState, type FormEvent } from 'react'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { Notice } from '../../components/classroom'
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { AccountDialog } from '../accounts/account-dialog'
import { Input } from '../../components/ui/input'
import {
  errorMessage,
  renameClassStudent,
  resetClassStudentPassword,
  type Backend,
} from '../../data/backend'
import { Field, FieldDescription, FieldLabel, FieldError } from '../../components/ui/field'
import { PasswordFields } from '../accounts/password-fields'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { accountLimits, passwordResetSchema, studentNameSchema } from '../accounts/validation'

export type EditorMode = 'name' | 'password'

export function StudentEditor({
  client,
  classId,
  studentId,
  studentName,
  loginEmail,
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
  loginEmail?: string | null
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
    const feedback = feedbackForAction(element)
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
      feedback('error')
      return
    }
    setFieldErrors({})
    if ('name' in parsed.data && parsed.data.name === studentName.trim()) {
      onClose(mode)
      return
    }
    setBusy(true)
    try {
      if ('name' in parsed.data) {
        await renameClassStudent(client, classId, studentId, parsed.data.name)
        const refreshed = await refresh().catch(() => false)
        toast.success(
          refreshed ? 'Student name saved.' : 'Name saved. Refresh to see the updated name.',
        )
      } else {
        await resetClassStudentPassword(client, classId, studentId, parsed.data.password)
        toast.success('Password reset. Share the new password privately.')
      }
      feedback('success')
      onClose(mode)
    } catch (cause) {
      setMessage(errorMessage(cause))
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountDialog
      title={mode === 'name' ? 'Edit name' : 'Reset password'}
      description={loginEmail ? (mode === 'name' ? loginEmail : `${studentName} · ${loginEmail}`) : studentName}
      icon={mode === 'name' ? <PencilSimpleIcon size={20} /> : <KeyIcon size={20} />}
      submitLabel={mode === 'name' ? 'Save name' : 'Reset password'}
      busy={busy}
      onSubmit={save}
      onClose={() => onClose(mode)}
    >
      {mode === 'name' ? (
        <Field data-invalid={Boolean(fieldErrors.name)} data-disabled={busy}>
          <FieldLabel htmlFor={'student-name-' + studentId}>Display name</FieldLabel>
          <Input
            id={'student-name-' + studentId}
            name="name"
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? 'name-error-' + studentId : 'name-hint-' + studentId}
            onChange={(event) => {
              setMessage(null)
              const parsed = studentNameSchema.safeParse({ name: event.target.value })
              setFieldErrors(parsed.success ? {} : collectFieldErrors(parsed.error))
            }}
            defaultValue={studentName}
            maxLength={accountLimits.name}
            required
            disabled={busy}
          />
          <FieldDescription id={'name-hint-' + studentId} className="text-xs">The login email stays the same.</FieldDescription>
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
      {mode === 'password' && (
        <p className="text-xs leading-5 text-muted-foreground">
          The old password will stop working. Share the new one privately.
        </p>
      )}
      {message && <Notice error>{message}</Notice>}
    </AccountDialog>
  )
}
