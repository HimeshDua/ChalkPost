import { WorkspaceToaster } from './components/ui/sonner'
import './styles/base.css'
import './styles/controls.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/app'
import './styles/mobile.css'
import './styles/feedback.css'

const element = document.getElementById('root')
if (!element) throw new Error('Missing app root')
createRoot(element).render(
  <StrictMode>
    <App />
    <WorkspaceToaster />
  </StrictMode>,
)

// Keep development requests untouched. The worker stores only the public offline page.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const registerOfflineFallback = () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // A failed offline setup must not block the online classroom.
    })
  }
  if (document.readyState === 'complete') registerOfflineFallback()
  else window.addEventListener('load', registerOfflineFallback, { once: true })
}
