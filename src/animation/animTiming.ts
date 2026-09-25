import type { MetronomeScheduler, ScheduledBeat, ScheduledSlice, SubdivisionValue } from '../audio/scheduler';

// Audio-clock helpers shared by every animation (Pendulum, BoxDots, Orbit).
// All of them only ever look at already-fired events (time <= now), never the
// scheduler's not-yet-fired lookahead queue -- see CLAUDE.md's animation-sync
// rule for why a beat's period comes from `60 / bpm`, not from the next
// scheduled beat.

// The beat most recently on-or-before "now" -- i.e. whichever beat's click
// most recently fired.
export function mostRecentBeat(getScheduler: () => MetronomeScheduler, now: number): ScheduledBeat | null {
  let prev: ScheduledBeat | null = null;
  for (const beat of getScheduler().getRecentBeats()) {
    if (beat.time <= now && (prev === null || beat.time > prev.time)) prev = beat;
  }
  return prev;
}

// The slice (beat or subdivision click) most recently on-or-before "now".
export function mostRecentSlice(getScheduler: () => MetronomeScheduler, now: number): ScheduledSlice | null {
  let prev: ScheduledSlice | null = null;
  for (const slice of getScheduler().getRecentSlices()) {
    if (slice.time <= now && (prev === null || slice.time > prev.time)) prev = slice;
  }
  return prev;
}

// Fractions of a beat (0..1, exclusive of 0) at which a subdivision click
// lands -- mirrors the scheduler's own slice-duration math
// (sliceDurationSeconds in scheduler.ts), expressed geometrically for tick
// placement. Kept as an independent derivation rather than read from the
// scheduler, so the animations only depend on getBpm()/getRecent*().
export function subdivisionFractions(n: SubdivisionValue, swingOn: boolean): number[] {
  if (n === null || n < 2) return [];
  const useSwing = swingOn && (n === 2 || n === 4);
  if (!useSwing) {
    const out: number[] = [];
    for (let k = 1; k < n; k++) out.push(k / n);
    return out;
  }
  if (n === 2) return [2 / 3]; // long, short (2:1)
  return [1 / 3, 1 / 2, 5 / 6]; // two long-short pairs
}

// How far (0..1) through a beat "now" is, given that beat's click time and the
// live tempo -- CLAUDE.md's `(now - beat.time) / (60 / bpm)`, clamped.
export function beatProgress(now: number, beatTime: number, bpm: number): number {
  return Math.min(1, Math.max(0, (now - beatTime) / (60 / bpm)));
}

// A subdivision/beat click reads as "just clicked" for this long after it
// fires (or until the next click, whichever is first -- callers only ever look
// at the most recent slice). Timed on the audio clock, never a setTimeout.
export const CLICK_FLASH_SEC = 0.15;
