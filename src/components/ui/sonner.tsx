import { useEffect } from 'react'
import { Toaster, toast } from 'sonner'
import { CircleNotchIcon, WarningCircleIcon, WarningIcon } from '@phosphor-icons/react'
import { Dot } from '../dot'
import { Close } from '../icons'

export function WorkspaceToaster() {
  useEffect(() => {
    function offline() {
      toast.warning('You’re offline', {
        description: 'Reconnect before saving changes.',
        id: 'connection',
        duration: Infinity,
      })
    }
    function online() {
      toast.success('Connection restored', {
        id: 'connection',
        description: 'Retry any unsaved changes.',
        duration: 5000,
      })
    }
    if (!navigator.onLine) offline()
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
    }
  }, [])

  return (
    <Toaster
      position="bottom-right"
      closeButton
      visibleToasts={2}
      duration={5000}
      gap={12}
      offset={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)', right: 'calc(env(safe-area-inset-right, 0px) + 24px)' }}
      mobileOffset={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)', left: 16, right: 16 }}
      containerAriaLabel="ChalkPost notifications"
      icons={{
        success: <Dot pose="cheer" compact />,
        info: <Dot pose="peek" compact />,
        error: <WarningCircleIcon size={20} aria-hidden />,
        warning: <WarningIcon size={20} aria-hidden />,
        loading: <CircleNotchIcon size={20} className="toast-spinner" aria-hidden />,
        close: <Close size={16} />,
      }}
      toastOptions={{ className: 'workspace-toast', closeButtonAriaLabel: 'Dismiss notification' }}
    />
  )
}
