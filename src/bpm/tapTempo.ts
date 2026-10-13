// Taps (not gaps) before the session starts setting the live BPM; at least
// 2, since one tap has no gap. Locked 2026-10-06 (was Settings > Advanced >
// Tap Tempo > Minimum Taps).
export const TAP_MIN_TAPS = 4;

// Silence (ms) that ends a session: just longer than a 40 BPM gap (1500ms),
// so every tempo in range can be tapped. Locked 2026-10-06 (was Settings >
// Advanced > Tap Tempo > Timeout).
export const TAP_TIMEOUT_MS = 1600;

// The weight of each new gap in the session's exponential moving average: low
// is steadier, high follows each new tap more. Locked 2026-10-12 (was Settings
// > Advanced > Tap Tempo > EMA Alpha).
export const TAP_EMA_ALPHA = 0.2;

export interface TapSessionOptions {
  // The weight of each new gap (TAP_EMA_ALPHA in the app).
  emaAlpha: number;
  minBpm: number;
  maxBpm: number;
}

export type TapEvent =
  | 'start' // first tap: only a reference time
  | 'mistap' // faster than maxBpm (a double-tap): dropped outright
  | 'counting' // not enough taps yet
  | 'set' // this tap reached TAP_MIN_TAPS: the first BPM
  | 'update'; // every tap after that

export interface TapResult {
  event: TapEvent;
  // Taps still needed before the BPM is set (0 once it is).
  tapsToGo: number;
  // The BPM to show, or null before TAP_MIN_TAPS.
  bpm: number | null;
  // The unrounded BPM of the EMA of all the session's gaps (seeded with the
  // first), or null before the first gap.
  ema: number | null;
  // This tap's own gap as a BPM, or null for a start/mistap.
  rawBpm: number | null;
}

// One tap session on the dial's Tap button (useTapSession.ts owns the
// timeout and UI). Pure: no timers or DOM, so it can be driven with scripted
// timestamps.
//
// Deliberately simple: from the TAP_MIN_TAPS-th tap on, the session's BPM is
// 60000 / an EMA of the gaps between taps (seeded with the first). It works
// on gap lengths, not per-gap BPMs: a late tap followed by an early one
// cancels out, where averaging their BPMs reads high. (A plain average of the
// last few gaps was offered beside it for beta testers until 2026-10-06.) Full float
// precision (sub-ms event timestamps) all the way; only the shown BPM is
// rounded. No outlier handling -- aimed at finding the rough tempo of a
// steady recording, where a stray tap only nudges the estimate.
export class TapSession {
  private readonly o: TapSessionOptions;
  private lastTapTime: number | null = null;
  private taps = 0;
  private emaMs: number | null = null;

  constructor(options: TapSessionOptions) {
    this.o = options;
  }

  // Has any tap set the BPM in this session?
  get isLive(): boolean {
    return this.taps >= TAP_MIN_TAPS;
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
    this.emaMs = this.emaMs === null ? dt : this.o.emaAlpha * dt + (1 - this.o.emaAlpha) * this.emaMs;
    const event = !this.isLive ? 'counting' : this.taps === TAP_MIN_TAPS ? 'set' : 'update';
    return this.result(event, 60000 / dt);
  }

  private result(event: TapEvent, rawBpm: number | null): TapResult {
    const ema = this.emaMs === null ? null : 60000 / this.emaMs;
    return {
      event,
      tapsToGo: Math.max(0, TAP_MIN_TAPS - this.taps),
      bpm: this.isLive && ema !== null ? this.clampRound(ema) : null,
      ema,
      rawBpm,
    };
  }

  private clampRound(bpm: number): number {
    return Math.min(this.o.maxBpm, Math.max(this.o.minBpm, Math.round(bpm)));
  }
}
