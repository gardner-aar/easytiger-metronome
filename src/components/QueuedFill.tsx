import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler } from '../audio/scheduler';
import './QueuedFill.css';

interface QueuedFillProps {
  // True while this specific control is the scheduler's current pending
  // target (see usePendingTransition.ts) -- same rising-edge-triggered
  // contract QueuedBadge used, but this replaces it: rather than a one-shot
  // floating "Queued" label, a fill sweeps left-to-right across the button
  // itself, timed to MetronomeScheduler.getPendingEta() so its duration
  // actually reflects how long this particular wait is (often near-instant,
  // up to ~1 beat when a request narrowly misses the early-apply window --
  // see scheduler.ts's tryApplyEarly) rather than a fixed guess.
  active: boolean;
  getScheduler: () => MetronomeScheduler;
}

// Must be rendered inside a `position: relative` ancestor with
// `overflow: hidden` (the button it decorates) -- this itself is absolutely
// positioned and grows from 0 to 100% width. Mutates the DOM directly via a
// ref rather than React state, per CLAUDE.md's animation-sync rule (no
// per-frame React state/re-renders for a rAF-driven visual).
export function QueuedFill({ active, getScheduler }: QueuedFillProps) {
  const fillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = fillRef.current;
    if (!el) return;

    if (!active) {
      // Finish: snap to full (in case the eta-based estimate undershot)
      // and fade out in place, then reset for the next rising edge.
      el.style.transition = 'opacity 0.25s ease';
      el.style.width = '100%';
      el.style.opacity = '0';
      const resetTimer = setTimeout(() => {
        el.style.transition = 'none';
        el.style.width = '0%';
      }, 260);
      return () => clearTimeout(resetTimer);
    }

    // Snapshot both ends of the wait ONCE, right as it starts, rather than
    // re-querying getPendingEta() on every frame -- decidedForTime (what it
    // reads in the common case) already names a single, fixed future instant
    // the moment this wait begins, so re-asking every frame bought nothing
    // but a chance for the two ends of the calculation to disagree if
    // anything about scheduler/React polling timing ever shifted between
    // frames. A fixed target sampled once is simpler to reason about and
    // guaranteed self-consistent for the animation's whole duration.
    const requestedAt = getAudioContext().currentTime;
    const eta = getScheduler().getPendingEta();
    const total = eta !== null ? eta - requestedAt : 0;

    el.style.transition = 'none';
    el.style.opacity = '1';
    el.style.width = '0%';

    let rafId: number;
    function frame() {
      const now = getAudioContext().currentTime;
      const fraction = total > 0 ? Math.min(1, (now - requestedAt) / total) : 1;
      if (el) el.style.width = `${fraction * 100}%`;
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [active, getScheduler]);

  return <div ref={fillRef} className="queued-fill" aria-hidden="true" />;
}
