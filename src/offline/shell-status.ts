export type ShellStatus = 'preparing' | 'ready' | 'unavailable' | 'development'

let status: ShellStatus = window.location.origin === 'https://appassets.androidplatform.net'
  ? 'ready'
  : import.meta.env?.DEV ? 'development'
  : !('serviceWorker' in navigator) ? 'unavailable'
  : 'preparing'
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
// A controller can outlive its Cache Storage entries.
async function hasCachedShell(worker: ServiceWorker): Promise<boolean> {
  if (typeof MessageChannel === 'undefined') return false
  return new Promise(resolve => {
    const channel = new MessageChannel()
    function finish(ready: boolean) {
      clearTimeout(deadline)
      channel.port1.close()
      resolve(ready)
    }
    const deadline = setTimeout(() => finish(false), 5000)
    channel.port1.onmessage = event => finish(event.data === true)
    try { worker.postMessage({ type: 'CHECK_OFFLINE_SHELL' }, [channel.port2]) }
    catch { channel.port2.close(); finish(false) }
  })
}

export async function registerOfflineShell() {
  if (status === 'development' || window.location.origin === 'https://appassets.androidplatform.net'
    || !('serviceWorker' in navigator)) return
  const workers = navigator.serviceWorker
  let registration: ServiceWorkerRegistration | undefined
  let checked: ServiceWorker | undefined
  // A hard refresh may bypass control for this page even though the next launch is covered.
  const activeWorker = () => workers.controller ?? registration?.active
  async function checkController() {
    const worker = activeWorker()
    if (!worker || worker === checked) return
    checked = worker
    update('preparing')
    const ready = await hasCachedShell(worker)
    if (activeWorker() === worker) update(ready ? 'ready' : 'unavailable')
  }
  workers.addEventListener('controllerchange', checkController)
  void checkController()
  try {
    registration = await workers.register('/sw.js', { updateViaCache: 'none' })
    function observe() {
      const installing = registration?.installing
      function check() {
        if (activeWorker()) void checkController()
        else update(installing?.state === 'redundant' ? 'unavailable' : 'preparing')
      }
      installing?.addEventListener('statechange', check)
      check()
    }
    registration.addEventListener('updatefound', observe)
    observe()
  } catch { if (!workers.controller) update('unavailable') }
}
