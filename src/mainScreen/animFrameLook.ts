import type { CSSProperties } from 'react';
import { ANIM_BG_LIGHT, DEFAULT_ANIM_BG_LIGHT, type AnimBgLight } from '../settings/paletteDerive';

// Settings > Advanced > Animations: live-tunable look tests for the
// animation area's panel (.main-screen__animation-frame) -- whether there's a
// box at all, its border color and an inner shadow that makes it look set a
// little below the rest of the screen -- plus the line under the header.
// Same shape as playButtonLook.ts: one persisted object, read by
// MainScreen.css through the data attributes and --frame-* variables
// animFrameLookProps() sets.

// Every choice but 'grey' and 'none' is a token of the animation area's own
// Color (--anim-*, so a separate Animation Color applies to the border too).
export type FrameBorder = 'grey' | 'ink' | 'accent' | 'accentSoft' | 'glow' | 'none';

export const FRAME_BORDER_OPTIONS: readonly { key: FrameBorder; label: string }[] = [
  { key: 'grey', label: 'Grey (original)' },
  { key: 'ink', label: 'Ink' },
  { key: 'accent', label: 'Accent' },
  { key: 'accentSoft', label: 'Accent, soft' },
  { key: 'glow', label: 'Glow' },
  { key: 'none', label: 'None' },
];

// The line between the header and the animation area (2026-09-27, the
// no-box wireframe): a role color of the Main area's Color, or none.
export type HeaderLine = 'off' | 'ink' | 'soft' | 'border' | 'accent' | 'highlight';

export const HEADER_LINE_OPTIONS: readonly { key: HeaderLine; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'ink', label: 'Ink' },
  { key: 'soft', label: 'Soft Ink' },
  { key: 'border', label: 'Border' },
  { key: 'accent', label: 'Accent' },
  { key: 'highlight', label: 'Highlight' },
];

// The animation area's background in Light mode (Dark has one look): how much
// of the animation Color's accent is mixed into white. The tints themselves
// live in settings/paletteDerive.ts (ANIM_BG_LIGHT), where the palette audit
// checks them.
export const LIGHT_BG_OPTIONS: readonly { key: AnimBgLight; label: string; hint: string }[] = [
  { key: 'white', label: 'White (original)', hint: 'Plain white, lighter than the page.' },
  { key: 'soft', label: 'Soft Tint', hint: 'A hint of the Color, still lighter than the page.' },
  { key: 'page', label: 'Match Page', hint: 'The same tint as the page around it.' },
  { key: 'deep', label: 'Deep Tint', hint: 'A step deeper than the page, like a recessed panel.' },
];

export interface AnimFrameLook {
  // false: no panel at all -- the animation draws straight on the page's
  // background, with no border, shadow or tint (the 2026-09-27 wireframe).
  box: boolean;
  headerLine: HeaderLine;
  border: FrameBorder;
  lightBg: AnimBgLight;
  // Lightness (%) of the Grey border: 0 = black .. 92 = very light grey.
  // Only used when border is 'grey'. 56 is the original --neutral (#8e8e8e).
  greyLevel: number;
  radius: number; // px, the panel's corner radius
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
  greyLevel: { min: 0, max: 92, step: 1 },
  radius: { min: 0, max: 32, step: 1 },
  shadowDepth: { min: 0, max: 12, step: 0.5 },
  shadowBlur: { min: 0, max: 24, step: 1 },
  shadowStrength: { min: 5, max: 80, step: 5 },
  lightAngle: { min: 0, max: 345, step: 15 },
} satisfies Record<Exclude<keyof AnimFrameLook, 'box' | 'headerLine' | 'border' | 'lightBg'>, Range>;

export const DEFAULT_FRAME_LOOK: AnimFrameLook = {
  box: false,
  headerLine: 'ink',
  border: 'glow',
  lightBg: DEFAULT_ANIM_BG_LIGHT,
  greyLevel: 56,
  radius: 12,
  shadowDepth: 2,
  shadowBlur: 2,
  shadowStrength: 30,
  lightAngle: 0,
};

export function normalizeFrameLook(v: unknown): AnimFrameLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_FRAME_LOOK };
  for (const [key, { min, max }] of Object.entries(FRAME_LOOK_RANGES) as [keyof typeof FRAME_LOOK_RANGES, Range][]) {
    const n = p[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max) out[key] = n;
  }
  if (typeof p.box === 'boolean') out.box = p.box;
  if (HEADER_LINE_OPTIONS.some((o) => o.key === p.headerLine)) out.headerLine = p.headerLine as HeaderLine;
  if (FRAME_BORDER_OPTIONS.some((o) => o.key === p.border)) out.border = p.border as FrameBorder;
  if (typeof p.lightBg === 'string' && p.lightBg in ANIM_BG_LIGHT) out.lightBg = p.lightBg as AnimBgLight;
  return out;
}

const COMPASS = ['Top', 'Top right', 'Right', 'Bottom right', 'Bottom', 'Bottom left', 'Left', 'Top left'];

// "Top", "Top right"... at the eight compass points, degrees in between.
export function lightAngleLabel(deg: number): string {
  return deg % 45 === 0 ? COMPASS[deg / 45] : `${deg}°`;
}

// data attributes + inline custom properties for the frame. With the box off
// the border is 'none' and the shadow is off, whatever they're set to.
export function animFrameLookProps(look: AnimFrameLook): {
  'data-box': 'on' | 'off';
  'data-frame-border': FrameBorder;
  style: CSSProperties;
} {
  const rad = (look.lightAngle * Math.PI) / 180;
  // Light from above (0) puts the shadow along the top rim: an inset shadow
  // offset downward, i.e. pushed away from the light.
  const x = -Math.sin(rad) * look.shadowDepth;
  const y = Math.cos(rad) * look.shadowDepth;
  const on = look.box && look.shadowDepth > 0;
  const style = {
    '--frame-shadow-x': `${on ? x.toFixed(2) : 0}px`,
    '--frame-shadow-y': `${on ? y.toFixed(2) : 0}px`,
    '--frame-shadow-blur': `${on ? look.shadowBlur : 0}px`,
    '--frame-shadow-alpha': `${on ? look.shadowStrength : 0}%`,
    '--frame-grey': `hsl(0 0% ${look.greyLevel}%)`,
    '--frame-radius': `${look.radius}px`,
  } as CSSProperties;
  return { 'data-box': look.box ? 'on' : 'off', 'data-frame-border': look.box ? look.border : 'none', style };
}
