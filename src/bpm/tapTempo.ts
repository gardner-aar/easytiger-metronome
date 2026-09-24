export interface TapTempoOptions {
  alpha?: number;
  minBpm?: number;
  maxBpm?: number;
  timeoutMs?: number;
}

export interface TapRegistration {
  // The running estimate (unrounded), or null until two taps have landed.
  bpm: number | null;
  // This tap's own interval as a BPM, or null if it didn't make one (the
  // first tap, a tap after a pause, or a rejected mistap).
  rawBpm: number | null;
}

// EMA tap tempo per docs/Implementation.md, for one Tap Tempo Sheet session
// (TapTempoSheet.tsx). A tap more than `timeoutMs` after the previous one
// doesn't make an interval -- it just becomes the new reference -- but the
// estimate is kept: pausing to read the number and tapping on doesn't lose
// anything, and the sheet's Reset is the explicit way to start over. Taps
// whose instant BPM is above range are dropped as mistaps: they don't
// update the estimate or the reference timestamp, so a stray double-tap
// doesn't poison the interval used by the next real tap.
export class TapTempoTracker {
  private alpha: number;
  private readonly minBpm: number;
  private readonly maxBpm: number;
  private readonly timeoutMs: number;
  private lastTapTime: number | null = null;
  private emaBpm: number | null = null;

  constructor(options: TapTempoOptions = {}) {
    this.alpha = options.alpha ?? 0.2;
    this.minBpm = options.minBpm ?? 40;
    this.maxBpm = options.maxBpm ?? 240;
    // 40 BPM's interval: anything longer can't be a beat in range.
    this.timeoutMs = options.timeoutMs ?? 60000 / this.minBpm;
  }

  setAlpha(alpha: number): void {
    this.alpha = alpha;
  }

  reset(): void {
    this.lastTapTime = null;
    this.emaBpm = null;
  }

  registerTap(now: number = performance.now()): TapRegistration {
    if (this.lastTapTime === null || now - this.lastTapTime > this.timeoutMs) {
      this.lastTapTime = now;
      return { bpm: this.emaBpm, rawBpm: null };
    }

    const instantBpm = 60000 / (now - this.lastTapTime);
    if (instantBpm < this.minBpm || instantBpm > this.maxBpm) {
      return { bpm: this.emaBpm, rawBpm: null };
    }

    this.lastTapTime = now;
    this.emaBpm =
      this.emaBpm === null ? instantBpm : this.alpha * instantBpm + (1 - this.alpha) * this.emaBpm;
    return { bpm: this.emaBpm, rawBpm: instantBpm };
  }
}
