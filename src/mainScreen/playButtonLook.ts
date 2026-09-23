import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { StartStopSide } from '../persistence/appState';

// Settings > Advanced > Start/Stop Button: live-tunable look tests for the
// Play/Stop circle. One persisted object rather than a flag per test, so a
// new knob is one field here, one slider in SettingsSheet.tsx and (usually)
// one custom property in BpmStepperRow.css. The CSS reads everything through
// the --play-* variables that playButtonLookProps() sets inline.
export interface PlayButtonLook {
  ring: boolean;
  ringWidth: number; // px, the outline itself
  ringGap: number; // px, page-colored gap between button and outline
  shadowDepth: number; // px offset of the drop shadow; 0 = no drop shadow
  shadowBlur: number; // px
  lightAngle: number; // degrees: 0 = overhead, up to lit from the screen's middle
  innerDome: number; // % of the original dome shading; 0 = flat
  strongFill: boolean;
  size: number; // px diameter
  glow: number; // px accent-colored halo; 0 = off
  iconNudge: number; // px horizontal shift of the play triangle; 0 = as drawn
  pressSquish: number; // % the button shrinks while pressed; 0 = off
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const PLAY_LOOK_RANGES = {
  ringWidth: { min: 1, max: 8, step: 0.5 },
  ringGap: { min: 0, max: 8, step: 0.5 },
  shadowDepth: { min: 0, max: 12, step: 0.5 },
  shadowBlur: { min: 0, max: 30, step: 1 },
  lightAngle: { min: 0, max: 75, step: 5 },
  innerDome: { min: 0, max: 250, step: 10 },
  // Centered on the 68px default.
  size: { min: 48, max: 88, step: 2 },
  glow: { min: 0, max: 24, step: 1 },
  iconNudge: { min: -2, max: 3, step: 0.25 },
  pressSquish: { min: 0, max: 12, step: 1 },
} satisfies Partial<Record<keyof PlayButtonLook, Range>>;

// Numeric defaults reproduce the button as it shipped before these tests
// (drop 0 3px 10px + 0 8px 20px, the original inset dome, 68px, and the old
// Ring test's 3px gap + 3px outline). Bold Icon is now always on (the icon is
// half the diameter: 34px at 68px).
export const DEFAULT_PLAY_LOOK: PlayButtonLook = {
  ring: false,
  ringWidth: 3,
  ringGap: 3,
  shadowDepth: 3,
  shadowBlur: 10,
  lightAngle: 0,
  innerDome: 100,
  strongFill: false,
  size: 68,
  glow: 0,
  iconNudge: 0,
  pressSquish: 0,
};

// Per-field fallback, so one bad or missing value (e.g. a field added after
// the blob was saved) doesn't reset the rest. `legacy` carries the two old
// boolean tests that survived (playRing / playStrongFill) into the new shape.
export function normalizePlayLook(v: unknown, legacy: { ring?: unknown; strongFill?: unknown } = {}): PlayButtonLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_PLAY_LOOK };
  for (const [key, { min, max }] of Object.entries(PLAY_LOOK_RANGES) as [keyof typeof PLAY_LOOK_RANGES, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  const ring = p.ring ?? legacy.ring;
  const strongFill = p.strongFill ?? legacy.strongFill;
  if (typeof ring === 'boolean') out.ring = ring;
  if (typeof strongFill === 'boolean') out.strongFill = strongFill;
  return out;
}

// className + inline custom properties for a .bpm-row__play-btn. Shared by
// the real button and the Settings preview so they can't drift apart.
export function playButtonLookProps(
  look: PlayButtonLook,
  side: StartStopSide,
): { className: string; style: CSSProperties } {
  // The light sits above the middle of the screen, so the shadow falls down
  // and away from the center -- rightward for a right-side button.
  const away = side === 'left' ? -1 : 1;
  const rad = (look.lightAngle * Math.PI) / 180;
  const dome = look.innerDome / 100;
  const className = [
    'bpm-row__play-btn',
    look.ring && 'bpm-row__play-btn--ring',
    look.shadowDepth === 0 && 'bpm-row__play-btn--no-drop',
    look.strongFill && 'bpm-row__play-btn--strong-fill',
  ]
    .filter(Boolean)
    .join(' ');
  const style = {
    '--play-size': `${look.size}px`,
    '--play-ring-w': `${look.ringWidth}px`,
    '--play-ring-gap': `${look.ringGap}px`,
    '--play-depth': `${look.shadowDepth}px`,
    '--play-blur': `${look.shadowBlur}px`,
    '--play-sx': (away * Math.sin(rad)).toFixed(3),
    '--play-sy': Math.cos(rad).toFixed(3),
    // Alpha computed here rather than calc() inside rgba(), to stay well
    // inside the Safari 16.4 floor.
    '--play-hi': `rgba(255, 255, 255, ${Math.min(1, 0.35 * dome).toFixed(3)})`,
    '--play-lo': `rgba(0, 0, 0, ${Math.min(1, 0.18 * dome).toFixed(3)})`,
    '--play-glow': `${look.glow}px`,
    '--play-nudge': `${look.iconNudge}px`,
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
