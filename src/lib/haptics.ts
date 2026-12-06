type Outcome = 'success' | 'error'
const preferenceKey = 'chalkpost:haptics'
let sessionPreference: boolean | undefined
const preferenceListeners = new Set<() => void>()

export function subscribeHaptics(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === preferenceKey || event.key === null) listener()
  }
  preferenceListeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    preferenceListeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function hapticsEnabled(): boolean {
  if (sessionPreference !== undefined) return sessionPreference
  try { return window.localStorage.getItem(preferenceKey) !== 'off' } catch { return true }
}

export function setHapticsEnabled(enabled: boolean): boolean {
  try {
    window.localStorage.setItem(preferenceKey, enabled ? 'on' : 'off')
    sessionPreference = undefined
    return true
  } catch {
    sessionPreference = enabled
    return false
  } finally {
    for (const notify of preferenceListeners) notify()
  }
}

export function outcomeFeedback(outcome: Outcome) {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') return 'unavailable'
    if (!hapticsEnabled()) return 'disabled'
    if (document.visibilityState !== 'visible') return 'hidden'
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'reduced-motion'
    if (typeof navigator.vibrate !== 'function') return 'unavailable'
    return navigator.vibrate(outcome === 'success' ? 25 : [30, 50, 30]) ? 'requested' : 'blocked'
  } catch {
    return 'blocked'
  }
}

// Bind feedback to the UI that started a deliberate action. Network retries,
// stale dialogs and failures during a post-save refresh must not buzz again.
export function feedbackForAction(origin: Element | null | undefined): (outcome: Outcome) => void {
  const route = typeof window !== 'undefined' ? window.location?.hash : undefined
  let settled = false
  return outcome => {
    if (settled) return
    settled = true
    try {
      if (!origin?.isConnected || typeof window === 'undefined' || window.location?.hash !== route) return
      if (origin.closest?.('[hidden],[inert]') || origin.checkVisibility?.() === false) return
      outcomeFeedback(outcome)
    } catch {
      // A detached or unavailable UI must never interrupt the operation.
    }
  }
}
