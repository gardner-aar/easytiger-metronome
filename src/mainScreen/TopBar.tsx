import { TigerLogo } from '../brand/TigerLogo';
import { AnimationFramesIcon, ChevronRightIcon, GearIcon, InfoIcon } from '../components/icons';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import type { HueTheme } from '../settings/theme';
import { PillParts } from './PillParts';
import { visualPillAriaLabel } from './pillLabels';
import { useCornerSwipe } from './useCornerSwipe';
import './TopBar.css';

interface TopBarProps {
  // The Visual pill: what it says (pillLabels.ts) and the sheet it opens.
  visualParts: readonly string[];
  onOpenVisual: () => void;
  // The animation area's own Color, or undefined when it runs the page's --
  // the Visual pill is drawn in it, since that's what it changes.
  animHue: HueTheme | undefined;
  onOpenSettings: () => void;
  // TEMPORARY: the gear's hidden corner swipe (useCornerSwipe.ts) opens and
  // closes the Debug Overlay (src/debug/overlay/).
  onGearCornerSwipe: () => void;
  // In a phone or tablet browser: the "Website version" label under the
  // logo, which opens the website's welcome (BrowserWelcome.tsx).
  onOpenWebsiteInfo?: () => void;
  // Bumped when the welcome shrinks into the label, to play its landing.
  websiteLabelLanded?: number;
}

// The top row (2026-09-30, the "big buttons" wireframe; it replaced the app
// name header): the Visual pill in the middle, the Settings gear centered in
// the space to its right, and the EasyTiger logo in the space to its left
// (2026-10-11; kept free until then). (A "Visual" caption sat above the pill
// until 2026-10-01. A "?" button for the shortcut list sat beside the logo
// where a keyboard was likely, until 2026-10-11: ? itself, the desktop
// keyboard panel and Settings > Keyboard Shortcuts cover it.) On the website
// the logo has "Website version (i)" under it (2026-10-27, in place of the
// amber frame and strip); the Home Screen version has no label.
export function TopBar({
  visualParts,
  onOpenVisual,
  animHue,
  onOpenSettings,
  onGearCornerSwipe,
  onOpenWebsiteInfo,
  websiteLabelLanded = 0,
}: TopBarProps) {
  const visualTitle = useShortcutTitle('Visual', 'visualSheet');
  const settingsTitle = useShortcutTitle('Settings', 'settings');
  const gearHandlers = useCornerSwipe(onGearCornerSwipe, onOpenSettings);
  return (
    <div className="top-bar" data-website-label={onOpenWebsiteInfo ? '' : undefined}>
      <div className="top-bar__corner top-bar__corner--left top-bar__logo-corner">
        <TigerLogo className="top-bar__logo" title="EasyTiger" />
        {onOpenWebsiteInfo && (
          <button
            // A new key replays the landing animation.
            key={websiteLabelLanded}
            type="button"
            className="website-label"
            data-landed={websiteLabelLanded > 0 || undefined}
            onClick={onOpenWebsiteInfo}
            aria-haspopup="dialog"
          >
            Website
            <br />
            version
            <InfoIcon className="website-label__icon" />
          </button>
        )}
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
          {...gearHandlers}
          title={settingsTitle}
          aria-label="App settings"
        >
          <GearIcon className="top-bar__gear-icon" />
        </button>
      </div>
    </div>
  );
}
