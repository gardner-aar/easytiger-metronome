// The "now playing" bars beside a Sound sheet row whose preview is playing
// (useSoundPreview.ts). Plain HTML spans, not SVG: each bar scales from its
// bottom edge, and iOS Safari mishandles transform-origin on SVG elements
// (CLAUDE.md "animation sync"). Decorative motion, not beat-synced.
export function PreviewPlayingIcon() {
  return (
    <span className="preview-playing" role="img" aria-label="playing">
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}
