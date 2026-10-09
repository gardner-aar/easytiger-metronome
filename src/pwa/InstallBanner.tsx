import { useEffect, useState } from 'react';
import { info } from '../debug/log';
import { INSTALL_BANNER_MAX } from '../persistence/appState';
import { getInstallContext, promptInstall, useCanPromptInstall, useInstalledThisSession } from './installContext';
import './PwaUpdatePrompt.css';

interface InstallBannerProps {
  // installBannerShown (appState.ts): sessions it has shown in.
  shownCount: number;
  onShownCountChange: (count: number) => void;
  // Playing, or a sheet open: never over a lesson or a setting being changed.
  suppressed: boolean;
  onHow: () => void;
}

// A phone browser's "Install on your Home Screen" banner (docs/Features.md
// "Install help"), in the update banner's look and place. Shows in the first
// INSTALL_BANNER_MAX sessions, from load until it's dismissed, playback starts
// or a sheet opens -- then it stays gone for that session. Settings
// > Install App is always there afterwards. The update banner (z-index 100)
// covers this one if both are up.
export function InstallBanner({ shownCount, onShownCountChange, suppressed, onHow }: InstallBannerProps) {
  const [context] = useState(getInstallContext);
  const phone =
    context === 'ios-safari' || context === 'ios-other-browser' || context === 'in-app-browser' || context === 'android';
  // Decided once per session, from the count as it was at load.
  const [countAtLoad] = useState(shownCount);
  const [due] = useState(() => phone && countAtLoad < INSTALL_BANNER_MAX);
  const [closed, setClosed] = useState(false);
  const canPrompt = useCanPromptInstall();
  const installedNow = useInstalledThisSession();

  // Counts this session once (StrictMode's second run sets the same value).
  useEffect(() => {
    if (due) onShownCountChange(countAtLoad + 1);
  }, [due, countAtLoad, onShownCountChange]);

  useEffect(() => {
    if (installedNow) onShownCountChange(INSTALL_BANNER_MAX);
  }, [installedNow, onShownCountChange]);

  // Playback starting (or a sheet opening) closes it for the session.
  useEffect(() => {
    if (suppressed && due) setClosed(true);
  }, [suppressed, due]);

  if (!due || closed || installedNow || suppressed) return null;

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from banner: ${outcome}`);
    setClosed(true);
  }

  const text = context === 'in-app-browser' ? 'Open in Safari or Chrome to install' : 'Add to your Home Screen';
  const sub = context === 'in-app-browser' ? null : 'Full screen, and works offline.';

  return (
    <div className="pwa-banner pwa-banner--install" role="region" aria-label="Install">
      <span className="pwa-banner__text">
        {text}
        {sub && <span className="pwa-banner__sub">{sub}</span>}
      </span>
      <div className="pwa-banner__actions">
        {canPrompt ? (
          <button type="button" className="pwa-banner__reload" onClick={handleInstall}>
            Install
          </button>
        ) : (
          <button
            type="button"
            className="pwa-banner__reload"
            onClick={() => {
              setClosed(true);
              onHow();
            }}
          >
            How
          </button>
        )}
        <button type="button" className="pwa-banner__dismiss" onClick={() => setClosed(true)} aria-label="Dismiss">
          &times;
        </button>
      </div>
    </div>
  );
}
