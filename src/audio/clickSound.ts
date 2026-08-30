export interface ClickSoundPreset {
  frequency: number;
  gain: number;
  duration: number;
}

export type ClickSoundType = 'mellow' | 'normal' | 'bright';

export const CLICK_PRESETS: Record<ClickSoundType, ClickSoundPreset> = {
  mellow: { frequency: 300, gain: 0.5, duration: 0.09 },
  normal: { frequency: 800, gain: 0.5, duration: 0.06 },
  bright: { frequency: 1800, gain: 0.45, duration: 0.045 },
};

// Derived variants so every sound type gets consistent accent/subdivision
// treatment without a separate hardcoded preset table per type. Pitch scale
// (highest to lowest): accent (downbeat, count position 1) > base (other
// main beat clicks) > subdivision (offbeat ticks within a subdivided beat).
export function accentVariant(preset: ClickSoundPreset): ClickSoundPreset {
  return {
    frequency: preset.frequency * 1.15,
    gain: Math.min(1, preset.gain * 1.3),
    duration: preset.duration,
  };
}

export function subdivisionVariant(preset: ClickSoundPreset): ClickSoundPreset {
  return {
    frequency: preset.frequency * 0.7,
    gain: preset.gain * 0.55,
    duration: preset.duration * 0.8,
  };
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
