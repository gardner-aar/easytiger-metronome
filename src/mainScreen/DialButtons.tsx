import { useCallback, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { resumeAudioContext } from '../audio/audioEngine';
import { MinusIcon, PlusIcon, PlayIcon, StopIcon } from '../components/icons';
import { clampBpm } from '../bpm/constants';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import { playButtonPressHandlers } from './playButtonLook';
import { stepperLookStyle, type StepperLook } from './stepperLook';
import './DialButtons.css';

// The dial's own buttons (2026-09-30, the "big buttons" layout): Play/Stop in
// the ring's center and the bare - and + in its top corners. BPMDial places
// them (its center/corner slots); their behavior carried over unchanged from
// the removed BpmStepperRow.tsx.

interface PlayButtonProps {
  isPlaying: boolean;
  onPlayStop: () => void;
  debugOverlay?: boolean;
}

// Reacts on pointerdown rather than waiting for click (which only fires after
// pointerup) -- for a metronome, the gap between a real touch landing and
// click firing is exactly the latency a musician feels when trying to tap
// Play in sync with a live performer or a track. onClick is kept as a
// fallback for keyboard activation (Enter/Space on a focused button
// dispatches click with no preceding pointerdown); this ref tracks whether
// pointerdown already handled the current interaction, so the click that
// follows a real pointer press doesn't toggle a second time.
export function PlayButton({ isPlaying, onPlayStop, debugOverlay = false }: PlayButtonProps) {
  const playTitle = useShortcutTitle('Play / Stop', 'playStop');
  const playPointerHandledRef = useRef(false);
  return (
    <button
      type="button"
      className={debugOverlay ? 'dial-play-btn debug-hit-target' : 'dial-play-btn'}
      {...playButtonPressHandlers}
      // Space on this button when it's keyboard-focused plays/stops on keydown
      // through the shortcut, not on keyup through the native button press.
      data-space-shortcut=""
      onPointerDown={(e) => {
        playButtonPressHandlers.onPointerDown(e);
        if (e.button !== 0) return;
        playPointerHandledRef.current = true;
        onPlayStop();
      }}
      onClick={() => {
        // iOS Safari's autoplay gate has been seen to need a completed
        // gesture (click), not pointerdown: the pointerdown's own resume()
        // can sit pending forever. This is a second, independent resume()
        // tied to the same tap's click -- only resuming, never toggling
        // again (CLAUDE.md "AudioContext autoplay unlock").
        void resumeAudioContext();
        if (playPointerHandledRef.current) {
          playPointerHandledRef.current = false;
          return;
        }
        onPlayStop();
      }}
      title={playTitle}
      aria-label={isPlaying ? 'Stop' : 'Play'}
      aria-pressed={isPlaying}
    >
      {isPlaying ? <StopIcon /> : <PlayIcon />}
    </button>
  );
}

interface StepButtonProps {
  direction: 1 | -1;
  bpm: number;
  onChange: (bpm: number) => void;
  // useHoldToSkipMM, owned by MainScreen.tsx -- it also needs isHolding to
  // color the dial ring while a hold is repeating (BPMDial.tsx,
  // stepperHoldActive).
  startHold: (direction: 1 | -1) => void;
  clearHold: () => void;
  look: StepperLook;
  debugOverlay?: boolean;
}

// A bare - or +, in the BPM number's color. The first step fires on
// pointerdown so rapid taps each register at once; a hold past
// useHoldToSkipMM's delay layers a repeating MM-tick skip on top.
export function StepButton({ direction, bpm, onChange, startHold, clearHold, look, debugOverlay = false }: StepButtonProps) {
  const title = useShortcutTitle(direction < 0 ? 'BPM −1' : 'BPM +1', direction < 0 ? 'bpmDown' : 'bpmUp');
  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        // Kept so this still reliably receives pointerup/pointercancel
        // wherever the finger ends up. Guarded: setPointerCapture can throw if
        // there's no active pointer session at this exact instant (a very fast
        // repeated tap), and that mustn't abort the step itself.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the step below still applies either way.
      }
      onChange(clampBpm(bpm + direction));
      startHold(direction);
    },
    [bpm, direction, onChange, startHold],
  );

  // A held -/+ is a button, not a drag surface: dragging off it stops the
  // repeat, like a native button cancels a hold. The pointer capture above
  // keeps delivering pointermove wherever the finger is, so this checks the
  // real geometry by hand rather than relying on pointerleave/pointerout,
  // whose behavior under an active capture is inconsistent across engines.
  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (!inside) clearHold();
    },
    [clearHold],
  );

  const Icon = direction < 0 ? MinusIcon : PlusIcon;
  return (
    <button
      type="button"
      className={debugOverlay ? 'dial-step-btn debug-hit-target' : 'dial-step-btn'}
      style={stepperLookStyle(look)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      title={title}
      aria-label={direction < 0 ? 'Decrease tempo' : 'Increase tempo'}
    >
      <Icon className="dial-step-btn__icon" />
    </button>
  );
}
