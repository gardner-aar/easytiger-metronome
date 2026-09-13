import { useEffect, useState } from 'react';
import type { MetronomeScheduler, PendingTransition, PlaybackSpec } from '../audio/scheduler';

// Not tied to real-time/audio precision -- just needs to be responsive
// enough for a human watching a control pulse. Plain setInterval, not
// requestAnimationFrame: matches useQueueLog.ts's own reasoning (see
// CLAUDE.md's rAF-suppression notes) -- this needs to keep updating even if
// the tab loses focus mid-session, which rAF doesn't reliably do. Tighter
// than useQueueLog's 150ms -- this drives a visible pulse/badge a user is
// actively watching, not a developer-only debug log, and some pending
// windows are short enough (a change requested very late in a beat, or one
// the scheduler's early-apply path resolves almost immediately) that too
// coarse a poll can miss them being pending at all.
const POLL_MS = 40;

function specsEqual(a: PlaybackSpec, b: PlaybackSpec): boolean {
  return (
    a.soundMode === b.soundMode &&
    a.grooveKey === b.grooveKey &&
    a.pattern.count === b.pattern.count &&
    a.pattern.subdivision === b.pattern.subdivision &&
    a.pattern.swing === b.pattern.swing
  );
}

function transitionsEqual(a: PendingTransition | null, b: PendingTransition | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return specsEqual(a.from, b.from) && specsEqual(a.to, b.to);
}

// Surfaces the scheduler's queued Count/Subdivision/Swing/Groove/Mode
// change (see docs/spec-transitions.md) as React state, polled on an
// interval. Consumers (ClickConfigSheet, DrumsConfigSheet, SoundConfigSheet)
// diff `from`/`to` themselves to decide which specific control (if any) is
// the pending target -- see each one's own pending-value derivation -- so
// they can pulse that control and float a one-shot "Queued" badge over it
// (QueuedBadge.tsx), replacing an earlier top-of-screen toast that
// described the transition in text disconnected from the control itself.
export function usePendingTransition(getScheduler: () => MetronomeScheduler, isPlaying: boolean): PendingTransition | null {
  const [pending, setPending] = useState<PendingTransition | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      // stop() already finalizes any queued change immediately -- nothing
      // left to signal.
      setPending(null);
      return;
    }

    const id = setInterval(() => {
      const next = getScheduler().getPending();
      setPending((prev) => (transitionsEqual(prev, next) ? prev : next));
    }, POLL_MS);
    return () => clearInterval(id);
  }, [isPlaying, getScheduler]);

  return pending;
}
