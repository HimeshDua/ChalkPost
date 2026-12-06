import { useWorkspaceToast } from '../components/workspace-notifications'
import { reconcileOfflineClassroomScope } from '../offline/classroom-cache'
import { useOnReturn } from '../hooks/use-on-return'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Backend } from '../data/backend'
import { workspaceFailure, type WorkspaceFailure } from './workspace-load-state'
import { loadAssignments, loadClassroom } from '../data/classroom-reads'
import { assignmentScope } from '../data/assignment-scope'
import type { ClassroomData } from '../domain/classroom'

function teaches(data: ClassroomData, userId: string) {
  return data.memberships.some(member => member.user_id === userId && member.role === 'teacher')
}

export function useClassroom(client: Backend, userId: string, path: string) {
  const scope = assignmentScope(path)
  const base = useRef<ClassroomData | null>(null)
  const currentScope = useRef(scope)
  useLayoutEffect(() => { currentScope.current = scope }, [scope])
  const toast = useWorkspaceToast()
  const [snapshot, setSnapshot] = useState<{ scope: string; data: ClassroomData } | null>(null)
  const [failure, setFailure] = useState<{ scope: string; reason: WorkspaceFailure } | null>(null)
  const [needsReconnect, setNeedsReconnect] = useState(() => !navigator.onLine)
  const reconnecting = useRef(!navigator.onLine)
  const active = useRef<AbortController | null>(null)
  const refresh = useCallback(async (reason?: 'retry' | 'navigate') => {
    if (!navigator.onLine) return false
    const requestedScope = currentScope.current
    active.current?.abort()
    const request = new AbortController()
    active.current = request
    // A device can stay attached to Wi-Fi even when classroom requests never finish.
    const deadline = window.setTimeout(() => {
      if (active.current !== request || request.signal.aborted) return
      request.abort()
      base.current = null
      reconnecting.current = true
      setNeedsReconnect(true)
      setFailure({ scope: requestedScope, reason: 'network' })
    }, 30_000)
    try {
      // Reuse navigation metadata only on route changes. Writes, retries and
      // returning to the app always revalidate the full visible directory.
      if (reason !== 'navigate') base.current = null
      const cached = base.current
      // A student following a teacher-only link already has their own marks.
      // On a cold deep link the role is unknown, so keep the RLS-scoped reads parallel.
      const needsMarks = requestedScope && (!cached || teaches(cached, userId))
      const [current, marks] = await Promise.all([
        cached ?? loadClassroom(client, request.signal, userId),
        needsMarks ? loadAssignments(client, request.signal, requestedScope) : null,
      ])
      if (request.signal.aborted) return false
      if (!cached) reconcileOfflineClassroomScope(userId, current.memberships)
      base.current = current
      const teacher = teaches(current, userId)
      setSnapshot({ scope: requestedScope, data: teacher && marks ? { ...current, assignments: marks } : current })
      setFailure(null)
      setNeedsReconnect(false)
      if (reconnecting.current) {
        reconnecting.current = false
        toast.success('Back online. Classroom updated.', { id: 'connection' })
      } else if (reason === 'retry') toast.success('Workspace updated.', { id: 'workspace-retry' })
      return true
    } catch (cause) {
      if (request.signal.aborted) return false
      request.abort() // Stop sibling queries when any page fails.
      const reason = workspaceFailure(cause)
      if (reason === 'network') {
        base.current = null
        reconnecting.current = true
        setNeedsReconnect(true)
      }
      if (reason === 'access') {
        base.current = null
        setSnapshot(null)
      }
      setFailure({ scope: requestedScope, reason })
      return false
    } finally {
      window.clearTimeout(deadline)
      if (active.current === request) active.current = null
    }
  }, [client, toast, userId])

  useEffect(() => {
    function disconnect() {
      reconnecting.current = true
      active.current?.abort()
      active.current = null
      base.current = null
      setNeedsReconnect(true)
    }
    window.addEventListener('offline', disconnect)
    return () => window.removeEventListener('offline', disconnect)
  }, [])

  useEffect(() => {
    setFailure(null)
    void refresh('navigate')
    return () => active.current?.abort()
  }, [refresh, scope])
  useOnReturn(() => { if (!active.current) void refresh() })

  return { data: snapshot?.data ?? null, ready: snapshot?.scope === scope, error: failure?.scope === scope ? failure.reason : null, refresh, needsReconnect } as const
}
