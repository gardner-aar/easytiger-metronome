import { TigerLogo } from '../brand/TigerLogo';
import { ChevronRightIcon, EyeIcon, GearIcon } from '../components/icons';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import type { HueTheme } from '../settings/theme';
import { PillParts } from './PillParts';
import './TopBar.css';

interface TopBarProps {
  // The Visual pill: what it says (pillLabels.ts) and the sheet it opens.
  visualParts: readonly string[];
  onOpenVisual: () => void;
  // The animation area's own Color, or undefined when it runs the page's --
  // the Visual pill is drawn in it, since that's what it changes.
  animHue: HueTheme | undefined;
  onOpenSettings: () => void;
  // Where a keyboard is likely: a "?" in the top-left corner opening the
  // shortcut list, beside the logo.
  showHelp: boolean;
  onOpenHelp: () => void;
  helpTitle?: string;
}

// The top row (2026-09-30, the "big buttons" wireframe; it replaced the app
// name header): the Visual pill in the middle, the Settings gear centered in
// the space to its right, and the EasyTiger logo in the space to its left
// (2026-10-11; kept free until then). (A "Visual" caption sat above the pill
// until 2026-10-01.)
export function TopBar({ visualParts, onOpenVisual, animHue, onOpenSettings, showHelp, onOpenHelp, helpTitle }: TopBarProps) {
  const visualTitle = useShortcutTitle('Visual', 'animNext', 'beatCounter', 'flashNext');
  const settingsTitle = useShortcutTitle('Settings', 'settings');
  return (
    <div className="top-bar">
      <div className="top-bar__corner top-bar__corner--left">
        <TigerLogo className="top-bar__logo" title="EasyTiger" />
        {showHelp && (
          <button
            type="button"
            className="round-btn top-bar__help"
            onClick={onOpenHelp}
            title={helpTitle}
            aria-label="Keyboard shortcuts"
          >
            ?
          </button>
        )}
      </div>
      <div className="top-bar__center" data-anim-hue={animHue}>
        <button
          type="button"
          className="visual-pill"
          onClick={onOpenVisual}
          title={visualTitle}
          aria-label={`Visual: ${visualParts.join(', ')}`}
          aria-haspopup="dialog"
        >
          <EyeIcon className="pill-icon" />
          <PillParts parts={visualParts} className="visual-pill__text" />
          <ChevronRightIcon className="visual-pill__chevron" />
        </button>
      </div>
      <div className="top-bar__corner top-bar__corner--right">
        <button
          type="button"
          className="round-btn top-bar__gear"
          onClick={onOpenSettings}
          title={settingsTitle}
          aria-label="App settings"
        >
          <GearIcon className="top-bar__gear-icon" />
        </button>
      </div>
    </div>
  );
}
