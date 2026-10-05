// The shape of a Color (Settings > Color), and which one is the default. The
// Colors themselves are generated from a recipe in explorerPalettes.ts: 5 hues
// x Soft/Rich (2026-10-04; the 6 hand-tuned "Classics" and 7 other hues were
// removed then). Change the recipe or the hue list there, then run
// `npm run palette`: scripts/generatePalette.ts
// turns this into src/palette.generated.css (plain custom properties, so it
// works on every browser the app supports -- no light-dark()). It also
// derives the tokens that must meet a contrast bar against these authored
// colors (--accent-text, --on-accent, --on-highlight, --inverse-accent).
// `npm run audit:palette` fails if the generated file is stale, and reports
// contrast for every pairing the CSS uses.
//
// Kept free of `document`/imports on purpose: the generator and audit scripts
// import it under a node-only tsconfig.
//
// Adding a Color = one entry in explorerPalettes.ts's HUES, then
// `npm run palette`. Settings > Color's swatches, HueTheme and saved-state
// validation all derive from it.

// Colors that flip between Light and Dark. Each is a CSS custom property of
// the same name in kebab-case (textPrimary -> --text-primary); see the
// generator for the exact mapping.
export interface ModeColors {
  bg: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentMuted: string;
  border: string;
}

export interface Palette {
  label: string;
  light: ModeColors;
  dark: ModeColors;
  // The Box-Dots/Orbit "VU-meter glow": deliberately the SAME in Light and
  // Dark within a Color (a real meter's face doesn't change with room
  // lighting), but different across Colors. --highlight-soft is the lit-box
  // fill; --highlight is the lit stroke/dot/cursor, the "queued" badge, and
  // this Color's swatch in Settings > Color.
  highlightSoft: string;
  highlight: string;
}

// The main area's default Color (Violet Rich, since 2026-10-04; Apricot, a
// removed Classic, before). It's the bare :root in the generated CSS (what
// applies when data-hue matches nothing), and index.html's theme-color and the
// manifest's colors track it (`npm run audit:palette` checks). The animation
// area's default is appState.ts's (Rose).
export const DEFAULT_HUE = 'h285-rich';
