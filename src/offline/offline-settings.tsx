import { useSavedClassroom } from './use-saved-classroom'
import { getShellStatus, subscribeShellStatus } from './shell-status'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Separator } from '../components/ui/separator'
import { useCallback, useId, useState, useSyncExternalStore } from 'react'
import type { ClassroomData } from '../domain/classroom'
import { Button } from '../components/ui/button'
import { Notice } from '../components/classroom'
import { clearOfflineClassroom, enableOfflineClassroom, offlineClassroomEnabled, subscribeOfflineClassroom } from './classroom-cache'

function focusRevealedDetails(node: HTMLParagraphElement | null) {
  node?.focus({ preventScroll: true })
}

export function OfflineSettings({ userId, data }: { userId: string; data?: ClassroomData }) {
  return <AccountOfflineSettings key={userId} userId={userId} data={data} />
}

function AccountOfflineSettings({ userId, data }: { userId: string; data?: ClassroomData }) {
  const headingId = useId()
  const [showDetails, setShowDetails] = useState(false)
  const subscribe = useCallback((notify: () => void) => subscribeOfflineClassroom(userId, notify), [userId])
  const enabled = useSyncExternalStore(subscribe, () => offlineClassroomEnabled(userId), () => false)
  const savedClassroom = useSavedClassroom(userId, enabled)
  const shell = useSyncExternalStore(subscribeShellStatus, getShellStatus)
  const hasClass = data?.memberships.some(member => member.user_id === userId) ?? false
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  function change() {
    const saved = enabled ? clearOfflineClassroom(userId) : enableOfflineClassroom(userId, data)
    if (!saved) {
      setMessage({ text: 'Could not change offline storage. Check your browser storage settings and try again.', error: true })
      return
    }
    setMessage(enabled ? { text: 'Saved classroom data removed from this browser.', error: false } : null)
  }
  return <Card role="region" aria-labelledby={headingId} className="gap-0 rounded-xl bg-muted p-1">
    <CardHeader className="px-3 py-3">
      <CardTitle><h2 id={headingId}>Offline reading</h2></CardTitle>
    </CardHeader>
    <CardContent className="flex min-w-0 flex-col gap-3 rounded-[var(--radius)] border bg-background p-4">
      <div className="flex items-center justify-between gap-3">
        <p id={headingId + '-hint'} className="text-sm leading-relaxed text-muted-foreground">
          {enabled ? 'Class names and results are saved for 7 days on this device.' : 'While online, turn this on to save class names and results for 7 days. Use a trusted device.'}
        </p>
        <button type="button" role="switch" aria-checked={enabled} aria-labelledby={headingId}
          aria-describedby={headingId + '-hint'} disabled={!enabled && !hasClass} onClick={change}
          className="group inline-grid size-11 shrink-0 cursor-pointer place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50">
          <span aria-hidden="true" className="flex h-5 w-9 items-center rounded-full bg-muted-foreground p-0.5 group-aria-checked:bg-primary">
            <span className="size-4 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-4 motion-reduce:transition-none" />
          </span>
        </button>
      </div>
      {enabled && <p role="status" className="text-sm text-muted-foreground">
        {!savedClassroom ? 'Reconnect and open your classroom to save a current copy.'
          : shell === 'ready' ? 'Ready for offline reading.'
          : shell === 'preparing' ? 'Keep this page open and stay online while ChalkPost prepares for offline use.'
          : shell === 'development' ? 'This development server needs a connection to reopen. Use the installed app or production site to reopen offline.'
          : 'Your data is saved, but this browser could not prepare the app. Reload while online to retry.'}
      </p>}
      <Separator />
      {showDetails ? (
        <p className="offline-storage-details text-sm leading-relaxed text-muted-foreground" tabIndex={-1}
          ref={focusRevealedDetails}>
          Saved data includes test summaries and may include student names and results. Anyone using this browser could read it.
          Questions and account details are excluded. Signing out or a change in class access clears saved data.
        </p>
      ) : (
        <Button type="button" variant="outline" size="sm" className="self-start"
          aria-label="Show more about offline storage" onClick={() => setShowDetails(true)}>
          Show more
        </Button>
      )}
      {!enabled && !hasClass && <p className="text-sm text-muted-foreground">Connect and load a class you can access before enabling offline reading.</p>}
      {message && <Notice error={message.error}>{message.text}</Notice>}
    </CardContent>
  </Card>
}
