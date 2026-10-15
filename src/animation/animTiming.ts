import type { MetronomeScheduler, ScheduledBeat, ScheduledSlice, SubdivisionValue } from '../audio/scheduler';

// Audio-clock helpers shared by the animations and the Beat Counter.
// What's lit comes only from already-fired events (time <= now). How far
// through a beat we are comes from BeatProgress below, which asks the
// scheduler for the beat's end (getNextBeatTime) -- always available, never
// waiting on the lookahead queue to reach the next beat (see CLAUDE.md's
// animation-sync rule).

// A Stop made while the app was off screen (useMetronomeEngine, 2026-10-15)
// shouldn't play its stop transition on return: animation frames don't run
// while hidden, so the Bounce hop / Pendulum finish would only start when the
// app comes back, which reads as stale. useMetronomeEngine marks such a stop
// and Play clears it; an animation's frame loop takes it on the stop's
// falling edge and snaps to rest instead. Only one animation is mounted at a
// time, so taking it clears it.
let skipStopTransition = false;

export function setSkipStopTransition(skip: boolean): void {
  skipStopTransition = skip;
}

export function takeSkipStopTransition(): boolean {
  const skip = skipStopTransition;
  skipStopTransition = false;
  return skip;
}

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

// How far (0..1) through the current beat "now" is, for animations that sweep
// across a beat (the Pendulum's swing, the Karaoke ball). One per animation,
// held in a ref; call update() every frame.
//
// The beat's end comes from the scheduler (getNextBeatTime), not `60 / bpm`
// from its start: after a mid-beat tempo change the beat in flight keeps the
// timing it was queued with, and the live-BPM formula then ran the animation
// at the new speed and snapped it to the far side on the next click (240 ->
// 40 made the Pendulum jump). And the progress moves continuously toward that
// end rather than being recomputed from the beat's start, so when the end
// itself moves (the rest of a subdivided beat getting queued at a new tempo)
// the motion bends to the new speed instead of jumping. With an unchanging
// end this is exactly (now - start) / (end - start).
export class BeatProgress {
  private beatTime: number | null = null;
  private progress = 0;
  private lastNow = 0;
  private end = 0;

  // `beatTime` is the current beat's click time; `playing` false (a Stop
  // still finishing its swing) keeps the last known end, since a stopped
  // scheduler no longer predicts one.
  update(getScheduler: () => MetronomeScheduler, now: number, beatTime: number, playing: boolean): number {
    if (playing) this.end = getScheduler().getNextBeatTime(now);
    if (this.beatTime !== beatTime) {
      this.beatTime = beatTime;
      this.progress = 0;
      this.lastNow = beatTime;
      if (!playing) this.end = beatTime + 60 / getScheduler().getBpm();
    }
    const remaining = this.end - this.lastNow;
    if (remaining <= 0) {
      this.progress = 1;
    } else if (now > this.lastNow) {
      this.progress = Math.min(1, this.progress + ((1 - this.progress) * (now - this.lastNow)) / remaining);
    }
    this.lastNow = Math.max(this.lastNow, now);
    return this.progress;
  }

  reset(): void {
    this.beatTime = null;
  }
}

// A subdivision/beat click reads as "just clicked" for this long after it
// fires (or until the next click, whichever is first -- callers only ever look
// at the most recent slice). Timed on the audio clock, never a setTimeout.
export const CLICK_FLASH_SEC = 0.15;
