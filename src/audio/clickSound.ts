export interface ClickSoundPreset {
  frequency: number;
  gain: number;
  duration: number;
}

// Placeholder presets — real sound design for Mellow/Normal/Bright happens
// when the Click Config Sheet is built. "normal" is the only one wired to UI
// for now; the others exist so the scheduler's preset param isn't a lone case.
export const CLICK_PRESETS: Record<'mellow' | 'normal' | 'bright', ClickSoundPreset> = {
  mellow: { frequency: 300, gain: 0.5, duration: 0.09 },
  normal: { frequency: 800, gain: 0.5, duration: 0.06 },
  bright: { frequency: 1800, gain: 0.45, duration: 0.045 },
};

// Schedules a short percussive click at an absolute AudioContext time. Safe
// to call ahead of real time — the gain envelope and oscillator start/stop
// are sample-accurate on the audio rendering thread regardless of when this
// function itself happens to run on the main thread.
export function scheduleClick(
  audioContext: AudioContext,
  time: number,
  preset: ClickSoundPreset,
  masterGain: number,
): void {
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.type = 'sine';
  osc.frequency.value = preset.frequency;

  const peakGain = Math.max(preset.gain * masterGain, 0.0001);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peakGain, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + preset.duration);

  osc.connect(gain);
  gain.connect(audioContext.destination);

  osc.start(time);
  osc.stop(time + preset.duration + 0.02);
}
