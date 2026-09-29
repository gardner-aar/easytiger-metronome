// Settings > Advanced > Animations > Karaoke: the Karaoke animation's
// (KaraokeAnimation.tsx) tuning, one persisted object.
//
// Settled 2026-09-28, so no longer options (saved values ignored): the box
// always squashes (Soft Pulse / Lub-Dub removed); the whole bar always shows
// (Show All Counts -- the one-beat-per-line layout removed, and with it Swing
// Spacing: items are always evenly spaced); the ball always shows with Sub
// off; items still to come are always dimmed (Light Syllables). The Beat Wrap
// picker (Hop Back / Wrap Around; Scrolling Line before that) became
// wrapThreshold.

// Wrap-Around Distance (px on screen): a hop that would take the ball left by
// more than this wraps around instead -- it carries on right, off the edge,
// and comes in from the left edge onto its target, as if the screen wrapped
// round. Shorter leftward hops just hop back. 0 = always wrap; the maximum =
// never (always hop back).
export const KARAOKE_WRAP_THRESHOLD_RANGE = { min: 0, max: 400, step: 10 };

export interface KaraokeLook {
  wrapThreshold: number;
}

export const DEFAULT_KARAOKE_LOOK: KaraokeLook = {
  wrapThreshold: 160,
};

export function normalizeKaraokeLook(v: unknown): KaraokeLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_KARAOKE_LOOK };
  const r = KARAOKE_WRAP_THRESHOLD_RANGE;
  const t = p.wrapThreshold;
  if (typeof t === 'number' && Number.isFinite(t) && t >= r.min && t <= r.max) out.wrapThreshold = t;
  return out;
}
