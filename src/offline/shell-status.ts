export type ShellStatus = 'preparing' | 'ready' | 'unavailable' | 'development'

let status: ShellStatus = window.location.origin === 'https://appassets.androidplatform.net'
  ? 'ready'
  : import.meta.env?.DEV ? 'development'
  : !('serviceWorker' in navigator) ? 'unavailable'
  : navigator.serviceWorker.controller ? 'ready' : 'preparing'
const listeners = new Set<() => void>()
export const getShellStatus = () => status
export function subscribeShellStatus(notify: () => void) {
  listeners.add(notify)
  return () => { listeners.delete(notify) }
}
function update(next: ShellStatus) {
  if (status === next) return
  status = next
  for (const notify of listeners) notify()
}
export async function registerOfflineShell() {
  if (status === 'development' || window.location.origin === 'https://appassets.androidplatform.net'
    || !('serviceWorker' in navigator)) return
  const workers = navigator.serviceWorker
  function controlled() { if (workers.controller) update('ready') }
  workers.addEventListener('controllerchange', controlled)
  try {
    const registration = await workers.register('/sw.js', { updateViaCache: 'none' })
    function observe() {
      const installing = registration.installing
      function check() {
        if (workers.controller || registration.active?.state === 'activated') update('ready')
        else update(installing?.state === 'redundant' ? 'unavailable' : 'preparing')
      }
      installing?.addEventListener('statechange', check)
      check()
    }
    registration.addEventListener('updatefound', observe)
    observe()
  } catch { update(workers.controller ? 'ready' : 'unavailable') }
}
