import { clickRole, scheduleKitClick } from './clickKit';
import {
  DEFAULT_CLICK_KIT,
  DEFAULT_CLICK_ROLE_GAINS_DB,
  type ClickKitKey,
  type ClickRoleGainsDb,
} from './clickKits';
import { DRUM_GROOVES, type DrumGrooveKey } from './drumGrooves';
import { scheduleDrumHit } from './drumSounds';
import { debug, info } from '../debug/log';

// How often the scheduling loop wakes up on the main thread to top up the
// queue. This can jitter under React/GC load with no effect on audio
// accuracy, since it only decides *when to schedule*, not *when to sound*.
const LOOKAHEAD_MS = 25;

// How far ahead of AudioContext.currentTime we schedule click events. Must
// comfortably exceed LOOKAHEAD_MS (and any realistic main-thread jank) so a
// slow tick never lets a click's start time slip into the past.
//
// This is also why a Count/Subdivision/Groove/Mode change requested very
// close to the next beat can land one beat later than expected: by the time
// the request arrives, that next beat's first slice may already have been
// scheduled (its start time was already within this window), so the change
// can only be applied at the beat after it -- see stagePlayback/advanceBeat
// and QueueLogEntry, which records exactly this for the on-screen debug
// overlay (Settings > Advanced > Queue Debug Overlay).
export const SCHEDULE_AHEAD_SEC = 0.1;

// A slice whose time has already passed by more than this when it's reached
// (the loop woke up too late, e.g. a long main-thread stall during a phone
// rotation) is skipped silently instead of played. start() plays a past time
// immediately, so playing it would bunch the missed clicks together after
// the gap; skipping keeps the grid, so the next click heard lands exactly
// where it would have. Small, since a flam is audible from ~10-20ms. The
// first slice after start() can never be skipped: start() schedules it
// synchronously, 50ms in the future.
const LATE_TOLERANCE_SEC = 0.005;

export type SoundMode = 'click' | 'drums';

export type CountValue = 2 | 3 | 4 | null;
export type SubdivisionValue = 2 | 3 | 4 | null;

export interface ClickPattern {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

export const DEFAULT_CLICK_PATTERN: ClickPattern = { count: null, subdivision: null, swing: false };

// Everything that together determines what's actually sounding: the mode
// itself, plus both modes' own settings (only the active mode's side is
// meaningful at any given moment, but keeping both means a pending change to
// one doesn't clobber the other -- see stagePlayback).
export interface PlaybackSpec {
  soundMode: SoundMode;
  pattern: ClickPattern;
  grooveKey: DrumGrooveKey;
}

// A queued Count/Subdivision/Swing/Groove/Mode change, staged while playing
// (see docs/spec-transitions.md) -- `from` is frozen at whatever was active
// the moment the first change in this window was requested; `to` is the
// latest requested spec, updated in place if the user changes their mind
// again before it goes live. Exposed via getPending() for the queue toast.
export interface PendingTransition {
  from: PlaybackSpec;
  to: PlaybackSpec;
}

// One requested transition's full lifecycle, for the on-screen Queue Debug
// Overlay (Settings > Advanced) -- lets a tester see exactly why a change
// landed on the beat it did, in real time on-device. Created when first
// requested (see stagePlayback), filled in when actually applied (see
// advanceBeat). `requestedFractionOfBeat` is how far into the beat-in-
// progress the request arrived (0 = right on a beat, 1 = right before the
// next one) -- values close to 1 are the "too late, lands a beat later than
// expected" zone caused by SCHEDULE_AHEAD_SEC's lookahead buffer.
export interface QueueLogEntry {
  from: PlaybackSpec;
  to: PlaybackSpec;
  requestedAt: number;
  requestedFractionOfBeat: number;
  secondsPerBeatAtRequest: number;
  appliedAt: number | null;
  // Rounded (appliedAt - requestedAt) / secondsPerBeatAtRequest -- 1 means
  // "applied on the very next beat" (expected/ideal), 2+ means it missed
  // that window and landed a beat (or more) later.
  appliedBeatsLater: number | null;
}

export interface ScheduledBeat {
  time: number;
  // 0-indexed position within the active cycle -- see advanceBeat for the
  // Count-change transition rules that keep this correct (reset vs.
  // continue) across a queued change taking effect.
  beatNumber: number;
  // 1-indexed position within the count cycle (e.g. 1..4), or null if
  // Count is off. For the Pendulum's count-number display (not wired yet).
  countPosition: number | null;
  // The mode/count/subdivision/swing actually in effect for this beat --
  // consumers (animations) read whichever beat is most recently sounded to
  // find out what's really live right now, rather than trusting a React
  // prop that might reflect a still-queued change (see
  // docs/spec-transitions.md's "Animation Transitions").
  soundMode: SoundMode;
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

// Every scheduled slice (beat AND subdivision sub-ticks), for the Click
// Config Sheet's per-dot grid animation -- ScheduledBeat only records slice
// 0 of each beat, which isn't enough to know which subdivision dot is
// currently sounding.
export interface ScheduledSlice {
  time: number;
  beatNumber: number;
  subIndex: number;
}

// What advanceBeat needs to (re)decide a beat-start's Count/Mode/Groove
// transition rules -- captured at the moment a beat wraps into the next one
// (see scheduleNextSlice), so a later-arriving change can redo that same
// decision for the beat it governs (`decidedForTime`) instead of only being
// able to apply at the beat after it. Crucially, this wrap -- and the
// decision it makes -- happens the instant the CURRENT beat's *last*
// subdivision tick is committed, which for low Subdivision counts can be
// well before the current beat is anywhere near over (e.g. Subdivision 2 at
// a typical tempo: around the 30% mark, not the last SCHEDULE_AHEAD_SEC).
// So `decidedForTime`'s beat may not have any audio node committed yet at
// all -- there's nothing to cancel, only a decision to overwrite in place
// (see tryApplyEarly).
interface TransitionContext {
  precedingBeatPosition: number;
  decidedForTime: number;
}

// A slice that has been handed to scheduleKitClick/scheduleDrumHit (so it has a
// fixed start time on the audio clock) but hasn't sounded yet -- tracked so a
// Count/Subdivision/Groove/Mode change that arrives after the commit but
// before the sound actually plays can still cancel and replace it, per
// AudioScheduledSourceNode.stop()'s "stop before start = never plays" rule.
// Pruned once `time` passes (see MetronomeScheduler.tick's pruneSounded) --
// past that point the sound has already played and can no longer be
// canceled.
interface CommittedSlice {
  time: number;
  cancel: () => void;
}

// Lookahead scheduler per CLAUDE.md: runs on a setTimeout loop but schedules
// actual sound events on the AudioContext clock, so audio timing is immune
// to render cost, GC pauses, etc. This is the "acceptable fallback" tier —
// an AudioWorklet-based scheduler is the eventual upgrade, same public API.
//
// Scheduling granularity is the sub-beat "slice": with no Subdivision, one
// slice = one beat. With Subdivision N, each beat is divided into N slices;
// slice 0 of each beat is "the beat" (and gets accented on count position 1
// when Count is on), the rest are softer subdivision ticks. `recentBeats`
// only records slice-0 events, since that's what the Pendulum's one-swing
// -per-beat animation and count display care about — the finer subdivision
// clicks are audio-only.
//
// In 'drums' mode, count/subdivision/swing come from the selected Groove
// (each groove has these baked in per docs/Features.md) rather than the
// independently-configured Click pattern, and each slice's sound is
// whatever instruments the groove's `hits()` function says fire there.
//
// Queueing (docs/spec-transitions.md): setPattern/setGroove/setSoundMode
// apply immediately when stopped, but while playing they only ever stage a
// PendingTransition -- the actual mode/pattern/groove fields driving
// playback (activeSoundMode/activePattern/activeGrooveKey) only ever change
// inside advanceBeat, at a beat boundary, which is also where the queued
// change's Count-transition rules (reset vs. continue) get applied. This
// means activePattern/activeGrooveKey are guaranteed stable for the full
// duration of whichever beat is currently being scheduled -- no separate
// per-slice snapshot is needed the way subdivision/swing briefly required
// before this queueing existed.
export class MetronomeScheduler {
  private readonly audioContext: AudioContext;
  private bpm: number;
  private volume: number;
  private activeSoundMode: SoundMode = 'click';
  private activePattern: ClickPattern = DEFAULT_CLICK_PATTERN;
  private activeGrooveKey: DrumGrooveKey = 'popRock';
  private pending: PendingTransition | null = null;
  // A transition whose bookkeeping (activePattern etc.) has already been
  // applied -- by tryApplyEarly or advanceBeat's own "apply" branch, both of
  // which fire at the WRAP's decision point, not at the moment the change is
  // actually audible -- but that isn't audible yet: everything already
  // committed before `audibleAt` (including the rest of the OLD pattern's
  // own remaining slices, for a subdivided beat) plays out unaffected until
  // then. getPending()/getPendingEta() fall back to this so they keep
  // reporting "still pending" for the UI until the change is genuinely
  // audible, rather than the instant the internal decision was made --
  // see those methods' own comments for why this matters.
  private pendingAudible: { from: PlaybackSpec; to: PlaybackSpec; audibleAt: number } | null = null;
  // The QueueLogEntry tracking whichever request is currently staged in
  // `pending`, if any -- see stagePlayback/advanceBeat and getQueueLog.
  private pendingLogEntry: QueueLogEntry | null = null;
  private readonly queueLog: QueueLogEntry[] = [];
  private readonly maxQueueLog = 20;
  private clickKit: ClickKitKey = DEFAULT_CLICK_KIT;
  private clickRoleGainsDb: ClickRoleGainsDb = DEFAULT_CLICK_ROLE_GAINS_DB;
  private nextNoteTime = 0;
  // 0-indexed position within the active cycle -- see advanceBeat.
  private beatPosition = 0;
  private subIndex = 0;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private playing = false;
  // Stall diagnostics (see checkStall): the previous tick's wall clock and
  // audio clock, null until the first tick after start().
  private lastTickWall: number | null = null;
  private lastTickAudio = 0;
  private readonly recentBeats: ScheduledBeat[] = [];
  private readonly maxRecentBeats = 8;
  private readonly recentSlices: ScheduledSlice[] = [];
  // Covers a full beat's worth of sub-ticks at the finest Subdivision (4)
  // plus headroom, so the grid animation always has both the currently
  // sounding slice and its predecessor available.
  private readonly maxRecentSlices = 16;
  // Slices already committed to the audio clock but not yet sounded -- see
  // CommittedSlice. Always time-ordered ascending, since scheduleNextSlice
  // only ever appends with a strictly increasing nextNoteTime.
  private readonly committed: CommittedSlice[] = [];
  // Snapshot of what advanceBeat needs to redo its transition decision,
  // refreshed every time a beat wraps (see scheduleNextSlice) -- attached to
  // the next beat-start's CommittedSlice so tryApplyEarly can recompute the
  // same decision against a newer pending change.
  private lastTransitionContext: TransitionContext | null = null;

  constructor(audioContext: AudioContext, bpm: number, volume = 1) {
    this.audioContext = audioContext;
    this.bpm = bpm;
    this.volume = volume;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  setBpm(bpm: number): void {
    this.bpm = bpm;
  }

  // For consumers (e.g. the Pendulum animation) that need to derive
  // beat-period timing themselves rather than depend on how far ahead the
  // scheduler happens to have queued slices -- see PendulumAnimation.tsx.
  getBpm(): number {
    return this.bpm;
  }

  // When the beat after the one sounding now will start -- the end of the
  // current beat, for animations that sweep across a beat. Unlike `60 / bpm`
  // from the last beat, this is right even when the tempo changed mid-beat:
  // each slice's duration is fixed when it's queued, so a beat already
  // partly queued at the old tempo still ends on the old timing (the bug
  // where the Pendulum ran at the new speed and then jumped to the far side).
  // Exact when the next beat start is already queued; otherwise the queue's
  // end plus the current beat's unqueued slices at the current tempo, which
  // is what they'll be queued at unless the tempo changes again. Always
  // available, so it doesn't depend on SCHEDULE_AHEAD_SEC.
  getNextBeatTime(now: number): number {
    let next: number | null = null;
    for (const beat of this.recentBeats) {
      if (beat.time > now && (next === null || beat.time < next)) next = beat.time;
    }
    if (next !== null) return next;
    if (this.subIndex === 0) return this.nextNoteTime;
    const isDrums = this.activeSoundMode === 'drums';
    const groove = DRUM_GROOVES[this.activeGrooveKey];
    const subCount = (isDrums ? groove.subdivision : this.activePattern.subdivision) ?? 1;
    const swing = isDrums ? groove.swing : this.activePattern.swing;
    const secondsPerBeat = 60 / this.bpm;
    let t = this.nextNoteTime;
    for (let k = this.subIndex; k < subCount; k++) t += sliceDurationSeconds(secondsPerBeat, subCount, k, swing);
    return t;
  }

  setVolume(volume: number): void {
    this.volume = volume;
  }

  // The Click Sound (Click-Kit) is tone color, not rhythm -- it isn't part of
  // the transition queue and always applies immediately, even mid-beat. It's
  // read per slice in scheduleNextSlice, which is safe (unlike
  // subdivision/swing) because swapping kits never changes any slice's
  // timing, only which sound plays at it.
  setClickKit(clickKit: ClickKitKey): void {
    this.clickKit = clickKit;
  }

  // Per-role level offsets for the sample Click-Kits (Settings > Advanced).
  // Same reasoning as setClickKit: pure level, no timing effect, so it applies
  // immediately and is read per slice.
  setClickRoleGainsDb(gainsDb: ClickRoleGainsDb): void {
    this.clickRoleGainsDb = gainsDb;
  }

  setSoundMode(soundMode: SoundMode): void {
    this.stagePlayback({ soundMode });
  }

  setPattern(pattern: ClickPattern): void {
    this.stagePlayback({ pattern });
  }

  setGroove(grooveKey: DrumGrooveKey): void {
    this.stagePlayback({ grooveKey });
  }

  // The mode/pattern/groove actually queued to go live at the next beat, or
  // null if nothing is queued -- for the queue toast (docs/spec-
  // transitions.md's "UI to Signal Queue"). Read directly rather than
  // gated to the audio clock: this is meant as immediate feedback that a
  // change was received, not a statement about what's currently sounding.
  //
  // Falls back to `pendingAudible` once `pending` itself clears: the
  // internal apply (tryApplyEarly/advanceBeat) happens at the wrap's
  // decision point, which can be well before the change is actually
  // audible (e.g. partway through a subdivided beat, before its remaining
  // old-pattern slices finish playing) -- see pendingAudible's own comment.
  // Reported as a synthetic PendingTransition so callers (e.g.
  // soundPending.ts's diffing) don't need their own separate "is it audible
  // yet" case.
  getPending(): PendingTransition | null {
    if (this.pending) return this.pending;
    if (this.pendingAudible && this.pendingAudible.audibleAt > this.audioContext.currentTime) {
      return { from: this.pendingAudible.from, to: this.pendingAudible.to };
    }
    return null;
  }

  // Recent request->applied history, most-recent-last, for the on-screen
  // Queue Debug Overlay (Settings > Advanced) -- see QueueLogEntry.
  getQueueLog(): readonly QueueLogEntry[] {
    return this.queueLog;
  }

  // Best-effort estimate of the audio-clock time `pending` will actually
  // apply -- for the Click/Drums row's queued-fill animation
  // (soundPending.ts/QueuedFill.tsx), not depended on for anything
  // audio-critical. Prefers `lastTransitionContext.decidedForTime` when
  // it's still ahead of now: that's the already-decided upcoming beat
  // tryApplyEarly is about to (or just did) redo in place against, so it's
  // exact, not a guess. Falls back to "one beat after whichever beat is
  // currently sounding" when that decided beat has already passed --
  // tryApplyEarly bails in exactly that case (see its own comment), so
  // this pending change instead has to wait for the *next* natural
  // advanceBeat wrap, which hasn't been decided yet; the true landing beat
  // could rarely end up a beat later still (see computeAppliedBeatsLater),
  // but this is a fill animation's pacing, not a scheduling guarantee.
  getPendingEta(): number | null {
    const now = this.audioContext.currentTime;
    if (!this.pending) {
      // See pendingAudible's own comment -- once `pending` itself clears,
      // its eta was already decided exactly (audibleAt), not estimated.
      if (this.pendingAudible && this.pendingAudible.audibleAt > now) {
        return this.pendingAudible.audibleAt;
      }
      return null;
    }
    if (this.lastTransitionContext && this.lastTransitionContext.decidedForTime > now) {
      return this.lastTransitionContext.decidedForTime;
    }
    const lastBeat = this.mostRecentSoundedBeat(now);
    const secondsPerBeat = 60 / this.bpm;
    return (lastBeat ? lastBeat.time : now) + secondsPerBeat;
  }

  private mostRecentSoundedBeat(now: number): ScheduledBeat | null {
    let best: ScheduledBeat | null = null;
    for (const beat of this.recentBeats) {
      if (beat.time <= now && (best === null || beat.time > best.time)) best = beat;
    }
    return best;
  }

  private activeSpec(): PlaybackSpec {
    return { soundMode: this.activeSoundMode, pattern: this.activePattern, grooveKey: this.activeGrooveKey };
  }

  private applyPlayback(spec: PlaybackSpec): void {
    this.activeSoundMode = spec.soundMode;
    this.activePattern = spec.pattern;
    this.activeGrooveKey = spec.grooveKey;
  }

  // While stopped, per docs/spec-transitions.md's Goal, changes take effect
  // immediately -- there's no live beat to defer to anyway. While playing,
  // merge this change onto whatever's already queued (or onto the active
  // spec, if nothing is queued yet) and stage it; `from` is only set once,
  // the first time a window opens, so it always reflects what's genuinely
  // still sounding rather than an already-superseded pending value.
  private stagePlayback(patch: Partial<PlaybackSpec>): void {
    if (!this.playing) {
      this.applyPlayback({ ...this.activeSpec(), ...patch });
      this.pending = null;
      this.pendingLogEntry = null;
      return;
    }
    const from = this.pending ? this.pending.from : this.activeSpec();
    const base = this.pending ? this.pending.to : this.activeSpec();
    const to = { ...base, ...patch };
    this.pending = { from, to };

    if (this.pendingLogEntry) {
      // Same request window as before (the user changed their mind again
      // before the last one went live) -- update the target, but keep the
      // original requestedAt/fraction so the log reflects the *first* tap.
      this.pendingLogEntry.to = to;
    } else {
      const now = this.audioContext.currentTime;
      const lastBeat = this.mostRecentSoundedBeat(now);
      const secondsPerBeat = 60 / this.bpm;
      const requestedFractionOfBeat = lastBeat
        ? Math.min(1, Math.max(0, (now - lastBeat.time) / secondsPerBeat))
        : 0;
      this.pendingLogEntry = {
        from,
        to,
        requestedAt: now,
        requestedFractionOfBeat,
        secondsPerBeatAtRequest: secondsPerBeat,
        appliedAt: null,
        appliedBeatsLater: null,
      };
      this.queueLog.push(this.pendingLogEntry);
      if (this.queueLog.length > this.maxQueueLog) {
        this.queueLog.shift();
      }
    }

    this.tryApplyEarly();
  }

  // The surgical redo-in-place path. `lastTransitionContext` always names
  // the beat the MOST RECENT wrap decided (`decidedForTime`) -- if that beat
  // hasn't sounded yet, its fate isn't actually final even though the wrap
  // that decided it already ran (using whatever `pending` existed at that
  // moment, often null). So: redo that same decision right now against the
  // current `pending`, cancel anything already committed to the audio clock
  // for it (per AudioScheduledSourceNode.stop()'s "stop before start = never
  // plays" rule -- a no-op if nothing's been committed for it yet, which is
  // normal since the wrap can fire well before the beat is due), and resume
  // scheduling from that same clock time so the tempo grid never moves, only
  // the content does.
  //
  // Never touches a beat that's already sounding/sounded (decidedForTime <=
  // now) -- that one is left alone to finish naturally; the change can only
  // ever apply going forward from here.
  private tryApplyEarly(): void {
    if (!this.pending || !this.lastTransitionContext) return;
    const { precedingBeatPosition, decidedForTime } = this.lastTransitionContext;
    const now = this.audioContext.currentTime;
    if (decidedForTime <= now) return;

    for (const slice of this.committed) {
      if (slice.time >= decidedForTime) slice.cancel();
    }
    this.evictAtOrAfter(this.committed, decidedForTime);
    this.evictAtOrAfter(this.recentBeats, decidedForTime);
    this.evictAtOrAfter(this.recentSlices, decidedForTime);

    const { from, to } = this.pending;
    this.pending = null;
    this.pendingAudible = { from, to, audibleAt: decidedForTime };
    this.applyPlayback(to);

    if (this.pendingLogEntry) {
      this.pendingLogEntry.appliedAt = decidedForTime;
      this.pendingLogEntry.appliedBeatsLater = this.computeAppliedBeatsLater(this.pendingLogEntry, decidedForTime);
      info('[scheduler] queued transition applied (early)', {
        from: this.pendingLogEntry.from,
        to: this.pendingLogEntry.to,
        appliedBeatsLater: this.pendingLogEntry.appliedBeatsLater,
      });
      this.pendingLogEntry = null;
    }

    this.beatPosition = this.resolveTransition(precedingBeatPosition, from, to);
    this.subIndex = 0;
    this.nextNoteTime = decidedForTime;
  }

  private evictAtOrAfter<T extends { time: number }>(arr: T[], cutover: number): void {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].time >= cutover) arr.splice(i, 1);
    }
  }

  getRecentBeats(): readonly ScheduledBeat[] {
    return this.recentBeats;
  }

  getRecentSlices(): readonly ScheduledSlice[] {
    return this.recentSlices;
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    this.beatPosition = 0;
    this.subIndex = 0;
    this.pending = null;
    this.pendingAudible = null;
    this.recentBeats.length = 0;
    this.recentSlices.length = 0;
    this.committed.length = 0;
    this.lastTransitionContext = null;
    this.lastTickWall = null;
    // Small head start so the first click has a moment to actually get
    // scheduled before its start time arrives.
    this.nextNoteTime = this.audioContext.currentTime + 0.05;
    this.tick();
  }

  stop(): void {
    this.playing = false;
    // "Not running" means changes take effect immediately (see
    // docs/spec-transitions.md's Goal) -- if something was queued right as
    // Stop was pressed, finalize it now rather than leaving it stranded.
    if (this.pending) {
      this.applyPlayback(this.pending.to);
      this.pending = null;
    }
    this.pendingAudible = null;
    // Cancel anything already committed but not yet sounded (see
    // CommittedSlice) so Stop silences immediately instead of letting up to
    // SCHEDULE_AHEAD_SEC of trailing clicks/hits play out.
    for (const slice of this.committed) slice.cancel();
    this.committed.length = 0;
    this.lastTransitionContext = null;
    if (this.pendingLogEntry) {
      // This request never actually crossed a beat boundary (Stop finalized
      // it immediately instead) -- drop it rather than log a misleading
      // "applied N beats later" figure for what wasn't really a beat-timed
      // transition at all.
      const idx = this.queueLog.indexOf(this.pendingLogEntry);
      if (idx !== -1) this.queueLog.splice(idx, 1);
      this.pendingLogEntry = null;
    }
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private readonly tick = (): void => {
    if (!this.playing) return;

    // Slices that have already sounded can no longer be canceled -- drop
    // them from `committed` so tryApplyEarly never considers a stale entry.
    const now = this.audioContext.currentTime;
    this.checkStall(now);
    while (this.committed.length && this.committed[0].time <= now) {
      this.committed.shift();
    }

    let skipped = 0;
    let maxLateMs = 0;
    while (this.nextNoteTime < now + SCHEDULE_AHEAD_SEC) {
      const lateSec = now - this.nextNoteTime;
      const late = lateSec > LATE_TOLERANCE_SEC;
      if (late) {
        skipped += 1;
        maxLateMs = Math.max(maxLateMs, lateSec * 1000);
      }
      this.scheduleNextSlice(late);
    }
    if (skipped > 0) info(`[scheduler] skipped ${skipped} late slice(s)`, { maxLateMs: Math.round(maxLateMs) });

    this.timerId = setTimeout(this.tick, LOOKAHEAD_MS);
  };

  // Diagnostics only -- logs (info, so it's in Info Logs) when a tick came
  // late enough to matter, to tell apart the two ways a click can drop out:
  // - main-thread stall: the tick itself was late (wall gap far over
  //   LOOKAHEAD_MS). If the queue ran dry (`margin` < 0), the slices whose
  //   time has passed are skipped (LATE_TOLERANCE_SEC) -- a silent gap.
  // - audio-clock stall: wall time moved on but currentTime didn't keep up,
  //   i.e. the audio rendering itself paused (an iOS audio session hiccup),
  //   which no scheduling change on our side could prevent.
  // Skipped while hidden: background timer throttling makes every tick ~1s.
  private checkStall(now: number): void {
    const wall = performance.now();
    const prevWall = this.lastTickWall;
    this.lastTickWall = wall;
    const prevAudio = this.lastTickAudio;
    this.lastTickAudio = now;
    if (prevWall === null || document.hidden) return;
    const wallGapMs = wall - prevWall;
    const audioGapMs = (now - prevAudio) * 1000;
    const marginMs = (this.nextNoteTime - now) * 1000;
    const mainStall = wallGapMs > LOOKAHEAD_MS + 50;
    const audioStall = wallGapMs > 60 && audioGapMs < wallGapMs * 0.5;
    if (!mainStall && !audioStall && marginMs >= 0) return;
    info(`[scheduler] stall: ${marginMs < 0 ? 'UNDERRUN (late clicks skipped)' : audioStall ? 'audio clock' : 'main thread'}`, {
      wallGapMs: Math.round(wallGapMs),
      audioGapMs: Math.round(audioGapMs),
      marginMs: Math.round(marginMs),
      ctxState: this.audioContext.state,
    });
  }

  // `silent`: advance the grid exactly as usual (position, queued
  // transitions, the recent beats/slices the animations read) but sound
  // nothing -- see LATE_TOLERANCE_SEC.
  private scheduleNextSlice(silent = false): void {
    const isDrums = this.activeSoundMode === 'drums';
    const groove = DRUM_GROOVES[this.activeGrooveKey];
    const count = isDrums ? groove.count : this.activePattern.count;
    const subdivision = isDrums ? groove.subdivision : this.activePattern.subdivision;
    const swing = isDrums ? groove.swing : this.activePattern.swing;
    const subCount = subdivision ?? 1;

    const isBeatStart = this.subIndex === 0;
    const countPosition = count !== null ? this.beatPosition : null;

    // Volume 0 sounds nothing at all: the synth and drum envelopes ramp
    // exponentially, so their level can't go below a 0.0001 (-80dB) floor,
    // which was audible with the phone turned all the way up (2026-10-13).
    const audible = !silent && this.volume > 0;
    // Sounds start on a whole sample frame (at most half a frame, ~10us, off
    // the grid; nextNoteTime itself stays exact, so the tempo can't drift).
    // A real iPhone recording (2026-10-13, Synth 2, 126 BPM Sub 2) had 2 beats
    // in every 7 ~4dB louder with a slower decay. 22857.14 frames a beat at
    // 48kHz repeats its sub-frame offset every 7 beats, so most likely Safari
    // renders the envelope differently by where between two frames a click
    // starts (Chrome's offline render is flat -- not confirmed in WebKit). On
    // a whole frame every click starts the same way.
    const rate = this.audioContext.sampleRate;
    const soundTime = Math.round(this.nextNoteTime * rate) / rate;

    const cancels: Array<() => void> = [];
    if (!audible) {
      // Nothing to sound, so nothing to commit or cancel.
    } else if (isDrums) {
      for (const hit of groove.hits(countPosition ?? 0, this.subIndex)) {
        const sound = scheduleDrumHit(this.audioContext, soundTime, hit.instrument, this.volume, hit.velocity);
        cancels.push(() => sound.cancel());
      }
    } else {
      const sound = scheduleKitClick(
        this.audioContext,
        soundTime,
        this.clickKit,
        clickRole(isBeatStart, countPosition),
        this.volume,
        this.clickRoleGainsDb,
      );
      cancels.push(() => sound.cancel());
    }

    if (audible) {
      this.committed.push({
        // The grid time, not soundTime: tryApplyEarly matches committed
        // slices against grid times.
        time: this.nextNoteTime,
        cancel: () => cancels.forEach((cancel) => cancel()),
      });
    }

    if (isBeatStart) {
      this.recentBeats.push({
        time: this.nextNoteTime,
        beatNumber: this.beatPosition,
        countPosition: countPosition === null ? null : countPosition + 1,
        soundMode: this.activeSoundMode,
        count,
        subdivision,
        swing,
      });
      if (this.recentBeats.length > this.maxRecentBeats) {
        this.recentBeats.shift();
      }
    }

    this.recentSlices.push({ time: this.nextNoteTime, beatNumber: this.beatPosition, subIndex: this.subIndex });
    if (this.recentSlices.length > this.maxRecentSlices) {
      this.recentSlices.shift();
    }

    debug(`[scheduler] beat ${this.beatPosition} slice ${this.subIndex}/${subCount} @ ${this.nextNoteTime.toFixed(4)}s`);

    const secondsPerBeat = 60 / this.bpm;
    this.nextNoteTime += sliceDurationSeconds(secondsPerBeat, subCount, this.subIndex, swing);

    this.subIndex += 1;
    if (this.subIndex >= subCount) {
      this.subIndex = 0;
      const precedingBeatPosition = this.beatPosition;
      this.advanceBeat(count);
      // nextNoteTime already holds the new beat's start time at this point
      // (incremented above, before this wrap check) -- lets a later change
      // redo this exact decision via tryApplyEarly if that beat hasn't
      // sounded yet, regardless of whether it's been committed to the audio
      // clock.
      this.lastTransitionContext = { precedingBeatPosition, decidedForTime: this.nextNoteTime };
    }
  }

  // Decides the position for the NEXT beat (about to start), applying any
  // queued transition atomically -- called once per beat, right after that
  // beat's last slice has been scheduled. `count` is whatever was active
  // FOR THE BEAT JUST SCHEDULED (before any pending change applies here),
  // i.e. the "current beat position"'s own cycle length, per
  // docs/spec-transitions.md's Count transition rules.
  private advanceBeat(count: CountValue): void {
    if (this.pending === null) {
      const vertexCount = count ?? 1;
      this.beatPosition = (this.beatPosition + 1) % vertexCount;
      return;
    }

    const { from, to } = this.pending;
    const precedingBeatPosition = this.beatPosition;
    this.pending = null;
    // nextNoteTime already holds the start time of the beat this transition
    // is landing on -- see the increment right before the subIndex wrap
    // check in scheduleNextSlice, above. That's also genuinely when it
    // becomes audible: everything already committed before it (including
    // this same beat's own remaining old-pattern slices, for a subdivided
    // beat) plays out unaffected -- see pendingAudible's own comment.
    this.pendingAudible = { from, to, audibleAt: this.nextNoteTime };
    this.applyPlayback(to);

    if (this.pendingLogEntry) {
      this.pendingLogEntry.appliedAt = this.nextNoteTime;
      this.pendingLogEntry.appliedBeatsLater = this.computeAppliedBeatsLater(this.pendingLogEntry, this.nextNoteTime);
      info('[scheduler] queued transition applied', {
        from: this.pendingLogEntry.from,
        to: this.pendingLogEntry.to,
        appliedBeatsLater: this.pendingLogEntry.appliedBeatsLater,
      });
      this.pendingLogEntry = null;
    }

    this.beatPosition = this.resolveTransition(precedingBeatPosition, from, to);
  }

  // How many beat boundaries after the one in progress at request time did
  // this change actually land on -- 1 is the best possible outcome (the very
  // next beat after the one that was already sounding), 2+ means it missed
  // that and landed later still. Anchored to the *in-progress beat's own
  // start* (requestedAt minus how far into that beat the request arrived),
  // not to requestedAt itself: a request arriving late in a beat but still
  // landing on the very next one is a small wall-clock gap (a low ratio to
  // secondsPerBeat on its own), which would otherwise round down to 0 and
  // read as "instant" rather than "on time, one beat later" -- see
  // QueueDebugPanel.
  private computeAppliedBeatsLater(entry: QueueLogEntry, appliedAt: number): number {
    return Math.round(
      (appliedAt - entry.requestedAt) / entry.secondsPerBeatAtRequest + entry.requestedFractionOfBeat,
    );
  }

  // The actual Count/Mode/Groove transition rules (docs/spec-transitions.md)
  // decided from scratch, given only "what cycle position was the beat right
  // before this transition at" and "what's changing" -- shared by advanceBeat
  // (the normal, on-time path) and tryApplyEarly (the surgical cancel path),
  // since both need to make exactly the same decision, just at different
  // moments relative to when the audio clock actually commits a slice.
  private resolveTransition(precedingBeatPosition: number, from: PlaybackSpec, to: PlaybackSpec): number {
    // A Sound Mode switch or a new Drum Groove always restarts the pattern
    // from its beginning, per docs/spec-transitions.md ("must always reset
    // to beat 1... every time").
    const isModeOrGrooveChange =
      to.soundMode !== from.soundMode || (to.soundMode === 'drums' && to.grooveKey !== from.grooveKey);
    if (isModeOrGrooveChange) return 0;

    if (to.soundMode === 'drums') {
      // Groove unchanged (a stray Click-pattern update arrived while in
      // Drums mode, which the UI doesn't actually allow) -- nothing about
      // the active groove's cycle changed, so just continue it normally.
      const vertexCount = DRUM_GROOVES[to.grooveKey].count;
      return (precedingBeatPosition + 1) % vertexCount;
    }

    // A Count change (either direction) always resets to beat 1 too, for the
    // same reason and consistency as the Mode/Groove rule above -- see
    // docs/spec-transitions.md.
    if (to.pattern.count !== from.pattern.count) return 0;

    const vertexCount = to.pattern.count ?? 1;
    return (precedingBeatPosition + 1) % vertexCount;
  }

}

// Standalone (not just a private method) so the Click Sounds picker's audio
// preview (clickPreview.ts) can lay out its own one-shot slice timeline
// using the exact same swing/subdivision math as live playback, without
// needing a whole MetronomeScheduler instance for what's just a fixed,
// non-interactive run of scheduled clicks.
export function sliceDurationSeconds(secondsPerBeat: number, subCount: number, subIndex: number, swing: boolean): number {
  if (subCount === 1) return secondsPerBeat;

  const useSwing = swing && (subCount === 2 || subCount === 4);
  if (!useSwing) return secondsPerBeat / subCount;

  // Long-short pairs (2:1 ratio), one pair per swung beat-pair-of-slices.
  const pairDuration = secondsPerBeat / (subCount / 2);
  const isLong = subIndex % 2 === 0;
  return isLong ? (pairDuration * 2) / 3 : pairDuration / 3;
}
