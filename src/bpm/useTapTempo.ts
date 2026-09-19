import { useCallback, useEffect, useRef, useState } from 'react';
import { debug } from '../debug/log';
import { TapTempoTracker } from './tapTempo';

export type TapToastState =
  | { status: 'hidden' }
  | { status: 'active' }
  | { status: 'done'; previousBpm: number };

// How long the "Tap is set. Undo to X" toast stays up once a session ends,
// so there's a real window to reach for Undo -- matching the confirmation
// toasts elsewhere in the app (e.g. PwaUpdatePrompt's offline-ready toast).
const DONE_TOAST_DURATION_MS = 4000;

export interface TapTempo {
  tap: () => void;
  toast: TapToastState;
  undo: () => void;
}

// Wraps TapTempoTracker (pure BPM-estimation math) with the "tap session in
// progress" UI lifecycle: a session is active from the first tap until
// TapTempoTracker's own timeout elapses with no further tap, at which point
// it's "done" and Undo (to whatever BPM was set before the session started)
// stays offered for a few seconds. Unlike the tracker itself, this needs a
// real timer -- the tracker only ever resets *lazily*, on the next tap, so
// there's nothing to observe a silent gap otherwise.
export function useTapTempo(alpha: number, bpm: number, onBpm: (bpm: number) => void): TapTempo {
  const trackerRef = useRef<TapTempoTracker | null>(null);
  if (!trackerRef.current) {
    trackerRef.current = new TapTempoTracker({ alpha });
  }

  useEffect(() => {
    trackerRef.current?.setAlpha(alpha);
  }, [alpha]);

  // Read inside `tap` (itself stable via useCallback) without making bpm a
  // dependency -- otherwise tap's identity would change on every BPM
  // update, including the ones tapping itself causes.
  const bpmRef = useRef(bpm);
  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  const [toast, setToast] = useState<TapToastState>({ status: 'hidden' });
  const previousBpmRef = useRef<number | null>(null);
  const sessionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Unmount safety only -- timers are otherwise cleared/replaced inline
    // by tap() and undo() below.
    return () => {
      if (sessionTimerRef.current !== null) clearTimeout(sessionTimerRef.current);
      if (dismissTimerRef.current !== null) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  const tap = useCallback(() => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    const { bpm: nextBpm, sessionStarted } = tracker.registerTap();
    debug('[tapTempo] tap ->', { nextBpm, sessionStarted });

    if (sessionStarted) {
      previousBpmRef.current = bpmRef.current;
      if (dismissTimerRef.current !== null) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      setToast({ status: 'active' });
    }

    if (nextBpm !== null) onBpm(nextBpm);

    if (sessionTimerRef.current !== null) clearTimeout(sessionTimerRef.current);
    sessionTimerRef.current = setTimeout(() => {
      sessionTimerRef.current = null;
      setToast({ status: 'done', previousBpm: previousBpmRef.current ?? bpmRef.current });
      dismissTimerRef.current = setTimeout(() => {
        dismissTimerRef.current = null;
        setToast({ status: 'hidden' });
      }, DONE_TOAST_DURATION_MS);
    }, tracker.getTimeoutMs());
  }, [onBpm]);

  const undo = useCallback(() => {
    if (sessionTimerRef.current !== null) {
      clearTimeout(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (previousBpmRef.current !== null) onBpm(previousBpmRef.current);
    setToast({ status: 'hidden' });
  }, [onBpm]);

  return { tap, toast, undo };
}
