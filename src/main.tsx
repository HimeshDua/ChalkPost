import { registerOfflineShell } from './offline/shell-status'
import { dismissAndroidOverlay } from './app/android-back'
import { WorkspaceToaster } from './components/ui/sonner'
import './styles/base.css'
import './styles/controls.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppErrorBoundary } from './app/app-error-boundary'
import { App } from './app/app'
import './styles/mobile.css'
import './styles/feedback.css'

document.addEventListener('chalkpost:android-back', event => {
  if (dismissAndroidOverlay(document)) event.preventDefault()
})

const element = document.getElementById('root')
if (!element) throw new Error('Missing app root')
createRoot(element).render(
  <StrictMode>
    <AppErrorBoundary><App /></AppErrorBoundary>
    <WorkspaceToaster />
  </StrictMode>,
)

if (document.readyState === 'complete') void registerOfflineShell()
else window.addEventListener('load', () => void registerOfflineShell(), { once: true })
