import { toast as globalToast } from 'sonner'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { cn } from 'cn'
import { ChangePassword } from './change-password'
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
  FieldSet,
  FieldLegend,
} from '../../components/ui/field'
import { Radio } from '@base-ui/react/radio'
import { CheckIcon } from '@phosphor-icons/react'
import { RadioGroup } from '../../components/ui/radio-group'
import { Separator } from '../../components/ui/separator'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { accountLimits, profileUpdateSchema } from './validation'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage, updateMyProfile } from '../../data/backend'
import type { Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import type { Profile } from '../../domain/classroom'
import { LogOut } from '../../components/icons'
import { Mascot, mascotKey, mascotOptions } from '../../components/mascots'
import type { MascotKey } from '../../components/mascots'
import { Notice, PageHeader } from '../../components/classroom'
import '../../styles/people.css'

function ProfileEditor({
  client,
  profile,
  refresh,
}: {
  client: Backend
  profile: Profile
  refresh: () => Promise<boolean>
}) {
  const toast = useWorkspaceToast()
  const [editedName, setEditedName] = useState<string | null>(null)
  const [editedAvatar, setEditedAvatar] = useState<MascotKey | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{
    title: string
    error: boolean
  } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const defaultAvatar = mascotKey(profile.avatar_key)
  const hasEdits = editedName !== null || editedAvatar !== null
  function validateName(value: string) {
    const parsed = profileUpdateSchema.safeParse({
      displayName: value,
      avatarKey: null,
    })
    setFieldErrors(parsed.success ? {} : collectFieldErrors(parsed.error))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !hasEdits) return
    const parsed = profileUpdateSchema.safeParse({
      displayName: editedName,
      avatarKey: editedAvatar,
    })
    setMessage(null)
    if (!parsed.success) {
      setFieldErrors(collectFieldErrors(parsed.error))
      const invalid = event.currentTarget.elements.namedItem('displayName')
      if (invalid instanceof HTMLElement)
        requestAnimationFrame(() => invalid.focus())
      return
    }
    setFieldErrors({})
    setBusy(true)
    try {
      await updateMyProfile(
        client,
        parsed.data.displayName,
        parsed.data.avatarKey,
      )
      toast.success('Profile saved.', { id: 'profile-save-error' })
      const refreshed = await refresh()
      if (refreshed) {
        setEditedName(null)
        setEditedAvatar(null)
      }
      if (!refreshed) setMessage({
        title: 'Profile saved. Refresh the page to see your changes.',
        error: false,
      })
    } catch (cause) {
      setMessage({ title: errorMessage(cause), error: true })
      toast.error('Could not save your profile. Try again.', { id: 'profile-save-error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <Card aria-labelledby="profile-details-heading">
        <CardHeader>
          <CardTitle>
            <h2 id="profile-details-heading">Personal details</h2>
          </CardTitle>
          <CardDescription>
            Choose the name and avatar your class sees.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="people-profile-preview">
              <Mascot variant={editedAvatar ?? defaultAvatar} size={52} />
              <div>
                <span>Profile preview</span>
                <strong>{editedName?.trim() || profile.display_name}</strong>
              </div>
            </div>
            <Field
              data-invalid={Boolean(fieldErrors.displayName)}
              data-disabled={busy}
            >
              <FieldLabel htmlFor="profile-display-name">
                Display name
              </FieldLabel>
              <Input
                id="profile-display-name"
                name="displayName"
                aria-invalid={Boolean(fieldErrors.displayName)}
                aria-describedby={
                  fieldErrors.displayName ? 'profile-name-error' : undefined
                }

                value={editedName ?? profile.display_name}
                required
                maxLength={accountLimits.name}
                disabled={busy}
                autoComplete="name"
                onBlur={(event) => validateName(event.target.value)}
                onChange={(event) => {
                  validateName(event.target.value)
                  setMessage(null)
                  setEditedName(
                    event.target.value === profile.display_name
                      ? null
                      : event.target.value,
                  )
                }}
              />
              {fieldErrors.displayName && (
                <FieldError id="profile-name-error">
                  {fieldErrors.displayName}
                </FieldError>
              )}
            </Field>
            <FieldSet disabled={busy}>
              <FieldLegend variant="label">Profile picture</FieldLegend>
              <RadioGroup
                className="people-mascot-options"
                aria-label="Profile picture"
                value={editedAvatar ?? defaultAvatar}
                onValueChange={(value) => {
                  const selected = value as MascotKey
                  setMessage(null)
                  setEditedAvatar(selected === defaultAvatar ? null : selected)
                }}
              >
                {mascotOptions.map((option) => (
                  <Radio.Root
                    className="people-mascot-choice"
                    key={option.key}
                    value={option.key}
                    disabled={busy}
                    aria-label={option.label}
                  >
                    <Mascot variant={option.key} size={56} />
                    <span>{option.label}</span>
                    <Radio.Indicator className="people-mascot-check">
                      <CheckIcon weight="bold" aria-hidden />
                    </Radio.Indicator>
                  </Radio.Root>
                ))}
              </RadioGroup>
            </FieldSet>
            {fieldErrors.avatarKey && (
              <Notice error>{fieldErrors.avatarKey}</Notice>
            )}
            {message && <Notice error={message.error}>{message.title}</Notice>}
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-between gap-3">
          <span>{hasEdits ? 'Unsaved changes' : ''}</span>
          <Button type="submit" disabled={busy || !hasEdits}>
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

export function ProfilePage({
  client,
  profile,
  email,
  signOut,
  refresh,
}: {
  client: Backend
  profile?: Profile
  email: string
  signOut: () => Promise<void>
  refresh: () => Promise<boolean>
}) {
  const toast = useWorkspaceToast()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  async function leave() {
    if (signingOut) return
    setSigningOut(true)
    setSignOutError('')
    try {
      await signOut()
      globalToast.success('Signed out.', { id: 'signed-out' })
    } catch (cause) {
      setSignOutError(errorMessage(cause))
      toast.error('Could not sign out. Try again.', { id: 'sign-out-error' })
    } finally {
      setSigningOut(false)
    }
  }
  return (
    <div className="people-page">
      <PageHeader
        title="Profile"
        description="Manage your classroom profile and sign-in details."
      />
      <div
        className={cn(
          'people-profile-layout',
          !profile && 'people-account-only',
        )}
      >
        {profile && (
          <ProfileEditor client={client} profile={profile} refresh={refresh} />
        )}
        <Card aria-labelledby="account-heading">
          <CardHeader>
            <CardTitle>
              <h2 id="account-heading">Account</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <dl className="people-account-username">
              <dt>Login username</dt>
              <dd>{email || 'Unavailable'}</dd>
            </dl>
            <Separator />
            <ChangePassword client={client} />
            <Separator />
            <div className="people-account-session">
              <div>
                <h3>Current session</h3>
                <p>Sign out when using a shared device.</p>
              </div>
              {signOutError && <Notice error>{signOutError}</Notice>}
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                disabled={signingOut}
                onClick={() => void leave()}
              >
                <LogOut data-icon="inline-start" />
                {signingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
