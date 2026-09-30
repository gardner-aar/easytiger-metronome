import { ANIMATION_OPTIONS } from '../animation/animationList';
import { DOWNBEAT_FLASH_OPTIONS, type DownbeatFlash, type DownbeatFlashColor } from '../animation/downbeatFlash';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import type { AnimationKey } from '../persistence/appState';
import { LookToggle, SettingsPageShell } from '../settings/settingsParts';
import { ChipRow } from './ChipRow';

interface VisualSheetProps {
  isOpen: boolean;
  onClose: () => void;
  headerSlot: HTMLDivElement | null;
  animationKey: AnimationKey;
  onAnimationKeyChange: (key: AnimationKey) => void;
  beatCounter: boolean;
  onBeatCounterChange: (on: boolean) => void;
  // False on Bounce, which shows the whole bar itself: the switch is dimmed
  // and says why, and the saved setting is kept for Pendulum.
  beatCounterAvailable: boolean;
  downbeatFlash: DownbeatFlash;
  onDownbeatFlashChange: (style: DownbeatFlash) => void;
  downbeatFlashColor: DownbeatFlashColor;
  onDownbeatFlashColorChange: (color: DownbeatFlashColor) => void;
}

const animationChips = ANIMATION_OPTIONS.map(({ key, label }) => ({ value: key, label }));
const flashChips = DOWNBEAT_FLASH_OPTIONS.map(({ key, label }) => ({ value: key, label }));

// The Visual pill's sheet (TopBar.tsx; 2026-09-30, replacing the Animation Row
// and Settings > Animation): everything about what the animation area shows.
// Every change applies at once, behind a lighter backdrop so it can be seen.
// The same settings as the A / V / F keys.
export function VisualSheet({
  isOpen,
  onClose,
  headerSlot,
  animationKey,
  onAnimationKeyChange,
  beatCounter,
  onBeatCounterChange,
  beatCounterAvailable,
  downbeatFlash,
  onDownbeatFlashChange,
  downbeatFlashColor,
  onDownbeatFlashColorChange,
}: VisualSheetProps) {
  useSettingsKeyboardNav({ isOpen, page: 'visual', headerSlot, onClose });
  return (
    <SettingsPageShell title="Visual" onDone={onClose} headerSlot={headerSlot}>
      <h3 className="settings-section-title">Animation</h3>
      <ChipRow label="Animation" chips={animationChips} selected={animationKey} onSelect={onAnimationKeyChange} />
      <p className="picker-note">You can also swipe the animation left or right.</p>

      <LookToggle
        label="Beat Counter"
        on={beatCounter && beatCounterAvailable}
        onChange={(on) => beatCounterAvailable && onBeatCounterChange(on)}
        disabled={!beatCounterAvailable}
      />
      <p className="picker-note">
        {beatCounterAvailable
          ? 'Beat numbers and subdivision dots across the top, lighting up as the bar plays. Hidden when Count and Sub are both off.'
          : 'Bounce already shows the count. The switch is kept for Pendulum.'}
      </p>

      <h3 className="settings-section-title">Flash Downbeat</h3>
      <ChipRow label="Flash Downbeat" chips={flashChips} selected={downbeatFlash} onSelect={onDownbeatFlashChange} />
      <p className="picker-note">
        A quick flash on beat 1 (needs a Count). Top flashes a bar along the top of the animation, Box its outline and
        Fill its background.
      </p>
      <LookToggle
        label="Flash in Count 1 Color"
        on={downbeatFlashColor === 'count'}
        onChange={(on) => onDownbeatFlashColorChange(on ? 'count' : 'glow')}
      />
      <p className="picker-note">On: the flash matches the Beat Counter's 1. Off: it matches the animation's lit beat.</p>
    </SettingsPageShell>
  );
}
