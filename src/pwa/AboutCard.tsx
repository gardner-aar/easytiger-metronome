import { useEffect } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { CloseIcon, GearIcon } from '../components/icons';
import { info } from '../debug/log';
import { QrCode } from './QrCode';
import './AboutCard.css';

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
export function AboutCard({ shareUrl, onClose, homeScreenTip }: AboutCardProps) {
  useEffect(() => {
    info('[install] about card shown');
  }, []);

  // A layer's own key (an iPad or computer keyboard): Esc closes. MainScreen
  // keeps the shortcut dispatcher out of the way (the 'sheet' scope).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="about-card__backdrop" onClick={onClose}>
      <div
        className="about-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-card-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="about-card__close" onClick={onClose} aria-label="Close">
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
