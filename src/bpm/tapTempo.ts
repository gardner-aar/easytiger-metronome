export interface TapSessionOptions {
  // Phase 1: this many consecutive intervals must agree before the session
  // anchors (K intervals = K + 1 taps).
  anchorIntervals: number;
  // "Agree": each within this fraction (0.06 = 6%) of the group's median.
  // Also the tolerance for what counts as in-tempo once locked.
  tolerance: number;
  // Phase 3: this many consecutive outliers that agree with each other mean
  // the tempo really changed, and the session re-anchors from them.
  reanchorAfter: number;
  // Phase 2: EMA weight of each new in-tempo interval.
  alpha: number;
  minBpm: number;
  maxBpm: number;
}

export type TapPhase = 'anchoring' | 'locked';

export type TapEvent =
  | 'start' // first tap: only a reference time
  | 'mistap' // faster than maxBpm (a double-tap): dropped outright
  | 'interval' // anchoring, not there yet
  | 'anchored' // anchoring -> locked
  | 'refined' // locked, in tempo: fed to the EMA
  | 'missed-beat' // locked, ~2 beats: halved and fed
  | 'extra-tap' // locked, two outliers adding up to one beat: merged and fed
  | 'outlier' // locked, ignored
  | 'reanchoring'; // locked -> anchoring, seeded with the agreeing outliers

export interface TapResult {
  event: TapEvent;
  phase: TapPhase;
  // Anchoring: how many trailing intervals agree (0..anchorIntervals).
  progress: number;
  // The BPM to show: an integer with hysteresis, or null before the first
  // anchor. Kept through a re-anchor (the old tempo stays until a new one).
  bpm: number | null;
  // The unrounded EMA, or null before the first anchor.
  estimate: number | null;
  // This tap's own interval as a BPM, or null for a start/mistap.
  rawBpm: number | null;
}

// "Keep tapping to set BPM" (useTapSession.ts) is shown when a session times
// out before it ever anchored, for the first TAP_HINT_MAX sessions like that.
export const TAP_HINT_MAX = 3;

// The displayed integer only moves once the estimate is this far from it,
// so jitter around N.5 doesn't flip the number (and the dial) every tap.
const HYSTERESIS = 0.7;

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const near = (x: number, ref: number, tol: number) => Math.abs(x - ref) <= ref * tol;
const allNear = (xs: readonly number[], tol: number) => {
  const m = median(xs);
  return xs.every((x) => near(x, m, tol));
};
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// One tap session on the dial's Tap button (useTapSession.ts owns the
// timeout and UI). Pure: no timers or DOM, so it can be driven with scripted
// timestamps. Works on intervals in ms.
//
// Phase 1 (anchoring): nothing reaches the app BPM until the last
// `anchorIntervals` intervals agree -- a sliding window, so a bad early tap
// just drops out rather than forcing a restart. Phase 2 (locked): in-tempo
// intervals refine an EMA seeded with the anchor. Phase 3: off-tempo taps
// are recovered where the cause is clear (a missed beat, an extra tap) and
// otherwise ignored, until enough agreeing outliers show a real tempo change.
export class TapSession {
  private readonly o: TapSessionOptions;
  private lastTapTime: number | null = null;
  private phase: TapPhase = 'anchoring';
  private window: number[] = [];
  private outliers: number[] = [];
  private ema: number | null = null;
  private shown: number | null = null;
  private lastInterval: number | null = null;

  constructor(options: TapSessionOptions) {
    this.o = options;
  }

  // Has any tap ever set the BPM in this session?
  get hasAnchored(): boolean {
    return this.shown !== null;
  }

  // Silence longer than this ends the session: `beats` of the current
  // tempo (or the last interval, before an anchor), never under minMs.
  // After only the first tap there's no beat yet, so it's a little longer
  // than the slowest interval in range.
  timeoutMs(beats: number, minMs: number): number {
    const beat = this.ema !== null ? 60000 / this.ema : this.lastInterval;
    if (beat === null) return Math.max(minMs, 60000 / this.o.minBpm + 500);
    return Math.max(minMs, beats * beat);
  }

  registerTap(now: number): TapResult {
    if (this.lastTapTime === null) {
      this.lastTapTime = now;
      return this.result('start', null);
    }
    const dt = now - this.lastTapTime;
    if (60000 / dt > this.o.maxBpm) return this.result('mistap', null);
    this.lastTapTime = now;
    this.lastInterval = dt;
    return this.phase === 'anchoring' ? this.anchorTap(dt) : this.lockedTap(dt);
  }

  private anchorTap(dt: number): TapResult {
    // Too slow to be a beat in range: nothing before it can agree with what
    // follows.
    if (60000 / dt < this.o.minBpm) {
      this.window = [];
      return this.result('interval', dt);
    }
    this.window = [...this.window, dt].slice(-this.o.anchorIntervals);
    if (this.progress() < this.o.anchorIntervals) return this.result('interval', dt);
    this.lock(60000 / mean(this.window));
    return this.result('anchored', dt);
  }

  private lockedTap(dt: number): TapResult {
    const beat = 60000 / this.ema!;
    const tol = this.o.tolerance;
    if (near(dt, beat, tol)) {
      this.feed(dt);
      return this.result('refined', dt);
    }
    if (near(dt / 2, beat, tol)) {
      this.feed(dt / 2);
      return this.result('missed-beat', dt);
    }
    // An extra tap splits one beat into two short outliers.
    const prev = this.outliers[this.outliers.length - 1];
    if (prev !== undefined && near(prev + dt, beat, tol)) {
      this.feed(prev + dt);
      return this.result('extra-tap', dt);
    }
    this.outliers = [...this.outliers, dt].slice(-this.o.reanchorAfter);
    if (this.outliers.length < this.o.reanchorAfter || !allNear(this.outliers, tol)) {
      return this.result('outlier', dt);
    }
    // A real tempo change: back to Phase 1 with the outliers as its window,
    // which may already be enough to anchor.
    this.phase = 'anchoring';
    this.window = this.outliers.slice(-this.o.anchorIntervals);
    this.outliers = [];
    if (this.progress() >= this.o.anchorIntervals) {
      this.lock(60000 / mean(this.window));
      return this.result('anchored', dt);
    }
    return this.result('reanchoring', dt);
  }

  // The longest run of trailing intervals that agree.
  private progress(): number {
    for (let n = this.window.length; n > 1; n--) {
      if (allNear(this.window.slice(-n), this.o.tolerance)) return n;
    }
    return Math.min(1, this.window.length);
  }

  private lock(bpm: number) {
    this.phase = 'locked';
    this.window = [];
    this.outliers = [];
    this.ema = bpm;
    this.shown = this.clampRound(bpm);
  }

  private feed(dt: number) {
    this.outliers = [];
    this.ema = this.o.alpha * (60000 / dt) + (1 - this.o.alpha) * this.ema!;
    if (this.shown === null || Math.abs(this.ema - this.shown) > HYSTERESIS) {
      this.shown = this.clampRound(this.ema);
    }
  }

  private clampRound(bpm: number): number {
    return Math.min(this.o.maxBpm, Math.max(this.o.minBpm, Math.round(bpm)));
  }

  private result(event: TapEvent, dt: number | null): TapResult {
    return {
      event,
      phase: this.phase,
      progress: this.phase === 'anchoring' ? this.progress() : this.o.anchorIntervals,
      bpm: this.shown,
      estimate: this.ema,
      rawBpm: dt === null ? null : 60000 / dt,
    };
  }
}
