import { useEffect, useRef } from 'react';
import { adjacentMMTick } from './constants';

// Two-phase repeat, matching the classic OS keyboard key-repeat pattern
// (fixed initial delay, then a fixed steady rate) rather than an
// accelerating curve -- the goal here is letting a human reliably get
// exactly one skip via a deliberate hold-then-release, which an
// acceleration curve doesn't serve (it's built for reaching far values
// fast, a different goal). HOLD_DELAY_MS gates skip 1. The gap before
// skip 2 deliberately matches HOLD_DELAY_MS too, instead of jumping
// straight to the faster REPEAT_INTERVAL_MS: it gives the same reaction
// window to react to skip 1 and let go as the user already had before it
// fired at all, so a quick hold-then-release consistently lands on just
// one MM tick instead of racing a skip 2 that arrives too soon to react
// to. From skip 3 onward, REPEAT_INTERVAL_MS takes over for efficient
// continuous scrolling, once a hold this long has clearly moved past a
// single-skip attempt. All three picked by feel, not measured -- revisit
// if a real hold ever feels off rather than guessing further.
const HOLD_DELAY_MS = 400;
const SECOND_SKIP_DELAY_MS = HOLD_DELAY_MS;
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
      onChange(adjacentMMTick(bpmRef.current, direction)); // skip 1
      holdTimeoutRef.current = setTimeout(() => {
        onChange(adjacentMMTick(bpmRef.current, direction)); // skip 2
        repeatIntervalRef.current = setInterval(() => {
          onChange(adjacentMMTick(bpmRef.current, direction)); // skip 3+
        }, REPEAT_INTERVAL_MS);
      }, SECOND_SKIP_DELAY_MS);
    }, HOLD_DELAY_MS);
  }

  return { startHold, clearHold };
}
