import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from './clickKits';
import { PREVIEW_BPM, PREVIEW_PATTERN } from './clickPreview';
import type { DrumGrooveKey } from './drumGrooves';
import { getAudioContext, resumeAudioContext } from './audioEngine';
import { ensurePlaybackForSound } from './audioSession';
import { whenKitReady } from './sampleBank';
import { MetronomeScheduler } from './scheduler';
import { error as logError } from '../debug/log';

export type SoundPreviewTarget = { kind: 'kit'; key: ClickKitKey } | { kind: 'groove'; key: DrumGrooveKey };

// Grooves that drag at PREVIEW_BPM preview faster (2026-10-12, picked by the user).
const GROOVE_PREVIEW_BPM: Partial<Record<DrumGrooveKey, number>> = { jazzSwing: 120, waltz: 120 };

export function sameTarget(a: SoundPreviewTarget | null, b: SoundPreviewTarget): boolean {
  return a !== null && a.kind === b.kind && a.key === b.key;
}

// The Sound sheet's looping preview (2026-10-12): a Click Sound in the fixed
// preview pattern (clickPreview.ts's PREVIEW_PATTERN), or a Drum Groove, at
// PREVIEW_BPM (or the groove's GROOVE_PREVIEW_BPM) -- never the app's BPM --
// playing until `toggle` is called again with the same target (stop), another
// target (switch), or `stop`.
// `active` false stops it: the sheet closing by any route, the metronome
// starting. The page being hidden stops it too.
//
// It runs its own MetronomeScheduler, so it gets the real lookahead scheduling
// (and Stop's cancel of not-yet-sounded clicks) rather than a timeline laid out
// up front. The same autoplay rules as useClickPreview apply: resume() is
// awaited before start(), and a request id drops a start superseded while
// awaiting. (Settings > Advanced > Audio's Darken keeps the one-shot
// useClickPreview: a slider release has no second tap to stop a loop.)
export function useSoundPreview(volume: number, clickRoleGainsDb: ClickRoleGainsDb, active: boolean) {
  const schedulerRef = useRef<MetronomeScheduler | null>(null);
  const requestIdRef = useRef(0);
  // What's playing (or about to, while the resume/kit load is awaited), for
  // the row's indicator; the ref is the same value for toggle's comparison.
  const [playing, setPlaying] = useState<SoundPreviewTarget | null>(null);
  const playingRef = useRef<SoundPreviewTarget | null>(null);
  const latestRef = useRef({ volume, clickRoleGainsDb });
  useEffect(() => {
    latestRef.current = { volume, clickRoleGainsDb };
    schedulerRef.current?.setVolume(volume);
    schedulerRef.current?.setClickRoleGainsDb(clickRoleGainsDb);
  });

  const stop = useCallback(() => {
    schedulerRef.current?.stop();
    schedulerRef.current = null;
    requestIdRef.current++; // also drops a start still awaiting
    playingRef.current = null;
    setPlaying(null);
  }, []);

  const start = useCallback(
    async (target: SoundPreviewTarget) => {
      stop();
      const requestId = requestIdRef.current;
      playingRef.current = target;
      setPlaying(target);
      try {
        await resumeAudioContext();
      } catch (err) {
        logError('[useSoundPreview] preview resume failed', err);
        if (requestIdRef.current === requestId) stop();
        return;
      }
      if (requestIdRef.current !== requestId) return;
      ensurePlaybackForSound('sound preview');
      const ctx = getAudioContext();
      if (target.kind === 'kit') {
        await whenKitReady(ctx, target.key);
        if (requestIdRef.current !== requestId) return;
      }
      const { volume: v, clickRoleGainsDb: gains } = latestRef.current;
      const bpm = target.kind === 'groove' ? (GROOVE_PREVIEW_BPM[target.key] ?? PREVIEW_BPM) : PREVIEW_BPM;
      const scheduler = new MetronomeScheduler(ctx, bpm, v);
      scheduler.setClickRoleGainsDb(gains);
      if (target.kind === 'kit') {
        scheduler.setClickKit(target.key);
        scheduler.setPattern(PREVIEW_PATTERN);
      } else {
        scheduler.setSoundMode('drums');
        scheduler.setGroove(target.key);
      }
      scheduler.start();
      schedulerRef.current = scheduler;
    },
    [stop],
  );

  // Call straight from the tap's own handler (the resume needs the gesture).
  const toggle = useCallback(
    (target: SoundPreviewTarget) => {
      if (sameTarget(playingRef.current, target)) stop();
      else void start(target);
    },
    [start, stop],
  );

  useEffect(() => {
    if (!active) stop();
  }, [active, stop]);
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [stop]);

  return { playing, toggle, stop };
}
