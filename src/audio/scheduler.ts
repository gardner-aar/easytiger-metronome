import { CLICK_PRESETS, scheduleClick } from './clickSound';

// How often the scheduling loop wakes up on the main thread to top up the
// queue. This can jitter under React/GC load with no effect on audio
// accuracy, since it only decides *when to schedule*, not *when to sound*.
const LOOKAHEAD_MS = 25;

// How far ahead of AudioContext.currentTime we schedule click events. Must
// comfortably exceed LOOKAHEAD_MS (and any realistic main-thread jank) so a
// slow tick never lets a click's start time slip into the past.
const SCHEDULE_AHEAD_SEC = 0.1;

export interface ScheduledBeat {
  time: number;
  beatNumber: number;
}

// Lookahead scheduler per CLAUDE.md: runs on a setTimeout loop but schedules
// actual sound events on the AudioContext clock, so audio timing is immune
// to render cost, GC pauses, etc. This is the "acceptable fallback" tier —
// an AudioWorklet-based scheduler is the eventual upgrade, same public API.
export class MetronomeScheduler {
  private readonly audioContext: AudioContext;
  private bpm: number;
  private volume: number;
  private nextNoteTime = 0;
  private beatNumber = 0;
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

  getRecentBeats(): readonly ScheduledBeat[] {
    return this.recentBeats;
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    this.beatNumber = 0;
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
      this.scheduleNote(this.nextNoteTime, this.beatNumber);
      const secondsPerBeat = 60 / this.bpm;
      this.nextNoteTime += secondsPerBeat;
      this.beatNumber += 1;
    }

    this.timerId = setTimeout(this.tick, LOOKAHEAD_MS);
  };

  private scheduleNote(time: number, beatNumber: number): void {
    scheduleClick(this.audioContext, time, CLICK_PRESETS.normal, this.volume);

    this.recentBeats.push({ time, beatNumber });
    if (this.recentBeats.length > this.maxRecentBeats) {
      this.recentBeats.shift();
    }

    if (import.meta.env.DEV) {
      console.log(
        `[scheduler] beat ${beatNumber} @ ${time.toFixed(4)}s (now ${this.audioContext.currentTime.toFixed(4)}s)`,
      );
    }
  }
}
