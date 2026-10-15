import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from './clickKits';
import type { DrumGrooveKey } from './drumGrooves';
import { getAudioContext, resumeAudioContext } from './audioEngine';
import { MetronomeScheduler, type ClickPattern, type SoundMode } from './scheduler';
import { error, info } from '../debug/log';

// Owns the scheduler as a ref, not React state — per CLAUDE.md, audio timing
// must never depend on the render cycle. `isPlaying` is the one piece of
// React state here, and it only drives UI (button icon), never click timing.
export function useMetronomeEngine(initialBpm: number, initialVolume = 1) {
  const schedulerRef = useRef<MetronomeScheduler | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const getScheduler = useCallback((): MetronomeScheduler => {
    if (!schedulerRef.current) {
      schedulerRef.current = new MetronomeScheduler(getAudioContext(), initialBpm, initialVolume);
    }
    return schedulerRef.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bug report (2026-09): pressing Play sometimes produced no click/animation
  // on the first press, reliably working on the second -- matched Chrome's
  // autoplay-block console warning on a real device. These info()/error()
  // calls (always captured, see src/debug/log.ts) exist to make the next
  // occurrence diagnosable from Settings > Advanced > Info Logs without
  // needing DevTools open at the moment it happens.
  const play = useCallback(async () => {
    const stateBefore = getAudioContext().state;
    if (stateBefore !== 'running') {
      info('[useMetronomeEngine] play() pressed while AudioContext not running, state=', stateBefore);
    }
    await resumeAudioContext();
    const stateAfter = getAudioContext().state;
    if (stateAfter !== 'running') {
      error('[useMetronomeEngine] AudioContext still not running after resume() -- click will not sound', stateAfter);
    }
    getScheduler().start();
    setIsPlaying(true);
  }, [getScheduler]);

  const stop = useCallback(() => {
    getScheduler().stop();
    setIsPlaying(false);
  }, [getScheduler]);

  const setBpm = useCallback(
    (bpm: number) => {
      getScheduler().setBpm(bpm);
    },
    [getScheduler],
  );

  const setVolume = useCallback(
    (volume: number) => {
      getScheduler().setVolume(volume);
    },
    [getScheduler],
  );

  const setPattern = useCallback(
    (pattern: ClickPattern) => {
      getScheduler().setPattern(pattern);
    },
    [getScheduler],
  );

  const setClickKit = useCallback(
    (clickKit: ClickKitKey) => {
      getScheduler().setClickKit(clickKit);
    },
    [getScheduler],
  );

  const setClickRoleGainsDb = useCallback(
    (gainsDb: ClickRoleGainsDb) => {
      getScheduler().setClickRoleGainsDb(gainsDb);
    },
    [getScheduler],
  );

  const setSoundMode = useCallback(
    (soundMode: SoundMode) => {
      getScheduler().setSoundMode(soundMode);
    },
    [getScheduler],
  );

  const setGroove = useCallback(
    (grooveKey: DrumGrooveKey) => {
      getScheduler().setGroove(grooveKey);
    },
    [getScheduler],
  );

  useEffect(() => {
    return () => {
      schedulerRef.current?.stop();
    };
  }, []);

  // Safety net: if the AudioContext stops running while we're playing and the
  // page is in view, something outside the app paused it (the iOS Now Playing
  // controls' Pause when our Media Session handler isn't called, Siri, another
  // app taking the audio). Its clock is frozen, so the click and the
  // animations have stopped -- Stop for real so the Play button agrees. While
  // the page is hidden it's left alone: audioEngine's visibilitychange resume
  // picks it up again on return, as before. 'interrupted' is Safari's own
  // state, not in TS's AudioContextState.
  const isPlayingRef = useRef(false);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    const ctx = getAudioContext();
    const onStateChange = () => {
      const state = ctx.state as string;
      if (state === 'running' || !isPlayingRef.current) return;
      if (document.visibilityState !== 'visible') {
        info(`[useMetronomeEngine] AudioContext ${state} while playing, page hidden -- left playing`);
        return;
      }
      info(`[useMetronomeEngine] AudioContext ${state} while playing -- stopping so the UI matches`);
      schedulerRef.current?.stop();
      setIsPlaying(false);
    };
    ctx.addEventListener('statechange', onStateChange);
    return () => ctx.removeEventListener('statechange', onStateChange);
  }, []);

  return { isPlaying, play, stop, setBpm, setVolume, setPattern, setClickKit, setClickRoleGainsDb, setSoundMode, setGroove, getScheduler };
}
