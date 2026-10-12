import { createPortal } from 'react-dom';
import './DesktopKeyboardPanel.css';

// The right-hand twin of the install panel (DesktopInstallPanel.tsx): on a
// roomy desktop it tells a keyboard user about the shortcuts, in place of the
// top row's "?" button (2026-10-11). MainScreen decides when it shows (hints
// on, DESKTOP_PANEL_QUERY), and it's portaled to <body> because the desktop
// card's `contain` would otherwise hold its position: fixed inside the card.
export function DesktopKeyboardPanel({ onOpenHelp }: { onOpenHelp: () => void }) {
  return createPortal(
    <aside className="desktop-keys" aria-label="Keyboard shortcuts">
      <div className="desktop-keys__intro">
        <h2 className="desktop-keys__title">Great on computers too</h2>
        <p className="desktop-keys__text">
          Every control has a shortcut.
          <br />
          To see them all
        </p>
      </div>
      <p className="desktop-keys__press">
        Press{' '}
        <button type="button" className="desktop-keys__key" onClick={onOpenHelp}>
          ?
        </button>
      </p>
    </aside>,
    document.body,
  );
}
