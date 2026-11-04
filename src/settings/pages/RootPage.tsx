import { useEffect, useState } from 'react';
import { checkForUpdate } from '../../pwa/checkForUpdate';
import { getInstallContext } from '../../pwa/installContext';
import { useShortcutTitle } from '../../keyboard/shortcutHints';
import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import { ColorSwatches } from '../ColorSwatches';
import { LookToggle, NavRow, SettingsPageShell } from '../settingsParts';
import type { ColorName, Vividness } from '../explorerPalettes';
import { THEME_OPTIONS, type Theme } from '../theme';
import type { SettingsPage } from './types';

// How long the "Checked" confirmation stays up before the button reverts to
// its resting label -- a teacher glancing away for a phone call shouldn't
// come back to a stale "Checked just now" days later.
const UPDATE_CHECK_STATUS_DURATION_MS = 3000;

type UpdateCheckStatus = 'idle' | 'checking' | 'found' | 'latest' | 'error';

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
  // Add to Home Screen: the install guide (src/pwa/InstallGuide.tsx), over the
  // main screen.
  onOpenInstallGuide: () => void;
}

// Settings' one page (2026-10-17): every everyday setting right here, no
// sub-menus -- user testing found drilling down confusing, and there are few
// enough to fit. Only Advanced opens a page (Add to Home Screen opens the
// install guide).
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
  onOpenInstallGuide,
}: RootPageProps) {
  const [updateCheckStatus, setUpdateCheckStatus] = useState<UpdateCheckStatus>('idle');
  const updateCheckTitle = useShortcutTitle('Check for updates', 'appUpdate');

  useEffect(() => {
    if (updateCheckStatus === 'idle' || updateCheckStatus === 'checking') return;
    const timer = setTimeout(() => setUpdateCheckStatus('idle'), UPDATE_CHECK_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [updateCheckStatus]);

  async function handleCheckForUpdate() {
    setUpdateCheckStatus('checking');
    try {
      const result = await checkForUpdate();
      setUpdateCheckStatus(result === 'unavailable' ? 'error' : result);
    } catch {
      setUpdateCheckStatus('error');
    }
  }

  return (
    <SettingsPageShell title="Settings" onDone={onDone} headerSlot={headerSlot}>
      {/* Not once it runs from the Home Screen: nothing left to do there. */}
      {getInstallContext() !== 'installed' && (
        <ul className="settings-list">
          <NavRow label="Add to Home Screen" value="How" onClick={onOpenInstallGuide} />
        </ul>
      )}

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

      <ul className="settings-list">
        <NavRow label="Advanced" onClick={() => onOpen('advanced')} />
      </ul>

      <div className="settings-update">
        <button
          type="button"
          className="settings-update__btn"
          onClick={handleCheckForUpdate}
          disabled={updateCheckStatus === 'checking'}
          title={updateCheckTitle}
        >
          {updateCheckStatus === 'checking' ? 'Checking…' : 'Check for Updates'}
        </button>
        {updateCheckStatus === 'found' && (
          <span className="settings-update__status">New version found -- tap Reload above</span>
        )}
        {updateCheckStatus === 'latest' && (
          <span className="settings-update__status">You're on the latest version</span>
        )}
        {updateCheckStatus === 'error' && <span className="settings-update__status">Couldn't check -- try again</span>}
      </div>

      <p className="settings-version">Build {__BUILD_SHA__}</p>
    </SettingsPageShell>
  );
}
