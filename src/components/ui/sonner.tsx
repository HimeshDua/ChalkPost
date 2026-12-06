import { Toaster } from 'sonner'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { Dot } from '../dot'
import { Close } from '../icons'

export function WorkspaceToaster() {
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
