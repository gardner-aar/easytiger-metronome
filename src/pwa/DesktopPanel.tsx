import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TigerLogo } from '../brand/TigerLogo';
import { info } from '../debug/log';
import { getInstallContext, DISPLAY_HOST, shareUrl, SITE_ORIGIN, siteOrigin } from './installContext';
import { QrCode } from './QrCode';
import './DesktopPanel.css';

interface DesktopPanelProps {
  // Shortcut hints are on (MainScreen's hintsActive): show the keyboard section.
  showKeys: boolean;
  onOpenHelp: () => void;
}

// Line icons for the feature list (24-unit viewBox, stroked in currentColor).
const ICONS: Record<string, ReactNode> = {
  animations: (
    // A metronome with its pendulum swung over.
    <>
      <path d="M9.5 3h5l4.5 18H5z" />
      <path d="M7 16h10M12 16l4.5-9" />
    </>
  ),
  beginner: (
    // A smile.
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
    </>
  ),
  musical: (
    // Two beamed eighth notes.
    <>
      <path d="M9 18V6l10-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </>
  ),
  drums: (
    // A drum.
    <>
      <ellipse cx="12" cy="9" rx="8" ry="3" />
      <path d="M4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9M4 4l6 4M20 4l-6 4" />
    </>
  ),
  uncluttered: (
    // A feather: light (2026-12-10; the sparkle it replaced reads as "AI").
    <>
      <path d="M12.7 19a2 2 0 0 0 1.4-.6l6.2-6.2a6 6 0 0 0-8.5-8.5L5.6 9.9A2 2 0 0 0 5 11.3V18a1 1 0 0 0 1 1z" />
      <path d="M16 8L2 22M17.5 15H9" />
    </>
  ),
  phone: <rect x="7" y="3" width="10" height="18" rx="2" />,
  tablet: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  laptop: (
    <>
      <rect x="5" y="5" width="14" height="10" rx="1.5" />
      <path d="M2.5 19h19" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
    </>
  ),
};

function Icon({ name, className }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const FEATURES: { icon: keyof typeof ICONS; bold: string; rest: string }[] = [
  { icon: 'animations', bold: 'Animations', rest: 'show beat, count, subdivision' },
  { icon: 'beginner', bold: 'Beginner-friendly:', rest: 'music reading not required' },
  { icon: 'musical', bold: 'Musical details', rest: 'like MM labels, swing, & more' },
  { icon: 'drums', bold: 'Click & drum patterns', rest: 'in multiple styles' },
  { icon: 'uncluttered', bold: 'Uncluttered design', rest: 'for focus & usability' },
];

// Desktop browser: a sidebar down the right of the window with the logo and
// name, who it's for, the link to copy or scan (the QR hidden until asked
// for), what it does and, with hints on, the keyboard shortcuts
// (docs/Features.md "Install help"; 2026-12-10 from the user's mockup,
// replacing the left-hand column). The card centers in the space left of it
// (index.css). MainScreen mounts it only under DESKTOP_PANEL_QUERY, so a
// phone never loads the QR library or the name's font. Portaled to <body>
// because the desktop card's `contain` would otherwise hold its
// position: fixed inside the card.
export function DesktopPanel({ showKeys, onOpenHelp }: DesktopPanelProps) {
  const [trial, setTrial] = useLookTrial();
  const context = getInstallContext();
  // The panel only shows with a mouse, so never the Home Screen's ?via=.
  const qrUrl = shareUrl(context, false);
  // The link to copy is the plain address: someone pasting it into a message
  // isn't arriving from our QR code.
  const origin = siteOrigin();
  const plainUrl = `${origin}/`;
  const host = origin === SITE_ORIGIN ? DISPLAY_HOST : new URL(origin).host;

  const [qrShown, setQrShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(plainUrl);
      setCopied(true);
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      info(`[desktopPanel] copy failed: ${String(err)}`);
    }
  }

  return createPortal(
    <aside
      className="desktop-panel"
      aria-label="About EasyTiger"
      data-ink={trial.ink}
      data-font={trial.font}
    >
      <div className="desktop-panel__column">
        <header className="desktop-panel__head">
          <TigerLogo className="desktop-panel__logo" />
          <h1 className="desktop-panel__name">EasyTiger Metronome</h1>
          <p className="desktop-panel__tagline">Built for teachers, by a teacher</p>
          <p className="desktop-panel__byline">– Aaron Gardner, New Jersey, USA</p>
        </header>

        <Facts layout={trial.facts} />

        <div className="desktop-panel__share">
          <div className="desktop-panel__url-row">
            <a className="desktop-panel__url" href={plainUrl}>
              {host}
            </a>
            <button
              type="button"
              className="desktop-panel__icon-btn"
              onClick={handleCopy}
              aria-label={copied ? 'Link copied' : 'Copy link'}
              title={copied ? 'Copied!' : 'Copy link'}
            >
              {copied ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              ) : (
                // The usual copy icon: two overlapping pages.
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="9" y="9" width="11" height="11" rx="2" />
                  <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
                </svg>
              )}
            </button>
            <span className="desktop-panel__copied" aria-live="polite">
              {copied ? 'Copied!' : ''}
            </span>
          </div>

          <button
            type="button"
            className="desktop-panel__qr-toggle"
            aria-expanded={qrShown}
            aria-controls="desktop-panel-qr"
            onClick={() => setQrShown((s) => !s)}
          >
            {/* Material's qr_code glyph shape: three finder squares and modules. */}
            <svg className="desktop-panel__qr-glyph" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 3h7v7H3zM5 5v3h3V5zM14 3h7v7h-7zm2 2v3h3V5zM3 14h7v7H3zm2 2v3h3v-3zM13 13h3v3h-3zM16 16h3v3h-3zM19 13h2v3h-2zM13 19h3v2h-3zM19 19h2v2h-2z" />
            </svg>
            {qrShown ? 'Hide QR code' : 'Show QR code'}
            <svg
              className={`desktop-panel__chevron${qrShown ? ' desktop-panel__chevron--open' : ''}`}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M7 10l5 5 5-5" />
            </svg>
          </button>
          {qrShown && (
            <div id="desktop-panel-qr" className="desktop-panel__qr-tile">
              <QrCode className="desktop-panel__qr" text={qrUrl} label={`QR code for ${host}`} />
            </div>
          )}
        </div>

        <section className="desktop-panel__section">
          <h2 className="desktop-panel__title">Teaches &amp; Keeps Time!</h2>
          <ul className="desktop-panel__features">
            {FEATURES.map((f) => (
              <li key={f.icon} className="desktop-panel__feature">
                <span className="desktop-panel__badge">
                  <Icon name={f.icon} />
                </span>
                <span>
                  <strong>{f.bold}</strong> {f.rest}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {showKeys && (
          <section className="desktop-panel__section">
            <h2 className="desktop-panel__title">On Desktop</h2>
            <ul className="desktop-panel__features">
              <li className="desktop-panel__feature">
                <span className="desktop-panel__badge">
                  <Icon name="keyboard" />
                </span>
                <span>
                  <strong>Keyboard Shortcuts</strong> for everything
                  <br />
                  <button type="button" className="desktop-panel__keys" onClick={onOpenHelp}>
                    Press <kbd className="desktop-panel__kbd">?</kbd> for list
                  </button>
                </span>
              </li>
            </ul>
          </section>
        )}

        <LookTrialPicker trial={trial} onChange={setTrial} />
      </div>
    </aside>,
    document.body,
  );
}

// ---- Look trial (temporary, 2026-12-10): the user compares sidebar ink
// colors, fonts and layouts of the Free/browsers lines on the dev site, then
// the losers and this picker are removed. Kept in its own localStorage key,
// not the app state, so removing it leaves nothing behind in saved settings.
const TRIAL_KEY = 'easytiger.sidebarTrial';
const TRIAL_OPTIONS = {
  ink: ['accent', 'muted', 'ink', 'amber'],
  font: ['sans', 'serif'],
  facts: ['pill', 'headline', 'devices', 'ticket'],
} as const;
type LookTrial = { [K in keyof typeof TRIAL_OPTIONS]: (typeof TRIAL_OPTIONS)[K][number] };
const TRIAL_DEFAULT: LookTrial = { ink: 'accent', font: 'sans', facts: 'pill' };

function useLookTrial(): [LookTrial, (patch: Partial<LookTrial>) => void] {
  const [trial, setTrialState] = useState<LookTrial>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(TRIAL_KEY) ?? '{}') as Partial<Record<string, string>>;
      const pick = <K extends keyof LookTrial>(k: K): LookTrial[K] =>
        ((TRIAL_OPTIONS[k] as readonly string[]).includes(saved[k] ?? '') ? saved[k] : TRIAL_DEFAULT[k]) as LookTrial[K];
      return { ink: pick('ink'), font: pick('font'), facts: pick('facts') };
    } catch {
      return TRIAL_DEFAULT;
    }
  });
  const setTrial = (patch: Partial<LookTrial>) =>
    setTrialState((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(TRIAL_KEY, JSON.stringify(next));
      } catch {
        // Private mode or full storage: the choice just isn't remembered.
      }
      return next;
    });
  return [trial, setTrial];
}

function LookTrialPicker({ trial, onChange }: { trial: LookTrial; onChange: (patch: Partial<LookTrial>) => void }) {
  const rows: { key: keyof LookTrial; label: string }[] = [
    { key: 'ink', label: 'Color' },
    { key: 'font', label: 'Font' },
    { key: 'facts', label: 'Free' },
  ];
  return (
    <div className="desktop-panel__trial" aria-label="Sidebar look test">
      <span className="desktop-panel__trial-title">Look test (temporary)</span>
      {rows.map(({ key, label }) => (
        <div key={key} className="desktop-panel__trial-row">
          <span className="desktop-panel__trial-label">{label}</span>
          {TRIAL_OPTIONS[key].map((opt) => (
            <button
              key={opt}
              type="button"
              className="desktop-panel__trial-opt"
              aria-pressed={trial[key] === opt}
              onClick={() => onChange({ [key]: opt })}
            >
              {opt}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// "Free, no ads" and "works everywhere": the lines between the byline and
// the link, in the layout under trial.
function Facts({ layout }: { layout: LookTrial['facts'] }) {
  switch (layout) {
    case 'headline':
      return (
        <div className="desktop-panel__facts desktop-panel__facts--headline">
          <p className="desktop-panel__display">
            <em>Free</em> &amp; no ads
          </p>
          <p className="desktop-panel__rule-caption">Works in all browsers</p>
          <p className="desktop-panel__text">Phone · Tablet · Desktop</p>
        </div>
      );
    case 'devices':
      return (
        <div className="desktop-panel__facts desktop-panel__facts--devices">
          <p className="desktop-panel__display">
            <em>Free!</em> No ads.
          </p>
          <ul className="desktop-panel__devices">
            {(['phone', 'tablet', 'laptop'] as const).map((d) => (
              <li key={d}>
                <Icon name={d} />
                {d === 'laptop' ? 'Desktop' : d === 'phone' ? 'Phone' : 'Tablet'}
              </li>
            ))}
          </ul>
          <p className="desktop-panel__small">Works in all browsers</p>
        </div>
      );
    case 'ticket':
      return (
        <div className="desktop-panel__facts desktop-panel__facts--ticket">
          <p className="desktop-panel__display">
            <em>Free</em>
            <span className="desktop-panel__ticket-split" aria-hidden="true" />
            No Ads
          </p>
          <p className="desktop-panel__small">Works in all browsers · Phone, Tablet, Desktop</p>
        </div>
      );
    default:
      return (
        <div className="desktop-panel__facts">
          <p className="desktop-panel__free">
            <strong>Free!</strong> <span className="desktop-panel__dot" aria-hidden="true" /> No Ads
          </p>
          <p className="desktop-panel__text">
            Works in all browsers
            <br />
            Phone · Tablet · Desktop
          </p>
        </div>
      );
  }
}
