import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClickKitKey, ClickRoleGainsDb } from './clickKits';
import type { DrumGrooveKey } from './drumGrooves';
import { getAudioContext, resumeAudioContext } from './audioEngine';
import { ensurePlaybackForSound, getAudioSessionType, getFirstClickLeadMs, isAmbientResumePending } from './audioSession';
import { MetronomeScheduler, type ClickPattern, type SoundMode } from './scheduler';
import { setSkipStopTransition } from '../animation/animTiming';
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
    // The page went hidden while resume() was pending: don't start in the background.
    if (document.visibilityState === 'hidden') {
      info('[useMetronomeEngine] play() resolved with the page hidden -- not starting');
      return;
    }
    ensurePlaybackForSound('play');
    // Resume under ambient switches back to 'playback' on the context's
    // statechange, which can come after resume() resolved; logged if it hasn't.
    if (getAudioSessionType() === 'ambient' && isAmbientResumePending()) {
      info('[audioSession] first click scheduled while still ambient');
    }
    // After a resume (under ambient), the first click waits until iOS has
    // unmuted the session in Silent mode (audioSession.ts).
    const leadMs = stateBefore !== 'running' ? getFirstClickLeadMs() : null;
    setSkipStopTransition(false);
    if (leadMs !== null) getScheduler().start(leadMs / 1000);
    else getScheduler().start();
    setIsPlaying(true);
    // Debug (2026-10-16, the Dynamic Island investigation): whether this Play
    // had to resume the context seems to decide whether iOS shows Now Playing.
    info(`[useMetronomeEngine] started (context was ${stateBefore}${leadMs !== null ? `, first click +${leadMs}ms` : ''})`);
  }, [getScheduler]);

  const stop = useCallback(() => {
    info(`[useMetronomeEngine] stopped (context ${getAudioContext().state})`);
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

  // The click plays only while the app is on screen (2026-10-15). The
  // scheduler runs on main-thread timers, which iOS throttles to about one
  // wake-up a second in the background, so with the 'playback' audio session
  // (which keeps audio running there) most clicks were skipped as late and the
  // tempo sounded very slow. So going hidden is a real Stop, in every audio
  // session mode: the Play button, the Now Playing controls and the wake lock
  // all agree, and coming back shows Play. (Background playback is for a
  // native version.)
  //
  // Safety net: the AudioContext leaving 'running' while we're playing means
  // something outside the app paused it (the Now Playing controls' Pause,
  // which suspends the context directly, Siri, a phone call, another app
  // taking the audio). Its clock is frozen, so the click and the animations
  // have stopped -- Stop for real so the Play button agrees. 'interrupted' is
  // Safari's own state, not in TS's AudioContextState.
  const isPlayingRef = useRef(false);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    const ctx = getAudioContext();
    const stopFromOutside = (reason: string) => {
      info(`[useMetronomeEngine] ${reason} while playing -- stopping`);
      // Off screen: the animation snaps to rest rather than finishing on return.
      if (document.visibilityState === 'hidden') setSkipStopTransition(true);
      schedulerRef.current?.stop();
      setIsPlaying(false);
    };
    const onStateChange = () => {
      const state = ctx.state as string;
      if (state === 'running' || !isPlayingRef.current) return;
      stopFromOutside(`AudioContext ${state}`);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && isPlayingRef.current) stopFromOutside('page hidden');
    };
    ctx.addEventListener('statechange', onStateChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      ctx.removeEventListener('statechange', onStateChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return { isPlaying, play, stop, setBpm, setVolume, setPattern, setClickKit, setClickRoleGainsDb, setSoundMode, setGroove, getScheduler };
}
