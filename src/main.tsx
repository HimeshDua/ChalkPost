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

// Keep development requests untouched. The worker precaches the public app shell and its versioned assets.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const registerOfflineFallback = () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // A failed offline setup must not block the online classroom.
    })
  }
  if (document.readyState === 'complete') registerOfflineFallback()
  else window.addEventListener('load', registerOfflineFallback, { once: true })
}
