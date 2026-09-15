import { useCallback } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ChevronRightIcon } from '../components/icons';
import { clampBpm } from '../bpm/constants';
import { useHoldToSkipMM } from '../bpm/useHoldToSkipMM';
import type { TapToastState } from '../bpm/useTapTempo';
import './BpmStepperRow.css';

interface BpmStepperRowProps {
  bpm: number;
  onChange: (bpm: number) => void;
  onOpenKeypad: () => void;
  onTap: () => void;
  // Tap session status (see useTapTempo.ts) -- rendered as a small toast
  // right above the Tap button: "Keep tapping..." while a session is live,
  // then "Tap is set. Undo to X" for a few seconds once it ends.
  tapToast: TapToastState;
  onTapUndo: () => void;
  isHidden?: boolean;
  debugOverlay?: boolean;
}

// BPM label + Stepper (-/number/+) + Tap, all in one vertically-centered row
// above the round Dial, per docs/wireframe - main screen.png. Replaces the
// old floating BPM readout (which dipped into the dial's own corner) and
// absorbs the -/+ steppers and Tap button that used to live on/under the
// dial's ring itself -- now that this row exists, the ring only needs to
// hold the Play/Stop button and the tick track.
export function BpmStepperRow({
  bpm,
  onChange,
  onOpenKeypad,
  onTap,
  tapToast,
  onTapUndo,
  isHidden = false,
  debugOverlay = false,
}: BpmStepperRowProps) {
  const { startHold, clearHold } = useHoldToSkipMM(bpm, onChange);

  // Fires on pointerdown (not click, which only resolves on pointerup) so
  // rapid repeated taps register immediately instead of each one waiting
  // for a full press-release cycle -- same pattern as BPMKeypadSheet. A
  // hold past useHoldToSkipMM's delay layers a repeating MM-tick skip on
  // top, without changing this instant first step at all.
  const onStepPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
      e.preventDefault();
      try {
        // Keeps the hold tracked even if the finger drifts off the button
        // before releasing. Guarded: setPointerCapture can throw if
        // there's no active pointer session at this exact instant (e.g. a
        // very fast repeated tap) -- rare, but letting that abort the
        // rest of this handler would silently break the button's basic
        // step entirely, not just the long-press.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the step below still applies either way.
      }
      onChange(clampBpm(bpm + direction));
      startHold(direction);
    },
    [bpm, onChange, startHold],
  );

  return (
    <div className={isHidden ? 'bpm-row bpm-row--hidden' : 'bpm-row'} aria-hidden={isHidden}>
      <span className="bpm-row__label">BPM</span>

      <div className="bpm-row__stepper">
        <button
          type="button"
          className={debugOverlay ? 'bpm-row__step-btn debug-hit-target' : 'bpm-row__step-btn'}
          onPointerDown={(e) => onStepPointerDown(e, -1)}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          aria-label="Decrease tempo"
        >
          <ChevronRightIcon className="bpm-row__chevron bpm-row__chevron--left" />
        </button>

        {/* Tap-to-open-Keypad behavior carried over unchanged from the old
            floating readout. */}
        <button
          type="button"
          className={debugOverlay ? 'bpm-row__value-btn debug-hit-target' : 'bpm-row__value-btn'}
          onClick={onOpenKeypad}
          aria-label="Enter BPM"
        >
          <span className="bpm-row__value">{bpm}</span>
        </button>

        <button
          type="button"
          className={debugOverlay ? 'bpm-row__step-btn debug-hit-target' : 'bpm-row__step-btn'}
          onPointerDown={(e) => onStepPointerDown(e, 1)}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          aria-label="Increase tempo"
        >
          <ChevronRightIcon className="bpm-row__chevron" />
        </button>
      </div>

      <div className="bpm-row__tap-wrap">
        {tapToast.status === 'active' && (
          <div className="bpm-row__tap-toast" role="status">
            Keep tapping…
          </div>
        )}
        {tapToast.status === 'done' && (
          <div className="bpm-row__tap-toast bpm-row__tap-toast--done" role="status">
            <span>Tap is set.</span>
            <button type="button" className="bpm-row__tap-toast-undo" onClick={onTapUndo}>
              Undo to {tapToast.previousBpm}
            </button>
          </div>
        )}
        <button
          type="button"
          className={debugOverlay ? 'bpm-row__tap-btn debug-hit-target' : 'bpm-row__tap-btn'}
          onPointerDown={(e) => {
            e.preventDefault();
            onTap();
          }}
        >
          Tap
        </button>
      </div>
    </div>
  );
}
