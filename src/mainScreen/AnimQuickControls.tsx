import { ANIMATION_OPTIONS, type AnimSwitcher } from '../animation/animationList';
import { BeatCounterIcon, ChevronRightIcon, FlashIcon } from '../components/icons';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import type { AnimationKey } from '../persistence/appState';

interface AnimQuickControlsProps {
  beatCounter: boolean;
  // False where the animation already shows the count itself (Karaoke with
  // Count on) -- MainScreen hides the strip there whatever beatCounter says.
  beatCounterAvailable: boolean;
  onBeatCounterToggle: () => void;
  // Tapped while unavailable: say why rather than silently doing nothing.
  onBeatCounterUnavailable: () => void;
  flashOn: boolean;
  // Steps Off -> Header Line -> Border -> Background, like the F key.
  onFlashNext: () => void;
  switcher: AnimSwitcher;
  animationKey: AnimationKey;
  onNextAnimation: () => void;
  onSelectAnimation: (key: AnimationKey) => void;
}

// The small controls on the animation area (2026-09-29, replacing the ⋯
// shortcut to Settings > Animation): Beat Counter on/off and the Flash
// Downbeat style in the top-right corner, and the animation switcher
// (Settings > Advanced > Animations > Animation Switcher) -- a chevron at the
// right edge's middle, page dots along the bottom, or nothing. Deliberately
// quiet: settings changed now and then, not every lesson. They read and write
// the same state as Settings > Animation, so the two always agree. Each
// reacts on click: none makes a sound, and a press on a button never starts
// the area's swipe (onAnimationPointerDown skips buttons).
export function AnimQuickControls({
  beatCounter,
  beatCounterAvailable,
  onBeatCounterToggle,
  onBeatCounterUnavailable,
  flashOn,
  onFlashNext,
  switcher,
  animationKey,
  onNextAnimation,
  onSelectAnimation,
}: AnimQuickControlsProps) {
  const counterTitle = useShortcutTitle('Beat Counter', 'beatCounter');
  const flashTitle = useShortcutTitle('Flash Downbeat', 'flashNext');
  const nextTitle = useShortcutTitle('Next animation', 'animNext');
  const counterState = !beatCounterAvailable ? 'unavailable' : beatCounter ? 'on' : 'off';

  return (
    <>
      <div className="anim-quick anim-quick--corner">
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
          onClick={onFlashNext}
          aria-label="Flash Downbeat style"
          title={flashTitle}
        >
          <FlashIcon className="anim-quick__icon" off={!flashOn} />
        </button>
      </div>

      {switcher === 'chevron' && (
        <div className="anim-quick anim-quick--edge">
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
      )}

      {switcher === 'dots' && (
        <div className="anim-dots">
          {ANIMATION_OPTIONS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className="anim-dots__btn"
              data-active={key === animationKey || undefined}
              onClick={() => onSelectAnimation(key)}
              aria-label={label}
              aria-current={key === animationKey || undefined}
            >
              <span className="anim-dots__dot" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
