import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClickSoundType } from './clickSound';
import type { DrumGrooveKey } from './drumGrooves';
import { getAudioContext, resumeAudioContext } from './audioEngine';
import { MetronomeScheduler, type ClickPattern, type SoundMode } from './scheduler';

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

  const play = useCallback(async () => {
    await resumeAudioContext();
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

  const setSoundType = useCallback(
    (soundType: ClickSoundType) => {
      getScheduler().setSoundType(soundType);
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

  return { isPlaying, play, stop, setBpm, setVolume, setPattern, setSoundType, setSoundMode, setGroove, getScheduler };
}
