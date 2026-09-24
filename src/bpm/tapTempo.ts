export interface TapSessionOptions {
  // The BPM comes from the average length of this many most recent gaps
  // (fewer while the session has fewer).
  averageGaps: number;
  // Taps (not gaps) before the session starts setting the live BPM; at
  // least 2, since one tap has no gap.
  minTaps: number;
  // Test only: weight of each new gap in an EMA run alongside the average,
  // shown for comparison (never sets the BPM).
  emaAlpha: number;
  minBpm: number;
  maxBpm: number;
}

// How a session times out: after a fixed silence (ms), or after a number of
// beats of the tapped tempo (Settings > Advanced > Tap Tempo).
export type TapTimeoutMode = 'fixed' | 'beats';

export type TapEvent =
  | 'start' // first tap: only a reference time
  | 'mistap' // faster than maxBpm (a double-tap): dropped outright
  | 'counting' // not enough taps yet
  | 'set' // this tap reached minTaps: the first BPM
  | 'update'; // every tap after that

export interface TapResult {
  event: TapEvent;
  // Taps still needed before the BPM is set (0 once it is).
  tapsToGo: number;
  // The BPM to show, or null before minTaps.
  bpm: number | null;
  // The unrounded BPM of the average gap, or null before the first gap.
  average: number | null;
  // The unrounded BPM of the EMA of all the session's gaps (seeded with the
  // first), or null before the first gap.
  ema: number | null;
  // This tap's own gap as a BPM, or null for a start/mistap.
  rawBpm: number | null;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// One tap session on the dial's Tap button (useTapSession.ts owns the
// timeout and UI). Pure: no timers or DOM, so it can be driven with scripted
// timestamps.
//
// Deliberately simple: the session's BPM is 60000 / the average length of the
// last `averageGaps` gaps between taps, applied from the `minTaps`th tap on.
// Gap lengths, not per-gap BPMs, are averaged: a late tap followed by an
// early one cancels out exactly, where averaging their BPMs reads high. Full
// float precision (sub-ms event timestamps) all the way; only the shown BPM
// is rounded. No outlier handling -- aimed at finding the rough
// tempo of a steady recording, where a stray tap only nudges the average and
// ages out after `averageGaps` more taps.
export class TapSession {
  private readonly o: TapSessionOptions;
  private lastTapTime: number | null = null;
  private taps = 0;
  private gapsMs: number[] = [];
  private emaMs: number | null = null;

  constructor(options: TapSessionOptions) {
    this.o = options;
  }

  // Has any tap set the BPM in this session?
  get isLive(): boolean {
    return this.taps >= this.o.minTaps;
  }

  // Dynamic timeout: silence longer than `beats` of the tapped tempo (the
  // average gap) ends the session, never under minMs. After the first tap there's no beat yet, so it's a little longer
  // than the slowest gap in range.
  beatTimeoutMs(beats: number, minMs: number): number {
    if (!this.gapsMs.length) return Math.max(minMs, 60000 / this.o.minBpm + 500);
    return Math.max(minMs, beats * mean(this.gapsMs));
  }

  registerTap(now: number): TapResult {
    if (this.lastTapTime === null) {
      this.lastTapTime = now;
      this.taps = 1;
      return this.result('start', null);
    }
    const dt = now - this.lastTapTime;
    if (60000 / dt > this.o.maxBpm) return this.result('mistap', null);
    this.lastTapTime = now;
    this.taps += 1;
    this.gapsMs = [...this.gapsMs, dt].slice(-this.o.averageGaps);
    this.emaMs = this.emaMs === null ? dt : this.o.emaAlpha * dt + (1 - this.o.emaAlpha) * this.emaMs;
    const event = !this.isLive ? 'counting' : this.taps === this.o.minTaps ? 'set' : 'update';
    return this.result(event, 60000 / dt);
  }

  private result(event: TapEvent, rawBpm: number | null): TapResult {
    const average = this.gapsMs.length ? 60000 / mean(this.gapsMs) : null;
    return {
      event,
      tapsToGo: Math.max(0, this.o.minTaps - this.taps),
      bpm: this.isLive && average !== null ? this.clampRound(average) : null,
      average,
      ema: this.emaMs === null ? null : 60000 / this.emaMs,
      rawBpm,
    };
  }

  private clampRound(bpm: number): number {
    return Math.min(this.o.maxBpm, Math.max(this.o.minBpm, Math.round(bpm)));
  }
}
