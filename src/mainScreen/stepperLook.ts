import type { CSSProperties } from 'react';

// Settings > Advanced > Main Layout > - and +: the - and + glyphs in the
// dial's top corners, in the BPM number's color, inside circles that always
// match Tap's (2026-10-01; the circle's size is Main Layout's Tap & -/+ Size,
// not here). (A pill was a look test until 2026-09-30; a saved `style` is
// ignored.) Same one-object shape as
// mainLayoutLook.ts: a new knob is one field here, one slider in
// SettingsSheet.tsx and one custom property in DialButtons.css.
export interface StepperLook {
  size: number; // px, the -/+ glyph box
  stroke: number; // px, rendered line thickness
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const STEPPER_LOOK_RANGES = {
  size: { min: 18, max: 44, step: 1 },
  stroke: { min: 2, max: 7, step: 0.5 },
} satisfies Record<keyof StepperLook, Range>;

export const DEFAULT_STEPPER_LOOK: StepperLook = {
  size: 30,
  stroke: 4,
};

// Per-field fallback, like normalizeMainLayoutLook.
export function normalizeStepperLook(v: unknown): StepperLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_STEPPER_LOOK };
  for (const [key, { min, max }] of Object.entries(STEPPER_LOOK_RANGES) as [keyof StepperLook, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  return out;
}

// Inline custom properties for a .dial-step-btn. The icons are 24-unit
// viewBoxes drawn at --step-size, so the stroke is converted to viewBox units
// here (CSS calc can't divide by a length on the 16.4 floor): the slider's px
// is what's actually drawn, whatever the size.
export function stepperLookStyle(look: StepperLook): CSSProperties {
  return {
    '--step-size': `${look.size}px`,
    '--step-stroke': String((look.stroke * 24) / look.size),
  } as CSSProperties;
}
