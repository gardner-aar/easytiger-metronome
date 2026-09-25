import type { CSSProperties } from 'react';

// Settings > Advanced > Animations > Frame: live-tunable look tests for the
// animation area's panel (.main-screen__animation-frame) -- its border color
// and an inner shadow that makes it look set a little below the rest of the
// screen. Same shape as playButtonLook.ts: one persisted object, read by
// MainScreen.css through the --frame-* variables animFrameLookProps() sets.

// Every choice but 'grey' is a token of the animation area's own Color
// (--anim-*, so a separate Animation Color applies to the border too).
export type FrameBorder = 'grey' | 'ink' | 'accent' | 'accentSoft' | 'glow';

export const FRAME_BORDER_OPTIONS: readonly { key: FrameBorder; label: string }[] = [
  { key: 'grey', label: 'Grey (original)' },
  { key: 'ink', label: 'Ink' },
  { key: 'accent', label: 'Accent' },
  { key: 'accentSoft', label: 'Accent, soft' },
  { key: 'glow', label: 'Glow' },
];

export interface AnimFrameLook {
  border: FrameBorder;
  // Inner shadow. depth = how far it's offset in from the lit edge (0 = no
  // shadow); lightAngle = where the light comes from, degrees clockwise from
  // straight above -- the shadow lies along the rim on that side, the way a
  // recessed panel's own edge shades it.
  shadowDepth: number; // px
  shadowBlur: number; // px
  shadowStrength: number; // % opacity of the shadow color
  lightAngle: number; // degrees
}

interface Range {
  min: number;
  max: number;
  step: number;
}

export const FRAME_LOOK_RANGES = {
  shadowDepth: { min: 0, max: 12, step: 0.5 },
  shadowBlur: { min: 0, max: 24, step: 1 },
  shadowStrength: { min: 5, max: 80, step: 5 },
  lightAngle: { min: 0, max: 345, step: 15 },
} satisfies Record<Exclude<keyof AnimFrameLook, 'border'>, Range>;

export const DEFAULT_FRAME_LOOK: AnimFrameLook = {
  border: 'accentSoft',
  shadowDepth: 4,
  shadowBlur: 8,
  shadowStrength: 40,
  lightAngle: 0,
};

export function normalizeFrameLook(v: unknown): AnimFrameLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_FRAME_LOOK };
  for (const [key, { min, max }] of Object.entries(FRAME_LOOK_RANGES) as [keyof typeof FRAME_LOOK_RANGES, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  if (FRAME_BORDER_OPTIONS.some((o) => o.key === p.border)) out.border = p.border as FrameBorder;
  return out;
}

const COMPASS = ['Top', 'Top right', 'Right', 'Bottom right', 'Bottom', 'Bottom left', 'Left', 'Top left'];

// "Top", "Top right"... at the eight compass points, degrees in between.
export function lightAngleLabel(deg: number): string {
  return deg % 45 === 0 ? COMPASS[deg / 45] : `${deg}°`;
}

// data attribute + inline custom properties for the frame.
export function animFrameLookProps(look: AnimFrameLook): { 'data-frame-border': FrameBorder; style: CSSProperties } {
  const rad = (look.lightAngle * Math.PI) / 180;
  // Light from above (0) puts the shadow along the top rim: an inset shadow
  // offset downward, i.e. pushed away from the light.
  const x = -Math.sin(rad) * look.shadowDepth;
  const y = Math.cos(rad) * look.shadowDepth;
  const on = look.shadowDepth > 0;
  const style = {
    '--frame-shadow-x': `${on ? x.toFixed(2) : 0}px`,
    '--frame-shadow-y': `${on ? y.toFixed(2) : 0}px`,
    '--frame-shadow-blur': `${on ? look.shadowBlur : 0}px`,
    '--frame-shadow-alpha': `${on ? look.shadowStrength : 0}%`,
  } as CSSProperties;
  return { 'data-frame-border': look.border, style };
}
