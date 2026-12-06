import { useWorkspaceToast } from '../../components/workspace-notifications'
import { useId, useState, type FormEvent } from 'react'
import type { Backend } from '../../data/backend'
import { errorMessage } from '../../data/backend'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus'
import { ClassAvatar } from '../../components/class-avatar'
import { Plus } from '../../components/icons'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '../../components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../components/ui/dialog'
import { PasswordFields } from '../accounts/password-fields'
import { accountLimits } from '../accounts/validation'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import {
  enrollmentDetailsSchema,
  enrollmentSchema,
} from './enrollment-validation'
import { enrollStudent } from './enrollment'

export function AddStudent({
  client,
  classId,
  className,
  avatarKey,
  onAdded,
}: {
  client: Backend
  classId: string
  className: string
  avatarKey?: string | null
  onAdded: (message: string) => void
}) {
  const toast = useWorkspaceToast()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState('')

  function validateDetail(field: 'name' | 'email', value: string) {
    const result = enrollmentDetailsSchema.shape[field].safeParse(value)
    setErrors((current) => ({
      ...current,
      [field]: result.success ? undefined : result.error.issues[0].message,
    }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const feedback = feedbackForAction(form)
    const result = enrollmentSchema.safeParse({
      ...Object.fromEntries(new FormData(form)),
      classId,
    })
    setFailure('')
    if (!result.success) {
      const next = collectFieldErrors(result.error)
      setErrors(next)
      const field = form.elements.namedItem(Object.keys(next)[0])
      if (field instanceof HTMLElement) requestAnimationFrame(() => field.focus())
      feedback('error')
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await enrollStudent(client, result.data)
      toast.success('Student added.')
      feedback('success')
      setOpen(false)
      onAdded(
        `${result.data.name} was added to ${className}. Share their login email and password privately.`,
      )
    } catch (cause) {
      setFailure(errorMessage(cause))
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return
        setOpen(next)
        setErrors({})
        setFailure('')
      }}
    >
      <DialogTrigger render={<Button type="button" />}>
        <Plus size={16} />
        Add student
      </DialogTrigger>
      <DialogContent
        showCloseButton={!busy}
        className="enroll-dialog gap-0 rounded-xl bg-muted p-1 sm:max-w-md"
      >
        <DialogHeader className="flex-row items-center gap-3 px-3 py-3 pr-12">
          <ClassAvatar classId={classId} avatarKey={avatarKey} />
          <div className="min-w-0">
            <DialogTitle className="text-base font-semibold leading-snug">Add student</DialogTitle>
            <DialogDescription className="mt-0.5 text-[0.8125rem]">{className}</DialogDescription>
          </div>
        </DialogHeader>
        <form
          onSubmit={submit}
          noValidate
          aria-busy={busy}
          className="flex min-w-0 flex-col rounded-[var(--radius)] border bg-background shadow-xs"
        >
          <FieldGroup className="gap-4 p-4 sm:p-5 [&_label]:text-sm [&_label]:font-medium [&_label]:leading-5">
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor={id + '-name'}>Student name</FieldLabel>
              <Input
                id={id + '-name'}
                name="name"
                placeholder="Full name"
                required
                autoComplete="off"
                maxLength={accountLimits.name}
                disabled={busy}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? id + '-name-error' : undefined}
                onBlur={(e) => {
                  if (e.target.value.trim()) validateDetail('name', e.target.value)
                }}
                onChange={(e) => {
                  setFailure('')
                  if (errors.name) validateDetail('name', e.target.value)
                }}
              />
              {errors.name && (
                <FieldError id={id + '-name-error'}>{errors.name}</FieldError>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor={id + '-email'}>Login email</FieldLabel>
              <Input
                id={id + '-email'}
                name="email"
                type="email"
                placeholder="student@example.com"
                required
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={254}
                disabled={busy}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={
                  id +
                  '-email-hint' +
                  (errors.email ? ' ' + id + '-email-error' : '')
                }
                onBlur={(e) => {
                  if (e.target.value.trim()) validateDetail('email', e.target.value)
                }}
                onChange={(e) => {
                  setFailure('')
                  if (errors.email) validateDetail('email', e.target.value)
                }}
              />
              <FieldDescription className="text-xs" id={id + '-email-hint'}>
                You cannot change this email later.
              </FieldDescription>
              {errors.email && (
                <FieldError id={id + '-email-error'}>{errors.email}</FieldError>
              )}
            </Field>
            <PasswordFields
              creating
              key={open ? 'open' : 'closed'}
              busy={busy}
              errors={errors}
              clear={() => {
                setFailure('')
                setErrors((current) => ({
                  ...current,
                  password: undefined,
                  confirmPassword: undefined,
                }))
              }}
            />
            {failure && (
              <p role="alert" className="text-sm text-destructive">
                {failure}
              </p>
            )}
            <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <LockSimpleIcon size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              Share the login privately. We won’t send an email.
            </p>
          </FieldGroup>
          <div className="grid grid-cols-2 gap-3 rounded-b-[var(--radius)] border-t bg-muted/20 px-4 py-3 sm:px-5 [&_button]:min-h-11 [&_button]:whitespace-normal [&_button]:px-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              <UserPlusIcon size={16} aria-hidden="true" />
              {busy ? 'Adding student\u2026' : 'Add student'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
