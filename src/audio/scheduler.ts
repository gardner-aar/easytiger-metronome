import {
  CLICK_PRESETS,
  accentVariant,
  scheduleClick,
  subdivisionVariant,
  type ClickSoundType,
} from './clickSound';
import { DRUM_GROOVES, type DrumGroove, type DrumGrooveKey } from './drumGrooves';
import { scheduleDrumHit } from './drumSounds';

// How often the scheduling loop wakes up on the main thread to top up the
// queue. This can jitter under React/GC load with no effect on audio
// accuracy, since it only decides *when to schedule*, not *when to sound*.
const LOOKAHEAD_MS = 25;

// How far ahead of AudioContext.currentTime we schedule click events. Must
// comfortably exceed LOOKAHEAD_MS (and any realistic main-thread jank) so a
// slow tick never lets a click's start time slip into the past.
const SCHEDULE_AHEAD_SEC = 0.1;

export type SoundMode = 'click' | 'drums';

export type CountValue = 2 | 3 | 4 | null;
export type SubdivisionValue = 2 | 3 | 4 | null;

export interface ClickPattern {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

export const DEFAULT_CLICK_PATTERN: ClickPattern = { count: null, subdivision: null, swing: false };

export interface ScheduledBeat {
  time: number;
  beatNumber: number;
  // 1-indexed position within the count cycle (e.g. 1..4), or null if
  // Count is off. For the Pendulum's count-number display (not wired yet).
  countPosition: number | null;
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
export class MetronomeScheduler {
  private readonly audioContext: AudioContext;
  private bpm: number;
  private volume: number;
  private soundMode: SoundMode = 'click';
  private pattern: ClickPattern = DEFAULT_CLICK_PATTERN;
  private soundType: ClickSoundType = 'normal';
  private groove: DrumGroove = DRUM_GROOVES.popRock;
  private nextNoteTime = 0;
  private beatNumber = 0;
  private subIndex = 0;
  // The subdivision/swing in effect for the beat currently being scheduled --
  // see scheduleNextSlice's beat-boundary snapshot.
  private activeSubCount = 1;
  private activeSwing = false;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private playing = false;
  private readonly recentBeats: ScheduledBeat[] = [];
  private readonly maxRecentBeats = 8;
  private readonly recentSlices: ScheduledSlice[] = [];
  // Covers a full beat's worth of sub-ticks at the finest Subdivision (4)
  // plus headroom, so the grid animation always has both the currently
  // sounding slice and its predecessor available.
  private readonly maxRecentSlices = 16;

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

  setVolume(volume: number): void {
    this.volume = volume;
  }

  setSoundMode(soundMode: SoundMode): void {
    this.soundMode = soundMode;
  }

  setPattern(pattern: ClickPattern): void {
    this.pattern = pattern;
  }

  setSoundType(soundType: ClickSoundType): void {
    this.soundType = soundType;
  }

  setGroove(grooveKey: DrumGrooveKey): void {
    this.groove = DRUM_GROOVES[grooveKey];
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
    this.beatNumber = 0;
    this.subIndex = 0;
    this.recentBeats.length = 0;
    this.recentSlices.length = 0;
    // Small head start so the first click has a moment to actually get
    // scheduled before its start time arrives.
    this.nextNoteTime = this.audioContext.currentTime + 0.05;
    this.tick();
  }

  stop(): void {
    this.playing = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private readonly tick = (): void => {
    if (!this.playing) return;

    while (this.nextNoteTime < this.audioContext.currentTime + SCHEDULE_AHEAD_SEC) {
      this.scheduleNextSlice();
    }

    this.timerId = setTimeout(this.tick, LOOKAHEAD_MS);
  };

  private scheduleNextSlice(): void {
    const isDrums = this.soundMode === 'drums';
    const count = isDrums ? this.groove.count : this.pattern.count;

    // Subdivision/swing are snapshotted once per beat (when subIndex resets
    // to 0), not re-read on every slice. A Subdivision/Swing change made via
    // setPattern() mid-beat now only takes effect starting with the NEXT
    // beat -- re-reading them per-slice (the previous behavior) could pair
    // an in-flight subIndex, assigned under the OLD subdivision's counting
    // scheme, with the NEW subCount for both the wrap check below and
    // sliceDurationSeconds's duration math, shifting the next beat boundary
    // early or late by up to a slice's worth of time (an audible tempo
    // hiccup for one beat) -- this is the audio-timing bug fixed here.
    if (this.subIndex === 0) {
      this.activeSubCount = (isDrums ? this.groove.subdivision : this.pattern.subdivision) ?? 1;
      this.activeSwing = isDrums ? this.groove.swing : this.pattern.swing;
    }
    const subCount = this.activeSubCount;
    const swing = this.activeSwing;

    const isBeatStart = this.subIndex === 0;
    const countPosition = count !== null ? this.beatNumber % count : null;

    if (isDrums) {
      for (const hit of this.groove.hits(countPosition ?? 0, this.subIndex)) {
        scheduleDrumHit(this.audioContext, this.nextNoteTime, hit.instrument, this.volume, hit.velocity);
      }
    } else {
      const isAccent = isBeatStart && countPosition === 0;
      const basePreset = CLICK_PRESETS[this.soundType];
      const preset = isAccent ? accentVariant(basePreset) : isBeatStart ? basePreset : subdivisionVariant(basePreset);
      scheduleClick(this.audioContext, this.nextNoteTime, preset, this.volume);
    }

    if (isBeatStart) {
      this.recentBeats.push({
        time: this.nextNoteTime,
        beatNumber: this.beatNumber,
        countPosition: countPosition === null ? null : countPosition + 1,
      });
      if (this.recentBeats.length > this.maxRecentBeats) {
        this.recentBeats.shift();
      }
    }

    this.recentSlices.push({ time: this.nextNoteTime, beatNumber: this.beatNumber, subIndex: this.subIndex });
    if (this.recentSlices.length > this.maxRecentSlices) {
      this.recentSlices.shift();
    }

    if (import.meta.env?.DEV) {
      console.log(
        `[scheduler] beat ${this.beatNumber} slice ${this.subIndex}/${subCount} @ ${this.nextNoteTime.toFixed(4)}s`,
      );
    }

    const secondsPerBeat = 60 / this.bpm;
    this.nextNoteTime += this.sliceDurationSeconds(secondsPerBeat, subCount, this.subIndex, swing);

    this.subIndex += 1;
    if (this.subIndex >= subCount) {
      this.subIndex = 0;
      this.beatNumber += 1;
    }
  }

  private sliceDurationSeconds(secondsPerBeat: number, subCount: number, subIndex: number, swing: boolean): number {
    if (subCount === 1) return secondsPerBeat;

    const useSwing = swing && (subCount === 2 || subCount === 4);
    if (!useSwing) return secondsPerBeat / subCount;

    // Long-short pairs (2:1 ratio), one pair per swung beat-pair-of-slices.
    const pairDuration = secondsPerBeat / (subCount / 2);
    const isLong = subIndex % 2 === 0;
    return isLong ? (pairDuration * 2) / 3 : pairDuration / 3;
  }
}
