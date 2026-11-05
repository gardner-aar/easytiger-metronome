import { useShortcutTitle } from '../../keyboard/shortcutHints';
import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import { ColorSwatches } from '../ColorSwatches';
import { LookToggle, NavRow, SettingsPageShell } from '../settingsParts';
import type { ColorName, Vividness } from '../explorerPalettes';
import { THEME_OPTIONS, type Theme } from '../theme';
import type { SettingsPage } from './types';

const THEME_CHIPS: readonly Chip<Theme>[] = THEME_OPTIONS.map(({ key, label }) => ({ value: key, label }));

interface RootPageProps {
  headerSlot: HTMLDivElement | null;
  onDone: () => void;
  onOpen: (page: SettingsPage) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  mainColor: ColorName;
  onMainColorChange: (color: ColorName) => void;
  animationColor: ColorName;
  onAnimationColorChange: (color: ColorName) => void;
  // Rich/Soft, set in Advanced > Color Intensity; the swatches show it.
  colorVividness: Vividness;
  // A mouse/trackpad, or a real keypress seen at some point (MainScreen's
  // keyboardSeen): the Keyboard Shortcuts section only shows then.
  keyboardLikely: boolean;
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
}

// Settings' top page (2026-10-17): every everyday setting right here, no
// sub-menus for them -- user testing found drilling down confusing. Below
// them, three rows that open a page (2026-11-04): Add to Home Screen
// (Guides), Check for Update and Advanced Settings -- always all three, in
// this order, in every version (website, Home Screen, phone, tablet,
// computer), so Settings looks the same wherever a teacher meets it.
export function RootPage({
  headerSlot,
  onDone,
  onOpen,
  theme,
  onThemeChange,
  mainColor,
  onMainColorChange,
  animationColor,
  onAnimationColorChange,
  colorVividness,
  keyboardLikely,
  keyboardShortcuts,
  onKeyboardShortcutsChange,
  onOpenShortcutHelp,
}: RootPageProps) {
  const updateTitle = useShortcutTitle('Check for Update', 'appUpdate');

  return (
    <SettingsPageShell title="Settings" onDone={onDone} headerSlot={headerSlot}>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Theme</h3>
        <ChipRow label="Theme" chips={THEME_CHIPS} selected={theme} onSelect={onThemeChange} />
      </div>
      {/* In on-screen order: the animation area is above the main area. */}
      <ColorSwatches
        title="Animation Color"
        selected={animationColor}
        onPick={onAnimationColorChange}
        vividness={colorVividness}
      />
      <ColorSwatches title="Main Color" selected={mainColor} onPick={onMainColorChange} vividness={colorVividness} />

      {/* Hidden on a plain phone or tablet, where it means nothing. Turning
          shortcuts off is still always possible for anyone they get in the way
          of (WCAG 2.1.4): a keypress that reaches the page is what reveals it. */}
      {keyboardLikely && (
        <>
          <h3 className="settings-section-title">Keyboard</h3>
          <LookToggle label="Keyboard Shortcuts" on={keyboardShortcuts} onChange={onKeyboardShortcutsChange} />
          <p className="settings-hint">
            Space plays and stops, the arrow keys change the tempo, and typing a number sets it. Hovering over a
            button names its keys.
          </p>
          <ul className="settings-list">
            <NavRow label="View Shortcuts" onClick={onOpenShortcutHelp} />
          </ul>
        </>
      )}

      <div className="settings-nav">
        <ul className="settings-list">
          <NavRow label="Add to Home Screen (Guides)" onClick={() => onOpen('guides')} />
        </ul>
        <ul className="settings-list">
          <NavRow label="Check for Update" title={updateTitle} onClick={() => onOpen('update')} />
        </ul>
        <ul className="settings-list">
          <NavRow label="Advanced Settings" onClick={() => onOpen('advanced')} />
        </ul>
      </div>
    </SettingsPageShell>
  );
}
