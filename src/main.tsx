import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { watchKeyboard } from './lib/keyboard'

const root = document.getElementById('root')
if (!root) throw new Error('#root element missing from index.html')

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

watchKeyboard()

// Offline shell (public/sw.js). Production only, so `vp dev` never serves stale files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.error('Service worker failed', err))
  })
}

// A deploy replaces the hashed files; a page opened before it can't load its lazy chunks. Reload once to get the new ones.
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault()
  if (sessionStorage.getItem('kal-reloaded')) return
  sessionStorage.setItem('kal-reloaded', '1')
  window.location.reload()
})
