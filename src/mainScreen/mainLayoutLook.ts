import type { CSSProperties } from 'react';

// Settings > Advanced > Main Layout (2026-09-30, the "big buttons" wireframe):
// live-tunable sizes and spacing for the Visual/Sound pills and the dial's
// center and corner buttons, for settling the look on a phone. One persisted
// object, like playButtonLook.ts once was: a new knob is one field and range
// here, one slider in SettingsSheet.tsx, and one --ml-* custom property
// (mainLayoutStyle below) read by the CSS.
export interface MainLayoutLook {
  // Top row: the Visual pill.
  visualPillHeight: number; // px
  visualPillWidth: number; // % of the row
  visualPillTextSize: number; // px
  topRowSpace: number; // px above and below the row
  // Phone landscape only: px above the top row, i.e. the top of the left
  // (animation) column, so it lines up with the dial column beside it. Below
  // the row stays topRowSpace.
  landscapeTopSpace: number;
  // BPM/Sound row.
  soundPillHeightAdjust: number; // px added to the BPM digits' height
  soundPillTextSize: number; // px
  captionGap: number; // px between the "BPM" caption and the number's digits
  captionSize: number; // px, the "BPM" caption's text
  // The Visual and Sound pills' chevron: size as % of the pill's text, and
  // line thickness in its 24-unit viewBox (so it scales with the size).
  chevronSize: number;
  chevronStroke: number;
  // The dial's center.
  playSize: number; // px diameter
  // The dial's corners: - and + at the top, volume and Tap at the bottom,
  // all four one size and look (2026-10-04; volume had its own size, and -/+
  // their own distance from the sides, until then). Insets are from the
  // corners of the dial's square (320px at full size); negative X reaches
  // into the screen's side margin.
  stepInsetY: number; // - and +, from the top
  tapSize: number; // px diameter of all four (Tap's idle circle)
  cornerInsetX: number; // all four, from the sides
  cornerInsetY: number; // volume and Tap, from the bottom
  // Tap during a session: a rounded rectangle growing from its corner.
  tapActiveWidth: number;
  tapActiveHeight: number;
  tapActiveRadius: number;
  // The Visual/Sound sheets' backdrop, % black.
  pickerBackdrop: number;
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const MAIN_LAYOUT_RANGES = {
  visualPillHeight: { min: 32, max: 56, step: 1 },
  visualPillWidth: { min: 40, max: 80, step: 1 },
  visualPillTextSize: { min: 12, max: 22, step: 1 },
  topRowSpace: { min: 0, max: 24, step: 1 },
  landscapeTopSpace: { min: 0, max: 48, step: 1 },
  soundPillHeightAdjust: { min: -24, max: 24, step: 1 },
  soundPillTextSize: { min: 14, max: 30, step: 1 },
  captionGap: { min: 0, max: 10, step: 1 },
  captionSize: { min: 9, max: 18, step: 1 },
  chevronSize: { min: 80, max: 180, step: 5 },
  chevronStroke: { min: 1.5, max: 4, step: 0.25 },
  playSize: { min: 60, max: 120, step: 2 },
  stepInsetY: { min: 0, max: 60, step: 1 },
  tapSize: { min: 40, max: 72, step: 2 },
  cornerInsetX: { min: -16, max: 40, step: 1 },
  cornerInsetY: { min: -10, max: 40, step: 1 },
  tapActiveWidth: { min: 72, max: 200, step: 4 },
  tapActiveHeight: { min: 60, max: 160, step: 4 },
  tapActiveRadius: { min: 8, max: 40, step: 1 },
  pickerBackdrop: { min: 0, max: 60, step: 1 },
} satisfies Record<keyof MainLayoutLook, Range>;

// From the wireframe, then tuned on a phone (2026-10-01).
export const DEFAULT_MAIN_LAYOUT_LOOK: MainLayoutLook = {
  visualPillHeight: 38,
  visualPillWidth: 58,
  visualPillTextSize: 13,
  topRowSpace: 4,
  // The same as topRowSpace, i.e. no change, until tuned on a phone (a saved
  // state without it takes its own topRowSpace, normalizeMainLayoutLook).
  landscapeTopSpace: 4,
  // The same look as -16 was before the BPM number's box was trimmed to its
  // digits (2026-10-01).
  soundPillHeightAdjust: 9,
  soundPillTextSize: 17,
  captionGap: 4,
  captionSize: 12,
  chevronSize: 125,
  chevronStroke: 2.75,
  playSize: 94,
  stepInsetY: 26,
  tapSize: 52,
  // -/+'s old -4 rather than volume and Tap's old 0: the bigger volume
  // circle (52 vs 46) then sits no nearer the ring than before.
  cornerInsetX: -4,
  cornerInsetY: 6,
  tapActiveWidth: 200,
  tapActiveHeight: 112,
  tapActiveRadius: 20,
  // The same dim as every other sheet.
  pickerBackdrop: 40,
};

// Settings > Advanced > Spacing's share of this object (the rest is Main
// Layout's). Each page's Reset button resets only its own fields.
export const SPACING_KEYS = ['topRowSpace', 'landscapeTopSpace', 'stepInsetY', 'cornerInsetX', 'cornerInsetY'] as const satisfies readonly (keyof MainLayoutLook)[];

export function resetMainLayoutFields(look: MainLayoutLook, spacing: boolean): MainLayoutLook {
  const out = { ...look };
  for (const key of Object.keys(DEFAULT_MAIN_LAYOUT_LOOK) as (keyof MainLayoutLook)[]) {
    if ((SPACING_KEYS as readonly string[]).includes(key) === spacing) out[key] = DEFAULT_MAIN_LAYOUT_LOOK[key];
  }
  return out;
}

// Per-field fallback, so one bad or missing value doesn't reset the rest.
export function normalizeMainLayoutLook(v: unknown): MainLayoutLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_MAIN_LAYOUT_LOOK };
  for (const [key, { min, max }] of Object.entries(MAIN_LAYOUT_RANGES) as [keyof MainLayoutLook, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  // Added 2026-10-04: until set, landscape keeps the space it had (Space
  // Above & Below's).
  if (p.landscapeTopSpace === undefined) out.landscapeTopSpace = out.topRowSpace;
  return out;
}

// Inline custom properties for .main-screen. Everything under it reads these
// (with the same defaults as fallbacks in the CSS).
export function mainLayoutStyle(look: MainLayoutLook): CSSProperties {
  return {
    '--ml-visual-pill-height': `${look.visualPillHeight}px`,
    // cqw of the top row (TopBar.css makes it a size container).
    '--ml-visual-pill-width': `${look.visualPillWidth}cqw`,
    '--ml-visual-pill-text': `${look.visualPillTextSize}px`,
    '--ml-top-row-space': `${look.topRowSpace}px`,
    '--ml-landscape-top-space': `${look.landscapeTopSpace}px`,
    '--ml-sound-pill-adjust': `${look.soundPillHeightAdjust}px`,
    '--ml-sound-pill-text': `${look.soundPillTextSize}px`,
    '--ml-caption-gap': `${look.captionGap}px`,
    '--ml-caption-size': `${look.captionSize}px`,
    '--ml-chevron-size': `${look.chevronSize / 100}em`,
    // In the chevron's 24-unit viewBox (it was 2 until 2026-10-01).
    '--ml-chevron-stroke': String(look.chevronStroke),
    '--play-size': `${look.playSize}px`,
    '--ml-step-inset-y': `${look.stepInsetY}px`,
    '--ml-tap-size': `${look.tapSize}px`,
    '--ml-corner-inset-x': `${look.cornerInsetX}px`,
    '--ml-corner-inset-y': `${look.cornerInsetY}px`,
    '--tap-active-width': `${look.tapActiveWidth}px`,
    '--tap-active-height': `${look.tapActiveHeight}px`,
    '--tap-active-radius': `${look.tapActiveRadius}px`,
    '--ml-picker-backdrop': String(look.pickerBackdrop / 100),
  } as CSSProperties;
}
