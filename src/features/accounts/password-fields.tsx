import { Field, FieldLabel, FieldGroup } from '../../components/ui/field'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash'
import { useId, useState, type ComponentProps } from 'react'
import {
  passwordBytes,
  passwordMin,
  passwordProblem,
  passwordStrength,
} from '../../../supabase/functions/_shared/password.ts'
import { Input } from '../../components/ui/input'
import type { FieldErrors } from '../../lib/field-errors'

export function PasswordInput({ label, ...props }: ComponentProps<typeof Input> & { label: string }) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeSlashIcon : EyeIcon
  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        autoCapitalize="none"
        spellCheck={false}
        className="pr-12 [@media(any-pointer:coarse)]:min-h-11 [&::-ms-reveal]:hidden"
      />
      <button
        type="button"
        disabled={props.disabled}
        aria-label={(visible ? 'Hide ' : 'Show ') + label}
        aria-controls={props.id}
        onClick={() => setVisible(current => !current)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-primary disabled:opacity-50"
      >
        <Icon size={18} aria-hidden="true" />
      </button>
    </div>
  )
}

const levels = [
  { label: '', bar: '' },
  { label: 'Weak', bar: 'w-1/3 bg-destructive' },
  { label: 'Fair', bar: 'w-2/3 bg-amber-500' },
  { label: 'Strong', bar: 'w-full bg-emerald-600 dark:bg-emerald-400' },
]

export function PasswordFields({
  creating = false,
  alwaysShowConfirmation = false,
  busy,
  errors,
  clear,
}: {
  creating?: boolean
  alwaysShowConfirmation?: boolean
  busy: boolean
  errors: FieldErrors
  clear: () => void
}) {
  const id = useId()
  const [value, setValue] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [confirmationState, setConfirmationState] = useState<'empty' | 'typing' | 'check'>('empty')
  const [passwordBlurred, setPasswordBlurred] = useState(false)
  const strength = passwordStrength(value)
  const level = levels[strength]
  const problem = errors.password || (value ? passwordProblem(value) : '')
  const confirmationProblem = !confirmation
    ? 'Confirm the password.'
    : confirmation !== value && 'Passwords do not match.'
  const checkConfirmation = confirmationState === 'check' ||
    (confirmationState === 'typing' && !value.startsWith(confirmation))
  const mismatch = errors.confirmPassword || (checkConfirmation && confirmationProblem)
  const remaining = passwordMin - Array.from(value.trim()).length
  const showRemaining = remaining > 0 && value.trim() !== '' && !errors.password &&
    new TextEncoder().encode(value).length <= passwordBytes
  const invalid = Boolean(problem && (!showRemaining || passwordBlurred))
  const hint = showRemaining
    ? `${remaining} more character${remaining === 1 ? '' : 's'} needed.`
    : problem || (!value && `At least ${passwordMin} characters.`)

  return (
    <FieldGroup className="gap-4">
      <Field>
        <FieldLabel htmlFor={id}>{creating ? 'Password' : 'New password'}</FieldLabel>
        <PasswordInput
          label={creating ? 'password' : 'new password'}
          id={id}
          name="password"
          autoComplete="new-password"
          required
          disabled={busy}
          value={value}
          onBlur={() => setPasswordBlurred(true)}
          aria-invalid={invalid}
          aria-describedby={id + '-hint'}
          onChange={(e) => {
            setValue(e.target.value)
            if (!e.target.value) {
              setConfirmation('')
              setConfirmationState('empty')
              setPasswordBlurred(false)
            } else if (confirmation) {
              setConfirmationState('check')
            }
            clear()
          }}
        />
        <div id={id + '-hint'} aria-live="polite" aria-atomic="true" className="grid gap-1 text-xs">
          {value && (
            <div className="flex items-center gap-3">
              <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                <div className={`h-full rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-200 ${level.bar}`} />
              </div>
              <span className="font-semibold">
                <span className="sr-only">Password strength: </span>{level.label}
              </span>
            </div>
          )}
          {hint && (
            <span className={invalid ? 'text-destructive' : 'text-muted-foreground'}>
              {errors.password && !value && creating ? 'Enter a password.' : hint}
            </span>
          )}
        </div>
      </Field>
      {value || alwaysShowConfirmation ? (
        <div className="grid grid-rows-[1fr] motion-safe:transition-[grid-template-rows] motion-safe:duration-150 motion-safe:ease-out starting:grid-rows-[0fr]">
          <div className="min-h-0 overflow-clip [overflow-clip-margin:8px]">
            <Field>
              <FieldLabel htmlFor={id + '-confirm'}>Confirm password</FieldLabel>
              <PasswordInput
                label="password confirmation"
                id={id + '-confirm'}
                name="confirmPassword"
                autoComplete="new-password"
                required
                disabled={busy}
                value={confirmation}
                onBlur={() => { if (confirmationState === 'typing') setConfirmationState('check') }}
                aria-invalid={Boolean(mismatch)}
                aria-describedby={id + '-match'}
                onChange={(e) => {
                  setConfirmation(e.target.value)
                  setConfirmationState('typing')
                  clear()
                }}
              />
              <span
                id={id + '-match'}
                aria-live="polite"
                className={`text-xs empty:sr-only ${mismatch ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}`}
              >
                {mismatch || (confirmation && confirmation === value && 'Passwords match.')}
              </span>
            </Field>
          </div>
        </div>
      ) : (
        <input type="hidden" name="confirmPassword" value="" />
      )}
    </FieldGroup>
  )
}
