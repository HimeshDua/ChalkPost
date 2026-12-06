import { isSuperAdmin } from '../../supabase/functions/_shared/super-admin.ts'
import { readOfflineClassroomSnapshot } from './classroom-cache.ts'

// This identifies local copies only. It never creates or authenticates a Session.
export function readPersistedClassroom(projectUrl: string | undefined, origin: string) {
  if (!projectUrl || !origin) return null
  try {
    const project = new URL(projectUrl)
    const canonicalUrl = projectUrl.replace(/\/$/, '')
    const storageKey = `sb-${project.hostname.split('.')[0]}-auth-token`
    const raw = localStorage.getItem(storageKey)
    if (!raw || raw.length > 100_000) return null
    const session = JSON.parse(raw)
    if (!session || typeof session.user?.id !== 'string' || !session.user.id
      || typeof session.refresh_token !== 'string' || !session.refresh_token
      || typeof session.access_token !== 'string' || session.token_type !== 'bearer'
      || !Number.isFinite(session.expires_at)) return null
    const parts = session.access_token.split('.')
    if (parts.length !== 3 || parts.some((part: string) => !part)) return null
    const claims = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (isSuperAdmin(claims) || isSuperAdmin(session.user) || claims.iss !== canonicalUrl + '/auth/v1' || claims.sub !== session.user.id
      || claims.role !== 'authenticated' || claims.exp !== session.expires_at) return null
    const snapshot = readOfflineClassroomSnapshot(session.user.id, { projectUrl: canonicalUrl, origin })
    return snapshot ? { userId: session.user.id as string, ...snapshot } : null
  } catch { return null }
}
