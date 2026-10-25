import { useEffect, useState, type ReactNode } from 'react';
import { info } from '../debug/log';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import { SettingsPageShell } from '../settings/settingsParts';
import { isIPad, safariMajorVersion } from './installContext';
import {
  AddDialogPicture,
  HomeScreenPicture,
  MoreThenSharePicture,
  ScrollToAddPicture,
  ShareButtonPicture,
  ViewMorePicture,
} from './installPictures';
import '../settings/pages/InstallPage.css';
import './InstallSheet.css';

// Which of Safari's screens to picture. iOS 26 changed two of them: on an
// iPhone the toolbar's Share moved into the ⋯ menu, and the share sheet hides
// Add to Home Screen behind View More (and the dialog gained Open as Web App).
// An iPad keeps Share in its toolbar either way. A wrong guess is one tap
// away from fixed: "Different screens?" flips to the other set.
type Screens = 'ios26' | 'classic';

function detectScreens(): Screens {
  const v = safariMajorVersion();
  return v !== null && v < 26 ? 'classic' : 'ios26';
}

interface InstallSheetProps {
  isOpen: boolean;
  headerSlot: HTMLDivElement | null;
  onClose: () => void;
  onMarkAdded: () => void;
  // Settings > Add to Home Screen: every platform's steps, written out.
  onMoreHelp: () => void;
}

function Step({ n, picture, children }: { n: number; picture: ReactNode; children: ReactNode }) {
  return (
    <li className="install-sheet__step">
      {picture}
      <div className="install-sheet__caption">
        <span className="install-sheet__num" aria-hidden="true">
          {n}
        </span>
        <span>{children}</span>
      </div>
    </li>
  );
}

// The install sheet (2026-10-25, docs/install-onboarding-plan.md step 3, pain
// point 1): iOS Safari's steps as pictures with a few words each, one big
// "I've added it", and the caveats behind "Trouble?". Opened by the amber
// strip (BrowserStrip.tsx) in iOS Safari; everywhere else the strip opens
// Settings > Add to Home Screen, which stays the full written reference.
export function InstallSheet({ isOpen, headerSlot, onClose, onMarkAdded, onMoreHelp }: InstallSheetProps) {
  const [screens, setScreens] = useState<Screens>(detectScreens);
  const [ipad] = useState(() => isIPad());
  useSettingsKeyboardNav({ isOpen, page: 'install', headerSlot, onClose });

  useEffect(() => {
    if (isOpen) info(`[install] sheet opened (${screens}${ipad ? ', iPad' : ''})`);
  }, [isOpen, screens, ipad]);

  const ios26 = screens === 'ios26';
  // An iPad shows Share in its toolbar in every version.
  const moreMenu = ios26 && !ipad;

  return (
    <SettingsPageShell title="Add to Home Screen" onDone={onClose} headerSlot={headerSlot}>
      <p className="install-sheet__lead">
        Gives EasyTiger its own icon, like an app. No App Store, nothing to buy. Works without internet.
      </p>

      <ol className="install-sheet__steps">
        {moreMenu ? (
          <Step n={1} picture={<MoreThenSharePicture />}>
            Tap <b>⋯</b>, then <b>Share</b>
          </Step>
        ) : (
          <Step n={1} picture={<ShareButtonPicture />}>
            Tap <b>Share</b>
          </Step>
        )}
        {ios26 ? (
          <Step n={2} picture={<ViewMorePicture />}>
            Tap <b>View More</b>, then <b>Add to Home Screen</b>
          </Step>
        ) : (
          <Step n={2} picture={<ScrollToAddPicture />}>
            Scroll down, tap <b>Add to Home Screen</b>
          </Step>
        )}
        <Step n={3} picture={<AddDialogPicture webAppSwitch={ios26} />}>
          Tap <b>Add</b>
          {ios26 && <span className="install-sheet__sub">Leave Open as Web App on.</span>}
        </Step>
        <Step n={4} picture={<HomeScreenPicture />}>
          Open the tiger on your Home Screen
          <span className="install-sheet__sub">Then you can close this Safari tab.</span>
        </Step>
      </ol>

      <div className="install-mark">
        <button type="button" className="settings-update__btn install-now" onClick={onMarkAdded}>
          I've added it
        </button>
      </div>

      <details className="install-sheet__trouble">
        <summary>Trouble?</summary>
        <ul>
          {moreMenu && (
            <li>
              <b>No ⋯ button?</b> Tap <b>Share</b> instead: the square with an arrow.
            </li>
          )}
          <li>
            <b>Add to Home Screen not in the list?</b> Scroll down. Still not there? Tap <b>Edit Actions</b> at the
            bottom and add it.
          </li>
          <li>
            <b>Your screens look different?</b>{' '}
            <button type="button" className="install-sheet__link" onClick={() => setScreens(ios26 ? 'classic' : 'ios26')}>
              {ios26 ? 'Show the steps for iOS 16-18' : 'Show the steps for iOS 26'}
            </button>
          </li>
          <li>
            <button type="button" className="install-sheet__link" onClick={onMoreHelp}>
              More help, and the steps for Android
            </button>
          </li>
        </ul>
      </details>
    </SettingsPageShell>
  );
}
