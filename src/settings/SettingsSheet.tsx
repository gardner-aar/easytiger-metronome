import { useEffect, useState } from 'react';
import type { ClickKitKey, ClickRole, ClickRoleGainsDb } from '../audio/clickKits';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import type { Guide } from '../pwa/guides';
import type { StayAwakeMinutes } from '../pwa/screenWakeLock';
import type { ColorName, Vividness } from './explorerPalettes';
import type { Theme } from './theme';
import { AdvancedPage } from './pages/AdvancedPage';
import { GuidePage } from './pages/GuidePage';
import { GuidesPage } from './pages/GuidesPage';
import { RestoreDefaultsPage } from './pages/RestoreDefaultsPage';
import { RootPage } from './pages/RootPage';
import type { SettingsPage } from './pages/types';
import { UpdatePage } from './pages/UpdatePage';
import './SettingsSheet.css';

type WrittenGuideKind = Exclude<Guide, 'ios-safari'>;

// Each page's parent, for its Back button.
const PARENT: Record<Exclude<SettingsPage, 'root'>, SettingsPage> = {
  guides: 'root',
  guide: 'guides',
  update: 'root',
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
  // Whether the Sheet is actually open.
  isOpen: boolean;
  // An install guide is open over the sheet: its keys are the guide's.
  guideOpen: boolean;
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
  // Add to Home Screen (Guides)'s iOS Safari guide: full screen
  // (src/pwa/InstallGuide.tsx), over the sheet, which stays on the list. The
  // other guides are a page here (GuidePage.tsx).
  onOpenSafariGuide: (thisDevice: boolean) => void;
  // "Yes, it's there" in a written guide.
  onMarkAdded: () => void;
  // Open straight onto a written guide (the post-install screen's "Show the
  // steps again" outside iOS Safari); a new object each time.
  guideRequest: { guide: WrittenGuideKind; thisDevice: boolean } | null;
}

// Settings: one page at a time (src/settings/pages/), each getting only what
// it shows. This owns which page is open and the keyboard navigation.
export function SettingsSheet(props: SettingsSheetProps) {
  const { onClose, headerSlot, isOpen, guideOpen } = props;
  const [page, setPage] = useState<SettingsPage>('root');
  const [shownGuide, setShownGuide] = useState<{ guide: WrittenGuideKind; thisDevice: boolean }>({
    guide: 'android',
    thisDevice: false,
  });
  const { guideRequest } = props;
  useEffect(() => {
    if (!guideRequest) return;
    setShownGuide(guideRequest);
    setPage('guide');
  }, [guideRequest]);
  useSettingsKeyboardNav({ isOpen: isOpen && !guideOpen, page, headerSlot, onClose });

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

  const nav = { headerSlot, onDone: onClose, onBack: () => setPage(PARENT[page]) };
  switch (page) {
    case 'guides':
      return (
        <GuidesPage
          {...nav}
          onOpenGuide={(guide, thisDevice) => {
            if (guide === 'ios-safari') {
              props.onOpenSafariGuide(thisDevice);
            } else {
              setShownGuide({ guide, thisDevice });
              setPage('guide');
            }
          }}
        />
      );
    case 'guide':
      return <GuidePage {...nav} {...shownGuide} onMarkAdded={props.onMarkAdded} />;
    case 'update':
      return <UpdatePage {...nav} isOpen={isOpen} />;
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
