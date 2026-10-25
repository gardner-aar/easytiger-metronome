import { useEffect, useState } from 'react';
import { CheckIcon } from '../components/icons';
import { info } from '../debug/log';
import { isIOS } from './installContext';
import './WelcomeCard.css';

// iOS before 18.4, installed to the Home Screen: the Screen Wake Lock request
// resolves but does nothing (WebKit bug, screenWakeLock.ts), so Auto-Lock can
// lock the screen mid-practice, which stops the click. The version is only in
// an iPhone's user agent; an iPad's says Mac, so it gets no note.
function wakeLockIsBroken(ua = navigator.userAgent): boolean {
  if (!isIOS(ua)) return false;
  const m = / OS (\d+)_(\d+)/.exec(ua);
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  return major < 18 || (major === 18 && minor < 4);
}

// Whether the service worker has finished saving the app for offline use:
// on a first install it activates only once precaching is done, so `ready`
// resolving means everything's cached. null where there's no service worker
// (dev, or a browser without one) -- then the line is left out.
function useOfflineReady(): boolean | null {
  const supported = 'serviceWorker' in navigator && !import.meta.env.DEV;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!supported) return;
    let live = true;
    void navigator.serviceWorker.ready.then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, [supported]);
  return supported ? ready : null;
}

interface WelcomeCardProps {
  onDone: () => void;
}

// The Home Screen version's first launch (2026-10-25, docs/install-onboarding-
// plan.md, pain point 2 item 3, with items 3 and 8 of "Other issues"): its
// storage starts empty on iOS, so this shows once per install. Says it worked,
// where to open it from now on, and when it's ready offline -- the installed
// app downloads its own copy on first launch, so "works offline" isn't true
// the moment it opens. Every new Home Screen copy shows this (each has its own
// storage), so it's also where a second, accidental copy learns about itself.
export function WelcomeCard({ onDone }: WelcomeCardProps) {
  const offlineReady = useOfflineReady();
  const [wakeLockNote] = useState(() => wakeLockIsBroken());

  useEffect(() => {
    info(`[install] welcome shown${wakeLockNote ? ' (with Auto-Lock note)' : ''}`);
  }, [wakeLockNote]);

  return (
    <div className="welcome-card__backdrop">
      <div className="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-card-title">
        <span className="welcome-card__check" aria-hidden="true">
          <CheckIcon />
        </span>
        <h2 id="welcome-card-title" className="welcome-card__title">
          You're all set
        </h2>
        <p className="welcome-card__text">EasyTiger is on your Home Screen. Open it from there from now on.</p>
        {offlineReady !== null && (
          <p className="welcome-card__status" data-ready={offlineReady || undefined}>
            {offlineReady ? 'Works without internet now.' : 'Getting ready to work offline… keep the internet on for a moment.'}
          </p>
        )}
        <p className="welcome-card__text welcome-card__text--small">
          See two tigers on your Home Screen? Press and hold the extra one to delete it.
        </p>
        {wakeLockNote && (
          <p className="welcome-card__note">
            On this iPhone the screen can lock while the metronome plays, which stops it. To prevent that, set a longer
            time in the Settings app: Display &amp; Brightness › Auto-Lock.
          </p>
        )}
        <button type="button" className="welcome-card__done" onClick={onDone}>
          Start
        </button>
      </div>
    </div>
  );
}
