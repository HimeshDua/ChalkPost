import { preconnect } from 'react-dom'
import { toast } from 'sonner'
import { Dot } from '../../components/dot'
import { Spinner } from '../../components/ui/spinner'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '../../components/ui/card'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldError,
} from '../../components/ui/field'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { errorMessage } from '../../data/backend'
import type { Backend } from '../../data/backend'
import { ChevronRight } from '../../components/icons'
import { Brand, Notice } from '../../components/classroom'
import { signInSchema } from './validation'
import { TeacherPasswordRecovery } from './teacher-password-recovery'

export function SignIn({ client }: { client: Backend | null }) {
  if (client) preconnect(import.meta.env.VITE_SUPABASE_URL, { crossOrigin: 'anonymous' })

  const recoveryEnabled = import.meta.env.VITE_TEACHER_EMAIL_RECOVERY === 'true'
  const [recovering, setRecovering] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    document.title = 'Sign in · ChalkPost'
  }, [])

  function validateField(name: 'email' | 'password', value: string) {
    const parsed = signInSchema.shape[name].safeParse(value)
    setFieldErrors((current) => ({
      ...current,
      [name]: parsed.success ? '' : parsed.error.issues[0]?.message,
    }))
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!client || busy) return
    const element = event.currentTarget
    const feedback = feedbackForAction(element)
    const form = new FormData(element)
    const parsed = signInSchema.safeParse({
      email: form.get('email'),
      password: form.get('password'),
    })
    setError('')
    if (!parsed.success) {
      const errors = collectFieldErrors(parsed.error)
      setFieldErrors(errors)
      const invalid = element.elements.namedItem(
        errors.email ? 'email' : 'password',
      )
      if (invalid instanceof HTMLElement)
        requestAnimationFrame(() => invalid.focus())
      feedback('error')
      return
    }
    setFieldErrors({})
    setBusy(true)
    try {
      const { error: signInError } = await client.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      })
      if (signInError) throw signInError
      toast.dismiss('sign-in-error')
    } catch (cause) {
      setError(errorMessage(cause))
      toast.error('Could not sign in. Check your details and try again.', { id: 'sign-in-error' })
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cp-auth">
      <header className="cp-auth-header">
        <Brand />
      </header>
      <main className="cp-auth-main">
        <section
          className="cp-auth-form-section"
          aria-labelledby="sign-in-heading"
        >
          <Card className="cp-auth-form">
          {recovering && recoveryEnabled && client ? (
            <TeacherPasswordRecovery client={client} onBack={() => {
              setRecovering(false)
              requestAnimationFrame(() => document.getElementById('login-email')?.focus())
            }} />
          ) : (
          <>
            <CardHeader>
              <CardTitle className="dot-login">
                <h1 id="sign-in-heading">{client ? 'Sign in' : 'Sign-in unavailable'}</h1>
                <Dot pose={client ? "peek" : "search"} />
              </CardTitle>
              <CardDescription>
                {client
                  ? 'Enter your classroom email and password.'
                  : 'ChalkPost cannot connect to your classroom. Ask your teacher to check the classroom setup.'}
              </CardDescription>
            </CardHeader>
            {client ? (
              <>
                <CardContent>
                  <form id="sign-in-form" onSubmit={signIn} noValidate>
                    <fieldset disabled={busy}>
                      <FieldGroup>
                        <Field
                          data-invalid={Boolean(fieldErrors.email)}
                          data-disabled={busy}
                        >
                          <FieldLabel htmlFor="login-email">
                            Email address
                          </FieldLabel>
                          <Input
                            id="login-email"
                            aria-invalid={Boolean(fieldErrors.email)}
                            aria-describedby={
                              fieldErrors.email ? 'login-email-error' : undefined
                            }
                            onBlur={(event) =>
                              validateField('email', event.target.value)
                            }
                            onChange={(event) => {
                              setError('')
                              validateField('email', event.target.value)
                            }}

                            required
                            name="email"
                            type="email"
                            placeholder="you@example.com"
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                          />
                          {fieldErrors.email && (
                            <FieldError id="login-email-error">
                              {fieldErrors.email}
                            </FieldError>
                          )}
                        </Field>
                        <Field
                          data-invalid={Boolean(fieldErrors.password)}
                          data-disabled={busy}
                        >
                          <FieldLabel htmlFor="login-password">Password</FieldLabel>
                          <div className="flex items-center gap-2">
                            <Input
                              id="login-password"
                              aria-invalid={Boolean(fieldErrors.password)}
                              aria-describedby={
                                fieldErrors.password
                                  ? 'login-password-error'
                                  : undefined
                              }
                              onBlur={(event) =>
                                validateField('password', event.target.value)
                              }
                              onChange={(event) => {
                                setError('')
                                validateField('password', event.target.value)
                              }}

                              required
                              name="password"
                              type={showPassword ? 'text' : 'password'}
                              placeholder="Password"
                              autoComplete="current-password"
                            />
                            <Button
                              variant="outline"
                              type="button"
                              onClick={() => setShowPassword((value) => !value)}
                              aria-pressed={showPassword}
                              aria-label={
                                showPassword ? 'Hide password' : 'Show password'
                              }
                            >
                              {showPassword ? 'Hide' : 'Show'}
                            </Button>
                          </div>
                          {fieldErrors.password && (
                            <FieldError id="login-password-error">
                              {fieldErrors.password}
                            </FieldError>
                          )}
                        </Field>
                        {error && <Notice error>{error}</Notice>}
                      </FieldGroup>
                    </fieldset>
                  </form>
                </CardContent>
                <CardFooter>
                  <Button
                    className="w-full"
                    size="lg"
                    type="submit"
                    form="sign-in-form"
                    disabled={busy}
                  >
                    {busy && (
                      <Spinner aria-hidden="true" />
                    )}
                    {busy ? 'Signing in…' : 'Sign in'}
                    {!busy && <ChevronRight data-icon="inline-end" />}
                  </Button>
                  {recoveryEnabled && (
                    <Button variant="link" type="button" disabled={busy} onClick={() => setRecovering(true)}>
                      Forgot your teacher password?
                    </Button>
                  )}
                  <p>
                    {recoveryEnabled ? 'Students, ask your teacher for an account or password reset.' : 'Need an account or a password reset? Ask your teacher.'}
                  </p>
                </CardFooter>
              </>
            ) : (
              <CardFooter>
                <Button onClick={() => window.location.reload()}>Reload</Button>
              </CardFooter>
            )}
          </>
          )}
          </Card>
        </section>
      </main>
    </div>
  )
}
