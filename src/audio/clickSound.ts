import { getOutputBus } from './outputBus';

// One synthesized click. Which presets a Click-Kit uses for its accent/beat/
// sub roles lives in clickKits.ts; this file only knows how to play one.
export interface ClickSoundPreset {
  frequency: number;
  gain: number;
  duration: number;
  // Defaults to 'sine'. Only a synth Click-Kit that wants a harsher timbre
  // (see Synth 2 in clickKits.ts) sets this.
  waveform?: OscillatorType;
  // Seconds to ramp up to peak level. Defaults to 3ms; a shorter attack reads
  // as a sharper, more present transient.
  attack?: number;
  // Optional extra layers, all sample-accurate on the audio thread like the
  // main tone (see scheduleClick). Each exists to make a click cut through a
  // loud room without being fatiguing: a sharp broadband start, a partial
  // that doesn't fuse with musical (harmonic) sounds, and a filter to shape
  // whatever edge those add.
  //
  // A second oscillator at `ratio` times the main frequency, with its own
  // waveform (default: same as the main) and level relative to the main tone.
  partial?: { ratio: number; gain: number; waveform?: OscillatorType };
  // A short band-passed noise burst at the very start. `gain` is relative to
  // the preset's gain; `duration` is seconds (keep it under ~30ms).
  noise?: { gain: number; duration: number; frequency: number; q: number };
  // Filter applied to the tonal layers (not the noise burst, which has its
  // own band-pass).
  filter?: { type: 'lowpass' | 'bandpass'; frequency: number; q: number };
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
// clean. Both schedulers' cancel() therefore only act while the sound is still
// ahead of audioContext.currentTime; a sound that has already started is left
// to finish, since stopping it would cut it off abruptly (an audible pop).
export interface CancelableSound {
  cancel(): void;
}

// One shared white-noise buffer per AudioContext, built lazily and reused by
// every click that has a noise layer -- created synchronously here so the
// scheduler's hot path never awaits anything. Filled from a fixed-seed PRNG so
// the burst is the identical waveform on every click (and every session)
// instead of a slightly different hiss each time.
const NOISE_BUFFER_SEC = 0.05;
const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function getNoiseBuffer(audioContext: AudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(audioContext);
  if (!buffer) {
    buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * NOISE_BUFFER_SEC), audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x9e3779b9;
    for (let i = 0; i < data.length; i++) {
      // mulberry32
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      data[i] = ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
    }
    noiseBuffers.set(audioContext, buffer);
  }
  return buffer;
}

// Schedules a short percussive click at an absolute AudioContext time. Safe
// to call ahead of real time — the gain envelope and oscillator start/stop
// are sample-accurate on the audio rendering thread regardless of when this
// function itself happens to run on the main thread.
//
// `output` is where the click connects; it defaults to the shared output chain
// (outputBus.ts, which carries the Filter control). Only Tap Tempo's ping
// overrides it.
export function scheduleClick(
  audioContext: AudioContext,
  time: number,
  preset: ClickSoundPreset,
  masterGain: number,
  output: AudioNode = getOutputBus(audioContext),
): CancelableSound {
  const sources: AudioScheduledSourceNode[] = [];
  const peakGain = Math.max(preset.gain * masterGain, 0.0001);

  // Tonal layers -> [filter] -> envelope -> destination.
  const envelope = audioContext.createGain();
  envelope.gain.setValueAtTime(0.0001, time);
  envelope.gain.exponentialRampToValueAtTime(peakGain, time + (preset.attack ?? 0.003));
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + preset.duration);
  envelope.connect(output);

  let tonalInput: AudioNode = envelope;
  if (preset.filter) {
    const filter = audioContext.createBiquadFilter();
    filter.type = preset.filter.type;
    filter.frequency.value = preset.filter.frequency;
    filter.Q.value = preset.filter.q;
    filter.connect(envelope);
    tonalInput = filter;
  }

  const addTone = (frequency: number, waveform: OscillatorType, output: AudioNode) => {
    const osc = audioContext.createOscillator();
    osc.type = waveform;
    osc.frequency.value = frequency;
    osc.connect(output);
    osc.start(time);
    osc.stop(time + preset.duration + 0.02);
    sources.push(osc);
  };

  const waveform = preset.waveform ?? 'sine';
  addTone(preset.frequency, waveform, tonalInput);
  if (preset.partial) {
    const partialGain = audioContext.createGain();
    partialGain.gain.value = preset.partial.gain;
    partialGain.connect(tonalInput);
    addTone(preset.frequency * preset.partial.ratio, preset.partial.waveform ?? waveform, partialGain);
  }

  if (preset.noise) {
    const { gain, duration, frequency, q } = preset.noise;
    const noise = audioContext.createBufferSource();
    noise.buffer = getNoiseBuffer(audioContext);
    const bandpass = audioContext.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = frequency;
    bandpass.Q.value = q;
    const noiseEnvelope = audioContext.createGain();
    noiseEnvelope.gain.setValueAtTime(0.0001, time);
    noiseEnvelope.gain.exponentialRampToValueAtTime(Math.max(peakGain * gain, 0.0001), time + 0.0005);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    noise.connect(bandpass);
    bandpass.connect(noiseEnvelope);
    noiseEnvelope.connect(output);
    noise.start(time);
    noise.stop(time + duration + 0.02);
    sources.push(noise);
  }

  // Only cancel a click that hasn't started: stop() on one that's already
  // sounding would cut it off mid-envelope (an audible pop), and the
  // scheduler's committed list is pruned lazily, so Stop can still reach a
  // click that just began. Let that one finish on its own -- every source
  // above already has its own stop time.
  return {
    cancel: () => {
      if (audioContext.currentTime < time) sources.forEach((source) => source.stop());
    },
  };
}

// Tap Tempo's own click, always on, distinct from every Click-Kit (see
// clickKits.ts) -- a high, piercing sine "ping" specifically so it's audible
// over whatever external audio the user is tapping along to (a live
// performer, a track), which by definition tap tempo exists to match. Not
// part of any Click-Kit -- it always sounds the same regardless of which
// Click Sound is selected, and never depends on a sample having loaded.
export const TAP_CLICK_PRESET: ClickSoundPreset = { frequency: 3000, gain: 0.6, duration: 0.05 };

// The ping pre-rendered once per context, envelope baked in, at peak 1.
const tapClickBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function tapClickBuffer(audioContext: BaseAudioContext): AudioBuffer {
  let buffer = tapClickBuffers.get(audioContext);
  if (buffer) return buffer;
  const { frequency, duration } = TAP_CLICK_PRESET;
  const attack = TAP_CLICK_PRESET.attack ?? 0.003;
  const rate = audioContext.sampleRate;
  buffer = audioContext.createBuffer(1, Math.ceil(duration * rate), rate);
  const data = buffer.getChannelData(0);
  const floor = 0.0001;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    // The same exponential attack/decay scheduleClick automates.
    const env = t < attack ? floor * (1 / floor) ** (t / attack) : floor ** ((t - attack) / (duration - attack));
    data[i] = env * Math.sin(2 * Math.PI * frequency * t);
  }
  tapClickBuffers.set(audioContext, buffer);
  return buffer;
}

// Fires immediately rather than through MetronomeScheduler -- a tap's
// feedback click isn't part of the tempo-locked click train, it just needs
// to sound the instant the button is pressed.
//
// A pre-rendered buffer started "now" (start() with no time), not
// scheduleClick() at currentTime: the main thread's currentTime can already
// be behind the audio thread's render position (Safari updates it coarsely),
// so an oscillator scheduled "at currentTime" started late while its gain
// envelope ran on schedule -- the attack was already over and the sine
// jumped in at full level, an audible pop on roughly 1 tap in 5-10 on an
// iPhone. A buffer always plays from its first sample, envelope intact,
// whenever it actually starts.
// `destination`: the Session Lab's "Tap ping through output chain" test only.
export function playTapClick(
  audioContext: AudioContext,
  masterGain: number,
  destination: AudioNode = audioContext.destination,
): void {
  const source = audioContext.createBufferSource();
  source.buffer = tapClickBuffer(audioContext);
  const gain = audioContext.createGain();
  // No floor (unlike scheduleClick's exponential envelope): volume 0 is silent.
  gain.gain.value = TAP_CLICK_PRESET.gain * masterGain;
  source.connect(gain);
  // Straight to the destination, not the shared output chain: the Filter is a
  // listener preference for the metronome's own sound, and this ping has to
  // stay piercing regardless (see TAP_CLICK_PRESET).
  gain.connect(destination);
  source.start();
}
