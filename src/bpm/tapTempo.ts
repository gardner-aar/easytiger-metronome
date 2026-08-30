export interface TapTempoOptions {
  alpha?: number;
  minBpm?: number;
  maxBpm?: number;
  timeoutMs?: number;
}

// EMA tap tempo per docs/Implementation.md. A tap more than `timeoutMs`
// after the previous one starts a fresh session (lazily, on the next tap —
// there's nothing to observe in between, so no timer is needed). Taps whose
// implied instant BPM falls outside range are dropped as mistaps: they
// don't update the estimate or the reference timestamp, so a stray double
// -tap doesn't poison the interval used by the next real tap.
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
    this.timeoutMs = options.timeoutMs ?? 1500;
  }

  setAlpha(alpha: number): void {
    this.alpha = alpha;
  }

  reset(): void {
    this.lastTapTime = null;
    this.emaBpm = null;
  }

  // Returns the updated rounded BPM to apply, or null if this tap didn't
  // change the estimate (session's first tap, or a rejected mistap).
  registerTap(now: number = performance.now()): number | null {
    if (this.lastTapTime !== null && now - this.lastTapTime > this.timeoutMs) {
      this.reset();
    }

    if (this.lastTapTime === null) {
      this.lastTapTime = now;
      return null;
    }

    const intervalMs = now - this.lastTapTime;
    const instantBpm = 60000 / intervalMs;

    if (instantBpm < this.minBpm || instantBpm > this.maxBpm) {
      return this.emaBpm !== null ? Math.round(this.emaBpm) : null;
    }

    this.lastTapTime = now;
    this.emaBpm =
      this.emaBpm === null ? instantBpm : this.alpha * instantBpm + (1 - this.alpha) * this.emaBpm;

    return Math.round(this.emaBpm);
  }
}
