import { useEffect, useState } from 'react';
import { checkForUpdate } from '../../pwa/checkForUpdate';
import { isStandalone } from '../../pwa/installContext';
import { STAY_AWAKE_OPTIONS, type StayAwakeMinutes } from '../../pwa/screenWakeLock';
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

// Bare numbers (the heading says minutes): "30 min" didn't fit five chips
// across a 390px phone. The full label for screen readers.
const STAY_AWAKE_CHIPS: readonly Chip<StayAwakeMinutes>[] = STAY_AWAKE_OPTIONS.map(({ minutes, label }) => ({
  value: minutes,
  label: minutes === 0 ? 'Phone' : String(minutes),
  ariaLabel: label,
}));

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
  // Soft/Rich, set in Advanced > Appearance; the swatches show it.
  colorVividness: Vividness;
  stayAwakeMinutes: StayAwakeMinutes;
  onStayAwakeMinutesChange: (minutes: StayAwakeMinutes) => void;
  // A mouse/trackpad, or a real keypress seen at some point (MainScreen's
  // keyboardSeen): the Keyboard Shortcuts section only shows then.
  keyboardLikely: boolean;
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
}

// Settings' one page (2026-10-17): every everyday setting right here, no
// sub-menus -- user testing found drilling down confusing, and there are few
// enough to fit. Only Advanced (and Install App's instructions) open a page.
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
  stayAwakeMinutes,
  onStayAwakeMinutesChange,
  keyboardLikely,
  keyboardShortcuts,
  onKeyboardShortcutsChange,
  onOpenShortcutHelp,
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
      {!isStandalone() && (
        <ul className="settings-list">
          <NavRow label="Install App" value="Home Screen" onClick={() => onOpen('install')} />
        </ul>
      )}

      <h3 className="settings-section-title">Appearance</h3>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Theme</h3>
        <ChipRow label="Theme" chips={THEME_CHIPS} selected={theme} onSelect={onThemeChange} />
      </div>
      {/* In on-screen order: the animation area is above the main area. */}
      <ColorSwatches
        title="Animation Colors"
        selected={animationColor}
        onPick={onAnimationColorChange}
        vividness={colorVividness}
      />
      <ColorSwatches title="Main Colors" selected={mainColor} onPick={onMainColorChange} vividness={colorVividness} />

      <h3 className="settings-section-title">Stay Awake After Stop (Minutes)</h3>
      <ChipRow
        label="Stay Awake After Stop"
        chips={STAY_AWAKE_CHIPS}
        selected={stayAwakeMinutes}
        onSelect={onStayAwakeMinutesChange}
      />
      <p className="settings-hint">
        The screen stays on while the metronome plays. After Stop it stays on this long, then your phone's own
        Auto-Lock (iPhone) or Screen timeout (Android) takes over. Phone hands it back right at Stop.
      </p>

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
