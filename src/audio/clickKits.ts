import { accentVariant, subdivisionVariant, type ClickSoundPreset } from './clickSound';
import woodAccentUrl from './samples/wood-act.wav?no-inline';
import woodBeatUrl from './samples/wood-main.wav?no-inline';
import woodSubUrl from './samples/wood-sub.wav?no-inline';
import metalAccentUrl from './samples/metal-act.wav?no-inline';
import metalBeatUrl from './samples/metal-main.wav?no-inline';
import metalSubUrl from './samples/metal-sub.wav?no-inline';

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
// Adding a sample kit: export <kit>-act.wav / <kit>-main.wav / <kit>-sub.wav
// into samples-src/ (note the source and license in its SOURCES.md; it must
// allow redistribution) and run `npm run samples` -- that trims,
// fades and levels them into src/audio/samples/ (scripts/processSamples.ts has
// the details and the tunable settings). Then import each processed file here
// with `?no-inline` (Vite would otherwise base64-inline anything under 4KB --
// easy to hit with a short sub click -- and the file would no longer be a
// real, separately precached asset), add the key to CLICK_KIT_KEYS, and add
// an entry to CLICK_KITS. What the script enforces:
//   - mono, 48kHz, 16-bit WAV, metadata stripped, no DC offset
//   - the click starts at the very start of the file (leading silence makes
//     it play late), the same way for every role so they feel equally
//     on-the-beat
//   - the tail decays naturally and ends on a fade to true zero. It is never
//     shortened to fit a tempo: a click cut off while still audible is
//     fatiguing over a long session
//   - every file in a kit peaks at the same level (-1.3dBFS; Cowbell -5.3,
//     which sounds louder at the same peak). The accent/beat/sub balance
//     is set by ear with Settings > Advanced > Click Sound Levels (ClickRole
//     gains, applied at play time) and kit-to-kit loudness with `trimDb`, so
//     re-balancing never means re-exporting
//   - only `beat` is required; a missing accent/sub is derived from it (see
//     DERIVED_ROLES), which is how a kit can be tried with a single file.
//   - phone speakers roll off below ~400-500Hz, so even a "low" click needs
//     body up in the 500Hz-3kHz range to be heard on a music stand.
export const CLICK_KIT_KEYS = ['synth1', 'synth2', 'wood', 'metal'] as const;
export type ClickKitKey = (typeof CLICK_KIT_KEYS)[number];

export type ClickRole = 'accent' | 'beat' | 'sub';

export const DEFAULT_CLICK_KIT: ClickKitKey = 'synth1';

// Settings > Advanced > Click Sound Levels: a per-role gain (dB) on top of
// the sample kits' files, for balancing accent/beat/sub by ear. Woodblock
// is as loud as it goes without clipping at 0dB (peaks at -1.3dBFS) and
// Cowbell has about 4dB to spare, so a bigger boost can clip at full volume.
// Sample kits only; the synth kits' balance lives in their presets.
export type ClickRoleGainsDb = Record<ClickRole, number>;
export const DEFAULT_CLICK_ROLE_GAINS_DB: ClickRoleGainsDb = { accent: 0, beat: 0, sub: 0 };
export const CLICK_ROLE_GAIN_MIN_DB = -18;
export const CLICK_ROLE_GAIN_MAX_DB = 6;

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

// The "aggressive" synth, built to cut through a loud room without being
// fatiguing: two square oscillators a non-musical ratio apart (the
// 808-cowbell recipe, ~540/800Hz) so it doesn't blend into a band's harmonic
// sounds, band-passed around 2.6kHz, plus a brief noise burst for a sharp
// attack. The noise is kept low -- more than this reads as dirty. Tuned by
// ear on-device (chosen from A/B candidates). Note it measures about 5-6dB
// below Synth 1 by RMS (its energy is narrower and shorter), so raise `gain`
// if it needs more level rather than adding more noise.
const SYNTH2_BEAT: ClickSoundPreset = {
  frequency: 620,
  gain: 0.5,
  duration: 0.035,
  waveform: 'square',
  attack: 0.001,
  partial: { ratio: 1.48, gain: 1 },
  filter: { type: 'bandpass', frequency: 2600, q: 1 },
  noise: { gain: 0.35, duration: 0.004, frequency: 3500, q: 1 },
};

const SYNTH2: SynthKit = {
  kind: 'synth',
  label: 'Synth 2',
  presets: {
    accent: accentVariant(SYNTH2_BEAT),
    beat: SYNTH2_BEAT,
    sub: subdivisionVariant(SYNTH2_BEAT),
  },
};

// Levels are matched by ear across kits with trimDb, starting at 0: the
// files are all peak-normalized to the same level, which isn't the same thing
// as sounding equally loud.
const WOOD: SampleKit = {
  kind: 'sample',
  label: 'Woodblock',
  files: { accent: woodAccentUrl, beat: woodBeatUrl, sub: woodSubUrl },
  trimDb: 0,
};

const METAL: SampleKit = {
  kind: 'sample',
  label: 'Cowbell',
  files: { accent: metalAccentUrl, beat: metalBeatUrl, sub: metalSubUrl },
  trimDb: 0,
};

// Typed Record (not just a list) so adding a key to CLICK_KIT_KEYS without a
// registry entry is a compile error. Picker order follows CLICK_KIT_KEYS.
export const CLICK_KITS: Record<ClickKitKey, ClickKit> = {
  synth1: SYNTH1,
  synth2: SYNTH2,
  wood: WOOD,
  metal: METAL,
};

// What plays when a sample kit is selected but its buffers aren't available
// (still loading, failed to fetch/decode). Never silence: a metronome that
// doesn't click is worse than one that clicks in the wrong voice.
export const FALLBACK_SYNTH_KIT: SynthKit = SYNTH1;
export const FALLBACK_SYNTH_KEY: ClickKitKey = 'synth1';
