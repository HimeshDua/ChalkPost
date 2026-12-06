import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/button'
import { Field, FieldLabel, FieldError } from '../../components/ui/field'
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key'
import { AccountDialog } from './account-dialog'
import type { Backend } from '../../data/backend'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { PasswordFields, PasswordInput } from './password-fields'
import { changePasswordSchema } from './validation'

export function ChangePassword({ client }: { client: Backend }) {
  const toast = useWorkspaceToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState('')
  const [touched, setTouched] = useState<string[]>([])
  function clear() {
    setErrors({})
    setMessage('')
    setTouched([])
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const feedback = feedbackForAction(form)
    const values = new FormData(form)
    const current = String(values.get('current') ?? '')
    const parsed = changePasswordSchema.safeParse(Object.fromEntries(values))
    clear()
    setTouched(['current', 'password', 'confirmPassword'])
    if (!parsed.success) {
      const issues = collectFieldErrors(parsed.error)
      setErrors(issues)
      form
        .querySelector<HTMLInputElement>(
          '[name="' + Object.keys(issues)[0] + '"]',
        )
        ?.focus()
      feedback('error')
      return
    }
    setBusy(true)
    try {
      const { error } = await client.auth.updateUser({
        current_password: current,
        password: parsed.data.password,
      })
      if (error) {
        setMessage(
          error.code === 'weak_password'
            ? 'Choose a less predictable password.'
            : error.code === 'over_request_rate_limit'
              ? 'Too many attempts. Wait a few minutes and try again.'
              : 'Could not change your password. Check your current password and sign in again if needed.',
        )
        feedback('error')
        return
      }
      toast.success('Password updated.')
      feedback('success')
      setOpen(false)
    } catch {
      setMessage('Check your connection and try again.')
      feedback('error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="people-password-section" aria-label="Password">
      <h3>Password</h3>
      <Button variant="outline" onClick={() => { clear(); setOpen(true) }}>Change password</Button>
      {open && (
        <AccountDialog
          title="Change password"
          description="Enter your current password and choose a new one."
          icon={<KeyIcon size={20} />}
          submitLabel="Save password"
          busy={busy}
          onClose={() => { clear(); setOpen(false) }}
          onSubmit={submit}
          onChange={(event) => {
            const target = event.target
            if (!(target instanceof HTMLInputElement)) return
            const nextTouched = [...new Set([...touched, target.name])]
            setTouched(nextTouched)
            setMessage('')
            const parsed = changePasswordSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
            const issues = parsed.success ? {} : collectFieldErrors(parsed.error)
            setErrors(Object.fromEntries(Object.entries(issues).filter(([key]) => nextTouched.includes(key))))
          }}>
          <Field data-invalid={Boolean(errors.current)}>
            <FieldLabel htmlFor="current-password">Current password</FieldLabel>
            <PasswordInput label="current password" id="current-password" name="current" autoComplete="current-password"
              required disabled={busy} aria-invalid={Boolean(errors.current)}
              aria-describedby={errors.current ? 'current-password-error' : undefined} />
            {errors.current && <FieldError id="current-password-error">{errors.current}</FieldError>}
          </Field>
          <PasswordFields busy={busy} errors={errors} clear={() => setMessage('')} />
          {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
        </AccountDialog>
      )}
    </section>
  )
}
