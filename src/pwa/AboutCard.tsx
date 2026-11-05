import { useCallback, useEffect, useRef, useState } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { CloseIcon, GearIcon } from '../components/icons';
import { info } from '../debug/log';
import { QrCode } from './QrCode';
import './AboutCard.css';

// The close's shrink into the tiger; .about-card[data-closing] in AboutCard.css.
const SHRINK_MS = 340;

interface AboutCardProps {
  // The address the QR code carries, with this version's ?via= (shareUrl()).
  shareUrl: string;
  onClose: () => void;
  // Phone and tablet browsers only: the line that says adding it to the Home
  // Screen is an option, and where the steps are.
  homeScreenTip: boolean;
}

// "About EasyTiger" (2026-11-04; replaced the website's first-visit welcome,
// BrowserWelcome). One card for every version: what EasyTiger is, a QR code to
// share it, and -- in a phone or tablet browser -- a heads-up that it can go
// on the Home Screen, with the steps in Settings. No button to the steps on
// purpose: on a device, card > button > a full screen of steps > close left a
// new person on a main screen they'd barely seen (2026-11-04). Opens from a
// tap on the tiger (TopBar.tsx), and by itself only when the page was opened
// from one of our QR codes (?via=, takeArrivalVia in installContext.ts): no
// surprise popups otherwise. See MainScreen.tsx.
// Phone-facing wording: no "install" (src/pwa/CLAUDE.md).
//
// Closing shrinks the card into the tiger top left (2026-11-04), since a tap
// there is how to open it again; the backdrop fades with it. Left out with
// Reduce Motion, or if the tiger isn't there.
export function AboutCard({ shareUrl, onClose, homeScreenTip }: AboutCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    info('[install] about card shown');
    return () => window.clearTimeout(closeTimer.current);
  }, []);

  const close = useCallback(() => {
    if (closeTimer.current !== undefined) return;
    const card = cardRef.current;
    const tiger = document.querySelector('.top-bar__logo-btn');
    if (!card || !tiger || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    const from = card.getBoundingClientRect();
    const to = tiger.getBoundingClientRect();
    card.style.setProperty('--shrink-x', `${to.left + to.width / 2 - (from.left + from.width / 2)}px`);
    card.style.setProperty('--shrink-y', `${to.top + to.height / 2 - (from.top + from.height / 2)}px`);
    card.style.setProperty('--shrink-scale', `${Math.min(to.width / from.width, to.height / from.height)}`);
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, SHRINK_MS);
  }, [onClose]);

  // A layer's own key (an iPad or computer keyboard): Esc closes. MainScreen
  // keeps the shortcut dispatcher out of the way (the 'sheet' scope).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      close();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);

  return (
    <div className="about-card__backdrop" data-closing={closing || undefined} onClick={close}>
      <div
        ref={cardRef}
        className="about-card"
        data-closing={closing || undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-card-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="about-card__close" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
        <TigerLogo className="about-card__logo" />
        <h2 id="about-card-title" className="about-card__title">
          EasyTiger Metronome
        </h2>
        <p className="about-card__tagline">Built for teachers, by a teacher</p>

        <p className="about-card__text">
          <b>Free!</b> · No ads · No tracking
        </p>
        <p className="about-card__text">
          Works in all browsers
          <br />
          Phone · Tablet · Desktop
        </p>

        <p className="about-card__text about-card__share">Share with QR code:</p>
        <div className="about-card__qr-tile">
          <QrCode className="about-card__qr" text={shareUrl} label="QR code for EasyTiger" />
        </div>

        {homeScreenTip && (
          <p className="about-card__text about-card__text--small">
            <b>FYI:</b> You can add EasyTiger to your Home Screen with its own icon. Optional.
            <br />
            Step-by-step guide in Settings{' '}
            <GearIcon className="about-card__gear" />
          </p>
        )}
      </div>
    </div>
  );
}
