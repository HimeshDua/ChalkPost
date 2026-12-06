import { WorkspaceTitleContext } from '../components/workspace-heading'
import { WorkspaceTrail } from './workspace-trail'
import { WorkspaceNotifications } from '../components/workspace-notifications'
import { Dot } from '../components/dot'
import { showOfflineSurface } from './workspace-load-state'
import { clearDeviceEditorRecovery } from '../features/tests/editor-recovery'
import { useClassroom } from './use-classroom'
import type { WorkspacePage as WorkspacePageComponent } from './workspace-page'
import '../styles/people.css'
import '../features/tests/teacher.css'
import '../features/tests/student.css'
import { workspaceData } from './workspace-data'
import { studentDashboard } from '../features/tests/student-dashboard'
import { StudentNotifications } from '../features/tests/student-overview'
import { isSuperAdmin } from '../../supabase/functions/_shared/super-admin'
import { SignIn } from '../features/accounts/sign-in'
import { Activity, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { assignmentScope } from '../data/assignment-scope'
import { clearOfflineClassroom, updateOfflineClassroom } from '../offline/classroom-cache'
import { OfflineSettings } from '../offline/offline-settings'
import { OfflineLibrary } from '../offline/library-reader'
import { OfflineWorkspace } from '../offline/offline-workspace'
import { PersistedWorkspace } from '../offline/persisted-workspace'
import { readPersistedClassroom } from '../offline/persisted-reader'
import { useSavedClassroom } from '../offline/use-saved-classroom'
import { useOnline } from '../offline/use-online'
import type { Session } from '@supabase/supabase-js'
import { backend } from '../data/backend'
import type { Backend } from '../data/backend'
import { ProfilePage } from '../features/accounts/profile'
import { WorkspaceLoadError } from './workspace-load-error'
import { WorkspaceSkeleton } from './workspace-skeleton'
import { PageState } from '../components/page-state'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '../components/ui/sidebar'
import { avatarKeys } from '../domain/avatar'
import { WorkspaceSidebar } from './workspace-sidebar'
import { TooltipProvider } from '../components/ui/tooltip'

import { QuickFind } from './quick-find'
import { breadcrumbParents, destinations, studentReviewRedirect } from './destinations'
import { duplicateTestId } from '../features/tests/test-link'
import { Button } from '../components/ui/button'
import './shell.css'
import '../styles/mobile-pills.css'

const AddTeacher = lazy(() => import('../features/admin/add-teacher').then(
  module => ({ default: module.AddTeacher }),
  () => ({ default: WorkspacePageError }),
))

function WorkspacePageError() {
  return <PageState title="Couldn’t open this page" description="Check your connection and reload."
    action={<Button onClick={() => window.location.reload()}>Reload</Button>} />
}

function Loading() {
  return (
    <main className="cp-loading">
      <div className="grid justify-items-center gap-2" role="status">
        <Dot pose="wait" compact />
        <span className="text-sm text-muted-foreground">Opening ChalkPost…</span>
      </div>
    </main>
  )
}

export function App() {
  const online = useOnline()
  const lastUser = useRef<string | undefined>(undefined)
  const [session, setSession] = useState<Session | null | undefined>(backend ? undefined : null)
  const [offlineRevision, setOfflineRevision] = useState(0)
  const signedOut = useRef(false)
  const persisted = useMemo(() => !online && !session && backend && !signedOut.current
    ? readPersistedClassroom(import.meta.env.VITE_SUPABASE_URL, window.location.origin) : null,
  [online, session, offlineRevision])
  const persistedUser = useRef<string | undefined>(undefined)
  const recoveredId = persisted?.userId
  useLayoutEffect(() => {
    if (!recoveredId) return
    // Storage and the auth broadcast can arrive in either order on another tab.
    if (persistedUser.current && persistedUser.current !== recoveredId) {
      clearOfflineClassroom(persistedUser.current)
      clearDeviceEditorRecovery(persistedUser.current)
    }
    persistedUser.current = recoveredId
  }, [recoveredId])

  useEffect(() => {
    function invalidate() { setOfflineRevision(value => value + 1) }
    window.addEventListener('storage', invalidate)
    window.addEventListener('chalkpost:offline-cleared', invalidate)
    window.addEventListener('focus', invalidate)
    const timer = persisted ? window.setTimeout(invalidate, Math.max(1, persisted.expiresAt - Date.now())) : undefined
    return () => {
      window.removeEventListener('storage', invalidate)
      window.removeEventListener('chalkpost:offline-cleared', invalidate)
      window.removeEventListener('focus', invalidate)
      window.clearTimeout(timer)
    }
  }, [persisted])

  useEffect(() => {
    if (!backend) return
    const { data } = backend.auth.onAuthStateChange((event, updated) => {
      if (event === 'SIGNED_OUT') {
        signedOut.current = true
        if (persistedUser.current) {
          clearOfflineClassroom(persistedUser.current)
          clearDeviceEditorRecovery(persistedUser.current)
        }
      } else if (updated) {
        signedOut.current = false
        if (isSuperAdmin(updated.user)) {
          clearOfflineClassroom(updated.user.id)
          clearDeviceEditorRecovery(updated.user.id)
        }
        if (persistedUser.current && updated.user.id !== persistedUser.current) {
          clearOfflineClassroom(persistedUser.current)
          clearDeviceEditorRecovery(persistedUser.current)
        }
        persistedUser.current = undefined
      }
      if (lastUser.current && updated?.user.id !== lastUser.current) {
        clearOfflineClassroom(lastUser.current)
        clearDeviceEditorRecovery(lastUser.current)
      }
      lastUser.current = updated?.user.id
      setSession(updated)
      setOfflineRevision(value => value + 1)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (!online && !session) return persisted
    ? <PersistedWorkspace key={persisted.userId} userId={persisted.userId} data={persisted.data} />
    : <main className="px-5"><PageState title="Reconnect to verify your account" pose="wait" alert={false}
      description="Your sign-in may need refreshing before saved classroom data can open. Reconnect and sign in to the same account." /></main>
  if (session === undefined) return <Loading />
  if (!session || !backend) return <SignIn client={backend} />
  if (isSuperAdmin(session.user)) return (
    <Suspense fallback={<Loading />}>
      <AddTeacher key={session.user.id} client={backend} />
    </Suspense>
  )
  return (
    <WorkspaceNotifications key={session.user.id}>
      <Workspace
        client={backend}
        userId={session.user.id}
        email={session.user.email ?? ''}
      />
    </WorkspaceNotifications>
  )
}

function Workspace({ client, userId, email }: { client: Backend; userId: string; email: string }) {
  const [path, setPath] = useState(() => window.location.hash.slice(1))
  const { data: live, ready, error, refresh, needsReconnect } = useClassroom(client, userId, path)
  const online = useOnline()
  const disconnected = showOfflineSurface(online, error, needsReconnect)
  const saved = useSavedClassroom(userId, disconnected && !live)
  const data = live ?? saved?.data ?? null
  useEffect(() => { if (error === 'access') clearOfflineClassroom(userId) }, [error, userId])
  const [retrying, setRetrying] = useState(false)
  async function retryLoad() {
    if (retrying) return
    setRetrying(true)
    try {
      await refresh('retry')
    } finally {
      setRetrying(false)
    }
  }
  useEffect(() => {
    function onHashChange() {
      setPath(window.location.hash.slice(1))
      window.scrollTo({ top: 0 })
      requestAnimationFrame(() =>
        document.getElementById('main-content')?.focus({ preventScroll: true }),
      )
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  async function signOut() {
    if (!navigator.onLine) throw new Error('Reconnect to sign out. You can remove saved data from Profile while offline.')
    const { error: signOutError } = await client.auth.signOut()
    if (signOutError) throw signOutError
    window.location.hash = '/'
  }

  const own = data?.memberships.filter((member) => member.user_id === userId) ?? []
  const teacher = own.some((member) => member.role === 'teacher')
  const profile = data?.profiles.find((item) => item.user_id === userId)
  const avatar = profile?.avatar_key
  useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('#app-favicon')
    if (!icon || !avatar || avatar === 'dot' || !avatarKeys.some(key => key === avatar)) return
    icon.href = '/avatars/' + avatar + '.svg'
    icon.type = 'image/svg+xml'
    icon.sizes.value = 'any'
    return () => {
      icon.href = '/dot/icon-32.png'
      icon.type = 'image/png'
      icon.sizes.value = '32x32'
    }
  }, [avatar])

  const name = profile?.display_name ?? own[0]?.display_name ?? email
  const home = teacher ? '/classes' : '/my-tests'
  const scoped = useMemo(
    () => (data ? workspaceData(data, userId, teacher) : null),
    [data, userId, teacher],
  )
  const dashboard = useMemo(
    () => scoped && !teacher ? studentDashboard(scoped, userId) : null,
    [scoped, teacher, userId],
  )
  const redirect = studentReviewRedirect(path, scoped, teacher)
  const route = redirect ?? (path === '' || path === '/' ? home : path)
  useEffect(() => {
    if (redirect && window.location.hash === '#' + path) {
      window.location.replace('#' + redirect)
    }
  }, [path, redirect])
  const section =
    route === '/library'
      ? 'Subject library'
      : route === '/providers'
        ? 'AI settings'
        : route === '/profile'
          ? 'Profile'
          : route.startsWith('/classes') || route.startsWith('/students/')
            ? 'Classes'
            : teacher
              ? 'Tests'
              : 'My tests'
  const overview = live && ready && !error && !disconnected && !assignmentScope(path) ? live : undefined
  useEffect(() => { if (overview) updateOfflineClassroom(userId, overview) }, [overview, userId])
  // Keep unsaved forms mounted when connectivity drops on the current page.
  // Never mount a new network-dependent route while browsing offline.
  const lastMounted = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!disconnected && ready) lastMounted.current = route
    else if (lastMounted.current !== route) lastMounted.current = null
  }, [disconnected, ready, route])
  const manualDraft = route === '/tests/new' && teacher && Boolean(scoped)
  const pages = useMemo(() => destinations(scoped, teacher), [scoped, teacher])
  const copyId = duplicateTestId(route)
  const currentPage = pages.find((page) => page.href === route)
    ?? (teacher && copyId && scoped?.tests.some(test => test.id === copyId)
      ? pages.find(page => page.href === '/tests/new')
      : undefined)
  const role = own.length ? (teacher ? 'Teacher' : 'Student') : 'Account'

  const pageTitle = currentPage?.label ?? (!data ? (path && path !== '/' ? section : 'Workspace') : own.length ? 'Page unavailable' : 'Class access pending')
  useEffect(() => {
    const originalTitle = document.title
    document.title = `${pageTitle} · ChalkPost`
    return () => { document.title = originalTitle }
  }, [pageTitle])

  // Load the signed-in screens alongside the classroom reads, after authentication.
  const [WorkspacePage, setWorkspacePage] = useState<typeof WorkspacePageComponent>(() => WorkspaceSkeleton)
  useEffect(() => {
    let active = true
    void import('./workspace-page').then(
      module => { if (active) setWorkspacePage(() => module.WorkspacePage) },
      () => { if (active) setWorkspacePage(() => WorkspacePageError) },
    )
    return () => { active = false }
  }, [])
  if (!data && !error && !disconnected) return <Loading />

  return (
    <TooltipProvider>
      <SidebarProvider className="console-layout">
        <a
          href="#main-content"
          className="skip-link"
          onClick={(event) => {
            event.preventDefault()
            document.getElementById('main-content')?.focus()
          }}
        >
          Skip to content
        </a>
        <WorkspaceSidebar
          home={home}
          route={route}
          teacher={teacher}
          hasAccess={own.length > 0}
          loading={!data && !error && !disconnected}
          classes={scoped?.classes ?? []}
          name={name}
          role={role}
          email={email}
          avatar={profile?.avatar_key}
          signOut={signOut}
        />
        <SidebarInset className="min-w-0">
          <header className="console-header">
            <SidebarTrigger className="size-10 shrink-0" />
            <WorkspaceTrail parents={breadcrumbParents(route, pages, scoped)} title={pageTitle} />
            <QuickFind pages={pages} />
            {dashboard && own.length > 0 && (
              <StudentNotifications studentId={userId} notifications={dashboard.notifications} />
            )}
          </header>
          <WorkspaceTitleContext.Provider value={pageTitle}>
          <div className="console-body" data-workspace-role={teacher ? 'teacher' : 'student'}>
            <div className="content" id="main-content" tabIndex={-1}>
              {disconnected && <>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-3 text-sm">
                  <p role="status">{online && (retrying || !error) ? 'Reconnecting to your classroom…'
                    : manualDraft ? 'Working offline · Local draft'
                    : online ? 'Classroom unavailable · Showing saved data' : 'Offline · Read only'}</p>
                  {online && error && <Button variant="outline" disabled={retrying} onClick={retryLoad}>{retrying ? 'Retrying…' : 'Try again'}</Button>}
                </div>
                {!manualDraft && <OfflineWorkspace data={scoped} teacher={teacher} userId={userId} route={route}
                  loadedStudentRecord={Boolean(live && ready && route === assignmentScope(path))}
                  profileSettings={<OfflineSettings userId={userId} />}
                  library={<OfflineLibrary userId={userId} />} />}
              </>}
              <Activity mode={disconnected && !manualDraft ? "hidden" : "visible"}>
              {(!disconnected || manualDraft || lastMounted.current === route) && <>
              {!disconnected && error && <WorkspaceLoadError reason={error} stale={ready} retrying={retrying} retry={retryLoad} />}
              {!disconnected && !ready && !error && <WorkspaceSkeleton route={route} />}
              {route === '/profile' && ready ? (
                <ProfilePage
                  client={client}
                  profile={profile}
                  email={email}
                  signOut={signOut}
                  refresh={refresh}
                  userId={userId}
                  offlineData={overview}
                  teacher={teacher}
                />
              ) : (
                (ready || disconnected && manualDraft) && scoped &&
                (own.length ? (
                  <WorkspacePage
                    client={client}
                    data={scoped}
                    dashboard={dashboard}
                    route={route}
                    offline={disconnected}
                    teacher={teacher}
                    userId={userId}
                    refresh={refresh}
                  />
                ) : (
                  <PageState pose="wait" alert={false} title="Class access pending"
                    description="Ask your teacher to add your account to a class."
                    action={<Button render={<a href="#/profile" />} nativeButton={false} variant="outline">
                      View profile
                    </Button>} />
                ))
              )}
              </>}
              </Activity>
            </div>
          </div>
          </WorkspaceTitleContext.Provider>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

