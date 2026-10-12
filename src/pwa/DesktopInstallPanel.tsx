import { info } from '../debug/log';
import { getInstallContext, promptInstall, useCanPromptInstall } from './installContext';
import { QrCode } from './QrCode';
import { DESKTOP_PANEL_QUERY, useMediaQuery } from './desktopPanels';
import './DesktopInstallPanel.css';

// Desktop browser: the page around the app's card (the --surround, index.css)
// says what the app is for and hands it to a phone (docs/Features.md "Install
// help"). Only where there's room beside the card; mounted only then, so a
// phone never loads the QR library.
export function DesktopInstallPanel() {
  const roomy = useMediaQuery(DESKTOP_PANEL_QUERY);
  const canPrompt = useCanPromptInstall();
  if (!roomy || getInstallContext() !== 'desktop') return null;

  const url = `${window.location.origin}/`;

  async function handleInstall() {
    const outcome = await promptInstall();
    info(`[install] prompt from desktop panel: ${outcome}`);
  }

  return (
    <aside className="desktop-install" aria-label="Get it on your phone">
      <div className="desktop-install__intro">
        <h2 className="desktop-install__title">Made for your phone</h2>
        <p className="desktop-install__text">
          Add it to your Home Screen
          <br />
          and it works offline!
        </p>
      </div>
      <div className="desktop-install__qr-tile">
        <QrCode className="desktop-install__qr" text={url} label={`QR code for ${url}`} />
      </div>
      <p className="desktop-install__url">{window.location.host}</p>
      {canPrompt && (
        <button type="button" className="desktop-install__link" onClick={handleInstall}>
          Or install it on this computer
        </button>
      )}
    </aside>
  );
}
