import { useEffect, useState } from 'react'
import { errorMessage, listClassStudentLogins, type Backend } from '../../data/backend'
import type { StudentLogin } from '../../domain/classroom'

const emptyLogins = new Map<string, StudentLogin>()

type Lookup = {
  client: Backend
  key: string
  logins: Map<string, StudentLogin>
  error?: string
}

export function useClassStudentLogins(client: Backend, classId?: string, rosterVersion = '', studentId?: string) {
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [attempt, retry] = useState(0)
  const key = JSON.stringify([classId, studentId, rosterVersion, attempt])
  useEffect(() => {
    if (!classId) return
    const controller = new AbortController()
    setLookup(null)
    void listClassStudentLogins(client, classId, controller.signal, studentId)
      .then(rows => {
        if (controller.signal.aborted) return
        setLookup({ client, key, logins: new Map(rows.map(row => [row.student_id, row])) })
      })
      .catch(cause => {
        if (!controller.signal.aborted)
          setLookup({ client, key, logins: emptyLogins, error: errorMessage(cause) })
      })
    return () => controller.abort()
  }, [client, classId, studentId, key])

  const current = classId && lookup?.client === client && lookup.key === key ? lookup : null
  return {
    logins: current?.logins ?? emptyLogins,
    error: current?.error,
    loading: Boolean(classId && !current),
    retry: () => retry(value => value + 1),
  }
}
