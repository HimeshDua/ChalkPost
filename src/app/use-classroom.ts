import { useWorkspaceToast } from '../components/workspace-notifications'
import { useOnReturn } from '../hooks/use-on-return'
import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage, loadClassroom, type Backend } from '../data/backend'
import type { ClassroomData } from '../domain/classroom'

export function useClassroom(client: Backend) {
  const toast = useWorkspaceToast()
  const [data, setData] = useState<ClassroomData | null>(null)
  const [error, setError] = useState('')
  const loadSequence = useRef(0)
  const refresh = useCallback(async (reason?: 'retry') => {
    const request = ++loadSequence.current
    try {
      const current = await loadClassroom(client)
      if (request !== loadSequence.current) return false
      setData(current)
      setError('')
      if (reason === 'retry') toast.success('Workspace updated.', { id: 'workspace-retry' })
      return true
    } catch (cause) {
      if (request !== loadSequence.current) return false
      setError(errorMessage(cause))
      if (reason === 'retry') toast.error('Couldn’t refresh the workspace.', { id: 'workspace-retry' })
      return false
    }
  }, [client, toast])

  useEffect(() => {
    void refresh()
  }, [refresh])
  useOnReturn(refresh)

  return { data, error, refresh }
}
