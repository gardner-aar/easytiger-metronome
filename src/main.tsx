import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyDefaultAudioSessionType } from './audio/audioSession'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installGlobalErrorHandlers } from './debug/globalErrors'
import { error, info } from './debug/log'
import { installRotationMonitor } from './debug/rotationMonitor'
import { captureInstallPrompt, getInstallContext, isDevSite, takeArrivalVia } from './pwa/installContext'
import './index.css'
import App from './App.tsx'

// First, so a throw anywhere below is in Info Logs (globalErrors.ts).
installGlobalErrorHandlers()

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

// Plays through the silent switch (audioSession.ts).
applyDefaultAudioSessionType()

// Before React mounts: Chrome's beforeinstallprompt can fire early and is
// never repeated. The context line tells a beta tester's Info Logs apart:
// installed app vs a browser tab.
captureInstallPrompt(() => info('[install] appinstalled'))
info(`[install] context=${getInstallContext()}`)

// A QR arrival (?via=): remembered, and taken out of the address bar before
// React mounts (installContext.ts).
const via = takeArrivalVia()
if (via) info(`[install] arrived via=${via}`)

// A test build says so in its tab title, history and bookmarks.
if (isDevSite()) document.title = `DEV · ${document.title}`

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
