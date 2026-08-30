import {
  CLICK_PRESETS,
  accentVariant,
  scheduleClick,
  subdivisionVariant,
  type ClickSoundType,
} from './clickSound';

// How often the scheduling loop wakes up on the main thread to top up the
// queue. This can jitter under React/GC load with no effect on audio
// accuracy, since it only decides *when to schedule*, not *when to sound*.
const LOOKAHEAD_MS = 25;

// How far ahead of AudioContext.currentTime we schedule click events. Must
// comfortably exceed LOOKAHEAD_MS (and any realistic main-thread jank) so a
// slow tick never lets a click's start time slip into the past.
const SCHEDULE_AHEAD_SEC = 0.1;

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
export class MetronomeScheduler {
  private readonly audioContext: AudioContext;
  private bpm: number;
  private volume: number;
  private pattern: ClickPattern = DEFAULT_CLICK_PATTERN;
  private soundType: ClickSoundType = 'normal';
  private nextNoteTime = 0;
  private beatNumber = 0;
  private subIndex = 0;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private playing = false;
  private readonly recentBeats: ScheduledBeat[] = [];
  private readonly maxRecentBeats = 8;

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

  setVolume(volume: number): void {
    this.volume = volume;
  }

  setPattern(pattern: ClickPattern): void {
    this.pattern = pattern;
  }

  setSoundType(soundType: ClickSoundType): void {
    this.soundType = soundType;
  }

  getRecentBeats(): readonly ScheduledBeat[] {
    return this.recentBeats;
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    this.beatNumber = 0;
    this.subIndex = 0;
    this.recentBeats.length = 0;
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
    const subCount = this.pattern.subdivision ?? 1;
    const isBeatStart = this.subIndex === 0;
    const countPosition = this.pattern.count !== null ? this.beatNumber % this.pattern.count : null;
    const isAccent = isBeatStart && countPosition === 0;

    const basePreset = CLICK_PRESETS[this.soundType];
    const preset = isAccent ? accentVariant(basePreset) : isBeatStart ? basePreset : subdivisionVariant(basePreset);

    scheduleClick(this.audioContext, this.nextNoteTime, preset, this.volume);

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

    if (import.meta.env?.DEV) {
      console.log(
        `[scheduler] beat ${this.beatNumber} slice ${this.subIndex}/${subCount} @ ${this.nextNoteTime.toFixed(4)}s`,
      );
    }

    const secondsPerBeat = 60 / this.bpm;
    this.nextNoteTime += this.sliceDurationSeconds(secondsPerBeat, subCount, this.subIndex);

    this.subIndex += 1;
    if (this.subIndex >= subCount) {
      this.subIndex = 0;
      this.beatNumber += 1;
    }
  }

  private sliceDurationSeconds(secondsPerBeat: number, subCount: number, subIndex: number): number {
    if (subCount === 1) return secondsPerBeat;

    const useSwing = this.pattern.swing && (subCount === 2 || subCount === 4);
    if (!useSwing) return secondsPerBeat / subCount;

    // Long-short pairs (2:1 ratio), one pair per swung beat-pair-of-slices.
    const pairDuration = secondsPerBeat / (subCount / 2);
    const isLong = subIndex % 2 === 0;
    return isLong ? (pairDuration * 2) / 3 : pairDuration / 3;
  }
}
