export interface TapSessionOptions {
  // The BPM is the average of this many most recent gaps' BPMs (fewer while
  // the session has fewer).
  averageGaps: number;
  // Taps (not gaps) before the session starts setting the live BPM; at
  // least 2, since one tap has no gap.
  minTaps: number;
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
  // The unrounded average, or null before the first gap.
  average: number | null;
  // This tap's own gap as a BPM, or null for a start/mistap.
  rawBpm: number | null;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// One tap session on the dial's Tap button (useTapSession.ts owns the
// timeout and UI). Pure: no timers or DOM, so it can be driven with scripted
// timestamps.
//
// Deliberately simple: each gap between taps is a BPM, and the session's BPM
// is the average of the last `averageGaps` of them, applied from the
// `minTaps`th tap on. No outlier handling -- aimed at finding the rough
// tempo of a steady recording, where a stray tap only nudges the average and
// ages out after `averageGaps` more taps.
export class TapSession {
  private readonly o: TapSessionOptions;
  private lastTapTime: number | null = null;
  private taps = 0;
  private gapBpms: number[] = [];
  private lastGapMs: number | null = null;

  constructor(options: TapSessionOptions) {
    this.o = options;
  }

  // Has any tap set the BPM in this session?
  get isLive(): boolean {
    return this.taps >= this.o.minTaps;
  }

  // Dynamic timeout: silence longer than `beats` of the tapped tempo (the
  // running average, or the only gap so far) ends the session, never under
  // minMs. After the first tap there's no beat yet, so it's a little longer
  // than the slowest gap in range.
  beatTimeoutMs(beats: number, minMs: number): number {
    const beat = this.gapBpms.length ? 60000 / mean(this.gapBpms) : this.lastGapMs;
    if (beat === null) return Math.max(minMs, 60000 / this.o.minBpm + 500);
    return Math.max(minMs, beats * beat);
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
    this.lastGapMs = dt;
    this.taps += 1;
    this.gapBpms = [...this.gapBpms, 60000 / dt].slice(-this.o.averageGaps);
    const event = !this.isLive ? 'counting' : this.taps === this.o.minTaps ? 'set' : 'update';
    return this.result(event, 60000 / dt);
  }

  private result(event: TapEvent, rawBpm: number | null): TapResult {
    const average = this.gapBpms.length ? mean(this.gapBpms) : null;
    return {
      event,
      tapsToGo: Math.max(0, this.o.minTaps - this.taps),
      bpm: this.isLive && average !== null ? this.clampRound(average) : null,
      average,
      rawBpm,
    };
  }

  private clampRound(bpm: number): number {
    return Math.min(this.o.maxBpm, Math.max(this.o.minBpm, Math.round(bpm)));
  }
}
