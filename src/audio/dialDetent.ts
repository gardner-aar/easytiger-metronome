// The BPM Dial's detent sound: a quiet mechanical tick each time the thumb
// lands on an MM value while being turned -- standing in for the haptic
// "click" a PWA can't do. See bpm/dialDetent.ts for when it fires.
//
// Deliberately NOT a metronome sound, so nobody confuses the two:
// - No pitch: a short noise transient plus a damped low "body", never a tone
//   (the synth kits are tonal blips).
// - Mid-band noise (~1.5-2.2kHz), well below the drum hi-hat's bright region.
// - Quiet and very short (~20ms), peaking far under the -6dBFS click samples,
//   so it can't clip when it lands on top of a click and needs no limiter.
//
// Routing: straight to the destination like Tap Tempo's ping -- it's UI
// feedback, not the metronome, so the Filter (outputBus.ts) doesn't apply.
// It shares nothing with the scheduler: its own buffer source, started at
// currentTime, mixed by Web Audio alongside whatever the click train is doing.

export type DialDetentSound = 'off' | 'detent' | 'soft';

export const DIAL_DETENT_SOUND_OPTIONS: readonly { key: DialDetentSound; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'detent', label: 'Detent (tick + thunk)' },
  { key: 'soft', label: 'Soft Tick' },
];

export function isDialDetentSound(v: unknown): v is DialDetentSound {
  return DIAL_DETENT_SOUND_OPTIONS.some(({ key }) => key === v);
}

// Detent Level slider, in dB added to DETENT_BASE_DB (and then scaled by the
// app Volume). Default = -24dBFS peak at full Volume.
export const DETENT_LEVEL_MIN_DB = -24;
export const DETENT_LEVEL_MAX_DB = 0;
export const DEFAULT_DETENT_LEVEL_DB = -12;
const DETENT_BASE_DB = -12;
// A labeled MM tick (the ones with a number) plays the "firm" buffer this
// much louder than the other MM ticks, like a coarse/fine ratchet.
const FIRM_BOOST_DB = 3;

const LENGTH_SEC = 0.025;

interface Recipe {
  // Noise transient through a 2-pole bandpass, decaying with tauClick.
  bandHz: number;
  q: number;
  tauClick: number;
  // Damped sine "body" (0 amplitude = none).
  bodyHz: number;
  tauBody: number;
  bodyAmp: number;
}

const RECIPES: Record<Exclude<DialDetentSound, 'off'>, { light: Recipe; firm: Recipe }> = {
  detent: {
    light: { bandHz: 2200, q: 1.2, tauClick: 0.0005, bodyHz: 440, tauBody: 0.004, bodyAmp: 0.25 },
    firm: { bandHz: 1800, q: 1.2, tauClick: 0.0007, bodyHz: 320, tauBody: 0.006, bodyAmp: 0.35 },
  },
  soft: {
    light: { bandHz: 1600, q: 1.5, tauClick: 0.0006, bodyHz: 0, tauBody: 0, bodyAmp: 0 },
    firm: { bandHz: 1400, q: 1.5, tauClick: 0.0009, bodyHz: 0, tauBody: 0, bodyAmp: 0 },
  },
};

// Seeded so the sound is identical every session (and every offline render).
function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0x100000000) * 2 - 1;
  };
}

// Rendered in plain JS (no OfflineAudioContext round trip), peak-normalized
// to 1 and faded to exactly zero at the end so nothing ever sounds cut off.
export function renderDetent(sampleRate: number, r: Recipe): Float32Array {
  const n = Math.round(LENGTH_SEC * sampleRate);
  const out = new Float32Array(n);
  const rand = seededNoise(12345);
  // RBJ bandpass (constant 0dB peak gain).
  const w0 = (2 * Math.PI * r.bandHz) / sampleRate;
  const alpha = Math.sin(w0) / (2 * r.q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w0)) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const x = rand() * Math.exp(-t / r.tauClick);
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    const body = r.bodyAmp > 0 ? r.bodyAmp * Math.sin(2 * Math.PI * r.bodyHz * t) * Math.exp(-t / r.tauBody) : 0;
    out[i] = y + body;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const fadeStart = Math.floor(n * 0.7);
  for (let i = 0; i < n; i++) {
    const fade = i < fadeStart ? 1 : (n - 1 - i) / (n - 1 - fadeStart);
    out[i] = peak > 0 ? (out[i] / peak) * fade : 0;
  }
  return out;
}

type BufferSet = Record<Exclude<DialDetentSound, 'off'>, { light: AudioBuffer; firm: AudioBuffer }>;
const buffers = new WeakMap<AudioContext, BufferSet>();

function toBuffer(ctx: AudioContext, r: Recipe): AudioBuffer {
  const data = renderDetent(ctx.sampleRate, r);
  const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buffer.getChannelData(0).set(data);
  return buffer;
}

function getBuffers(ctx: AudioContext): BufferSet {
  let set = buffers.get(ctx);
  if (!set) {
    set = {
      detent: { light: toBuffer(ctx, RECIPES.detent.light), firm: toBuffer(ctx, RECIPES.detent.firm) },
      soft: { light: toBuffer(ctx, RECIPES.soft.light), firm: toBuffer(ctx, RECIPES.soft.firm) },
    };
    buffers.set(ctx, set);
  }
  return set;
}

// Plays one detent now. Dropped (not queued) unless the context is already
// running: a suspended context's clock is frozen, so anything started while
// suspended would all fire at once on resume -- a burst of stacked ticks
// (the same trap as clickPreview.ts). BPMDial.tsx's own gesture handlers try to
// resume it (resumeForDetent), so at worst the first drag of a fresh
// session is silent.
export function playDialDetent(
  ctx: AudioContext,
  sound: DialDetentSound,
  firm: boolean,
  levelDb: number,
  volume: number,
  // Only the Settings preview passes this (a few detents in a row, after it
  // has awaited resume). The dial always plays now.
  when = ctx.currentTime,
): void {
  if (sound === 'off' || ctx.state !== 'running' || volume <= 0) return;
  const set = getBuffers(ctx)[sound];
  const source = ctx.createBufferSource();
  source.buffer = firm ? set.firm : set.light;
  const gain = ctx.createGain();
  gain.gain.value = 10 ** ((DETENT_BASE_DB + levelDb + (firm ? FIRM_BOOST_DB : 0)) / 20) * volume;
  source.connect(gain);
  gain.connect(ctx.destination);
  source.start(Math.max(when, ctx.currentTime));
}

// Settings preview: three light detents then a firm one, like turning past
// three MM ticks onto a numbered one. Awaits resume first (a real onClick /
// pointerup) so the timeline isn't computed on a frozen clock -- see the
// CLAUDE.md autoplay notes on clickPreview.ts.
const PREVIEW_GAP_SEC = 0.09;

export function playDialDetentPreview(ctx: AudioContext, sound: DialDetentSound, levelDb: number, volume: number): void {
  const t0 = ctx.currentTime + 0.02;
  for (let i = 0; i < 4; i++) {
    playDialDetent(ctx, sound, i === 3, levelDb, volume, t0 + i * PREVIEW_GAP_SEC);
  }
}
