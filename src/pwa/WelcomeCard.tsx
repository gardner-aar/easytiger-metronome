import { useEffect, useState } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { CloseIcon } from '../components/icons';
import { info } from '../debug/log';
import { isIOS } from './installContext';
import './AboutCard.css';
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

interface WelcomeCardProps {
  onDone: () => void;
  // The Debug Overlay's preview: show (or hide) the Auto-Lock note whatever
  // this phone is. Left out, it's decided from the user agent.
  autoLockNote?: boolean;
}

// The Home Screen version's first launch on a phone or tablet (2026-10-25):
// its storage starts empty on iOS, so this shows once per install -- and so
// every new Home Screen copy shows it, each with its own storage. Since
// 2026-11-04 it's the About card's look (AboutCard.css: tiger, title, ✕;
// a tap outside or Esc closes too) with one line of text: no Start button,
// no offline status, no "two tigers" line, no QR code.
export function WelcomeCard({ onDone, autoLockNote }: WelcomeCardProps) {
  const [wakeLockNote] = useState(() => autoLockNote ?? wakeLockIsBroken());

  useEffect(() => {
    info(`[install] welcome shown${wakeLockNote ? ' (with Auto-Lock note)' : ''}`);
  }, [wakeLockNote]);

  // A layer's own key (an iPad keyboard): Esc closes.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      onDone();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDone]);

  return (
    <div className="about-card__backdrop" onClick={onDone}>
      <div
        className="about-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-card-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="about-card__close" onClick={onDone} aria-label="Close">
          <CloseIcon />
        </button>
        <TigerLogo className="about-card__logo" />
        <h2 id="welcome-card-title" className="about-card__title">
          Success!
        </h2>
        <p className="about-card__text">You've added EasyTiger to your Home Screen. Open it from there from now on.</p>
        {wakeLockNote && (
          <p className="welcome-card__note">
            On this iPhone the screen can lock while the metronome plays, which stops it. To prevent that, set a longer
            time in the Settings app: Display &amp; Brightness › Auto-Lock.
          </p>
        )}
      </div>
    </div>
  );
}
