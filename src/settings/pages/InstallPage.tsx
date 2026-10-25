import { Fragment, type ReactNode } from 'react';
import { AddToHomeIcon, ChevronDownIcon, MoreIcon, ShareIcon } from '../../components/icons';
import { info } from '../../debug/log';
import {
  getInstallContext,
  promptInstall,
  useCanPromptInstall,
  useInstalledThisSession,
  type InstallContext,
} from '../../pwa/installContext';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';
import './InstallPage.css';

// A picture of another app's button, inline in a step.
function Glyph({ children }: { children: ReactNode }) {
  return <span className="install-glyph">{children}</span>;
}

// Checked on iOS 26 (2026-10-09): ⋯ opens a menu with Share at the top, and
// the share sheet hides Add to Home Screen until View More expands its
// round-button row.
function IosSafariSteps() {
  return (
    <ol className="install-steps">
      <li>
        Tap{' '}
        <Glyph>
          <MoreIcon />
        </Glyph>{' '}
        at the bottom right, then <b>Share</b> at the top of the menu. On older iPhones and on an iPad, tap <b>Share</b>{' '}
        <Glyph>
          <ShareIcon />
        </Glyph>{' '}
        instead.
      </li>
      <li>
        Under the row of round buttons (Copy, Add to Bookmarks...), tap <b>View More</b>{' '}
        <Glyph>
          <ChevronDownIcon />
        </Glyph>
        .
      </li>
      <li>
        Tap <b>Add to Home Screen</b>{' '}
        <Glyph>
          <AddToHomeIcon />
        </Glyph>
        . (Not there? Scroll down.)
      </li>
      <li>
        If you see <b>Open as Web App</b>, leave it on. Tap <b>Add</b>.
      </li>
      <li>Open the metronome from its new Home Screen icon. You can close this Safari tab.</li>
    </ol>
  );
}

function IosOtherBrowserSteps() {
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

function AndroidSteps() {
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

function InAppBrowserSteps() {
  return (
    <ol className="install-steps">
      <li>
        This page is open inside another app, which can't install it. Tap that app's menu{' '}
        <Glyph>
          <MoreIcon />
        </Glyph>{' '}
        and choose <b>Open in Safari</b> (iPhone) or <b>Open in browser</b> (Android).
      </li>
      <li>Then follow the steps for your phone below.</li>
    </ol>
  );
}

function DesktopSteps() {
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

const HERE_TITLE: Record<Exclude<InstallContext, 'installed'>, string> = {
  'ios-safari': 'On this iPhone or iPad',
  'ios-other-browser': 'On this iPhone or iPad',
  'in-app-browser': 'First, open it in your browser',
  android: 'On this Android phone',
  desktop: 'On a computer',
  other: 'On this device',
};

interface InstallPageProps extends PageProps {
  // "I've added it": the website from then on opens to the post-install
  // screen (MainScreen.tsx, PostInstallScreen.tsx).
  onMarkAdded: () => void;
  // The picture-step sheet (InstallSheet.tsx), iOS Safari only.
  onOpenPictureSteps?: () => void;
}

// Settings > Add to Home Screen (docs/Features.md "Install help"; "Install
// App" until 2026-10-25 -- "install" and "app" sound like the App Store to
// someone non-technical). Hidden from the Settings list once the app runs from
// the Home Screen. Opens with what adding it means, before any steps.
export function InstallPage({ headerSlot, onBack, onDone, onMarkAdded, onOpenPictureSteps }: InstallPageProps) {
  const context = getInstallContext();
  const canPrompt = useCanPromptInstall();
  const installedNow = useInstalledThisSession();

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from Settings: ${outcome}`);
  }

  const here = context === 'installed' ? null : context;
  // Where adding to the Home Screen happens by hand (with Chrome's own dialog,
  // Android reports the install itself: appinstalled).
  const markable = here === 'ios-safari' || here === 'ios-other-browser' || (here === 'android' && !canPrompt);
  // Every other platform's steps too, for helping a student with a different phone.
  const others: { title: string; body: ReactNode }[] = [];
  if (here !== 'ios-safari' && here !== 'ios-other-browser') {
    others.push({ title: 'iPhone or iPad (Safari)', body: <IosSafariSteps /> });
  }
  if (here !== 'android') others.push({ title: 'Android', body: <AndroidSteps /> });

  return (
    <SettingsPageShell title="Add to Home Screen" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      {context !== 'desktop' && (
        <>
          <h3 className="settings-section-title">What does this mean?</h3>
          <p className="settings-hint install-lead">
            Right now EasyTiger is a website open in your browser. Adding it to your Home Screen gives it its own
            icon, like an app -- no App Store, nothing to buy or sign up for. It opens full screen, works without
            internet, and turns sideways on a music stand.
          </p>
        </>
      )}
      {context === 'desktop' && (
        <p className="settings-hint install-lead">
          EasyTiger is made for a phone or tablet: added to its Home Screen, it opens full screen like any app and
          works without internet.
        </p>
      )}

      {installedNow && <p className="install-done">Installed -- open it from your Home Screen or app list.</p>}

      {canPrompt && (
        <div className="settings-update">
          <button type="button" className="settings-update__btn install-now" onClick={handleInstall}>
            {context === 'desktop' ? 'Install on This Computer' : 'Install'}
          </button>
        </div>
      )}

      {here && (
        <>
          <h3 className="settings-section-title">{HERE_TITLE[here]}</h3>
          {here === 'ios-safari' && onOpenPictureSteps && (
            <button type="button" className="settings-update__btn install-pictures-btn" onClick={onOpenPictureSteps}>
              See the steps with pictures
            </button>
          )}
          {here === 'ios-safari' && <IosSafariSteps />}
          {here === 'ios-other-browser' && (
            <>
              <IosOtherBrowserSteps />
              <p className="settings-hint">Safari works best on an iPhone or iPad.</p>
            </>
          )}
          {here === 'android' && !canPrompt && <AndroidSteps />}
          {here === 'android' && canPrompt && (
            <p className="settings-hint">Tap Install above, or use the browser's menu: Install app.</p>
          )}
          {here === 'in-app-browser' && <InAppBrowserSteps />}
          {here === 'desktop' && <DesktopSteps />}
          {here === 'other' && (
            <p className="settings-hint">Look for Install or Add to Home Screen in your browser's menu.</p>
          )}
        </>
      )}

      {markable && (
        <div className="install-mark">
          <button type="button" className="settings-update__btn install-now" onClick={onMarkAdded}>
            I've added it
          </button>
          <p className="settings-hint">Tap this once the tiger icon is on your Home Screen.</p>
        </div>
      )}

      {others.map((o) => (
        <Fragment key={o.title}>
          <h3 className="settings-section-title">{o.title}</h3>
          {o.body}
        </Fragment>
      ))}

      <h3 className="settings-section-title">Good to know</h3>
      <ul className="install-notes">
        <li>
          <b>Open it once with the internet on</b> after installing, so it can save itself for offline use.
        </li>
        <li>
          <b>Your settings start fresh</b> on the Home Screen: it keeps its own, separate from the website's.
        </li>
        <li>
          <b>No sound on an older iPhone (iOS 16)?</b> Check that it isn't on silent (the Ring/Silent switch). Newer
          iPhones play it either way.
        </li>
        <li>
          <b>Updates</b> show up as a &ldquo;new version&rdquo; banner. It never changes in the middle of a lesson.
        </li>
        <li>
          <b>To remove it</b>, press and hold its icon, like any app.
        </li>
      </ul>
    </SettingsPageShell>
  );
}
