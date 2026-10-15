import { useState } from 'react';
import type { ClickKitKey, ClickRole, ClickRoleGainsDb } from '../audio/clickKits';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import type { PersistedAppState } from '../persistence/appState';
import type { StayAwakeMinutes } from '../pwa/screenWakeLock';
import type { ColorName, Vividness } from './explorerPalettes';
import type { Theme } from './theme';
import { AdvancedMenu } from './pages/AdvancedMenu';
import { AudioPage } from './pages/AudioPage';
import { AudioSessionPage } from './pages/AudioSessionPage';
import { BackupPage } from './pages/BackupPage';
import { ColorPage } from './pages/ColorPage';
import { DebugPage } from './pages/DebugPage';
import { InfoLogsPage } from './pages/InfoLogsPage';
import { InstallPage } from './pages/InstallPage';
import { KeyboardPage } from './pages/KeyboardPage';
import { RestoreDefaultsPage } from './pages/RestoreDefaultsPage';
import { RootPage } from './pages/RootPage';
import { StayAwakePage } from './pages/StayAwakePage';
import { ThemePage } from './pages/ThemePage';
import type { SettingsPage } from './pages/types';
import './SettingsSheet.css';

// Each page's parent, for its Back button.
const PARENT: Record<Exclude<SettingsPage, 'root'>, SettingsPage> = {
  theme: 'root',
  color: 'root',
  stayAwake: 'root',
  keyboard: 'root',
  install: 'root',
  advanced: 'root',
  advAudio: 'advanced',
  advAudioSession: 'advanced',
  advDebug: 'advanced',
  advBackup: 'advanced',
  infoLogs: 'advDebug',
  restoreDefaults: 'advDebug',
};

interface SettingsSheetProps {
  onClose: () => void;
  // Sheet.tsx's header slot -- a real DOM node outside the sheet's own
  // scrollable content, that SettingsPageShell portals its header markup
  // into. See Sheet.tsx's own comment for why the header can't just live
  // in-flow (or sticky) inside the scrollable area.
  headerSlot: HTMLDivElement | null;
  // Whether the Sheet is actually open (for its keyboard navigation).
  isOpen: boolean;
  // The page it opens on (the install banner's How opens Install App).
  // MainScreen remounts the sheet with a new key to apply a new one.
  initialPage?: SettingsPage;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  mainColor: ColorName;
  onMainColorChange: (color: ColorName) => void;
  animationColor: ColorName;
  onAnimationColorChange: (color: ColorName) => void;
  colorVividness: Vividness;
  onColorVividnessChange: (vividness: Vividness) => void;
  stayAwakeMinutes: StayAwakeMinutes;
  onStayAwakeMinutesChange: (minutes: StayAwakeMinutes) => void;
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (enabled: boolean) => void;
  queueDebugOverlay: boolean;
  volumeDebugOverlay: boolean;
  onVolumeDebugOverlayChange: (enabled: boolean) => void;
  onQueueDebugOverlayChange: (enabled: boolean) => void;
  persistedState: PersistedAppState;
  clickRoleGainsDb: ClickRoleGainsDb;
  onClickRoleGainDbChange: (role: ClickRole, db: number) => void;
  darken: number;
  onDarkenChange: (darken: number) => void;
  isPlaying: boolean;
  volume: number;
  clickKit: ClickKitKey;
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
  consoleLoggingEnabled: boolean;
  onConsoleLoggingEnabledChange: (enabled: boolean) => void;
  onRestoreAdvancedDefaults: () => void;
  onRestoreTipCounters: () => void;
}

// Settings: one page at a time (src/settings/pages/), each getting only what
// it shows. This owns which page is open and the keyboard navigation.
export function SettingsSheet(props: SettingsSheetProps) {
  const { onClose, headerSlot, isOpen } = props;
  const [page, setPage] = useState<SettingsPage>(props.initialPage ?? 'root');
  useSettingsKeyboardNav({ isOpen, page, headerSlot, onClose });

  if (page === 'root') {
    return (
      <RootPage
        headerSlot={headerSlot}
        onDone={onClose}
        onOpen={setPage}
        theme={props.theme}
        mainColor={props.mainColor}
        animationColor={props.animationColor}
        colorVividness={props.colorVividness}
        stayAwakeMinutes={props.stayAwakeMinutes}
        keyboardShortcuts={props.keyboardShortcuts}
      />
    );
  }

  // Opened straight on a page (the install banner's How): that page has no
  // Back -- the person never came from Settings' menu, so Back would lead
  // somewhere they weren't. Done (and Esc) closes it instead.
  const openedHere = page === props.initialPage;
  const nav = { headerSlot, onDone: onClose, onBack: openedHere ? undefined : () => setPage(PARENT[page]) };
  switch (page) {
    case 'theme':
      return <ThemePage {...nav} theme={props.theme} onThemeChange={props.onThemeChange} />;
    case 'color':
      return (
        <ColorPage
          {...nav}
          mainColor={props.mainColor}
          onMainColorChange={props.onMainColorChange}
          animationColor={props.animationColor}
          onAnimationColorChange={props.onAnimationColorChange}
          colorVividness={props.colorVividness}
          onColorVividnessChange={props.onColorVividnessChange}
        />
      );
    case 'stayAwake':
      return (
        <StayAwakePage
          {...nav}
          stayAwakeMinutes={props.stayAwakeMinutes}
          onStayAwakeMinutesChange={props.onStayAwakeMinutesChange}
        />
      );
    case 'keyboard':
      return (
        <KeyboardPage
          {...nav}
          keyboardShortcuts={props.keyboardShortcuts}
          onKeyboardShortcutsChange={props.onKeyboardShortcutsChange}
          onOpenShortcutHelp={props.onOpenShortcutHelp}
        />
      );
    case 'install':
      return <InstallPage {...nav} />;
    case 'advanced':
      return <AdvancedMenu {...nav} onOpen={setPage} />;
    case 'advAudio':
      return (
        <AudioPage
          {...nav}
          isOpen={isOpen}
          clickRoleGainsDb={props.clickRoleGainsDb}
          onClickRoleGainDbChange={props.onClickRoleGainDbChange}
          darken={props.darken}
          onDarkenChange={props.onDarkenChange}
          isPlaying={props.isPlaying}
          volume={props.volume}
          clickKit={props.clickKit}
        />
      );
    case 'advAudioSession':
      return <AudioSessionPage {...nav} />;
    case 'advDebug':
      return (
        <DebugPage
          {...nav}
          onOpen={setPage}
          dialDebugOverlay={props.dialDebugOverlay}
          onDialDebugOverlayChange={props.onDialDebugOverlayChange}
          queueDebugOverlay={props.queueDebugOverlay}
          onQueueDebugOverlayChange={props.onQueueDebugOverlayChange}
          volumeDebugOverlay={props.volumeDebugOverlay}
          onVolumeDebugOverlayChange={props.onVolumeDebugOverlayChange}
          consoleLoggingEnabled={props.consoleLoggingEnabled}
          onConsoleLoggingEnabledChange={props.onConsoleLoggingEnabledChange}
          onRestoreTipCounters={props.onRestoreTipCounters}
        />
      );
    case 'advBackup':
      return <BackupPage {...nav} current={props.persistedState} />;
    case 'infoLogs':
      return <InfoLogsPage {...nav} />;
    case 'restoreDefaults':
      return <RestoreDefaultsPage {...nav} onRestoreAdvancedDefaults={props.onRestoreAdvancedDefaults} />;
  }
}
