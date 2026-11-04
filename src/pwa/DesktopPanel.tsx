import { createPortal } from 'react-dom';
import { TigerLogo } from '../brand/TigerLogo';
import { info } from '../debug/log';
import { getInstallContext, promptInstall, shareUrl, useCanPromptInstall } from './installContext';
import { QrCode } from './QrCode';
import './DesktopPanel.css';

interface DesktopPanelProps {
  // Shortcut hints are on (MainScreen's hintsActive): show the keyboard section.
  showKeys: boolean;
  onOpenHelp: () => void;
}

// Desktop browser: one column in the left gutter of the --surround (index.css)
// with the logo and name, what the app is for, a QR code to hand it to a
// phone, and the keyboard shortcuts (docs/Features.md "Install help";
// 2026-10-12, replacing the install panel, the right-hand keyboard panel and
// the corner wordmark). MainScreen mounts it only under DESKTOP_PANEL_QUERY,
// so a phone never loads the QR library or the name's font. Portaled to
// <body> because the desktop card's `contain` would otherwise hold its
// position: fixed inside the card.
export function DesktopPanel({ showKeys, onOpenHelp }: DesktopPanelProps) {
  const canPrompt = useCanPromptInstall();
  const context = getInstallContext();
  // 'installed' too: a desktop install still has a phone to hand it to.
  const showPhone = context === 'desktop' || context === 'installed';
  // The panel only shows with a mouse, so never the Home Screen's ?via=.
  const url = shareUrl(context, false);

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from desktop panel: ${outcome}`);
  }

  return createPortal(
    <aside className="desktop-panel" aria-label="About EasyTiger">
      <div className="desktop-panel__column">
        <TigerLogo className="desktop-panel__logo" />
        <h1 className="desktop-panel__name">
          EasyTiger
          <br />
          Metronome
        </h1>

        <section className="desktop-panel__section">
          <h2 className="desktop-panel__title">Designed for Teachers</h2>
          <p className="desktop-panel__text">
            (and students &amp; pros too)
            <br />
            by a music teacher.
          </p>
        </section>

        {showPhone && (
          <section className="desktop-panel__section">
            <h2 className="desktop-panel__title">Made for your phone</h2>
            <p className="desktop-panel__text">
              Add it to your Home Screen
              <br />
              and it works offline!
            </p>
            <div className="desktop-panel__qr-tile">
              <QrCode className="desktop-panel__qr" text={url} label={`QR code for ${url}`} />
            </div>
            {canPrompt && (
              <button type="button" className="desktop-panel__link" onClick={handleInstall}>
                Or install it on this computer
              </button>
            )}
          </section>
        )}

        {showKeys && (
          <section className="desktop-panel__section">
            <h2 className="desktop-panel__title">Also great on computers</h2>
            <p className="desktop-panel__text">
              Lots of keyboard shortcuts,
              <br />
              <button type="button" className="desktop-panel__keys" onClick={onOpenHelp}>
                &gt; press ? to see them all
              </button>
            </p>
          </section>
        )}
      </div>
    </aside>,
    document.body,
  );
}
