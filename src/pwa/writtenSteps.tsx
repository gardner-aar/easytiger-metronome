import type { ReactNode } from 'react';
import { MoreIcon, ShareIcon } from '../components/icons';

// The install guide's written steps (InstallGuide.tsx) for everywhere but iOS
// Safari, which gets the pictures. Moved here from Settings > Add to Home
// Screen's own page, removed 2026-11-04 (the guide is now the one place).

// A picture of another app's button, inline in a step.
function Glyph({ children }: { children: ReactNode }) {
  return <span className="install-glyph">{children}</span>;
}

export function IosOtherBrowserSteps() {
  return (
    <ol className="install-steps">
      <li>
        Tap <b>Share</b>{' '}
        <Glyph>
          <ShareIcon />
        </Glyph>{' '}
        -- in Chrome it's in the address bar; in other browsers, look in the{' '}
        <Glyph>
          <MoreIcon />
        </Glyph>{' '}
        menu.
      </li>
      <li>
        Tap <b>Add to Home Screen</b> (you may need <b>View More</b> first), then <b>Add</b>.
      </li>
      <li>Open the metronome from its new Home Screen icon.</li>
    </ol>
  );
}

export function AndroidSteps() {
  return (
    <ol className="install-steps">
      <li>
        Tap the browser's menu{' '}
        <Glyph>
          <MoreIcon vertical />
        </Glyph>{' '}
        (top right in Chrome).
      </li>
      <li>
        Tap <b>Install app</b> or <b>Add to Home screen</b>, then <b>Install</b>.
      </li>
      <li>Open the metronome from its new icon.</li>
    </ol>
  );
}

export function InAppBrowserSteps() {
  return (
    <ol className="install-steps">
      <li>
        This page is open inside another app, which can't add it to the Home Screen. Tap that app's menu{' '}
        <Glyph>
          <MoreIcon />
        </Glyph>{' '}
        and choose <b>Open in Safari</b> (iPhone) or <b>Open in browser</b> (Android).
      </li>
      <li>Then follow the steps for your phone below.</li>
    </ol>
  );
}

export function DesktopSteps() {
  return (
    <ol className="install-steps">
      <li>
        This metronome is made for a phone or tablet. On a computer, scan the QR code beside it with your phone's
        camera, or open <b>{window.location.host}</b> on the phone.
      </li>
      <li>Then follow the steps for that phone below.</li>
    </ol>
  );
}
