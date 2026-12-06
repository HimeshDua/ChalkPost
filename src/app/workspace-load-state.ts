export function workspaceFailure(cause: unknown) {
  const entry = typeof cause === 'object' && cause !== null ? cause : {}
  const code = 'code' in entry ? String(entry.code) : ''
  const status = 'status' in entry ? Number(entry.status) : 0
  const message = 'message' in entry ? String(entry.message) : ''
  if (['PGRST205', 'PGRST204', '42P01', '42703'].includes(code) || /schema cache/i.test(message)) return 'schema'
  if (status === 401 || status === 403 || ['42501', 'PGRST301', 'PGRST302', 'PGRST303'].includes(code)) return 'access'
  if (/failed to fetch|networkerror|network request failed|load failed|offline/i.test(message)) return 'network'
  return 'unknown'
}

export type WorkspaceFailure = ReturnType<typeof workspaceFailure>

// A browser 'online' event alone cannot confirm that current class access was restored.
export function showOfflineSurface(online: boolean, error: WorkspaceFailure | null, needsReconnect: boolean) {
  return error !== 'access' && (!online || error === 'network' || needsReconnect)
}

export function workspaceLayout(route: string) {
  const path = route.split('?')[0]
  if (path === '/classes') return 'classes'
  if (path === '/tests/new' || path.endsWith('/edit')) return 'editor'
  if (path === '/profile') return 'profile'
  if (path === '/library') return 'library'
  if (path === '/providers') return 'providers'
  if (path.startsWith('/my-tests/')) return 'submission'
  if (path === '/my-progress' || path.startsWith('/students/')) return 'progress'
  if (path.startsWith('/classes/') || path.endsWith('/review') || path === '/my-tests') return 'metrics'
  return 'tests'
}
