import { useEffect } from 'react';
import { info } from '../debug/log';
import type { Guide } from './guides';
import { promptInstall, useCanPromptInstall, useInstalledThisSession } from './installContext';
import { MarkAdded } from './MarkAdded';
import { AndroidSteps, DesktopSteps, InAppBrowserSteps, IosOtherBrowserSteps } from './writtenSteps';
import './InstallSteps.css';

// "Good to know", at the end of every guide (here and InstallGuide.tsx), each
// note only where it's true: iOS keeps a Home Screen copy's storage apart
// (Android and a computer share the website's), the silent switch is iOS 16's,
// and a computer has no icon to press and hold.
export function GoodToKnow({ guide }: { guide: Guide }) {
  const ios = guide === 'ios-safari' || guide === 'ios-other-browser';
  return (
    <section className="install-good">
      <h3 className="install-good__title">Good to know</h3>
      <ul className="install-good__list">
        <li>
          <b>Open it once with the internet on</b> after adding it, so it can save itself for offline use.
        </li>
        {ios && (
          <li>
            <b>Your settings start fresh</b> on the Home Screen: it keeps its own, separate from the website's.
          </li>
        )}
        {ios && (
          <li>
            <b>No sound on an older iPhone (iOS 16)?</b> Check that it isn't on silent (the Ring/Silent switch). Newer
            iPhones play it either way.
          </li>
        )}
        {guide !== 'desktop' && (
          <li>
            <b>To remove it</b>, press and hold its icon, like any app.
          </li>
        )}
      </ul>
    </section>
  );
}

interface WrittenGuideProps {
  // Any guide but iOS Safari's, which has pictures (InstallGuide.tsx).
  guide: Exclude<Guide, 'ios-safari'>;
  // This device's guide: only then the browser's Install button and
  // "Is the tiger on your Home Screen?".
  thisDevice: boolean;
  onMarkAdded: () => void;
}

// A written guide (2026-11-04), shown as a Settings page
// (src/settings/pages/GuidePage.tsx) rather than full screen: these are short,
// and not yet tried on real devices.
export function WrittenGuide({ guide, thisDevice, onMarkAdded }: WrittenGuideProps) {
  const canPrompt = useCanPromptInstall() && thisDevice;
  const installedNow = useInstalledThisSession();
  // Where adding to the Home Screen happens by hand (with Chrome's own dialog,
  // Android reports the install itself: appinstalled).
  const markable = thisDevice && (guide === 'ios-other-browser' || (guide === 'android' && !canPrompt));

  useEffect(() => {
    info(`[install] guide opened (${guide}${thisDevice ? ', this device' : ''})`);
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from the guide: ${outcome}`);
  }

  return (
    <div className="written-guide">
      {installedNow && thisDevice && (
        <p className="install-done">Installed -- open it from your Home Screen or app list.</p>
      )}
      {canPrompt && (
        <button type="button" className="settings-update__btn install-now written-guide__install" onClick={handleInstall}>
          {guide === 'desktop' ? 'Install on This Computer' : 'Install'}
        </button>
      )}

      {guide === 'ios-other-browser' && (
        <>
          <IosOtherBrowserSteps />
          <p className="written-guide__note">Safari works best on an iPhone or iPad.</p>
        </>
      )}
      {guide === 'android' && !canPrompt && <AndroidSteps />}
      {guide === 'android' && canPrompt && (
        <p className="written-guide__note">Tap Install above, or use the browser's menu: Install app.</p>
      )}
      {guide === 'in-app-browser' && <InAppBrowserSteps />}
      {guide === 'desktop' && <DesktopSteps thisDevice={thisDevice} />}

      {markable && <MarkAdded onMarkAdded={onMarkAdded} />}

      <GoodToKnow guide={guide} />
    </div>
  );
}
