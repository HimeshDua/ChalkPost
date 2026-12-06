import { PageState } from '../components/page-state'
import { Button } from '../components/ui/button'
import type { WorkspaceFailure } from './workspace-load-state'

const guidance: Record<WorkspaceFailure, string> = {
  schema: 'Classroom data is unavailable. If this continues, let your ChalkPost administrator know.',
  access: 'Check that you’re signed in with the account your class uses.',
  network: 'Check your internet connection, then try again.',
  unknown: 'Try loading the workspace again. If this continues, contact your ChalkPost administrator.',
}

export function WorkspaceLoadError({ reason, stale, retrying, retry }: {
  reason: WorkspaceFailure; stale: boolean; retrying: boolean; retry: () => void
}) {
  const action = <Button variant={stale ? 'outline' : 'default'} disabled={retrying} onClick={retry}>{retrying ? 'Retrying…' : 'Try again'}</Button>
  if (!stale) return <PageState title="Couldn’t load your workspace" description={guidance[reason]} action={action} />
  return <section className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
    <div role="alert" className="min-w-0 space-y-1">
      <h2 className="text-base font-semibold">Couldn’t refresh this page</h2>
      <p className="text-sm text-muted-foreground">Showing the last loaded data. {guidance[reason]}</p>
    </div>
    {action}
  </section>
}
