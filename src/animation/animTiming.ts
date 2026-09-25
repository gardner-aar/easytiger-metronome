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
