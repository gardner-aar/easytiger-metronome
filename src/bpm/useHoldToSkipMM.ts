import { useEffect, useRef } from 'react';
import { adjacentMMTick } from './constants';

// A hold longer than this switches a stepper button from single steps into
// repeated MM-tick skips; REPEAT_INTERVAL_MS is the cadence of those skips
// while still held. Picked by feel, not measured -- revisit if a real hold
// ever feels too fast/slow rather than guessing further.
const HOLD_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 180;

// Shared by the dial's -/+ steppers: starts repeating adjacentMMTick jumps
// after a hold, stops on release. Callers still apply their own instant
// single-step on pointerdown -- this only owns the delayed repeat.
export function useHoldToSkipMM(bpm: number, onChange: (bpm: number) => void) {
  // The repeat interval's callback closes over this on the render it was
  // scheduled in, which would go stale after the first skip changes bpm --
  // read the latest value through a ref instead.
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function clearHold() {
    if (holdTimeoutRef.current !== null) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  }

  // Stops any in-flight hold on unmount rather than leaving a timer running
  // against a control the user can no longer release.
  useEffect(() => clearHold, []);

  function startHold(direction: 1 | -1) {
    clearHold();
    holdTimeoutRef.current = setTimeout(() => {
      onChange(adjacentMMTick(bpmRef.current, direction));
      repeatIntervalRef.current = setInterval(() => {
        onChange(adjacentMMTick(bpmRef.current, direction));
      }, REPEAT_INTERVAL_MS);
    }, HOLD_DELAY_MS);
  }

  return { startHold, clearHold };
}
