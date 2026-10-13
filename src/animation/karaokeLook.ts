// The Bounce animation's (KaraokeAnimation.tsx, stored as Karaoke) tuning.
// Settings > Advanced > Animations > Bounce until locked 2026-10-12 at these
// values (the saved karaokeLook is ignored).
//
// Settled 2026-09-28, so no longer options either: the box always squashes
// (Soft Pulse / Lub-Dub removed); the whole bar always shows (Show All Counts
// -- the one-beat-per-line layout removed, and with it Swing Spacing: items
// are always evenly spaced); the ball always shows with Sub off; items still
// to come are always dimmed (Light Syllables). The Beat Wrap picker (Hop Back
// / Wrap Around; Scrolling Line before that) became wrapThreshold.
export interface KaraokeLook {
  // Wrap-Around Distance (px on screen): a hop that would take the ball left
  // by more than this wraps around instead -- it carries on right, off the
  // edge, and comes in from the left edge onto its target, as if the screen
  // wrapped round. Shorter leftward hops just hop back.
  wrapThreshold: number;
  // Item Gap (design units, before the layout's scale): the space between
  // neighbouring items' edges -- box to syllable, syllable to syllable, and
  // between beats. The syllables are evenly spaced by the widest one the Sub
  // has, so "le li" packs tighter than "(e) & (a)"; a smaller gap can fit more
  // beats on a row, and the layout always picks the rows that make it biggest.
  itemGap: number;
}

export const KARAOKE_LOOK: KaraokeLook = {
  wrapThreshold: 160,
  itemGap: 12,
};
