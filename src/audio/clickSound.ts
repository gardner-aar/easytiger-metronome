// One synthesized click. Which presets a Click-Kit uses for its accent/beat/
// sub roles lives in clickKits.ts; this file only knows how to play one.
export interface ClickSoundPreset {
  frequency: number;
  gain: number;
  duration: number;
  // Defaults to 'sine'. Only a synth Click-Kit that wants a harsher timbre
  // (see Synth 2 in clickKits.ts) sets this.
  waveform?: OscillatorType;
}

// Derived variants so a synth Click-Kit gets consistent accent/subdivision
// treatment without a separate hardcoded preset per role. Pitch scale
// (highest to lowest): accent (downbeat, count position 1) > base (other
// main beat clicks) > subdivision (offbeat ticks within a subdivided beat).
export function accentVariant(preset: ClickSoundPreset): ClickSoundPreset {
  return {
    ...preset,
    frequency: preset.frequency * 1.15,
    gain: Math.min(1, preset.gain * 1.3),
  };
}

export function subdivisionVariant(preset: ClickSoundPreset): ClickSoundPreset {
  return {
    ...preset,
    frequency: preset.frequency * 0.7,
    gain: preset.gain * 0.55,
    duration: preset.duration * 0.8,
  };
}

// Returned by every schedule* function so a caller can cancel a sound before
// it starts. Per AudioScheduledSourceNode.stop()'s spec (a stop time before
// the node's start time means it never plays at all -- see
// https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/stop),
// calling cancel() any time before the sound's scheduled start is silent and
// clean. Calling it on a sound that has already started sounding instead
// cuts it off abruptly (an audible pop) -- only cancel sounds still ahead of
// audioContext.currentTime.
export interface CancelableSound {
  cancel(): void;
}

// Schedules a short percussive click at an absolute AudioContext time. Safe
// to call ahead of real time — the gain envelope and oscillator start/stop
// are sample-accurate on the audio rendering thread regardless of when this
// function itself happens to run on the main thread.
export function scheduleClick(
  audioContext: AudioContext,
  time: number,
  preset: ClickSoundPreset,
  masterGain: number,
): CancelableSound {
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.type = preset.waveform ?? 'sine';
  osc.frequency.value = preset.frequency;

  const peakGain = Math.max(preset.gain * masterGain, 0.0001);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peakGain, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + preset.duration);

  osc.connect(gain);
  gain.connect(audioContext.destination);

  osc.start(time);
  osc.stop(time + preset.duration + 0.02);

  return { cancel: () => osc.stop() };
}

// Tap Tempo's own click, always on, distinct from every Click-Kit (see
// clickKits.ts) -- a high, piercing sine "ping" specifically so it's audible
// over whatever external audio the user is tapping along to (a live
// performer, a track), which by definition tap tempo exists to match. Not
// part of any Click-Kit -- it always sounds the same regardless of which
// Click Sound is selected, and never depends on a sample having loaded.
export const TAP_CLICK_PRESET: ClickSoundPreset = { frequency: 3000, gain: 0.6, duration: 0.05 };

// Fires immediately (audioContext.currentTime) rather than through
// MetronomeScheduler -- a tap's feedback click isn't part of the tempo-
// locked click train, it just needs to sound the instant the button is
// pressed.
export function playTapClick(audioContext: AudioContext, masterGain: number): void {
  scheduleClick(audioContext, audioContext.currentTime, TAP_CLICK_PRESET, masterGain);
}
