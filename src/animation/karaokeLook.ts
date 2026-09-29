// Settings > Advanced > Animations > Karaoke: look options for the Karaoke
// animation (KaraokeAnimation.tsx), on trial from the 2026-09-28 wireframe --
// each pair is built so both can be tried on a device, then the loser removed.
// One persisted object.

// How the ball gets from the last syllable back to the beat's box (whose
// number then changes). 'hop': it hops back left. 'wrap': it keeps going
// right, off the edge, and comes in from the left edge onto the box, as if
// the screen wrapped round. (A 'scroll' option -- the line sliding left under
// the ball -- was removed 2026-09-28 as too hard to follow while playing; a
// saved 'scroll' loads as the default.)
export type KaraokeWrap = 'hop' | 'wrap';

export const KARAOKE_WRAP_OPTIONS: readonly { key: KaraokeWrap; label: string }[] = [
  { key: 'hop', label: 'Hop Back' },
  { key: 'wrap', label: 'Wrap Around' },
];

// With Swing on: syllables evenly spaced (the short ones are italic, in
// parentheses),
// or spaced by their timing (a long one gets twice a short one's room).
export type KaraokeSwingSpacing = 'even' | 'timed';

export const KARAOKE_SWING_SPACING_OPTIONS: readonly { key: KaraokeSwingSpacing; label: string }[] = [
  { key: 'even', label: 'Even' },
  { key: 'timed', label: 'By Timing' },
];

// The box's pump on each beat: one soft pulse, a heartbeat's lub-dub, or a
// squash -- the box flattens under the ball's landing and springs back, as if
// the ball hit it (2026-09-28).
export type KaraokePump = 'soft' | 'lubdub' | 'squash';

export const KARAOKE_PUMP_OPTIONS: readonly { key: KaraokePump; label: string }[] = [
  { key: 'soft', label: 'Soft Pulse' },
  { key: 'lubdub', label: 'Lub-Dub' },
  { key: 'squash', label: 'Squash' },
];

export interface KaraokeLook {
  wrap: KaraokeWrap;
  swingSpacing: KaraokeSwingSpacing;
  pump: KaraokePump;
  // With Sub off: the ball bounces on the box every beat (true), or isn't
  // shown (just the box pumping).
  ballWithSubOff: boolean;
  // Syllables still to come this beat are dimmed, lighting as the ball lands
  // on each. Off: all at full ink.
  lightSyllables: boolean;
}

export const DEFAULT_KARAOKE_LOOK: KaraokeLook = {
  wrap: 'hop',
  swingSpacing: 'even',
  pump: 'squash',
  ballWithSubOff: true,
  lightSyllables: true,
};

export function normalizeKaraokeLook(v: unknown): KaraokeLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_KARAOKE_LOOK };
  for (const key of ['ballWithSubOff', 'lightSyllables'] as const) {
    if (typeof p[key] === 'boolean') out[key] = p[key];
  }
  if (KARAOKE_WRAP_OPTIONS.some((o) => o.key === p.wrap)) out.wrap = p.wrap as KaraokeWrap;
  if (KARAOKE_SWING_SPACING_OPTIONS.some((o) => o.key === p.swingSpacing)) {
    out.swingSpacing = p.swingSpacing as KaraokeSwingSpacing;
  }
  if (KARAOKE_PUMP_OPTIONS.some((o) => o.key === p.pump)) out.pump = p.pump as KaraokePump;
  return out;
}
