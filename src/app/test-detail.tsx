import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Button } from '../components/ui/button'
import type { Backend } from '../data/backend'
import type { Test, TestSummary } from '../domain/classroom'
import { LoadingRegion, LoadingRows } from '../components/loading-layout'
import { Skeleton } from '../components/ui/skeleton'
import { ActionLink, Notice } from '../components/classroom'
import { Card } from '../components/ui/card'
import { PageState } from '../components/page-state'
import { workspaceFailure, type WorkspaceFailure } from './workspace-load-state'

type DetailFailure = WorkspaceFailure | 'changed' | 'unavailable'

const guidance: Record<DetailFailure, string> = {
  network: 'Check your internet connection, then try again.',
  access: 'Check that you’re signed in with the account your class uses.',
  schema: 'Test details are unavailable. If this continues, let your ChalkPost administrator know.',
  unknown: 'Try loading the test again. If this continues, contact your ChalkPost administrator.',
  changed: 'The publication status changed. Return to the test list to open the current version.',
  unavailable: 'This test may have been removed or your class access may have changed. Refresh the workspace.',
}

// Key this boundary by route and test ID. Keep the editor mounted across revisions
// so a background refresh cannot erase unsaved input.
export function TestDetail({ client, summary, children }: {
  client: Backend
  summary: TestSummary
  children: (test: Test) => ReactNode
}) {
  const { id, revision, published_at } = summary
  const [loaded, setLoaded] = useState<{ client: Backend; test: Test } | null>(null)
  const test = loaded?.client === client && loaded.test.id === id ? loaded.test : null
  const [error, setError] = useState<DetailFailure | null>(null)
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    setLoading(true)
    async function load() {
      try {
        const { data, error, status } = await client.from('tests').select('*').eq('id', id)
          .abortSignal(controller.signal).single()
        if (controller.signal.aborted) return
        if (error) throw { ...error, status }
        if (!data || data.published_at !== published_at) {
          setLoaded(null)
          setError(data ? 'changed' : 'unavailable')
          return
        }
        if (!controller.signal.aborted) setLoaded({ client, test: data })
      } catch (cause) {
        if (controller.signal.aborted) return
        const entry = typeof cause === 'object' && cause !== null ? cause : {}
        const status = 'status' in entry ? entry.status : null
        const reason = status === 401 || status === 403 ? 'access'
          : 'code' in entry && entry.code === 'PGRST116' ? 'unavailable' : workspaceFailure(cause)
        const transient = reason === 'network' || (reason === 'unknown' && typeof status === 'number' && status >= 500)
        if (!transient) setLoaded(null)
        setError(reason)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [client, id, revision, published_at, retry])
  const retryAction = error === 'changed' || error === 'unavailable'
    ? <ActionLink href={window.location.hash.startsWith('#/my-tests/') ? '#/my-tests' : '#/tests'}>Back to tests</ActionLink>
    : <Button variant="outline" onClick={() => setRetry(n => n + 1)}>Try again</Button>
  const placeholder = <LoadingRegion label="Loading test details…" className="grid min-w-0 gap-4">
      <div className="space-y-3 py-2">
        <Skeleton className="h-7 w-2/3 max-w-80" />
        <Skeleton className="h-4 w-1/2 max-w-52" />
      </div>
      <Card className="p-4 sm:p-6"><LoadingRows count={4} /></Card>
    </LoadingRegion>
  if (!test && error) return <PageState title="Couldn’t load this test" description={guidance[error]} action={retryAction} />
  return <>
    {error && <Notice error>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 wrap-anywhere">Couldn’t refresh this test. Your open work is still here. {guidance[error]}</p>
        {retryAction}
      </div>
    </Notice>}
    {test && loading && <p role="status" className="text-sm text-muted-foreground">Updating test details…</p>}
    {/* Suspend inside the data owner so loading a route module does not restart its request. */}
    <Suspense fallback={placeholder}>{test ? children(test) : placeholder}</Suspense>
  </>
}
