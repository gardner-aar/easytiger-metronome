import { ChevronRightIcon, GearIcon } from '../components/icons';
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
  // shortcut list. The corner is otherwise empty, kept for a future logo.
  showHelp: boolean;
  onOpenHelp: () => void;
  helpTitle?: string;
}

// The top row (2026-09-30, the "big buttons" wireframe; it replaced the app
// name header): the Visual pill centered under a small caption, the Settings
// gear on the right, and the left corner kept free.
export function TopBar({ visualParts, onOpenVisual, animHue, onOpenSettings, showHelp, onOpenHelp, helpTitle }: TopBarProps) {
  const visualTitle = useShortcutTitle('Visual', 'animNext', 'beatCounter', 'flashNext');
  const settingsTitle = useShortcutTitle('Settings', 'settings');
  return (
    <div className="top-bar">
      <div className="top-bar__corner">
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
        <span className="top-bar__caption" aria-hidden="true">
          Visual
        </span>
        <button
          type="button"
          className="visual-pill"
          onClick={onOpenVisual}
          title={visualTitle}
          aria-label={`Visual: ${visualParts.join(', ')}`}
          aria-haspopup="dialog"
        >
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
