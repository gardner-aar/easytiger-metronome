import { BeatCounterIcon, ChevronRightIcon, FlashIcon } from '../components/icons';
import { useShortcutTitle } from '../keyboard/shortcutHints';

interface AnimQuickControlsProps {
  beatCounter: boolean;
  // False where the animation already shows the count itself (Karaoke with
  // Count on) -- MainScreen hides the strip there whatever beatCounter says.
  beatCounterAvailable: boolean;
  onBeatCounterToggle: () => void;
  // Tapped while unavailable: say why rather than silently doing nothing.
  onBeatCounterUnavailable: () => void;
  flashOn: boolean;
  onFlashToggle: () => void;
  onNextAnimation: () => void;
}

// The small buttons down the right side of the animation area (2026-09-29,
// replacing the ⋯ shortcut to Settings > Animation): Beat Counter on/off,
// Flash Downbeat on/off, next animation. Deliberately quiet -- settings changed
// now and then, not every lesson. They read and write the same state as
// Settings > Animation, so the two always agree. Each reacts on click: none
// makes a sound, and a press on a button never starts the area's swipe
// (onAnimationPointerDown skips buttons).
export function AnimQuickControls({
  beatCounter,
  beatCounterAvailable,
  onBeatCounterToggle,
  onBeatCounterUnavailable,
  flashOn,
  onFlashToggle,
  onNextAnimation,
}: AnimQuickControlsProps) {
  const counterTitle = useShortcutTitle('Beat Counter', 'beatCounter');
  const flashTitle = useShortcutTitle('Flash Downbeat', 'flashNext');
  const nextTitle = useShortcutTitle('Next animation', 'animNext');
  const counterState = !beatCounterAvailable ? 'unavailable' : beatCounter ? 'on' : 'off';

  return (
    <div className="anim-quick">
      <button
        type="button"
        className="anim-quick__btn"
        data-state={counterState}
        onClick={beatCounterAvailable ? onBeatCounterToggle : onBeatCounterUnavailable}
        aria-pressed={beatCounterAvailable ? beatCounter : undefined}
        aria-disabled={!beatCounterAvailable || undefined}
        aria-label="Beat Counter"
        title={counterTitle}
      >
        <BeatCounterIcon className="anim-quick__icon" />
      </button>
      <button
        type="button"
        className="anim-quick__btn"
        data-state={flashOn ? 'on' : 'off'}
        onClick={onFlashToggle}
        aria-pressed={flashOn}
        aria-label="Flash Downbeat"
        title={flashTitle}
      >
        <FlashIcon className="anim-quick__icon" off={!flashOn} />
      </button>
      <button
        type="button"
        className="anim-quick__btn"
        data-state="action"
        onClick={onNextAnimation}
        aria-label="Next animation"
        title={nextTitle}
      >
        <ChevronRightIcon className="anim-quick__icon" />
      </button>
    </div>
  );
}
