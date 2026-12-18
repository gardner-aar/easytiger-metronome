import { useEffect, useRef, useState } from 'react';
import { getAudioContext } from './audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from './scheduler';

export interface ActivePattern {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

function patternsEqual(a: ActivePattern, b: ActivePattern): boolean {
  return a.count === b.count && a.subdivision === b.subdivision && a.swing === b.swing;
}

// What the animations should actually render -- the Count/Subdivision/Swing
// of whichever beat has most recently sounded, NOT the live/requested
// values from clickConfig/drumGrooveKey. Per docs/spec-transitions.md's
// "Animation Transitions": while playing, a queued Count/Subdivision/Swing/
// Groove/Mode change only shows up here once the audio itself catches up,
// exactly the same audio-clock-gated instant the scheduler's own beat
// accent changes (see scheduler.ts's advanceBeat) -- never a moment earlier
// from trusting the scheduler's lookahead-committed events, per CLAUDE.md's
// animation-sync rule.
//
// While stopped there's no live beat to gate on (and old beats from the
// previous session may still be sitting in getRecentBeats() until the next
// start()), so `live` -- the raw requested pattern -- passes straight
// through, matching the Goal's "not running -> changes take effect
// immediately". This is returned directly (see the final `return` below)
// rather than mirrored into `active` via a `!isPlaying` effect branch keyed
// on [isPlaying, getScheduler] -- that branch only re-ran when isPlaying (or
// getScheduler) itself changed, so a Count/Subdivision change made *while
// already stopped* never re-triggered it and the animations kept rendering
// the stale pattern from before the change (only a Play/Stop toggle would
// pick it up). Returning `live` unconditionally while stopped means every
// render already reflects the latest props, with no state/effect indirection
// that could miss an update.
export function useActivePattern(
  getScheduler: () => MetronomeScheduler,
  isPlaying: boolean,
  live: ActivePattern,
): ActivePattern {
  const [active, setActive] = useState<ActivePattern>(live);
  // On Play, start from the pattern requested now, not the one the last
  // session ended on: `active` still held that until the loop below ran its
  // first frame, so after a Count/Sub change made while stopped the
  // animations got the OLD pattern for a render or two and redrew it -- a
  // flicker on Play (Karaoke rebuilt its whole layout twice, 2026-12-17).
  // Set during render (React's "adjusting state when a prop changes"), so
  // the stale value never commits.
  const [wasPlaying, setWasPlaying] = useState(isPlaying);
  let current = active;
  if (isPlaying !== wasPlaying) {
    setWasPlaying(isPlaying);
    if (isPlaying && !patternsEqual(active, live)) {
      setActive(live);
      current = live;
    }
  }
  const activeRef = useRef(current);
  activeRef.current = current;
  const liveRef = useRef(live);
  liveRef.current = live;

  useEffect(() => {
    if (!isPlaying) return;

    let rafId: number;

    function frame() {
      const now = getAudioContext().currentTime;
      let bestTime = -Infinity;
      let best: ActivePattern | null = null;
      for (const beat of getScheduler().getRecentBeats()) {
        if (beat.time <= now && beat.time > bestTime) {
          bestTime = beat.time;
          best = { count: beat.count, subdivision: beat.subdivision, swing: beat.swing };
        }
      }
      const next = best ?? liveRef.current;
      if (!patternsEqual(activeRef.current, next)) {
        setActive(next);
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, getScheduler]);

  return isPlaying ? current : live;
}
