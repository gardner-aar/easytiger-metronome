import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';

// Settings > Advanced > Start/Stop Button: live-tunable look tests for the
// Play/Stop circle. One persisted object rather than a flag per test, so a
// new knob is one field here, one slider in SettingsSheet.tsx and (usually)
// one custom property in BpmStepperRow.css. The CSS reads everything through
// the --play-* variables that playButtonLookProps() sets inline.
//
// Settled after on-device testing and so no longer settings (their saved
// values are ignored): no drop shadow, inner dome shading or glow (a flat
// button), no play-icon nudge, the icon at half the diameter (2026-09-23);
// the pale accent fill (no Strong Fill), a 3px ring with a 3px gap, and a 2%
// press squish (2026-09-28) -- all in BpmStepperRow.css.
export interface PlayButtonLook {
  size: number; // px diameter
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
  // Centered on the 66px default.
  size: { min: 46, max: 86, step: 2 },
  drop: { min: 0, max: 40, step: 1 },
} satisfies Record<keyof PlayButtonLook, Range>;

export const DEFAULT_PLAY_LOOK: PlayButtonLook = {
  size: 66,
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
  const style = { '--play-size': `${look.size}px` } as CSSProperties;
  return { className: 'bpm-row__play-btn', style };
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
