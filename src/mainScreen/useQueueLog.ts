import { useEffect, useState } from 'react';
import type { MetronomeScheduler, QueueLogEntry } from '../audio/scheduler';

// Not tied to real-time precision (unlike the audio scheduling itself) --
// just needs to be responsive enough for a human watching it live.
const POLL_MS = 150;

// Polls the scheduler's queue log for the Queue Debug Overlay (Settings >
// Advanced > Queue Debug Overlay). Plain setInterval, not requestAnimationFrame:
// this needs to keep updating even if the screen dims or the tab loses focus
// mid-test on a phone, which rAF doesn't reliably do (see CLAUDE.md's rAF-
// suppression notes) -- setTimeout/setInterval keep firing regardless.
export function useQueueLog(getScheduler: () => MetronomeScheduler, enabled: boolean): readonly QueueLogEntry[] {
  const [log, setLog] = useState<readonly QueueLogEntry[]>([]);

  useEffect(() => {
    if (!enabled) {
      setLog([]);
      return;
    }
    const id = setInterval(() => {
      setLog(getScheduler().getQueueLog().slice());
    }, POLL_MS);
    return () => clearInterval(id);
  }, [enabled, getScheduler]);

  return log;
}
