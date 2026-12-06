import { useWorkspaceToast } from '../../components/workspace-notifications'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/csr/EnvelopeSimple'
import type { Backend } from '../../data/backend'
import { useClassStudentLogins } from './use-class-student-logins'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'
import { LoadingRegion } from '../../components/loading-layout'

export function useStudentContact(client: Backend, classId: string | undefined, studentId: string) {
  const { logins, error, loading, retry } = useClassStudentLogins(client, classId, '', studentId)
  return {
    result: loading ? null : { login: logins.get(studentId), failed: Boolean(error) },
    retry,
  }
}

export function StudentContact({ result, retry }: ReturnType<typeof useStudentContact>) {
  const toast = useWorkspaceToast()
  const email = result?.login?.username
  return (
    <section aria-label="Student contact" className="flex min-w-0 flex-wrap items-start gap-3">
      <EnvelopeSimpleIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="grid min-w-0 flex-1 gap-1">
        <h2 className="text-sm font-semibold">Login email</h2>
        {!result ? (
          <LoadingRegion label="Loading login email…">
            <Skeleton className="h-4 w-48 max-w-full" />
          </LoadingRegion>
        ) : result.failed ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted-foreground">
              Could not load account details or editing permissions.
            </p>
            <Button variant="outline" size="sm" onClick={retry}>
              Try again
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {result.login?.username || 'Login email unavailable'}
          </p>
        )}
      </div>
      {email && (
        <Button type="button" size="icon" variant="ghost" className="size-11"
          aria-label="Copy login email" title="Copy login email"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(email)
              toast.success('Login email copied.')
            } catch {
              toast.info('Select the email address and copy it manually.')
            }
          }}>
          <CopyIcon aria-hidden />
        </Button>
      )}
    </section>
  )
}
