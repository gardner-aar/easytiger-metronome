import { useEffect, useRef, type RefObject } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler } from '../audio/scheduler';
import { mostRecentBeat } from './animTiming';
import type { DownbeatFlash } from './downbeatFlash';

// How long a flash takes to fade: this, or FLASH_BEAT_FRACTION of a beat at a
// fast tempo, whichever is shorter, so it's always over well before beat 2.
const FLASH_SEC = 0.15;
const FLASH_BEAT_FRACTION = 0.4;
// Invert can't fade (a half-inverted panel is flat grey), so it's a hard
// on/off for the first part of the fade.
const PEAK_THRESHOLD = 0.3;

// Writes `--flash` (1 at the downbeat's click, easing out to 0), the same as
// a percentage in `--flash-pct` (for color-mix(), which then needs no calc()),
// and a `data-flash-peak` attribute straight onto the frame element each animation
// frame, from the audio clock (CLAUDE.md's animation-sync rule) -- no CSS
// transition, no setTimeout, no React state. The style itself is the frame's
// `data-flash-style` (MainScreen.css). Only beat 1 of a Count flashes: with
// Count Off there's no downbeat. Beat 1 only also keeps it at 2 flashes a
// second at most (Count 2 at 240 BPM), under the 3-a-second guideline for
// flashing content.
export function useDownbeatFlash(
  frameRef: RefObject<HTMLElement | null>,
  getScheduler: () => MetronomeScheduler,
  isPlaying: boolean,
  style: DownbeatFlash,
) {
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el || style === 'off') return;
    let rafId: number;
    let shown = -1;

    function frame() {
      let f = 0;
      if (isPlayingRef.current) {
        const now = getAudioContext().currentTime;
        const beat = mostRecentBeat(getScheduler, now);
        if (beat && beat.countPosition === 1) {
          const dur = Math.min(FLASH_SEC, (FLASH_BEAT_FRACTION * 60) / getScheduler().getBpm());
          const t = (now - beat.time) / dur;
          if (t < 1) f = (1 - t) * (1 - t); // ease-out
        }
      }
      const rounded = Math.round(f * 100) / 100;
      if (rounded !== shown && el) {
        shown = rounded;
        el.style.setProperty('--flash', String(rounded));
        el.style.setProperty('--flash-pct', `${Math.round(rounded * 100)}%`);
        el.toggleAttribute('data-flash-peak', rounded > PEAK_THRESHOLD);
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      el.style.removeProperty('--flash');
      el.style.removeProperty('--flash-pct');
      el.removeAttribute('data-flash-peak');
    };
  }, [frameRef, getScheduler, style]);
}
