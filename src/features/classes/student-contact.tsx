import { useEffect, useState } from 'react'
import { EnvelopeSimpleIcon } from '@phosphor-icons/react'
import { listClassStudentLogins, type Backend } from '../../data/backend'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'

import type { StudentLogin } from '../../domain/classroom'

type Lookup = {
  classId: string
  studentId: string
  login?: StudentLogin
  failed?: boolean
}

export function useStudentContact(client: Backend, classId: string | undefined, studentId: string) {
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!classId) return
    let current = true
    setLookup(null)
    void listClassStudentLogins(client, classId)
      .then((rows) => {
        if (!current) return
        const own = rows.find((row) => row.student_id === studentId)
        setLookup({ classId, studentId, login: own })
      })
      .catch(() => {
        if (current) setLookup({ classId, studentId, failed: true })
      })
    return () => {
      current = false
    }
  }, [client, classId, studentId, attempt])

  const result = lookup && lookup.classId === classId && lookup.studentId === studentId ? lookup : null

  return { result, retry: () => setAttempt((value) => value + 1) }
}

export function StudentContact({ result, retry }: ReturnType<typeof useStudentContact>) {
  return (
    <section aria-label="Student contact" className="flex min-w-0 flex-wrap items-start gap-3">
      <EnvelopeSimpleIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="grid min-w-0 flex-1 gap-1">
        <h2 className="text-sm font-semibold">Login email</h2>
        {!result ? (
          <div role="status">
            <Skeleton className="h-4 w-48 max-w-full" />
            <span className="sr-only">Loading login email…</span>
          </div>
        ) : result.failed ? (
          <div role="status" className="flex flex-wrap items-center gap-2">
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
    </section>
  )
}
