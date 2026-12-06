import { FunctionsHttpError } from '@supabase/supabase-js'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { Brand, Notice } from '../../components/classroom'
import { Button } from '../../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card'
import { AvatarPicker } from '../../components/avatar-picker'
import { ClassAvatar } from '../../components/class-avatar'
import { Mascot, mascotOptions, type MascotKey } from '../../components/mascots'
import './add-teacher.css'
import { Checkbox } from '../../components/ui/checkbox'
import { Field, FieldError, FieldLabel } from '../../components/ui/field'
import { Input } from '../../components/ui/input'
import { Spinner } from '../../components/ui/spinner'
import type { Backend } from '../../data/backend'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { PasswordFields } from '../accounts/password-fields'
import { accountLimits } from '../accounts/validation'
import { teacherClassesSchema, teacherSchema } from './teacher-validation'

type ClassOption = z.output<typeof teacherClassesSchema>['classes'][number]
type ClassesState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; classes: ClassOption[]; supportsTeacherAvatar: boolean }
type CreatedTeacher = { name: string; email: string; avatar: MascotKey; classes: ClassOption[] }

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
  const [avatarKey, setAvatarKey] = useState<MascotKey | null>(null)
  const [choosingPicture, setChoosingPicture] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [created, setCreated] = useState<CreatedTeacher | null>(null)
  const pictureButtonRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (created) titleRef.current?.focus() }, [created])
  const [formKey, setFormKey] = useState(0)

  useEffect(() => { document.title = 'Add teacher · ChalkPost' }, [])
  useEffect(() => {
    let active = true
    setClasses({ kind: 'loading' })
    void (async () => {
      try {
        const result = teacherClassesSchema.safeParse(await invokeAdmin(client, { action: 'classes' }))
        if (!result.success) throw new Error('Could not load the class list. Try again.')
        if (active) setClasses({ kind: 'ready', ...result.data })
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
      setAvatarKey(null)
      setChoosingPicture(false)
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
    const parsed = teacherSchema.safeParse({ ...Object.fromEntries(values), classIds: selected, ...(avatarKey ? { avatarKey } : {}) })
    setError('')
    setCreated(null)
    if (!parsed.success) {
      const issues = collectFieldErrors(parsed.error)
      setErrors(issues)
      const target = issues.displayName ? 'displayName' : issues.email ? 'email' : issues.password ? 'password' : issues.confirmPassword ? 'confirmPassword' : 'classIds'
      const selector = target === 'classIds' ? '[role="checkbox"]' : '[name="' + target + '"]'
      form.querySelector<HTMLElement>(selector)?.focus()
      feedback('error')
      return
    }
    setErrors({})
    setBusy(true)
    try {
      const { displayName, email, password, classIds, avatarKey: picture } = parsed.data
      const result = await invokeAdmin(client, { action: picture ? 'create-with-avatar' : 'create', displayName, email, password, classIds, ...(picture ? { avatarKey: picture } : {}) })
      if (!z.object({ ok: z.literal(true) }).safeParse(result).success) {
        throw new Error('The server did not confirm creation. Check whether this email already has an account before trying again.')
      }
      feedback('success')
      setCreated({ name: displayName, email, avatar: picture ?? 'owl', classes: classes.classes.filter(item => classIds.includes(item.id)) })
      setSelected([])
      setAvatarKey(null)
      setChoosingPicture(false)
      setFormKey(key => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add this teacher. Try again.')
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  const disabled = busy || signingOut
  const selectedPicture = mascotOptions.find(option => option.key === avatarKey)
  return (
    <div className="add-teacher-page">
      <header className="add-teacher-header">
        <Brand />
        <Button variant="outline" disabled={disabled} onClick={event => void signOut(event.currentTarget)}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </header>
      <main className="add-teacher-main">
        {signOutError && <Notice error>{signOutError}</Notice>}
        <Card className="gap-5">
          <CardHeader>
            <CardTitle><h1 ref={titleRef} tabIndex={-1} className="add-teacher-title">{created ? 'Teacher added' : 'Add teacher'}</h1></CardTitle>
            {!created && <CardDescription>Set up their account and choose the classes they can manage.</CardDescription>}
          </CardHeader>
          <CardContent>
            {created ? (
              <div className="add-teacher-success">
                <div className="add-teacher-identity">
                  <Mascot variant={created.avatar} size={48} />
                  <div><strong>{created.name}</strong><p>{created.email}</p></div>
                </div>
                <div className="add-teacher-access">
                  <h2>Class access ({created.classes.length})</h2>
                  <ul>{created.classes.map(item => <li key={item.id}><ClassAvatar classId={item.id} avatarKey={item.avatar_key} /><span>{item.name}</span></li>)}</ul>
                </div>
                <p>Share the sign-in details privately with the teacher.</p>
                <Button onClick={() => { setCreated(null); requestAnimationFrame(() => document.getElementById('teacher-name')?.focus()) }}>Add another teacher</Button>
              </div>
            ) : (
              <form key={formKey} onSubmit={submit} noValidate onChange={event => {
                const target = event.target
                if (!(target instanceof HTMLInputElement)) return
                setError('')
                setErrors(current => ({ ...current, [target.name]: undefined, ...((target.name === 'password' || target.name === 'confirmPassword') ? { password: undefined, confirmPassword: undefined } : {}) }))
              }}>
                <fieldset disabled={disabled} className="add-teacher-fields">
                  <div className="add-teacher-groups">
                    <div className="add-teacher-picture">
                      <Mascot variant={avatarKey ?? undefined} size={48} />
                      <div className="add-teacher-picture-label">
                        <p>Profile picture</p>
                        <span>{selectedPicture?.label ?? 'Default picture'}</span>
                      </div>
                      {classes.kind === 'ready' && classes.supportsTeacherAvatar && <Button ref={pictureButtonRef} type="button" variant="outline" size="sm" aria-expanded={choosingPicture} aria-controls={choosingPicture ? 'teacher-picture-options' : undefined} onClick={() => setChoosingPicture(current => !current)}>
                        {choosingPicture ? 'Done' : avatarKey ? 'Change picture' : 'Choose picture'}
                      </Button>}
                    </div>
                    {choosingPicture && (
                      <div id="teacher-picture-options" className="add-teacher-picture-options">
                        <AvatarPicker<MascotKey | ''> label="Choose a profile picture" options={mascotOptions} value={avatarKey ?? ''} disabled={disabled}
                          onChange={key => { setAvatarKey(key || null); setErrors(current => ({ ...current, avatarKey: undefined })) }}
                          renderAvatar={key => <Mascot variant={key || undefined} size={42} />} />
                        {avatarKey && <Button type="button" variant="ghost" onClick={() => { setAvatarKey(null); pictureButtonRef.current?.focus() }}>Use default picture</Button>}
                      </div>
                    )}
                    {errors.avatarKey && <FieldError>{errors.avatarKey}</FieldError>}
                    <div className="add-teacher-details">
                      <Field data-invalid={Boolean(errors.displayName)}>
                        <FieldLabel htmlFor="teacher-name">Display name</FieldLabel>
                        <Input id="teacher-name" name="displayName" autoComplete="name" maxLength={accountLimits.name} required aria-invalid={Boolean(errors.displayName)} aria-describedby={errors.displayName ? 'teacher-name-error' : undefined} />
                        {errors.displayName && <FieldError id="teacher-name-error">{errors.displayName}</FieldError>}
                      </Field>
                      <Field data-invalid={Boolean(errors.email)}>
                        <FieldLabel htmlFor="teacher-email">Email address</FieldLabel>
                        <Input id="teacher-email" name="email" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254} required aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'teacher-email-error' : undefined} />
                        {errors.email && <FieldError id="teacher-email-error">{errors.email}</FieldError>}
                      </Field>
                    </div>
                    <div className="add-teacher-passwords">
                      <PasswordFields creating alwaysShowConfirmation busy={disabled} errors={errors} clear={() => setError('')} />
                    </div>
                    <fieldset className="add-teacher-classes" aria-describedby="teacher-classes-hint">
                      <legend>
                        <span>Classes</span>
                        <span className="add-teacher-selection-count" aria-live="polite" aria-atomic="true">{selected.length > 0 && `${selected.length} selected`}</span>
                      </legend>
                      <p id="teacher-classes-hint">Choose at least one class.</p>
                      {classes.kind === 'loading' && <p role="status" className="add-teacher-loading"><Spinner aria-hidden="true" />Loading classes…</p>}
                      {classes.kind === 'error' && <div className="add-teacher-class-error"><Notice error>{classes.message}</Notice><Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>Retry loading classes</Button></div>}
                      {classes.kind === 'ready' && (classes.classes.length ? (
                        <div className="add-teacher-class-list">
                          {classes.classes.map(option => (
                            <label key={option.id} className="add-teacher-class" data-selected={selected.includes(option.id)}>
                              <Checkbox name="classIds" aria-label={option.name} checked={selected.includes(option.id)} disabled={disabled} aria-invalid={Boolean(errors.classIds)} aria-describedby={errors.classIds ? 'teacher-classes-error' : undefined} onCheckedChange={checked => {
                                setSelected(current => checked ? [...current, option.id] : current.filter(id => id !== option.id))
                                setErrors(current => ({ ...current, classIds: undefined }))
                                setError('')
                              }} />
                              <ClassAvatar classId={option.id} avatarKey={option.avatar_key} />
                              <span>{option.name}</span>
                            </label>
                          ))}
                        </div>
                      ) : <Notice>No classes are available. Create a class before adding a teacher.</Notice>)}
                      {errors.classIds && <FieldError id="teacher-classes-error">{errors.classIds}</FieldError>}
                    </fieldset>
                    {error && <Notice error>{error}</Notice>}
                  </div>
                  <footer className="add-teacher-footer">
                    <p>Share the login details with the teacher after creating their account.</p>
                    <Button type="submit" disabled={disabled || classes.kind !== 'ready' || !classes.classes.length}>
                      {busy && <Spinner aria-hidden="true" />}{busy ? 'Adding teacher…' : 'Add teacher'}
                    </Button>
                  </footer>
                </fieldset>
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
