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
  // The dial's corners: - and + at the top, volume and Tap at the bottom.
  // Insets are from the corners of the dial's square (320px at full size);
  // negative X reaches into the screen's side margin.
  stepInsetX: number;
  stepInsetY: number;
  tapSize: number; // px diameter of Tap (idle) and the - and + circles
  cornerInsetX: number;
  cornerInsetY: number;
  volumeSize: number; // px diameter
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
  soundPillHeightAdjust: { min: -24, max: 24, step: 1 },
  soundPillTextSize: { min: 14, max: 30, step: 1 },
  captionGap: { min: 0, max: 10, step: 1 },
  captionSize: { min: 9, max: 18, step: 1 },
  chevronSize: { min: 80, max: 180, step: 5 },
  chevronStroke: { min: 1.5, max: 4, step: 0.25 },
  playSize: { min: 60, max: 120, step: 2 },
  stepInsetX: { min: -16, max: 40, step: 1 },
  stepInsetY: { min: 0, max: 60, step: 1 },
  tapSize: { min: 40, max: 72, step: 2 },
  cornerInsetX: { min: -16, max: 40, step: 1 },
  cornerInsetY: { min: -10, max: 40, step: 1 },
  volumeSize: { min: 36, max: 64, step: 2 },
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
  // The same look as -16 was before the BPM number's box was trimmed to its
  // digits (2026-10-01).
  soundPillHeightAdjust: 9,
  soundPillTextSize: 17,
  captionGap: 4,
  captionSize: 12,
  chevronSize: 125,
  chevronStroke: 2.75,
  playSize: 94,
  stepInsetX: -4,
  stepInsetY: 26,
  tapSize: 52,
  cornerInsetX: 0,
  cornerInsetY: 6,
  volumeSize: 46,
  tapActiveWidth: 200,
  tapActiveHeight: 112,
  tapActiveRadius: 20,
  // The same dim as every other sheet.
  pickerBackdrop: 40,
};

// Per-field fallback, so one bad or missing value doesn't reset the rest.
export function normalizeMainLayoutLook(v: unknown): MainLayoutLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_MAIN_LAYOUT_LOOK };
  for (const [key, { min, max }] of Object.entries(MAIN_LAYOUT_RANGES) as [keyof MainLayoutLook, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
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
    '--ml-sound-pill-adjust': `${look.soundPillHeightAdjust}px`,
    '--ml-sound-pill-text': `${look.soundPillTextSize}px`,
    '--ml-caption-gap': `${look.captionGap}px`,
    '--ml-caption-size': `${look.captionSize}px`,
    '--ml-chevron-size': `${look.chevronSize / 100}em`,
    // In the chevron's 24-unit viewBox (it was 2 until 2026-10-01).
    '--ml-chevron-stroke': String(look.chevronStroke),
    '--play-size': `${look.playSize}px`,
    '--ml-step-inset-x': `${look.stepInsetX}px`,
    '--ml-step-inset-y': `${look.stepInsetY}px`,
    '--ml-tap-size': `${look.tapSize}px`,
    '--ml-corner-inset-x': `${look.cornerInsetX}px`,
    '--ml-corner-inset-y': `${look.cornerInsetY}px`,
    '--ml-volume-size': `${look.volumeSize}px`,
    '--tap-active-width': `${look.tapActiveWidth}px`,
    '--tap-active-height': `${look.tapActiveHeight}px`,
    '--tap-active-radius': `${look.tapActiveRadius}px`,
    '--ml-picker-backdrop': String(look.pickerBackdrop / 100),
  } as CSSProperties;
}
