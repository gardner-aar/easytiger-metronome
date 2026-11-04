import { useEffect } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { CloseIcon } from '../components/icons';
import { info } from '../debug/log';
import { QrCode } from './QrCode';
import './AboutCard.css';

interface AboutCardProps {
  // The address the QR code carries, with this version's ?via= (shareUrl()).
  shareUrl: string;
  onClose: () => void;
  // Phone and tablet browsers only: the Home Screen paragraph and its button.
  onShowSteps?: () => void;
}

// "About EasyTiger" (2026-11-04; replaced the website's first-visit welcome,
// BrowserWelcome). One card for every version: what EasyTiger is, a QR code to
// share it, and -- in a phone or tablet browser -- the optional Home Screen
// steps. Opens from a tap on the tiger (TopBar.tsx), and by itself only when the
// page was opened from one of our QR codes (?via=, takeArrivalVia in
// installContext.ts): no surprise popups otherwise. See MainScreen.tsx.
// Phone-facing wording: no "install" (src/pwa/CLAUDE.md).
export function AboutCard({ shareUrl, onClose, onShowSteps }: AboutCardProps) {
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

  function showSteps() {
    info('[install] about card: see the steps');
    onShowSteps?.();
  }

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

        <p className="about-card__text">Free to use. No ads, no tracking, no sign‑ups.</p>
        <p className="about-card__text">EasyTiger runs in any browser on phones, tablets, and desktops.</p>
        <p className="about-card__text">You don't even need an internet connection after the page loads.</p>

        <p className="about-card__text about-card__share">Share EasyTiger with this QR code:</p>
        <div className="about-card__qr-tile">
          <QrCode className="about-card__qr" text={shareUrl} label="QR code for EasyTiger" />
        </div>

        {onShowSteps && (
          <>
            <p className="about-card__text about-card__text--small">
              <b>Optional:</b> You can add EasyTiger to your Home Screen so that it works like an app, with its own
              tiger icon. This version also supports landscape mode and doesn't have a browser's address bar taking up
              space.
            </p>
            <button type="button" className="about-card__button" onClick={showSteps}>
              Here's how to add to Home Screen
            </button>
          </>
        )}
      </div>
    </div>
  );
}
