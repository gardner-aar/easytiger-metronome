import { useContext, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { error as logError, info } from '../debug/log';
import {
  APPLY_UPDATE_EVENT,
  DISMISS_UPDATE_EVENT,
  PREVIEW_UPDATE_BANNER_EVENT,
  PREVIEW_UPDATING_MS,
  UPDATE_PAGE_EVENT,
} from './checkForUpdate';
import { keysFor } from '../keyboard/shortcuts';
import { ShortcutHintsContext } from '../keyboard/shortcutHints';
import { UPDATE_KEY_EVENT } from './updateKey';
import './PwaUpdatePrompt.css';

const RELOAD_POLL_INTERVAL_MS = 100;
const RELOAD_MAX_WAIT_MS = 5000;
// Floor between visibility-triggered update checks. A teacher flipping
// between this app and, say, a tuner app all lesson shouldn't fire a
// registration.update() network request on every single tab-back.
const MIN_CHECK_INTERVAL_MS = 60_000;
// How long the U key's "Checking..." result toast stays up.
const KEY_TOAST_DURATION_MS = 2500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Per CLAUDE.md: registerType 'prompt', not silent auto-update -- a new
// deploy shouldn't swap the app out from under a teacher mid-lesson. This
// banner's Update Now (or the Update page's, through it) is the only way the
// update gets applied; Later just hides the banner; the new version takes
// over on the next full reload/relaunch.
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
    offlineReady: [offlineReady],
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

  // Logged only: the "Ready to work offline" toast went 2026-10-25 (on the
  // website it meant nothing to someone non-technical), and the Home Screen
  // version's welcome stopped saying it 2026-11-04.
  useEffect(() => {
    info('[PWA] offlineReady ->', offlineReady);
  }, [offlineReady]);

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

  // The banner's Updating… state, from Update Now (or U) until the reload.
  // With shortcut hints on, its buttons name their keys: U (Update Now) and
  // Esc (Later, MainScreen's 'escape' on the main screen).
  const hints = useContext(ShortcutHintsContext);
  const [updating, setUpdating] = useState(false);
  // The Debug Overlay's preview: the banner with no update waiting. Its
  // Update Now shows Updating… for a moment and goes away, no reload.
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    const onPreview = () => {
      info('[PWA] update banner preview');
      setUpdating(false);
      setPreview(true);
    };
    window.addEventListener(PREVIEW_UPDATE_BANNER_EVENT, onPreview);
    return () => window.removeEventListener(PREVIEW_UPDATE_BANNER_EVENT, onPreview);
  }, []);
  useEffect(() => {
    if (!preview || !updating) return;
    const timer = setTimeout(() => {
      setUpdating(false);
      setPreview(false);
    }, PREVIEW_UPDATING_MS);
    return () => clearTimeout(timer);
  }, [preview, updating]);

  async function handleReload() {
    setUpdating(true);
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

  // The U shortcut (updateKey.ts; R until 2026-12-09). One key, two meanings, never ambiguous:
  // - banner showing: Update Now, exactly like its button (the only way U
  //   reloads -- so it can't swap the app out when you didn't see a banner);
  // - a new version already waiting but its banner was dismissed: show the
  //   banner again rather than reload;
  // - otherwise: check now, like Settings > Check for Update, with a toast
  //   for the result. A found update brings up the banner through the
  //   normal onNeedRefresh path, and pressing U again reloads.
  const [keyToast, setKeyToast] = useState<string | null>(null);
  const onUpdateKeyRef = useRef<() => void>(() => {});
  onUpdateKeyRef.current = () => {
    if (needRefresh) {
      void handleReload();
      return;
    }
    const registration = registrationRef.current;
    if (registration?.waiting) {
      setNeedRefresh(true);
      return;
    }
    if (!registration) {
      setKeyToast("Couldn't check for updates");
      return;
    }
    setKeyToast('Checking for updates…');
    lastCheckRef.current = Date.now();
    registration
      .update()
      .then(() => {
        info('[PWA] update check (U key) completed');
        // A new worker is downloading/installing: the banner will follow.
        setKeyToast(registration.installing || registration.waiting ? null : "You're on the latest version");
      })
      .catch((err: unknown) => {
        logError('[PWA] update check (U key) failed', err);
        setKeyToast("Couldn't check for updates");
      });
  };
  useEffect(() => {
    const onKey = () => onUpdateKeyRef.current();
    window.addEventListener(UPDATE_KEY_EVENT, onKey);
    return () => window.removeEventListener(UPDATE_KEY_EVENT, onKey);
  }, []);
  // Settings > Check for Update (UpdatePage.tsx) offers the same Reload as
  // Update Now and Later as Update Later; while it shows, the banner stays
  // hidden so it doesn't say the same thing over the sheet's header.
  const [updatePageOpen, setUpdatePageOpen] = useState(false);
  const onApplyRef = useRef<() => void>(() => {});
  onApplyRef.current = () => void handleReload();
  useEffect(() => {
    const onApply = () => onApplyRef.current();
    const onDismiss = () => {
      setNeedRefresh(false);
      setPreview(false);
    };
    const onPage = (e: Event) => setUpdatePageOpen((e as CustomEvent<boolean>).detail);
    window.addEventListener(APPLY_UPDATE_EVENT, onApply);
    window.addEventListener(DISMISS_UPDATE_EVENT, onDismiss);
    window.addEventListener(UPDATE_PAGE_EVENT, onPage);
    return () => {
      window.removeEventListener(APPLY_UPDATE_EVENT, onApply);
      window.removeEventListener(DISMISS_UPDATE_EVENT, onDismiss);
      window.removeEventListener(UPDATE_PAGE_EVENT, onPage);
    };
  }, [setNeedRefresh]);
  useEffect(() => {
    if (!keyToast || keyToast === 'Checking for updates…') return;
    const timer = setTimeout(() => setKeyToast(null), KEY_TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [keyToast]);

  // The same words, buttons and Updating… as Settings > Check for Update
  // (UpdatePage.tsx), since 2026-11-05 (until then "A new version is
  // available." with Reload and ×). Still a bar, not a card: it comes up by
  // itself, maybe mid-lesson, so it never covers the metronome.
  if ((needRefresh || preview) && !updatePageOpen) {
    return (
      <div className="pwa-banner" role="status">
        {updating ? (
          <>
            <span className="pwa-banner__spinner" aria-hidden="true" />
            <span className="pwa-banner__text">Updating…</span>
          </>
        ) : (
          <>
            <span className="pwa-banner__text">A new version is ready</span>
            <div className="pwa-banner__actions">
              <button
                type="button"
                className="pwa-banner__btn pwa-banner__btn--primary"
                onClick={() => (preview && !needRefresh ? setUpdating(true) : void handleReload())}
              >
                Update Now
                {hints && <kbd className="pwa-banner__key">{keysFor('appUpdate')}</kbd>}
              </button>
              <button
                type="button"
                className="pwa-banner__btn"
                onClick={() => {
                  setNeedRefresh(false);
                  setPreview(false);
                }}
              >
                Later
                {hints && <kbd className="pwa-banner__key">Esc</kbd>}
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  if (keyToast) {
    return (
      <div className="pwa-toast" role="status">
        {keyToast}
      </div>
    );
  }

  return null;
}
