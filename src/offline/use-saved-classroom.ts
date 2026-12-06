import { useEffect, useMemo, useState } from 'react'
import { readOfflineClassroomSnapshot, subscribeSavedClassroom } from './classroom-cache'

// The signed-in reader and the settings indicator must agree about which copy is usable.
export function useSavedClassroom(userId: string, enabled: boolean) {
  const [revision, setRevision] = useState(0)
  const projectUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '')
  const saved = useMemo(() => enabled && projectUrl ? readOfflineClassroomSnapshot(userId, {
    projectUrl, origin: window.location.origin,
  }) : null, [userId, enabled, projectUrl, revision])
  const expiresAt = saved?.expiresAt
  useEffect(() => {
    if (enabled) return subscribeSavedClassroom(userId, expiresAt, () => setRevision(n => n + 1))
  }, [enabled, userId, expiresAt])
  return saved
}
