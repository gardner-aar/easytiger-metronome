import type { ReactNode } from 'react';
import { MoreIcon, ShareIcon } from '../components/icons';

// The written guides' steps (WrittenGuide.tsx), every guide but iOS Safari's,
// which has pictures (InstallGuide.tsx). Moved here from Settings > Add to Home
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
      <li>
        Then follow the guide for your phone there: <b>Settings</b> › <b>Add to Home Screen (Guides)</b>.
      </li>
    </ol>
  );
}

// "Desktop may say Install" (src/pwa/CLAUDE.md): it's Chrome's own word.
export function DesktopSteps({ thisDevice }: { thisDevice: boolean }) {
  return (
    <>
      <ol className="install-steps">
        <li>
          <b>Chrome or Edge:</b> click <b>Install</b> at the right end of the address bar, or look for{' '}
          <b>Install</b> in the browser's menu{' '}
          <Glyph>
            <MoreIcon vertical />
          </Glyph>
          .
        </li>
        <li>
          <b>Safari on a Mac:</b> choose <b>File</b> › <b>Add to Dock</b>.
        </li>
        <li>From then on, open EasyTiger from its own icon: the Dock, the Start menu or your apps.</li>
      </ol>
      {thisDevice && (
        <p className="written-guide__note">
          For a phone instead: tap the tiger at the top and scan its QR code with the phone's camera, or open{' '}
          <b>{window.location.host}</b> on the phone.
        </p>
      )}
    </>
  );
}
