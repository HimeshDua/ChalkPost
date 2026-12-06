import { useEffect, useState } from 'react'
import type { ClassroomData } from '../domain/classroom'
import { ActionLink } from '../components/classroom'
import { studentReviewRedirect } from '../app/destinations'
import { workspaceData } from '../app/workspace-data'
import { OfflineSettings } from './offline-settings'
import { OfflineWorkspace } from './offline-workspace'

// Deliberately has no backend client, editor, account form or live-page import.
export function PersistedWorkspace({ userId, data }: { userId: string; data: ClassroomData }) {
  const [path, setPath] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    function navigate() {
      setPath(window.location.hash.slice(1))
      document.getElementById('offline-content')?.focus()
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const teacher = data.memberships.some(member => member.user_id === userId && member.role === 'teacher')
  const scoped = workspaceData(data, userId, teacher)
  const home = teacher ? '/tests' : '/my-tests'
  const route = !path || path === '/' ? home : studentReviewRedirect(path, scoped, teacher) ?? path
  return <main className="console-body">
    <div className="content grid min-w-0 gap-5">
      <p role="status" className="text-sm text-muted-foreground">Offline · Read only. Reconnect to verify your sign-in.</p>
      <nav aria-label="Saved classroom" className="flex flex-wrap gap-3">
        <ActionLink href={'#' + home}>{teacher ? 'Tests' : 'My tests'}</ActionLink>
        {teacher && <ActionLink href="#/classes">Classes</ActionLink>}
        {!teacher && <ActionLink href="#/my-progress">My progress</ActionLink>}
        <ActionLink href="#/profile">Offline settings</ActionLink>
      </nav>
      <div id="offline-content" tabIndex={-1}>
        <OfflineWorkspace data={scoped} userId={userId} teacher={teacher} route={route}
          allowLocalDraft={false} profileSettings={<OfflineSettings userId={userId} />} library={null} />
      </div>
    </div>
  </main>
}
