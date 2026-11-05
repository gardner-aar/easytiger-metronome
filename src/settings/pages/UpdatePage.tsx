import { useEffect, useState } from 'react';
import { info } from '../../debug/log';
import {
  APPLY_UPDATE_EVENT,
  checkForUpdate,
  DISMISS_UPDATE_EVENT,
  UPDATE_PAGE_EVENT,
} from '../../pwa/checkForUpdate';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

// The spinner shows at least this long, so a quick answer doesn't flash past
// and read as nothing having happened.
const MIN_CHECKING_MS = 900;

type Status = 'checking' | 'latest' | 'found' | 'updating' | 'error' | 'unavailable';

// "Nov 4, 2026" plus the commit, so a bug report can be tied to the build.
function versionLabel(): string {
  const built = new Date(__BUILD_TIME__);
  const date = Number.isNaN(built.getTime())
    ? ''
    : built.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  return date ? `${date} (${__BUILD_SHA__})` : __BUILD_SHA__;
}

// Settings > Check for Update (2026-11-04), modeled on iOS's Settings >
// General > Software Update, which most people have seen: the version, a
// spinner while it checks (every time the page shows), then the answer --
// up to date, or Update Now / Update Later. Update Now is the update banner's
// Reload (PwaUpdatePrompt.tsx); Update Later hides that banner and goes back,
// and the new version then starts the next time EasyTiger is closed and
// opened again. While this page shows, the banner keeps out of the way.
export function UpdatePage({ headerSlot, onBack, onDone, isOpen }: PageProps & { isOpen: boolean }) {
  const [status, setStatus] = useState<Status>('checking');
  // Try Again runs the check once more.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(UPDATE_PAGE_EVENT, { detail: isOpen }));
    if (!isOpen) return;
    let cancelled = false;
    setStatus('checking');
    const started = Date.now();
    const settle = (next: Status) => {
      const wait = Math.max(0, MIN_CHECKING_MS - (Date.now() - started));
      setTimeout(() => {
        if (!cancelled) setStatus(next);
      }, wait);
    };
    checkForUpdate()
      .then((result) => settle(result === 'found' ? 'found' : result === 'latest' ? 'latest' : 'unavailable'))
      .catch((err: unknown) => {
        info('[PWA] update check (Settings) failed', String(err));
        settle('error');
      });
    return () => {
      cancelled = true;
      window.dispatchEvent(new CustomEvent(UPDATE_PAGE_EVENT, { detail: false }));
    };
  }, [isOpen, attempt]);

  function updateNow() {
    info('[PWA] Settings: Update Now');
    setStatus('updating');
    window.dispatchEvent(new Event(APPLY_UPDATE_EVENT));
  }

  function updateLater() {
    info('[PWA] Settings: Update Later');
    window.dispatchEvent(new Event(DISMISS_UPDATE_EVENT));
    onBack?.();
  }

  return (
    <SettingsPageShell title="Check for Update" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <div className="settings-check" aria-live="polite">
        {(status === 'checking' || status === 'updating') && (
          <>
            <span className="settings-check__spinner" aria-hidden="true" />
            <p className="settings-check__title">{status === 'checking' ? 'Checking for Update…' : 'Updating…'}</p>
          </>
        )}
        {status === 'latest' && (
          <>
            <p className="settings-check__title">EasyTiger is up to date</p>
            <p className="settings-check__text">Version {versionLabel()}</p>
          </>
        )}
        {status === 'found' && (
          <>
            <p className="settings-check__title">A new version is ready</p>
            {/* (Until 2026-11-05 also "Not now? It starts by itself the next time
                EasyTiger is closed and opened again": true -- the waiting version
                takes over once it's fully closed -- but confusing.) */}
            <p className="settings-check__text">It takes a few seconds and keeps your settings.</p>
            <button type="button" className="settings-check__btn settings-check__btn--primary" onClick={updateNow}>
              Update Now
            </button>
            <button type="button" className="settings-check__btn" onClick={updateLater}>
              Update Later
            </button>
            <p className="settings-check__text settings-check__text--small">This version: {versionLabel()}</p>
          </>
        )}
        {(status === 'error' || status === 'unavailable') && (
          <>
            <p className="settings-check__title">Couldn't check for an update</p>
            <p className="settings-check__text">
              {status === 'error'
                ? 'Check the internet connection, then try again.'
                : "This browser can't check for updates. Reloading the page gets the newest version."}
            </p>
            {status === 'error' && (
              <button type="button" className="settings-check__btn" onClick={() => setAttempt((n) => n + 1)}>
                Try Again
              </button>
            )}
            <p className="settings-check__text settings-check__text--small">This version: {versionLabel()}</p>
          </>
        )}
      </div>
    </SettingsPageShell>
  );
}
