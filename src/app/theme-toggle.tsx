import { useEffect, useState } from 'react'

const key = 'chalkpost.theme'

function apply(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.dataset.mode = dark ? 'dark' : 'light'
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#171717' : '#ffffff')
}

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key) return
      const next = event.newValue === 'dark'
      apply(next)
      setDark(next)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function changeTheme(next: boolean) {
    apply(next)
    setDark(next)
    try {
      localStorage.setItem(key, next ? 'dark' : 'light')
    } catch {
      // The current tab can still switch themes when storage is unavailable.
    }
  }
  return { dark, changeTheme }
}
