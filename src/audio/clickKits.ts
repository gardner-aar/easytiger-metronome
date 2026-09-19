import { accentVariant, subdivisionVariant, type ClickSoundPreset } from './clickSound';
import woodblockBeatUrl from './samples/wb-high.wav?no-inline';

// A Click-Kit is what the user sees as a "Click Sound" (Settings > Click
// Sound): everything needed to sound the three roles a click can have --
//   accent: the downbeat (count position 1, when Count is set)
//   beat:   every other main beat
//   sub:    the offbeat ticks inside a subdivided beat
// Internally "Click-Kit" because a sound is really a set of three; the UI
// label stays "Click Sound".
//
// Two kinds:
//   synth:  oscillator presets, always available, no loading.
//   sample: WAV files decoded once into AudioBuffers (see sampleBank.ts).
//
// Adding a sample kit: drop the files in src/audio/samples/, import each with
// `?no-inline` (Vite would otherwise base64-inline anything under 4KB -- easy
// to hit with a short sub click -- and the file would no longer be a real,
// separately precached asset), add the key to CLICK_KIT_KEYS, and add an
// entry to CLICK_KITS. Authoring spec:
//   - mono, 48kHz, 16-bit WAV, metadata stripped, no DC offset
//   - the transient starts at frame 0 (leading silence makes the click late)
//     with a ~1-2ms attack, matched across a kit's roles so they feel equally
//     on-the-beat
//   - the tail fades to true zero, below about -50dB by ~80-100ms, short
//     enough for the fastest tempo x subdivision
//   - the accent/beat/sub balance is baked into the files: samples play at
//     unity gain, so author roughly accent -6dBFS, beat -8 to -9, sub -13, and
//     match perceived loudness (RMS/LUFS over the first ~50ms) across kits
//   - only `beat` is required; a missing accent/sub is derived from it (see
//     DERIVED_ROLES), which is how a kit can be tried with a single file.
//   - phone speakers roll off below ~400-500Hz, so even a "low" click needs
//     body up in the 500Hz-3kHz range to be heard on a music stand.
export const CLICK_KIT_KEYS = ['synth1', 'synth2', 'woodblock'] as const;
export type ClickKitKey = (typeof CLICK_KIT_KEYS)[number];

export type ClickRole = 'accent' | 'beat' | 'sub';

export const DEFAULT_CLICK_KIT: ClickKitKey = 'synth1';

export interface SynthKit {
  kind: 'synth';
  label: string;
  presets: Record<ClickRole, ClickSoundPreset>;
}

export interface SampleKit {
  kind: 'sample';
  label: string;
  // Only `beat` is required; see DERIVED_ROLES for what a missing role does.
  files: { beat: string; accent?: string; sub?: string };
  // Extra gain (dB) applied to every role of this kit, to level-match kits
  // (or tame a hot export) without re-exporting the WAVs.
  trimDb: number;
}

export type ClickKit = SynthKit | SampleKit;

// How a sample kit plays a role it has no authored file for: the `beat`
// sample re-pitched (playbackRate) and re-leveled. Mirrors the shape of the
// synth kits' derived accent/sub (accentVariant/subdivisionVariant). Kept to
// small pitch shifts -- a sample slowed much further than this turns muddy
// and noticeably longer.
export const DERIVED_ROLES: Record<ClickRole, { rate: number; gain: number }> = {
  accent: { rate: 1.12, gain: 1.3 },
  beat: { rate: 1, gain: 1 },
  sub: { rate: 0.9, gain: 0.55 },
};

const SYNTH1_BEAT: ClickSoundPreset = { frequency: 800, gain: 0.5, duration: 0.06 };

// Same sound as the app's original "Normal" click.
const SYNTH1: SynthKit = {
  kind: 'synth',
  label: 'Synth 1',
  presets: {
    accent: accentVariant(SYNTH1_BEAT),
    beat: SYNTH1_BEAT,
    sub: subdivisionVariant(SYNTH1_BEAT),
  },
};

// The "aggressive" synth: a square wave is buzzier and cuts through more than
// a sine at the same level. A starting point to tune by ear on-device.
const SYNTH2_BEAT: ClickSoundPreset = { frequency: 1200, gain: 0.3, duration: 0.04, waveform: 'square' };

const SYNTH2: SynthKit = {
  kind: 'synth',
  label: 'Synth 2',
  presets: {
    accent: accentVariant(SYNTH2_BEAT),
    beat: SYNTH2_BEAT,
    sub: subdivisionVariant(SYNTH2_BEAT),
  },
};

const WOODBLOCK: SampleKit = {
  kind: 'sample',
  label: 'Woodblock',
  files: { beat: woodblockBeatUrl },
  // wb-high.wav was exported peaking at about -0.1dBFS. Until it's
  // re-exported nearer -8dBFS (see the authoring spec above), -6dB keeps the
  // derived accent's 1.3x boost from clipping.
  trimDb: -6,
};

// Typed Record (not just a list) so adding a key to CLICK_KIT_KEYS without a
// registry entry is a compile error. Picker order follows CLICK_KIT_KEYS.
export const CLICK_KITS: Record<ClickKitKey, ClickKit> = {
  synth1: SYNTH1,
  synth2: SYNTH2,
  woodblock: WOODBLOCK,
};

// What plays when a sample kit is selected but its buffers aren't available
// (still loading, failed to fetch/decode). Never silence: a metronome that
// doesn't click is worse than one that clicks in the wrong voice.
export const FALLBACK_SYNTH_KIT: SynthKit = SYNTH1;
