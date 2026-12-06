import { useEffect, useState } from 'react'
import { Moon, Sun } from '../components/icons'
import { SidebarMenuButton } from '../components/ui/sidebar'

const key = 'chalkpost.theme'

function apply(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.dataset.mode = dark ? 'dark' : 'light'
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#171717' : '#ffffff')
}

export function ThemeToggle() {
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
  function toggle() {
    apply(!dark)
    setDark(!dark)
    try {
      localStorage.setItem(key, dark ? 'light' : 'dark')
    } catch {
      // The current tab can still switch themes when storage is unavailable.
    }
  }
  return (
    <SidebarMenuButton type="button" tooltip={dark ? 'Light mode' : 'Dark mode'} onClick={toggle} aria-label={`Switch to ${dark ? 'light' : 'dark'} mode`}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
      <span>{dark ? 'Light' : 'Dark'} mode</span>
    </SidebarMenuButton>
  )
}

