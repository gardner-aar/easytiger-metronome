import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { error } from './debug/log'
import { installRotationMonitor } from './debug/rotationMonitor'
import './index.css'
import App from './App.tsx'

// Replays index.html's inline stale-asset-reload guard as a real log entry
// -- that script runs before this module (or any module) loads, so it can
// only leave a sessionStorage breadcrumb, not call error() directly. See
// its own comment for why this is the one case that needs a bootstrap-time
// breadcrumb rather than persisting the whole in-memory log buffer.
const RELOAD_INFO_KEY = 'm4t-stale-asset-reload-info'
try {
  const raw = sessionStorage.getItem(RELOAD_INFO_KEY)
  if (raw) {
    sessionStorage.removeItem(RELOAD_INFO_KEY)
    error('[bootstrap] recovered from stale-asset reload', JSON.parse(raw))
  }
} catch {
  // Best-effort only -- never block app startup over this.
}

installRotationMonitor()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
