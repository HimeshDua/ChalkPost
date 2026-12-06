import { useEffect, useRef, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { Notice } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../components/ui/card'
import { Field, FieldGroup, FieldLabel, FieldError } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { Spinner } from '../../components/ui/spinner'
import { errorMessage, type Backend } from '../../data/backend'
import { finishTeacherRecovery } from '../../data/teacher-recovery'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { PasswordFields } from './password-fields'
import { passwordResetSchema, signInSchema } from './validation'

const recoverySchema = passwordResetSchema.safeExtend({
  token: z.string().trim().regex(/^[0-9]{6,10}$/, 'Enter the 6–10 digit code from your email.'),
})

type RecoveryStep = { kind: 'email' } | { kind: 'code'; email: string } | { kind: 'complete' }

export function TeacherPasswordRecovery({ client, onBack, accountEmail }: {
  client: Backend
  onBack: () => void
  accountEmail?: string
}) {
  const fromProfile = accountEmail !== undefined
  const Heading = fromProfile ? 'h3' : 'h1'
  const [step, setStep] = useState<RecoveryStep>({ kind: 'email' })
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)

  useEffect(() => {
    heading.current?.focus()
    if (fromProfile) return
    document.title = 'Reset teacher password · ChalkPost'
    return () => { document.title = 'Sign in · ChalkPost' }
  }, [fromProfile, step.kind])

  function clear() {
    setErrors({})
    setMessage('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || step.kind === 'complete') return
    const form = event.currentTarget
    const feedback = feedbackForAction(form)
    const values = new FormData(form)
    clear()
    if (step.kind === 'email') {
      const parsed = signInSchema.shape.email.safeParse(values.get('email'))
      if (!parsed.success) {
        setErrors({ email: parsed.error.issues[0]?.message })
        form.querySelector<HTMLInputElement>('[name="email"]')?.focus()
        feedback('error')
        return
      }
      pending.current = true
      setBusy(true)
      try {
        // Always show the same next step, including unknown or ineligible accounts.
        const { error } = await client.auth.resetPasswordForEmail(parsed.data)
        if (error?.status === 429) {
          setMessage('Too many requests. Wait a few minutes and try again.')
          feedback('error')
          return
        }
        if (error && (!navigator.onLine || error.status === 0 || (error.status ?? 0) >= 500)) {
          setMessage('Could not connect. Check your connection and try again.')
          feedback('error')
          return
        }
        setStep({ kind: 'code', email: parsed.data })
      } catch {
        setMessage('Could not connect. Check your connection and try again.')
        feedback('error')
      } finally {
        pending.current = false
        setBusy(false)
      }
      return
    }
    const parsed = recoverySchema.safeParse(Object.fromEntries(values))
    if (!parsed.success) {
      const issues = collectFieldErrors(parsed.error)
      setErrors(issues)
      const invalid = Array.from(form.querySelectorAll<HTMLInputElement>('input')).find(input => issues[input.name] && input.type !== 'hidden')
      invalid?.focus()
      feedback('error')
      return
    }
    pending.current = true
    setBusy(true)
    try {
      await finishTeacherRecovery({
        email: step.email, token: parsed.data.token, password: parsed.data.password,
      })
      form.reset()
      feedback('success')
      setStep({ kind: 'complete' })
    } catch (cause) {
      setMessage(errorMessage(cause))
      feedback('error')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <CardHeader>
        <CardTitle>
          <Heading id={fromProfile ? 'profile-recovery-heading' : 'sign-in-heading'} ref={heading} tabIndex={-1}>
            {step.kind === 'complete' ? 'Password updated' : 'Reset teacher password'}
          </Heading>
        </CardTitle>
        <CardDescription>
          {step.kind === 'email'
            ? (fromProfile ? 'Send a reset code to your login email.' : 'Teachers can reset their password by email. Students should ask their teacher.')
            : step.kind === 'code'
              ? 'If this email belongs to a teacher account, a recovery code will arrive shortly. Check your spam folder too.'
              : (fromProfile ? 'Use your new password the next time you sign in.' : 'Your new password is ready. Return to sign in.')}
        </CardDescription>
      </CardHeader>
      {step.kind !== 'complete' && (
        <CardContent>
          <form id="teacher-recovery-form" onSubmit={submit} noValidate>
            <fieldset disabled={busy}>
              <FieldGroup>
                {step.kind === 'email' ? (
                  <Field data-invalid={Boolean(errors.email)}>
                    <FieldLabel htmlFor="recovery-email">Teacher email address</FieldLabel>
                    <Input id="recovery-email" name="email" type="email" required autoComplete="username"
                      defaultValue={accountEmail} readOnly={fromProfile}
                      autoCapitalize="none" spellCheck={false} placeholder="you@example.com"
                      aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'recovery-email-error' : undefined}
                      onChange={clear} />
                    {errors.email && <FieldError id="recovery-email-error">{errors.email}</FieldError>}
                  </Field>
                ) : (
                  <>
                    <p className="break-words text-sm text-muted-foreground">Enter the code sent to <bdi>{step.email}</bdi>.</p>
                    <Field data-invalid={Boolean(errors.token)}>
                      <FieldLabel htmlFor="recovery-code">Recovery code</FieldLabel>
                      <Input id="recovery-code" name="token" type="text" inputMode="numeric" autoComplete="one-time-code"
                        autoCapitalize="none" spellCheck={false} required minLength={6} maxLength={10} pattern="[0-9]{6,10}"
                        aria-invalid={Boolean(errors.token)} aria-describedby={errors.token ? 'recovery-code-error' : undefined}
                        onChange={clear} />
                      {errors.token && <FieldError id="recovery-code-error">{errors.token}</FieldError>}
                    </Field>
                    <PasswordFields busy={busy} errors={errors} clear={clear} />
                  </>
                )}
                {message && <Notice error>{message}</Notice>}
              </FieldGroup>
            </fieldset>
          </form>
        </CardContent>
      )}
      <CardFooter>
        {step.kind !== 'complete' && (
          <Button className="w-full" size="lg" type="submit" form="teacher-recovery-form" disabled={busy}>
            {busy && <Spinner aria-hidden="true" />}
            {step.kind === 'email' ? (busy ? 'Requesting code…' : 'Send recovery code') : (busy ? 'Updating password…' : 'Update password')}
          </Button>
        )}
        {step.kind === 'code' && (
          <Button variant="outline" className="w-full" type="button" disabled={busy}
            onClick={() => { clear(); setStep({ kind: 'email' }) }}>Request a new code</Button>
        )}
        <Button variant={step.kind === 'complete' ? 'default' : 'link'} className="w-full" type="button" disabled={busy} onClick={onBack}>
          {fromProfile ? (step.kind === 'complete' ? 'Done' : 'Cancel') : 'Back to sign in'}
        </Button>
      </CardFooter>
    </>
  )
}
