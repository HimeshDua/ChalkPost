import { useCallback, useId, useState, useSyncExternalStore } from 'react'
import type { ClassroomData } from '../domain/classroom'
import { Button } from '../components/ui/button'
import { Notice } from '../components/classroom'
import { clearOfflineClassroom, enableOfflineClassroom, offlineClassroomEnabled, subscribeOfflineClassroom } from './classroom-cache'

export function OfflineSettings({ userId, data }: { userId: string; data?: ClassroomData }) {
  return <AccountOfflineSettings key={userId} userId={userId} data={data} />
}

function AccountOfflineSettings({ userId, data }: { userId: string; data?: ClassroomData }) {
  const headingId = useId()
  const subscribe = useCallback((notify: () => void) => subscribeOfflineClassroom(userId, notify), [userId])
  const enabled = useSyncExternalStore(subscribe, () => offlineClassroomEnabled(userId), () => false)
  const hasClass = data?.memberships.some(member => member.user_id === userId) ?? false
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  function change() {
    const saved = enabled ? clearOfflineClassroom(userId) : enableOfflineClassroom(userId, data)
    if (!saved) {
      setMessage({ text: 'Could not change offline storage. Check your browser storage settings and try again.', error: true })
      return
    }
    setMessage({ text: enabled ? 'Saved classroom data removed from this browser.' : 'Offline reading enabled for this account in this browser.', error: false })
  }
  return <section aria-labelledby={headingId} className="grid min-w-0 gap-3">
    <div className="space-y-1">
      <h3 id={headingId} className="font-medium">Offline reading</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">Save class names, test summaries and results in this browser for up to 7 days. Teacher snapshots can include student names and results. Questions and account details are excluded.</p>
      <p className="text-sm leading-relaxed text-muted-foreground">Use only on a device you trust. Anyone using this browser may be able to read saved data. Signing out or a change to your class access removes it.</p>
    </div>
    <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={change}
      disabled={!enabled && !hasClass}>
      {enabled ? 'Remove offline data' : 'Enable offline reading'}
    </Button>
    {!enabled && !hasClass && <p className="text-sm text-muted-foreground">Connect and load a class you can access before enabling offline reading.</p>}
    {message && <Notice error={message.error}>{message.text}</Notice>}
  </section>
}
