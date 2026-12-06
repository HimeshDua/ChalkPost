import { WorkspaceTrail } from './workspace-trail'
import { WorkspaceNotifications } from '../components/workspace-notifications'
import { Dot } from '../components/dot'
import { useClassroom } from './use-classroom'
import { WorkspacePage } from './workspace-page'
import { workspaceData } from './workspace-data'
import { SignIn } from '../features/accounts/sign-in'
import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { backend } from '../data/backend'
import type { Backend } from '../data/backend'
import { ProfilePage } from '../features/accounts/profile'
import { Notice } from '../components/classroom'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '../components/ui/sidebar'
import { avatarKeys } from '../domain/avatar'
import { WorkspaceSidebar } from './workspace-sidebar'
import { TooltipProvider } from '../components/ui/tooltip'

import { QuickFind } from './quick-find'
import { breadcrumbParents, destinations } from './destinations'
import { duplicateTestId } from '../features/tests/test-link'
import { Button } from '../components/ui/button'
import { Skeleton } from '../components/ui/skeleton'
import './shell.css'

function Loading() {
  return (
    <main className="cp-loading">
      <div className="grid justify-items-center gap-2">
        <Dot pose="wait" />
        <strong className="text-lg">ChalkPost</strong>
      </div>
      <div className="flex flex-col gap-3" role="status" aria-label="Loading ChalkPost">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-28" />
        <span className="sr-only">Loading ChalkPost…</span>
      </div>
    </main>
  )
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(backend ? undefined : null)

  useEffect(() => {
    if (!backend) return
    const { data } = backend.auth.onAuthStateChange((_event, updated) => setSession(updated))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <Loading />
  if (!session || !backend) return <SignIn client={backend} />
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
  const { data, error, refresh } = useClassroom(client)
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
  const [path, setPath] = useState(() => window.location.hash.slice(1))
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
  const home = teacher ? '/tests' : '/my-tests'
  const route = path === '' || path === '/' ? home : path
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
  const scoped = useMemo(
    () => (data ? workspaceData(data, userId, teacher) : null),
    [data, userId, teacher],
  )
  const pages = destinations(scoped, teacher)
  const classes = pages.filter((page) => page.href.startsWith('/classes/'))
  const copyId = duplicateTestId(route)
  const currentPage = pages.find((page) => page.href === route)
    ?? (teacher && copyId && scoped?.tests.some(test => test.id === copyId)
      ? pages.find(page => page.href === '/tests/new')
      : undefined)
  const role = own.length ? (teacher ? 'Teacher' : 'Student') : 'Account'

  const pageTitle = currentPage?.label ?? (!data ? section : own.length ? 'Page unavailable' : 'Class access pending')
  useEffect(() => {
    const originalTitle = document.title
    document.title = `${pageTitle} · ChalkPost`
    return () => { document.title = originalTitle }
  }, [pageTitle])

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
          classes={classes}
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
          </header>
          <div className="console-body">
            <div className="content" id="main-content" tabIndex={-1}>
              {error && (
                <div className="load-error">
                  {!data && <Dot pose="think" />}
                  <Notice error>{error}</Notice>
                  <Button variant="outline" disabled={retrying} onClick={retryLoad}>
                    {retrying ? 'Retrying…' : 'Try again'}
                  </Button>
                </div>
              )}
              {!data && !error && (
                <div
                  className="flex flex-col gap-4"
                  role="status"
                  aria-label="Loading your classes"
                >
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <Dot pose="wait" compact /> Loading your classes…
                  </div>
                  <Skeleton className="h-32 w-full" />
                  <Skeleton className="h-48 w-full" />
                </div>
              )}
              {route === '/profile' ? (
                <ProfilePage
                  client={client}
                  profile={profile}
                  email={email}
                  signOut={signOut}
                  refresh={refresh}
                />
              ) : (
                scoped &&
                (own.length ? (
                  <WorkspacePage
                    client={client}
                    data={scoped}
                    route={route}
                    teacher={teacher}
                    userId={userId}
                    refresh={refresh}
                  />
                ) : (
                  <section className="workspace-message">
                    <Dot pose="wait" />
                    <h1>Class access pending</h1>
                    <p>Ask your teacher to add your account to a class.</p>
                    <Button render={<a href="#/profile" />} nativeButton={false} variant="outline">
                      View profile
                    </Button>
                  </section>
                ))
              )}
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

