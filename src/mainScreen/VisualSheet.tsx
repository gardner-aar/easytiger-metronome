import { ANIMATION_OPTIONS } from '../animation/animationList';
import { DOWNBEAT_FLASH_OPTIONS, type DownbeatFlash } from '../animation/downbeatFlash';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import type { AnimationKey } from '../persistence/appState';
import { SettingsPageShell } from '../settings/settingsParts';
import { ChipRow, type Chip } from './ChipRow';

interface VisualSheetProps {
  isOpen: boolean;
  onClose: () => void;
  headerSlot: HTMLDivElement | null;
  animationKey: AnimationKey;
  onAnimationKeyChange: (key: AnimationKey) => void;
  beatCounter: boolean;
  onBeatCounterChange: (on: boolean) => void;
  // Why the Beat Counter can't show (Bounce shows the whole bar itself, or
  // Count and Sub are both off), else null: the chips are greyed and say why, but still
  // change the setting (it's kept for when it can show).
  beatCounterNA: string | null;
  downbeatFlash: DownbeatFlash;
  // False with Count off: there's no beat 1, so nothing flashes. Greyed and
  // explained like Show Count # and Subdivision Dots, still changeable. Live: Count can change with
  // the sheet open (keyboard).
  flashAvailable: boolean;
  onDownbeatFlashChange: (style: DownbeatFlash) => void;
}

const animationChips = ANIMATION_OPTIONS.map(({ key, label }) => ({ value: key, label }));
const flashChips = DOWNBEAT_FLASH_OPTIONS.map(({ key, label }) => ({ value: key, label }));
const beatCountChips: readonly Chip<boolean>[] = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' },
];

// The Visual pill's sheet (TopBar.tsx; 2026-09-30, replacing the Animation Row
// and Settings > Animation): everything about what the animation area shows.
// Every change applies at once. Kept compact (2026-10-01): chip rows only,
// with no help text but the swipe tip. V opens it; only the animation also
// has keys of its own (A / Shift+A).
export function VisualSheet({
  isOpen,
  onClose,
  headerSlot,
  animationKey,
  onAnimationKeyChange,
  beatCounter,
  onBeatCounterChange,
  beatCounterNA,
  downbeatFlash,
  flashAvailable,
  onDownbeatFlashChange,
}: VisualSheetProps) {
  useSettingsKeyboardNav({ isOpen, page: 'visual', headerSlot, onClose });
  return (
    <SettingsPageShell title="Visual" onDone={onClose} headerSlot={headerSlot}>
      <h3 className="settings-section-title">Animation</h3>
      <ChipRow label="Animation" chips={animationChips} selected={animationKey} onSelect={onAnimationKeyChange} />
      <p className="picker-note">You can also swipe the animation left or right.</p>

      <h3 className="settings-section-title">Show Count # and Subdivision Dots</h3>
      <ChipRow
        label="Show Count # and Subdivision Dots"
        chips={beatCountChips}
        selected={beatCounter}
        onSelect={onBeatCounterChange}
        dimmed={beatCounterNA !== null}
      />
      {beatCounterNA && <p className="picker-note">{beatCounterNA}</p>}

      <h3 className="settings-section-title">Flash Downbeat</h3>
      <ChipRow
        label="Flash Downbeat"
        chips={flashChips}
        selected={downbeatFlash}
        onSelect={onDownbeatFlashChange}
        dimmed={!flashAvailable}
      />
      {!flashAvailable && <p className="picker-note">N/A because Count is off, so no downbeat.</p>}
    </SettingsPageShell>
  );
}
