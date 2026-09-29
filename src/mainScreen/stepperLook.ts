import type { CSSProperties } from 'react';

// Settings > Advanced > Start/Stop Button > -/+ Buttons: a look test for the
// Minus/Plus pair (2026-09-29). 'pill' is the original rocker (pale fill,
// outline, seam); 'plain' drops the pill for bare, bolder -/+ glyphs in the
// BPM number's color with a thin divider between them. Same one-object shape
// as playButtonLook.ts: a new knob is one field here, one slider in
// SettingsSheet.tsx and one custom property in BpmStepperRow.css.
export type StepperStyle = 'pill' | 'plain';

export interface StepperLook {
  style: StepperStyle;
  size: number; // px, the -/+ glyph box ('plain' only)
  stroke: number; // px, rendered line thickness ('plain' only)
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const STEPPER_LOOK_RANGES = {
  size: { min: 18, max: 44, step: 1 },
  stroke: { min: 2, max: 7, step: 0.5 },
} satisfies Record<'size' | 'stroke', Range>;

export const DEFAULT_STEPPER_LOOK: StepperLook = {
  style: 'pill',
  size: 30,
  stroke: 4,
};

// Per-field fallback, like normalizePlayLook.
export function normalizeStepperLook(v: unknown): StepperLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_STEPPER_LOOK };
  if (p.style === 'pill' || p.style === 'plain') out.style = p.style;
  for (const [key, { min, max }] of Object.entries(STEPPER_LOOK_RANGES) as [keyof typeof STEPPER_LOOK_RANGES, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  return out;
}

// className + inline custom properties for a .bpm-row__stepper. Shared by the
// real row and the Settings preview so they can't drift apart. The icons are
// 24-unit viewBoxes drawn at --step-size, so the stroke is converted to
// viewBox units here (CSS calc can't divide by a length on the 16.4 floor):
// the slider's px is what's actually drawn, whatever the size.
export function stepperLookProps(look: StepperLook): { className: string; style?: CSSProperties } {
  if (look.style === 'pill') return { className: 'bpm-row__stepper' };
  const style = {
    '--step-size': `${look.size}px`,
    '--step-stroke': String((look.stroke * 24) / look.size),
  } as CSSProperties;
  return { className: 'bpm-row__stepper bpm-row__stepper--plain', style };
}
