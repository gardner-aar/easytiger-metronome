import { useEffect, useRef, useState } from 'react';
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
export const MM_SKIP_INTERVAL_MS = 600;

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

  // True once the hold has actually started repeating -- i.e. the first
  // skip has fired -- not from the moment of pointerdown, so a quick tap
  // that releases before MM_SKIP_INTERVAL_MS never flips this at all. Drives
  // the dial ring's "active" color (BPMDial.tsx's stepperHoldActive prop)
  // while a hold is genuinely under way: the same visual cue real-time
  // dragging the dial itself already uses, reinforcing that the two behave
  // similarly and teaching the hold-to-skip affordance (product direction,
  // 2026-09-22).
  const [isHolding, setIsHolding] = useState(false);

  // Increments on every individual skip (product direction, 2026-09-22: a
  // brief flash on top of the steady isHolding color above, layering "a
  // change just happened" onto "I'm in this mode"). A counter rather than a
  // boolean/timestamp so the dial can detect "a new skip happened" even if
  // two skips' values were somehow identical -- BPMDial.tsx watches this
  // change to retrigger its flash animation each time, the same way
  // BPMDial's own ripple uses an incrementing id to key a fresh one-shot
  // effect instead of a boolean a second occurrence couldn't distinguish
  // from the first still being in progress.
  const [skipPulseId, setSkipPulseId] = useState(0);

  function clearHold() {
    if (repeatIntervalRef.current !== null) {
      clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
    setIsHolding(false);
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
      setIsHolding(true);
      setSkipPulseId((id) => id + 1);
      onChange(adjacentMMTick(bpmRef.current, direction));
    }, MM_SKIP_INTERVAL_MS);
  }

  return { startHold, clearHold, isHolding, skipPulseId };
}
