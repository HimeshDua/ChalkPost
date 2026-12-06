export function outcomeFeedback(outcome: 'success' | 'error'): void {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') return
    if (document.visibilityState !== 'visible' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    if (typeof navigator.vibrate !== 'function') return

    navigator.vibrate(outcome === 'success' ? 10 : [20, 35, 20])
  } catch {
    // Feedback must never interrupt marking when a browser denies vibration.
  }
}
