import { useEffect, useEffectEvent } from 'react'

// Switching tabs can fire both visibilitychange and focus. Load once on return.
export function useOnReturn(callback: () => void) {
  const onReturn = useEffectEvent(callback)
  useEffect(() => {
    let away = document.hidden || !document.hasFocus()
    function leave() {
      away = true
    }
    function resume() {
      if (!navigator.onLine) return
      if (document.hidden) return leave()
      if (!away) return
      away = false
      onReturn()
    }
    function reconnect() {
      away = true
      resume()
    }
    window.addEventListener('online', reconnect)
    window.addEventListener('blur', leave)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.removeEventListener('online', reconnect)
      window.removeEventListener('blur', leave)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [])
}
