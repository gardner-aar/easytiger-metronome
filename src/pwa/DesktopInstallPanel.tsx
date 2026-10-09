import { useEffect, useState } from 'react';
import { info } from '../debug/log';
import { getInstallContext, promptInstall, useCanPromptInstall } from './installContext';
import { QrCode } from './QrCode';
import './DesktopInstallPanel.css';

// Wide enough for the 480px card plus a ~280px column either side.
const PANEL_QUERY = '(hover: hover) and (pointer: fine) and (min-width: 1040px) and (min-height: 600px)';

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

// Desktop browser: the page around the app's card (the --surround, index.css)
// says what the app is for and hands it to a phone (docs/Features.md "Install
// help"). Only where there's room beside the card; mounted only then, so a
// phone never loads the QR library.
export function DesktopInstallPanel() {
  const roomy = useMediaQuery(PANEL_QUERY);
  const canPrompt = useCanPromptInstall();
  if (!roomy || getInstallContext() !== 'desktop') return null;

  const url = `${window.location.origin}/`;

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from desktop panel: ${outcome}`);
  }

  return (
    <aside className="desktop-install" aria-label="Get it on your phone">
      <h2 className="desktop-install__title">Made for your phone</h2>
      <p className="desktop-install__text">
        For lessons: on the music stand, on the piano, or in one hand. Add it to your Home Screen and it works
        offline.
      </p>
      <div className="desktop-install__qr-tile">
        <QrCode className="desktop-install__qr" text={url} label={`QR code for ${url}`} />
      </div>
      <p className="desktop-install__text">
        Scan with your phone's camera, or open <b className="desktop-install__url">{window.location.host}</b>. Then
        tap Share, Add to Home Screen.
      </p>
      {canPrompt && (
        <button type="button" className="desktop-install__link" onClick={handleInstall}>
          Or install it on this computer
        </button>
      )}
    </aside>
  );
}
