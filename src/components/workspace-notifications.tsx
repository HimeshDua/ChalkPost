import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

type Notifications = Pick<typeof toast, 'loading' | 'success' | 'info' | 'error' | 'dismiss'>
const Context = createContext<Notifications>(toast)

// Keep requests alive across page changes, but ignore their feedback after sign-out.
function createSession() {
  let active = true
  const notify: Notifications = {
    loading: (...args) => active ? toast.loading(...args) : 0,
    success: (...args) => active ? toast.success(...args) : 0,
    info: (...args) => active ? toast.info(...args) : 0,
    error: (...args) => active ? toast.error(...args) : 0,
    dismiss: (...args) => active ? toast.dismiss(...args) : 0,
  }
  return {
    notify,
    connect() {
      active = true
      return () => {
        active = false
        for (const item of toast.getToasts()) {
          if (item.id !== 'connection' && item.id !== 'signed-out') toast.dismiss(item.id)
        }
      }
    },
  }
}

export function WorkspaceNotifications({ children }: { children: ReactNode }) {
  const [session] = useState(createSession)
  useLayoutEffect(session.connect, [session])
  return <Context.Provider value={session.notify}>{children}</Context.Provider>
}

export function useWorkspaceToast() {
  return useContext(Context)
}
