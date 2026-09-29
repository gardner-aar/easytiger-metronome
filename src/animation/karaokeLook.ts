// Settings > Advanced > Animations > Karaoke: look options for the Karaoke
// animation (KaraokeAnimation.tsx), on trial from the 2026-09-28 wireframes --
// built so the choices can be tried on a device, then the losers removed.
// One persisted object.
//
// Settled, so no longer options (saved values ignored): the box's pump is
// always Squash (Soft Pulse and Lub-Dub removed 2026-09-28), and the Beat Wrap
// picker (Hop Back / Wrap Around; Scrolling Line before that) became
// wrapThreshold below.

// With Swing on: syllables evenly spaced (the short ones are italic, in
// parentheses), or spaced by their timing (a long one gets twice a short one's
// room). Single-line layout only; Show All Counts is always even.
export type KaraokeSwingSpacing = 'even' | 'timed';

export const KARAOKE_SWING_SPACING_OPTIONS: readonly { key: KaraokeSwingSpacing; label: string }[] = [
  { key: 'even', label: 'Even' },
  { key: 'timed', label: 'By Timing' },
];

// Wrap-Around Distance (px on screen): a hop that would take the ball left by
// more than this wraps around instead -- it carries on right, off the edge,
// and comes in from the left edge onto its target, as if the screen wrapped
// round. Shorter leftward hops just hop back. 0 = always wrap; the maximum =
// never (always hop back).
export const KARAOKE_WRAP_THRESHOLD_RANGE = { min: 0, max: 400, step: 10 };

export interface KaraokeLook {
  swingSpacing: KaraokeSwingSpacing;
  wrapThreshold: number;
  // With Count 2+: the whole bar -- every count box and its syllables --
  // laid out in centered rows, the ball bouncing through it. The Beat Counter
  // hides while it's showing (the same information).
  showAllCounts: boolean;
  // With Sub off: the ball bounces on the box every beat (true), or isn't
  // shown (just the box squashing).
  ballWithSubOff: boolean;
  // Items still to come are dimmed, lighting as the ball lands on each.
  // Off: all at full ink.
  lightSyllables: boolean;
}

export const DEFAULT_KARAOKE_LOOK: KaraokeLook = {
  swingSpacing: 'even',
  wrapThreshold: 160,
  showAllCounts: false,
  ballWithSubOff: true,
  lightSyllables: true,
};

export function normalizeKaraokeLook(v: unknown): KaraokeLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_KARAOKE_LOOK };
  for (const key of ['showAllCounts', 'ballWithSubOff', 'lightSyllables'] as const) {
    if (typeof p[key] === 'boolean') out[key] = p[key];
  }
  if (KARAOKE_SWING_SPACING_OPTIONS.some((o) => o.key === p.swingSpacing)) {
    out.swingSpacing = p.swingSpacing as KaraokeSwingSpacing;
  }
  const r = KARAOKE_WRAP_THRESHOLD_RANGE;
  const t = p.wrapThreshold;
  if (typeof t === 'number' && Number.isFinite(t) && t >= r.min && t <= r.max) out.wrapThreshold = t;
  return out;
}
