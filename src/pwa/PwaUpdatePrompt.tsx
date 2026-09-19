import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { error as logError, info } from '../debug/log';
import './PwaUpdatePrompt.css';

const OFFLINE_TOAST_DURATION_MS = 4000;
const RELOAD_POLL_INTERVAL_MS = 100;
const RELOAD_MAX_WAIT_MS = 5000;
// Floor between visibility-triggered update checks. A teacher flipping
// between this app and, say, a tuner app all lesson shouldn't fire a
// registration.update() network request on every single tab-back.
const MIN_CHECK_INTERVAL_MS = 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Per CLAUDE.md: registerType 'prompt', not silent auto-update -- a new
// deploy shouldn't swap the app out from under a teacher mid-lesson. This
// banner is the only way the update actually gets applied; closing it just
// hides the banner; the new version installs next full reload/relaunch.
//
// Deliberately no persistent listener driving the reload (e.g. on
// navigator.serviceWorker's 'controllerchange') -- testing with
// workbox.clientsClaim enabled showed that path could fire and reload the
// page with zero user action, which is exactly what 'prompt' mode exists to
// prevent. Reload only ever happens from inside this button's own click
// handler: send the skip-waiting message, give it a moment to activate, then
// reload directly. A fresh navigation always resolves to whichever worker is
// active at that point, so this doesn't depend on clientsClaim at all.
export function PwaUpdatePrompt() {
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const lastCheckRef = useRef(0);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(swScriptUrl, registration) {
      registrationRef.current = registration;
      info('[PWA] service worker registered', { swScriptUrl });
    },
    onRegisterError(err) {
      logError('[PWA] service worker registration failed', err);
    },
  });

  useEffect(() => {
    info('[PWA] needRefresh ->', needRefresh);
  }, [needRefresh]);

  useEffect(() => {
    info('[PWA] offlineReady ->', offlineReady);
    if (!offlineReady) return;
    const timer = setTimeout(() => setOfflineReady(false), OFFLINE_TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [offlineReady, setOfflineReady]);

  // A cold relaunch always re-registers and checks for a new SW, but a
  // teacher who just backgrounds the installed app (home button / app
  // switcher, not force-quit) and reopens it never re-runs that check --
  // the install can sit stale indefinitely. registration.update() here
  // only ever *downloads and installs* a new worker into the waiting
  // state (surfacing the existing Reload banner via onNeedRefresh); it
  // can't itself activate/reload the page, so this stays consistent with
  // the "never swap the app out from under you" rule above.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      const registration = registrationRef.current;
      if (!registration) return;
      const now = Date.now();
      if (now - lastCheckRef.current < MIN_CHECK_INTERVAL_MS) return;
      lastCheckRef.current = now;
      registration
        .update()
        .then(() => info('[PWA] update check completed'))
        .catch((err: unknown) => logError('[PWA] update check failed', err));
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  async function handleReload() {
    await updateServiceWorker(true);
    // Wait for the waiting worker to actually clear (skipWaiting having
    // taken effect) instead of guessing a fixed delay -- activation timing
    // varies. Bounded so a fresh reload always happens either way.
    if ('serviceWorker' in navigator) {
      const deadline = Date.now() + RELOAD_MAX_WAIT_MS;
      let reg = await navigator.serviceWorker.getRegistration();
      while (reg?.waiting && Date.now() < deadline) {
        await sleep(RELOAD_POLL_INTERVAL_MS);
        reg = await navigator.serviceWorker.getRegistration();
      }
    }
    window.location.reload();
  }

  if (needRefresh) {
    return (
      <div className="pwa-banner">
        <span className="pwa-banner__text">A new version is available.</span>
        <div className="pwa-banner__actions">
          <button type="button" className="pwa-banner__reload" onClick={handleReload}>
            Reload
          </button>
          <button
            type="button"
            className="pwa-banner__dismiss"
            onClick={() => setNeedRefresh(false)}
            aria-label="Dismiss"
          >
            &times;
          </button>
        </div>
      </div>
    );
  }

  if (offlineReady) {
    return <div className="pwa-toast">Ready to work offline</div>;
  }

  return null;
}
