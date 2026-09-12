import { useEffect, useRef, useState } from 'react';
import { DRUM_GROOVES } from '../audio/drumGrooves';
import type { MetronomeScheduler, PlaybackSpec } from '../audio/scheduler';
import { formatCountSub } from '../clickConfig/types';

// How long the toast stays up, muted, once a queued change actually goes
// live -- long enough to read, short enough not to linger. Matches the
// general range of this app's other confirmation toasts (2-4s), on the
// shorter end since this is a lower-stakes "here's what just happened"
// than e.g. the invalid-BPM error toast.
const APPLIED_TOAST_DURATION_MS = 1500;

export interface QueueToastState {
  label: string;
  // 'queued': the change hasn't gone live yet (brighter styling).
  // 'applied': it just went live (muted styling, then auto-hides).
  phase: 'queued' | 'applied';
}

function formatSpec(spec: PlaybackSpec): string {
  if (spec.soundMode === 'drums') return DRUM_GROOVES[spec.grooveKey].label;
  return formatCountSub(spec.pattern);
}

function specsEqual(a: PlaybackSpec, b: PlaybackSpec): boolean {
  return (
    a.soundMode === b.soundMode &&
    a.grooveKey === b.grooveKey &&
    a.pattern.count === b.pattern.count &&
    a.pattern.subdivision === b.pattern.subdivision &&
    a.pattern.swing === b.pattern.swing
  );
}

// Surfaces the scheduler's queued Count/Subdivision/Swing/Groove/Mode
// change as toast state, per docs/spec-transitions.md's "UI to Signal
// Queue": bright while queued, muted once it goes live, auto-hiding after
// APPLIED_TOAST_DURATION_MS -- and immediately replaced (back to bright,
// new label) if another change is queued before that hide fires.
export function useQueueToast(getScheduler: () => MetronomeScheduler, isPlaying: boolean): QueueToastState | null {
  const [toast, setToast] = useState<QueueToastState | null>(null);
  const lastToRef = useRef<PlaybackSpec | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      // stop() already finalizes any queued change immediately -- nothing
      // left to signal.
      lastToRef.current = null;
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setToast(null);
      return;
    }

    let rafId: number;

    function frame() {
      const pending = getScheduler().getPending();

      if (pending) {
        if (!lastToRef.current || !specsEqual(lastToRef.current, pending.to)) {
          lastToRef.current = pending.to;
          if (hideTimerRef.current) {
            clearTimeout(hideTimerRef.current);
            hideTimerRef.current = null;
          }
          setToast({ label: `${formatSpec(pending.from)} > ${formatSpec(pending.to)}`, phase: 'queued' });
        }
      } else if (lastToRef.current) {
        // Was queued a moment ago, now gone -- it just went live.
        lastToRef.current = null;
        setToast((prev) => (prev ? { ...prev, phase: 'applied' } : prev));
        hideTimerRef.current = setTimeout(() => setToast(null), APPLIED_TOAST_DURATION_MS);
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isPlaying, getScheduler]);

  return toast;
}
