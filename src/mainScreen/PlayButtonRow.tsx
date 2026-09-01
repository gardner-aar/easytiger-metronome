import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { adjacentMMTick, clampBpm } from '../bpm/constants';
import './PlayButtonRow.css';

// A hold longer than this switches the stepper from single steps into
// repeated MM-tick skips; REPEAT_INTERVAL_MS is the cadence of those
// skips while still held. Picked by feel, not measured -- revisit if a
// real hold ever feels too fast/slow rather than guessing further.
const HOLD_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 180;

interface PlayButtonRowProps {
  bpm: number;
  onOpenKeypad: () => void;
  onChange: (bpm: number) => void;
  isHidden?: boolean;
}

export function PlayButtonRow({ bpm, onOpenKeypad, onChange, isHidden = false }: PlayButtonRowProps) {
  // The repeat interval's callback closes over this on the first render it
  // was scheduled in, which would go stale after the first skip changes
  // bpm -- read the latest value through a ref instead.
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function clearLongPress() {
    if (holdTimeoutRef.current !== null) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  }

  // Stops any in-flight hold if the row is hidden or unmounted mid-press
  // (e.g. a sheet opens over it) rather than leaving a timer running
  // against a control the user can no longer see or release.
  useEffect(() => {
    if (isHidden) clearLongPress();
    return clearLongPress;
  }, [isHidden]);

  // Fires on pointerdown (not click, which only resolves on pointerup) so
  // rapid repeated taps register immediately instead of each one waiting
  // for a full press-release cycle -- same pattern as BPMKeypadSheet. A
  // hold past HOLD_DELAY_MS layers a repeating MM-tick skip on top,
  // without changing that instant first step at all.
  const onStepPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
    e.preventDefault();
    try {
      // Keeps the hold tracked even if the finger drifts off the button
      // before releasing. Guarded: setPointerCapture can throw if there's
      // no active pointer session at this exact instant (e.g. a very fast
      // repeated tap) -- rare, but letting that abort the rest of this
      // handler would silently break the button's basic step entirely,
      // not just the long-press.
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignored -- the step below still applies either way.
    }
    onChange(clampBpm(bpmRef.current + direction));

    clearLongPress();
    holdTimeoutRef.current = setTimeout(() => {
      onChange(adjacentMMTick(bpmRef.current, direction));
      repeatIntervalRef.current = setInterval(() => {
        onChange(adjacentMMTick(bpmRef.current, direction));
      }, REPEAT_INTERVAL_MS);
    }, HOLD_DELAY_MS);
  };

  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button type="button" className="play-row__bpm-display" onClick={onOpenKeypad} aria-label="Enter BPM">
        <span className="play-row__bpm-value">{bpm}</span>
        <span className="play-row__bpm-unit">BPM</span>
      </button>

      <div className="play-row__steppers">
        <button
          type="button"
          className="play-row__step-btn play-row__step-btn--minus"
          onPointerDown={(e) => onStepPointerDown(e, -1)}
          onPointerUp={clearLongPress}
          onPointerCancel={clearLongPress}
          aria-label="Decrease tempo"
        >
          &minus;
        </button>
        <button
          type="button"
          className="play-row__step-btn play-row__step-btn--plus"
          onPointerDown={(e) => onStepPointerDown(e, 1)}
          onPointerUp={clearLongPress}
          onPointerCancel={clearLongPress}
          aria-label="Increase tempo"
        >
          +
        </button>
      </div>
    </div>
  );
}
