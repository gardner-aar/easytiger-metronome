import { useEffect, useState } from 'react';
import { getLogBuffer, type LogEntry } from '../debug/log';

// Not tied to real-time precision -- just needs to be responsive enough for
// a human watching the Debug Logs page live.
const POLL_MS = 500;

// Polls the module-level log ring buffer (src/debug/log.ts) for the Debug
// Logs settings page. Plain setInterval, not requestAnimationFrame -- same
// rationale as useQueueLog.ts: this needs to keep updating even if the
// screen dims or the tab loses focus, which rAF doesn't reliably do (see
// CLAUDE.md's rAF-suppression notes).
export function useLogBuffer(enabled: boolean): readonly LogEntry[] {
  const [entries, setEntries] = useState<readonly LogEntry[]>([]);

  useEffect(() => {
    if (!enabled) {
      setEntries([]);
      return;
    }
    setEntries(getLogBuffer().slice());
    const id = setInterval(() => {
      setEntries(getLogBuffer().slice());
    }, POLL_MS);
    return () => clearInterval(id);
  }, [enabled]);

  return entries;
}
