import { toast as globalToast } from 'sonner'
import { useWorkspaceToast } from '../../components/workspace-notifications'
import { cn } from 'cn'
import { ChangePassword } from './change-password'
import { TeacherPasswordRecovery } from './teacher-password-recovery'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from '../../components/ui/card'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldError,
} from '../../components/ui/field'
import { AvatarPicker } from '../../components/avatar-picker'
import { Separator } from '../../components/ui/separator'
import { collectFieldErrors, type FieldErrors } from '../../lib/field-errors'
import { feedbackForAction } from '../../lib/haptics'
import { accountLimits, profileUpdateSchema } from './validation'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage, updateMyProfile } from '../../data/backend'
import type { Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import type { ClassroomData, Profile } from '../../domain/classroom'
import { HapticSettings } from '../../components/haptic-settings'
import { OfflineSettings } from '../../offline/offline-settings'
import { LogOut } from '../../components/icons'
import { Mascot, mascotKey, mascotOptions } from '../../components/mascots'
import type { MascotKey } from '../../components/mascots'
import { Notice, PageHeader } from '../../components/classroom'
import '../../styles/people.css'
import './profile.css'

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
  const [choosingPicture, setChoosingPicture] = useState(false)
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
    const feedback = feedbackForAction(event.currentTarget)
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
      feedback('error')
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
      setChoosingPicture(false)
      toast.success('Profile saved.', { id: 'profile-save-error' })
      feedback('success')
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
      feedback('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <Card aria-labelledby="profile-details-heading" className="gap-0 rounded-xl bg-muted p-1">
        <CardHeader className="px-3 py-3">
          <CardTitle>
            <h2 id="profile-details-heading">Personal details</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="rounded-t-[var(--radius)] border border-b-0 bg-background p-4 sm:p-5">
          <FieldGroup className="gap-4">
            <div className="profile-picture-row">
              <Mascot variant={editedAvatar ?? defaultAvatar} size={52} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Profile picture</p>
                <p className="text-sm text-muted-foreground">{mascotOptions.find(option => option.key === (editedAvatar ?? defaultAvatar))?.label}</p>
              </div>
              <Button type="button" variant="outline" size="sm" disabled={busy}
                aria-expanded={choosingPicture} aria-controls="profile-picture-options"
                onClick={() => setChoosingPicture(open => !open)}>
                {choosingPicture ? 'Hide choices' : 'Change picture'}
              </Button>
            </div>
            <div id="profile-picture-options" hidden={!choosingPicture}>
              <AvatarPicker
                label="Choose a picture"
                options={mascotOptions}
                value={editedAvatar ?? defaultAvatar}
                disabled={busy}
                onChange={(selected) => {
                  setMessage(null)
                  setEditedAvatar(selected === defaultAvatar ? null : selected)
                }}
                renderAvatar={(key) => <Mascot variant={key} size={42} />}
              />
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
                className="max-sm:min-h-11 max-sm:text-base"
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
            {fieldErrors.avatarKey && (
              <Notice error>{fieldErrors.avatarKey}</Notice>
            )}
            {message && <Notice error={message.error}>{message.title}</Notice>}
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-between gap-3 rounded-b-[var(--radius)] border bg-background px-4 py-3 text-xs text-muted-foreground sm:px-5">
          <span>{hasEdits ? 'Unsaved changes' : ''}</span>
          <Button type="submit" disabled={busy || !hasEdits}>
            {busy ? 'Saving\u2026' : 'Save changes'}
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
  userId,
  offlineData,
  teacher,
}: {
  client: Backend
  profile?: Profile
  email: string
  signOut: () => Promise<void>
  refresh: () => Promise<boolean>
  userId?: string
  offlineData?: ClassroomData
  teacher: boolean
}) {
  const toast = useWorkspaceToast()
  const [signingOut, setSigningOut] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const recoveryButton = useRef<HTMLButtonElement>(null)
  const canRecover = teacher && Boolean(email) && import.meta.env.VITE_TEACHER_EMAIL_RECOVERY === 'true'
  const [signOutError, setSignOutError] = useState('')
  async function leave(origin: HTMLElement) {
    if (signingOut) return
    const feedback = feedbackForAction(origin)
    setSigningOut(true)
    setSignOutError('')
    try {
      await signOut()
      globalToast.success('Signed out.', { id: 'signed-out' })
    } catch (cause) {
      setSignOutError(errorMessage(cause))
      toast.error('Could not sign out. Try again.', { id: 'sign-out-error' })
      feedback('error')
    } finally {
      setSigningOut(false)
    }
  }
  return (
    <div className="people-page">
      <PageHeader title="Profile" />
      <div
        className={cn(
          'people-profile-layout',
          !profile && 'people-account-only',
        )}
      >
        {profile && (
          <ProfileEditor client={client} profile={profile} refresh={refresh} />
        )}
        <div className="grid min-w-0 gap-4">
          <Card aria-labelledby="account-heading" className="gap-0 rounded-xl bg-muted p-1">
            <CardHeader className="px-3 py-3">
              <CardTitle>
                <h2 id="account-heading">Account</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex min-w-0 flex-col gap-3 rounded-[var(--radius)] border bg-background p-4">
              <dl className="people-account-username">
                <dt>Login username</dt>
                <dd>{email || 'Unavailable'}</dd>
              </dl>
              <Separator />
              <ChangePassword client={client} />
              {canRecover && (
                <>
                  <Button ref={recoveryButton} type="button" variant="link"
                    className="min-h-9 self-end px-0 max-sm:min-h-11"
                    aria-expanded={recovering}
                    aria-controls={recovering ? 'profile-recovery' : undefined}
                    onClick={() => setRecovering(open => !open)}>
                    Forgot password?
                  </Button>
                  {recovering && (
                    <Card id="profile-recovery" aria-labelledby="profile-recovery-heading"
                      size="sm" className="min-w-0 rounded-xl bg-muted">
                      <TeacherPasswordRecovery client={client} accountEmail={email}
                        onBack={() => { setRecovering(false); recoveryButton.current?.focus() }} />
                    </Card>
                  )}
                </>
              )}
              <Separator />
              <div className="people-account-session">
                <h3>Current session</h3>
                {signOutError && <Notice error>{signOutError}</Notice>}
                <Button
                  type="button"
                  variant="outline"
                  className="justify-self-start"
                  disabled={signingOut}
                  onClick={event => void leave(event.currentTarget)}
                >
                  <LogOut data-icon="inline-start" />
                  {signingOut ? 'Signing out\u2026' : 'Sign out'}
                </Button>
              </div>
            </CardContent>
          </Card>
          <HapticSettings />
          {userId && <OfflineSettings key={userId} userId={userId} data={offlineData} />}
        </div>
      </div>
    </div>
  )
}
