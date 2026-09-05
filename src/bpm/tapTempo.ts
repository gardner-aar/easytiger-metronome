export interface TapTempoOptions {
  alpha?: number;
  minBpm?: number;
  maxBpm?: number;
  timeoutMs?: number;
}

export interface TapRegistration {
  // The updated rounded BPM to apply, or null if this tap didn't change the
  // estimate (session's first tap, or a rejected mistap).
  bpm: number | null;
  // True if this tap started a brand new session (the very first tap ever,
  // or the previous session had already gone silent past timeoutMs) --
  // callers that show a "tap session in progress" indicator use this to
  // know when to reset it rather than trying to infer it from bpm alone.
  sessionStarted: boolean;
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

  // How long a gap between taps is tolerated before the next tap starts a
  // fresh session -- exposed so callers driving a "session in progress" UI
  // timer (see useTapTempo.ts) stay in sync with the same threshold this
  // class uses internally, rather than duplicating the number.
  getTimeoutMs(): number {
    return this.timeoutMs;
  }

  reset(): void {
    this.lastTapTime = null;
    this.emaBpm = null;
  }

  registerTap(now: number = performance.now()): TapRegistration {
    if (this.lastTapTime !== null && now - this.lastTapTime > this.timeoutMs) {
      this.reset();
    }

    if (this.lastTapTime === null) {
      this.lastTapTime = now;
      return { bpm: null, sessionStarted: true };
    }

    const intervalMs = now - this.lastTapTime;
    const instantBpm = 60000 / intervalMs;

    if (instantBpm < this.minBpm || instantBpm > this.maxBpm) {
      return { bpm: this.emaBpm !== null ? Math.round(this.emaBpm) : null, sessionStarted: false };
    }

    this.lastTapTime = now;
    this.emaBpm =
      this.emaBpm === null ? instantBpm : this.alpha * instantBpm + (1 - this.alpha) * this.emaBpm;

    return { bpm: Math.round(this.emaBpm), sessionStarted: false };
  }
}
