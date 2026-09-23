import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';

// Settings > Advanced > Start/Stop Button: live-tunable look tests for the
// Play/Stop circle. One persisted object rather than a flag per test, so a
// new knob is one field here, one slider in SettingsSheet.tsx and (usually)
// one custom property in BpmStepperRow.css. The CSS reads everything through
// the --play-* variables that playButtonLookProps() sets inline.
//
// Settled after on-device testing (2026-09-23) and so no longer settings: no
// drop shadow, inner dome shading or glow (a flat button), no play-icon nudge,
// and the icon at half the diameter.
export interface PlayButtonLook {
  ring: boolean;
  ringWidth: number; // px, the outline itself
  ringGap: number; // px, page-colored gap between button and outline
  strongFill: boolean;
  size: number; // px diameter
  pressSquish: number; // % the button shrinks while pressed; 0 = off
  // px Start/Stop sits below the number and pill's shared center line; they
  // rise by half of it (capped) and the button drops the rest -- see
  // .bpm-row in BpmStepperRow.css. 0 = all three on one line.
  drop: number;
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const PLAY_LOOK_RANGES = {
  ringWidth: { min: 1, max: 8, step: 0.5 },
  ringGap: { min: 0, max: 8, step: 0.5 },
  // Centered on the 66px default.
  size: { min: 46, max: 86, step: 2 },
  pressSquish: { min: 0, max: 12, step: 1 },
  drop: { min: 0, max: 40, step: 1 },
} satisfies Partial<Record<keyof PlayButtonLook, Range>>;

export const DEFAULT_PLAY_LOOK: PlayButtonLook = {
  ring: true,
  ringWidth: 3,
  ringGap: 3,
  strongFill: false,
  size: 66,
  pressSquish: 2,
  drop: 0,
};

// Per-field fallback, so one bad or missing value (e.g. a field added after
// the blob was saved) doesn't reset the rest.
export function normalizePlayLook(v: unknown): PlayButtonLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_PLAY_LOOK };
  for (const [key, { min, max }] of Object.entries(PLAY_LOOK_RANGES) as [keyof typeof PLAY_LOOK_RANGES, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  if (typeof p.ring === 'boolean') out.ring = p.ring;
  if (typeof p.strongFill === 'boolean') out.strongFill = p.strongFill;
  return out;
}

// Inline custom property for the element around the button (.bpm-row, or
// the Settings preview): the drop moves the row as well as the button.
export function playDropStyle(look: PlayButtonLook): CSSProperties {
  return { '--play-drop': `${look.drop}px` } as CSSProperties;
}

// className + inline custom properties for a .bpm-row__play-btn. Shared by
// the real button and the Settings preview so they can't drift apart.
export function playButtonLookProps(look: PlayButtonLook): { className: string; style: CSSProperties } {
  const className = [
    'bpm-row__play-btn',
    look.ring && 'bpm-row__play-btn--ring',
    look.strongFill && 'bpm-row__play-btn--strong-fill',
  ]
    .filter(Boolean)
    .join(' ');
  const style = {
    '--play-size': `${look.size}px`,
    '--play-ring-w': `${look.ringWidth}px`,
    '--play-ring-gap': `${look.ringGap}px`,
    '--play-squish': (1 - look.pressSquish / 100).toFixed(3),
  } as CSSProperties;
  return { className, style };
}

// The pressed look (sink + Press Squish, BpmStepperRow.css) keys off
// data-pressed, set straight from the pointer events, rather than :active
// alone: iOS Safari applies :active to a touch late or not at all, so a held
// button didn't squish right away. A data attribute rather than a class so a
// re-render (the tap itself toggles isPlaying) can't wipe it.
function setPressed(e: ReactPointerEvent<HTMLElement>, pressed: boolean) {
  if (pressed) e.currentTarget.dataset.pressed = '';
  else delete e.currentTarget.dataset.pressed;
}

export const playButtonPressHandlers = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button === 0) setPressed(e, true);
  },
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => setPressed(e, false),
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => setPressed(e, false),
  onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => setPressed(e, false),
};
