import type { CancelableSound } from './clickSound';

export type DrumSoundType = 'kick' | 'snare' | 'hihat' | 'ride';

// Web Audio has no built-in noise source, so synthesize one buffer per
// context and reuse it (via a fresh AudioBufferSourceNode each hit, since
// those are single-use) for every noise-based instrument.
const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function getNoiseBuffer(audioContext: AudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(audioContext);
  if (!buffer) {
    buffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(audioContext, buffer);
  }
  return buffer;
}

// Schedules one drum hit at an absolute AudioContext time, same
// schedule-ahead-of-time safety as scheduleClick (see clickSound.ts).
export function scheduleDrumHit(
  audioContext: AudioContext,
  time: number,
  instrument: DrumSoundType,
  masterGain: number,
  velocity = 1,
): CancelableSound {
  const gainAmount = masterGain * velocity;
  switch (instrument) {
    case 'kick':
      return scheduleKick(audioContext, time, gainAmount);
    case 'snare':
      return scheduleSnare(audioContext, time, gainAmount);
    case 'hihat':
      return scheduleHiHat(audioContext, time, gainAmount);
    case 'ride':
      return scheduleRide(audioContext, time, gainAmount);
  }
}

function scheduleKick(ctx: AudioContext, time: number, gainAmount: number): CancelableSound {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, time);
  osc.frequency.exponentialRampToValueAtTime(45, time + 0.1);

  const peak = Math.max(gainAmount, 0.0001);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak, time + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.2);

  return { cancel: () => osc.stop() };
}

function scheduleSnare(ctx: AudioContext, time: number, gainAmount: number): CancelableSound {
  const peak = Math.max(gainAmount, 0.0001);

  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.value = 1800;
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, time);
  noiseGain.gain.exponentialRampToValueAtTime(peak, time + 0.003);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + 0.13);

  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = 190;
  oscGain.gain.setValueAtTime(0.0001, time);
  oscGain.gain.exponentialRampToValueAtTime(peak * 0.6, time + 0.002);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.09);

  return { cancel: () => { noise.stop(); osc.stop(); } };
}

function scheduleHiHat(ctx: AudioContext, time: number, gainAmount: number): CancelableSound {
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 7000;
  const gain = ctx.createGain();

  const peak = Math.max(gainAmount, 0.0001);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak * 0.6, time + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + 0.04);

  return { cancel: () => noise.stop() };
}

function scheduleRide(ctx: AudioContext, time: number, gainAmount: number): CancelableSound {
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 6000;
  filter.Q.value = 0.7;
  const gain = ctx.createGain();

  const peak = Math.max(gainAmount, 0.0001);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak * 0.5, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + 0.26);

  return { cancel: () => noise.stop() };
}
