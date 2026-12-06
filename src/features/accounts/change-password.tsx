import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/button'
import { Field, FieldLabel, FieldError } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { verifyCurrentPassword, type Backend } from '../../data/backend'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { PasswordFields } from './password-fields'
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
      return
    }
    setBusy(true)
    try {
      if (!(await verifyCurrentPassword(client, current))) {
        setMessage('Could not verify your current password. Check it and try again.')
        toast.error('Password unchanged. Check your current password.', { id: 'password-update-error' })
        return
      }
      const { error } = await client.auth.updateUser({
        current_password: current,
        password: parsed.data.password,
      })
      if (error) {
        toast.error('Could not update your password. Check the message below.', { id: 'password-update-error' })
        setMessage(
          error.code === 'weak_password'
            ? 'Choose a less predictable password.'
            : error.code === 'over_request_rate_limit'
              ? 'Too many attempts. Wait a few minutes and try again.'
              : 'Could not change your password. Check your current password and sign in again if needed.',
        )
        return
      }
      setOpen(false)
      toast.success('Password updated.', { id: 'password-update-error' })
    } catch {
      setMessage('Check your connection and try again.')
      toast.error('Could not update your password. Check your connection.', { id: 'password-update-error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="people-password-section" aria-label="Password">
      <div><h3>Password</h3><p>Keep your account secure with a strong password.</p></div>
      {open ? (
        <form className="people-password-form" onSubmit={submit} aria-busy={busy} noValidate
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
            <Input id="current-password" name="current" type="password" autoComplete="current-password"
              required disabled={busy} aria-invalid={Boolean(errors.current)}
              aria-describedby={errors.current ? 'current-password-error' : undefined} />
            {errors.current && <FieldError id="current-password-error">{errors.current}</FieldError>}
          </Field>
          <PasswordFields busy={busy} errors={errors} clear={() => setMessage('')} />
          {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
          <div className="people-password-actions">
            <Button type="button" variant="outline" disabled={busy} onClick={() => { clear(); setOpen(false) }}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
          </div>
        </form>
      ) : <Button variant="outline" onClick={() => { clear(); setOpen(true) }}>Change password</Button>}
    </section>
  )
}
