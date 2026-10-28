import { useState } from 'react';
import type { ClickKitKey, ClickRole, ClickRoleGainsDb } from '../audio/clickKits';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import type { StayAwakeMinutes } from '../pwa/screenWakeLock';
import type { ColorName, Vividness } from './explorerPalettes';
import type { Theme } from './theme';
import { AdvancedPage } from './pages/AdvancedPage';
import { InstallPage } from './pages/InstallPage';
import { RestoreDefaultsPage } from './pages/RestoreDefaultsPage';
import { RootPage } from './pages/RootPage';
import type { SettingsPage } from './pages/types';
import './SettingsSheet.css';

// Each page's parent, for its Back button.
const PARENT: Record<Exclude<SettingsPage, 'root'>, SettingsPage> = {
  install: 'root',
  advanced: 'root',
  restoreDefaults: 'advanced',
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
  // The page it opens on (the website welcome's steps open Add to Home Screen).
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
  clickRoleGainsDb: ClickRoleGainsDb;
  onClickRoleGainDbChange: (role: ClickRole, db: number) => void;
  darken: number;
  onDarkenChange: (darken: number) => void;
  isPlaying: boolean;
  volume: number;
  clickKit: ClickKitKey;
  keyboardLikely: boolean;
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
  onRestoreAdvancedDefaults: () => void;
  // Add to Home Screen's "I've added it".
  onMarkAdded: () => void;
  // Add to Home Screen's "See the steps with pictures" (iOS Safari only).
  onOpenPictureSteps?: () => void;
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
        onThemeChange={props.onThemeChange}
        mainColor={props.mainColor}
        onMainColorChange={props.onMainColorChange}
        animationColor={props.animationColor}
        onAnimationColorChange={props.onAnimationColorChange}
        colorVividness={props.colorVividness}
        keyboardLikely={props.keyboardLikely}
        keyboardShortcuts={props.keyboardShortcuts}
        onKeyboardShortcutsChange={props.onKeyboardShortcutsChange}
        onOpenShortcutHelp={props.onOpenShortcutHelp}
      />
    );
  }

  // Opened straight on a page (the website welcome's steps): that page has no
  // Back -- the person never came from Settings' menu, so Back would lead
  // somewhere they weren't. Done (and Esc) closes it instead.
  const openedHere = page === props.initialPage;
  const nav = { headerSlot, onDone: onClose, onBack: openedHere ? undefined : () => setPage(PARENT[page]) };
  switch (page) {
    case 'install':
      return <InstallPage {...nav} onMarkAdded={props.onMarkAdded} onOpenPictureSteps={props.onOpenPictureSteps} />;
    case 'advanced':
      return (
        <AdvancedPage
          {...nav}
          onOpen={setPage}
          isOpen={isOpen}
          clickRoleGainsDb={props.clickRoleGainsDb}
          onClickRoleGainDbChange={props.onClickRoleGainDbChange}
          darken={props.darken}
          onDarkenChange={props.onDarkenChange}
          isPlaying={props.isPlaying}
          volume={props.volume}
          clickKit={props.clickKit}
          colorVividness={props.colorVividness}
          onColorVividnessChange={props.onColorVividnessChange}
          stayAwakeMinutes={props.stayAwakeMinutes}
          onStayAwakeMinutesChange={props.onStayAwakeMinutesChange}
        />
      );
    case 'restoreDefaults':
      return <RestoreDefaultsPage {...nav} onRestoreAdvancedDefaults={props.onRestoreAdvancedDefaults} />;
  }
}
