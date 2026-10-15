import { useEffect, useState } from 'react';
import { checkForUpdate } from '../../pwa/checkForUpdate';
import { isStandalone } from '../../pwa/installContext';
import { stayAwakeSummary, type StayAwakeMinutes } from '../../pwa/screenWakeLock';
import { useShortcutTitle } from '../../keyboard/shortcutHints';
import { NavRow, SettingsPageShell } from '../settingsParts';
import { colorLabel, type ColorName, type Vividness } from '../explorerPalettes';
import { themeLabel, type Theme } from '../theme';
import type { SettingsPage } from './types';

// How long the "Checked" confirmation stays up before the button reverts to
// its resting label -- a teacher glancing away for a phone call shouldn't
// come back to a stale "Checked just now" days later.
const UPDATE_CHECK_STATUS_DURATION_MS = 3000;

type UpdateCheckStatus = 'idle' | 'checking' | 'found' | 'latest' | 'error';

// Settings > Color's row value, in on-screen order (animation area first).
function colorSummary(main: ColorName, anim: ColorName, vividness: Vividness): string {
  const hues = main === anim ? colorLabel(main) : `${colorLabel(anim)} · ${colorLabel(main)}`;
  return `${hues}, ${vividness === 'rich' ? 'Rich' : 'Soft'}`;
}

interface RootPageProps {
  headerSlot: HTMLDivElement | null;
  onDone: () => void;
  onOpen: (page: SettingsPage) => void;
  theme: Theme;
  mainColor: ColorName;
  animationColor: ColorName;
  colorVividness: Vividness;
  stayAwakeMinutes: StayAwakeMinutes;
  keyboardShortcuts: boolean;
}

// Settings' top page.
export function RootPage({
  headerSlot,
  onDone,
  onOpen,
  theme,
  mainColor,
  animationColor,
  colorVividness,
  stayAwakeMinutes,
  keyboardShortcuts,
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

      <ul className="settings-list">
        <NavRow label="Theme" value={themeLabel(theme)} onClick={() => onOpen('theme')} />
        <NavRow
          label="Color"
          value={colorSummary(mainColor, animationColor, colorVividness)}
          onClick={() => onOpen('color')}
        />
        <NavRow
          label="Stay Awake After Stop"
          value={stayAwakeSummary(stayAwakeMinutes)}
          onClick={() => onOpen('stayAwake')}
        />
        <NavRow
          label="Keyboard Shortcuts"
          value={keyboardShortcuts ? 'On' : 'Off'}
          onClick={() => onOpen('keyboard')}
        />
      </ul>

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
