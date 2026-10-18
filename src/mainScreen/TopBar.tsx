import { useRef } from 'react';
import { TigerLogo } from '../brand/TigerLogo';
import { AnimationFramesIcon, ChevronRightIcon, GearIcon } from '../components/icons';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import type { HueTheme } from '../settings/theme';
import { PillParts } from './PillParts';
import { visualPillAriaLabel } from './pillLabels';
import './TopBar.css';

interface TopBarProps {
  // The Visual pill: what it says (pillLabels.ts) and the sheet it opens.
  visualParts: readonly string[];
  onOpenVisual: () => void;
  // The animation area's own Color, or undefined when it runs the page's --
  // the Visual pill is drawn in it, since that's what it changes.
  animHue: HueTheme | undefined;
  onOpenSettings: () => void;
  // TEMPORARY (2026-10-17): double-tapping the logo opens and closes the
  // Debug Overlay (src/debug/overlay/).
  onLogoDoubleTap: () => void;
}

// The second tap must land this soon after the first one's release.
const LOGO_DOUBLE_TAP_MS = 450;

// The top row (2026-09-30, the "big buttons" wireframe; it replaced the app
// name header): the Visual pill in the middle, the Settings gear centered in
// the space to its right, and the EasyTiger logo in the space to its left
// (2026-10-11; kept free until then). (A "Visual" caption sat above the pill
// until 2026-10-01. A "?" button for the shortcut list sat beside the logo
// where a keyboard was likely, until 2026-10-11: ? itself, the desktop
// keyboard panel and Settings > Keyboard Shortcuts cover it.)
export function TopBar({ visualParts, onOpenVisual, animHue, onOpenSettings, onLogoDoubleTap }: TopBarProps) {
  const visualTitle = useShortcutTitle('Visual', 'visualSheet');
  const settingsTitle = useShortcutTitle('Settings', 'settings');
  const lastLogoTapRef = useRef(0);
  function onLogoPointerUp(e: { timeStamp: number }) {
    if (e.timeStamp - lastLogoTapRef.current <= LOGO_DOUBLE_TAP_MS) {
      lastLogoTapRef.current = 0;
      onLogoDoubleTap();
    } else {
      lastLogoTapRef.current = e.timeStamp;
    }
  }
  return (
    <div className="top-bar">
      <div className="top-bar__corner top-bar__corner--left top-bar__logo-corner" onPointerUp={onLogoPointerUp}>
        <TigerLogo className="top-bar__logo" title="EasyTiger" />
      </div>
      <div className="top-bar__center" data-anim-hue={animHue}>
        <button
          type="button"
          className="visual-pill"
          onClick={onOpenVisual}
          title={visualTitle}
          aria-label={visualPillAriaLabel(visualParts)}
          aria-haspopup="dialog"
        >
          <AnimationFramesIcon className="pill-icon" />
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
