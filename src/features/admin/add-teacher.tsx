import { FunctionsHttpError } from '@supabase/supabase-js'
import { useEffect, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { Brand, Notice } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card'
import { Checkbox } from '../../components/ui/checkbox'
import { Field, FieldError, FieldGroup, FieldLabel } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { Spinner } from '../../components/ui/spinner'
import type { Backend } from '../../data/backend'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { PasswordFields } from '../accounts/password-fields'
import { accountLimits } from '../accounts/validation'
import { teacherClassesSchema, teacherSchema } from './teacher-validation'

type ClassOption = z.output<typeof teacherClassesSchema>['classes'][number]
type ClassesState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; classes: ClassOption[] }
type CreatedTeacher = { name: string; email: string; classCount: number }

async function invokeAdmin(client: Backend, body: object) {
  const { data, error } = await client.functions.invoke('create-teacher', { body })
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    const details: unknown = await error.context.json().catch(() => null)
    const parsed = z.object({ error: z.string() }).safeParse(details)
    if (parsed.success) throw new Error(parsed.data.error)
  }
  if (error) throw new Error('Could not connect. Check your connection and try again.')
  const payload: unknown = data
  return payload
}

export function AddTeacher({ client }: { client: Backend }) {
  const [classes, setClasses] = useState<ClassesState>({ kind: 'loading' })
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [created, setCreated] = useState<CreatedTeacher | null>(null)
  const [formKey, setFormKey] = useState(0)

  useEffect(() => { document.title = 'Add teacher · ChalkPost' }, [])
  useEffect(() => {
    let active = true
    setClasses({ kind: 'loading' })
    void (async () => {
      try {
        const result = teacherClassesSchema.safeParse(await invokeAdmin(client, { action: 'classes' }))
        if (!result.success) throw new Error('Could not load the class list. Try again.')
        if (active) setClasses({ kind: 'ready', classes: result.data.classes })
      } catch (cause) {
        if (active) setClasses({ kind: 'error', message: cause instanceof Error ? cause.message : 'Could not load classes. Try again.' })
      }
    })()
    return () => { active = false }
  }, [client, retry])

  async function signOut(origin: HTMLElement) {
    if (busy || signingOut) return
    const feedback = feedbackForAction(origin)
    setSigningOut(true)
    setSignOutError('')
    try {
      const { error } = await client.auth.signOut()
      if (error) throw error
      setSelected([])
      setErrors({})
      setError('')
      setCreated(null)
      setClasses({ kind: 'loading' })
      setFormKey(key => key + 1)
    } catch {
      setSignOutError('Could not sign out. Check your connection and try again.')
      feedback('error')
    } finally {
      setSigningOut(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || signingOut || classes.kind !== 'ready' || !classes.classes.length) return
    const form = event.currentTarget
    const feedback = feedbackForAction(form)
    const values = new FormData(form)
    const parsed = teacherSchema.safeParse({ ...Object.fromEntries(values), classIds: selected })
    setError('')
    setCreated(null)
    if (!parsed.success) {
      const issues = collectFieldErrors(parsed.error)
      setErrors(issues)
      const target = issues.displayName ? 'displayName' : issues.email ? 'email' : issues.password ? 'password' : issues.confirmPassword ? 'confirmPassword' : 'classIds'
      form.querySelector<HTMLElement>('[name="' + target + '"]')?.focus()
      feedback('error')
      return
    }
    setErrors({})
    setBusy(true)
    try {
      const { displayName, email, password, classIds } = parsed.data
      const result = await invokeAdmin(client, { action: 'create', displayName, email, password, classIds })
      if (!z.object({ ok: z.literal(true) }).safeParse(result).success) {
        throw new Error('The server did not confirm creation. Check whether this email already has an account before trying again.')
      }
      feedback('success')
      setCreated({ name: displayName, email, classCount: classIds.length })
      setSelected([])
      setFormKey(key => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add this teacher. Try again.')
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  const disabled = busy || signingOut
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Brand />
        <Button variant="outline" className="min-h-11" disabled={disabled} onClick={event => void signOut(event.currentTarget)}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6">
        {signOutError && <div className="mb-4"><Notice error>{signOutError}</Notice></div>}
        <Card>
          <CardHeader>
            <CardTitle><h1 className="text-2xl font-semibold tracking-tight">Add teacher</h1></CardTitle>
            <CardDescription>Create a teacher account and assign classroom access.</CardDescription>
          </CardHeader>
          <CardContent>
            {created ? (
              <div className="grid min-w-0 gap-5">
                <Notice>{created.name} was added.</Notice>
                <p className="wrap-anywhere text-sm">{created.email} can sign in with the password you set and access {created.classCount} {created.classCount === 1 ? 'class' : 'classes'}.</p>
                <Button className="min-h-11 w-full sm:w-fit" onClick={() => { setCreated(null); requestAnimationFrame(() => document.getElementById('teacher-name')?.focus()) }}>Add another teacher</Button>
              </div>
            ) : (
              <form key={formKey} onSubmit={submit} noValidate onChange={event => {
                const target = event.target
                if (!(target instanceof HTMLInputElement)) return
                setError('')
                setErrors(current => ({ ...current, [target.name]: undefined, ...((target.name === 'password' || target.name === 'confirmPassword') ? { password: undefined, confirmPassword: undefined } : {}) }))
              }}>
                <fieldset disabled={disabled} className="min-w-0">
                  <FieldGroup className="gap-6">
                    <Field data-invalid={Boolean(errors.displayName)}>
                      <FieldLabel htmlFor="teacher-name">Display name</FieldLabel>
                      <Input id="teacher-name" name="displayName" autoComplete="name" maxLength={accountLimits.name} required className="min-h-11" aria-invalid={Boolean(errors.displayName)} aria-describedby={errors.displayName ? 'teacher-name-error' : undefined} />
                      {errors.displayName && <FieldError id="teacher-name-error">{errors.displayName}</FieldError>}
                    </Field>
                    <Field data-invalid={Boolean(errors.email)}>
                      <FieldLabel htmlFor="teacher-email">Email address</FieldLabel>
                      <Input id="teacher-email" name="email" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254} required className="min-h-11" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'teacher-email-error' : undefined} />
                      {errors.email && <FieldError id="teacher-email-error">{errors.email}</FieldError>}
                    </Field>
                    <PasswordFields creating busy={disabled} errors={errors} clear={() => setError('')} />
                    <fieldset className="min-w-0 grid gap-3" aria-describedby="teacher-classes-hint">
                      <legend className="mb-2 text-sm font-medium">Classes</legend>
                      <p id="teacher-classes-hint" className="text-sm text-muted-foreground">Select the classes this teacher can manage.</p>
                      {classes.kind === 'loading' && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner aria-hidden="true" />Loading classes…</p>}
                      {classes.kind === 'error' && <><Notice error>{classes.message}</Notice><Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => setRetry(value => value + 1)}>Retry loading classes</Button></>}
                      {classes.kind === 'ready' && (classes.classes.length ? (
                        <div className="grid gap-1 sm:grid-cols-2">
                          {classes.classes.map(option => (
                            <label key={option.id} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2">
                              <Checkbox name="classIds" checked={selected.includes(option.id)} disabled={disabled} aria-invalid={Boolean(errors.classIds)} aria-describedby={errors.classIds ? 'teacher-classes-error' : undefined} onCheckedChange={checked => {
                                setSelected(current => checked ? [...current, option.id] : current.filter(id => id !== option.id))
                                setErrors(current => ({ ...current, classIds: undefined }))
                                setError('')
                              }} />
                              <span className="min-w-0 wrap-anywhere text-sm">{option.name}</span>
                            </label>
                          ))}
                        </div>
                      ) : <Notice>No classes are available. Create a class before adding a teacher.</Notice>)}
                      {errors.classIds && <FieldError id="teacher-classes-error">{errors.classIds}</FieldError>}
                    </fieldset>
                    {error && <Notice error>{error}</Notice>}
                    <Button type="submit" className="min-h-11 w-full sm:w-fit" disabled={disabled || classes.kind !== 'ready' || !classes.classes.length}>
                      {busy && <Spinner aria-hidden="true" />}{busy ? 'Adding teacher…' : 'Add teacher'}
                    </Button>
                  </FieldGroup>
                </fieldset>
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

