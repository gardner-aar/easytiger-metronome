import { useCallback, useEffect, useRef } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from './clickKits';
import { getAudioContext, resumeAudioContext } from './audioEngine';
import { ensurePlaybackForSound } from './audioSession';
import { playClickPreview } from './clickPreview';
import { whenKitReady } from './sampleBank';
import { error as logError } from '../debug/log';

// The Click Sound preview (clickPreview.ts's fixed two-bar pattern), for the
// Sound sheet's kit list and its Filter slider. (Moved out of SettingsSheet.tsx
// 2026-09-30 with Settings > Click Sound; the logic is unchanged.)
//
// `start(kit)` replaces any preview already running. Callers gate it on the
// metronome being stopped, and call it straight from the tap's own handler:
// it awaits resumeAudioContext() BEFORE computing the 8-beat timeline, since
// scheduling against a still-frozen currentTime would leave several beats in
// the past by the time the context starts, and a past-scheduled node plays
// immediately -- a garbled burst (CLAUDE.md "AudioContext autoplay unlock").
// That await is a window where a newer request can land first, so each call
// takes a request id and only the latest one ever plays. `active` false (the
// sheet closing by any route) stops a running preview.
export function useClickPreview(volume: number, clickRoleGainsDb: ClickRoleGainsDb, active: boolean) {
  const cancelRef = useRef<(() => void) | null>(null);
  const requestIdRef = useRef(0);
  // The latest values, read after the awaits below.
  const latestRef = useRef({ volume, clickRoleGainsDb });
  useEffect(() => {
    latestRef.current = { volume, clickRoleGainsDb };
  });

  const stop = useCallback(() => {
    cancelRef.current?.();
    cancelRef.current = null;
    // Also drops a start() still awaiting.
    requestIdRef.current++;
  }, []);

  const start = useCallback(
    async (kit: ClickKitKey) => {
      stop();
      const requestId = requestIdRef.current;
      try {
        await resumeAudioContext();
      } catch (err) {
        logError('[useClickPreview] click preview resume failed', err);
        return;
      }
      if (requestIdRef.current !== requestId) return; // superseded while awaiting
      ensurePlaybackForSound('click preview');
      // A sample kit is normally long since decoded (MainScreen preloads the
      // kits at startup); this only waits if it isn't yet. If it can't load,
      // the preview plays the fallback synth (scheduleKitClick).
      await whenKitReady(getAudioContext(), kit);
      if (requestIdRef.current !== requestId) return;
      const { volume: v, clickRoleGainsDb: gains } = latestRef.current;
      cancelRef.current = playClickPreview(getAudioContext(), kit, v, gains).cancel;
    },
    [stop],
  );

  useEffect(() => {
    if (!active) stop();
  }, [active, stop]);
  useEffect(() => stop, [stop]);

  return { start, stop };
}
