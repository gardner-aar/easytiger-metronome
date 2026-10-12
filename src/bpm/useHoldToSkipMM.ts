import { useEffect, useRef } from 'react';
import { adjacentMMTick } from './constants';

// One consistent interval for every skip (1st, 2nd, 3rd, ...), deliberately
// slower than the old two-phase pattern this replaced (400ms initial delay,
// then an accelerating 180ms steady rate from skip 3 onward) -- product
// direction (2026-09-22): now that relative-drag mode has made medium-sized
// BPM changes easy to do accurately one-handed on the dial itself, this
// hold no longer needs to be a fast way to cover a lot of ground. Its job is
// narrower now -- nudging a few MM checkpoints from the current BPM -- and a
// slower, single, predictable pace serves that better than an accelerating
// one: every skip gets the same reaction window to let go on exactly the
// tick you meant, not just the first one. 600ms (bumped from an initial
// 500ms the same day, still by feel) picked by feel, not measured -- revisit
// if a real hold ever feels off rather than guessing further.
const MM_SKIP_INTERVAL_MS = 600;

// Shared by the dial's -/+ steppers: starts repeating adjacentMMTick jumps
// after a hold, stops on release. Callers still apply their own instant
// single-step on pointerdown -- this only owns the delayed repeat.
export function useHoldToSkipMM(bpm: number, onChange: (bpm: number) => void) {
  // The repeat interval's callback closes over this on the render it was
  // scheduled in, which would go stale after the first skip changes bpm --
  // read the latest value through a ref instead.
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const repeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function clearHold() {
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
    // setInterval's own first callback already waits a full interval before
    // firing -- exactly "wait, then skip, then keep skipping at the same
    // pace" with no separate initial-delay timer needed.
    repeatIntervalRef.current = setInterval(() => {
      onChange(adjacentMMTick(bpmRef.current, direction));
    }, MM_SKIP_INTERVAL_MS);
  }

  return { startHold, clearHold };
}
