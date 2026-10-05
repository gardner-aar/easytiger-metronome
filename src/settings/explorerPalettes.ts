// Every Color (Settings > Color): 5 hues x 2 vividness levels, generated
// from a recipe. People pick from this finite set rather than creating colors,
// so every combination can be checked ahead of time (scripts/auditPalette.ts
// enumerates them all). Until 2026-10-04 it was 12 hues x 2 plus 6 hand-tuned
// "Classics" (30 in all, see docs/color-candidates.md); the 5 kept hues'
// values didn't change when the rest were cut.
//
// The recipe follows the OKLCH pattern the Classics were tuned to (see
// docs/color-audit.md): Light bg is white, Light surface L ~.97, Dark bg L
// ~.20, ink L ~.25 / ~.92, accents pastel in Light and a notch deeper in Dark.
// "Soft" sits at the Classics' chroma; "Rich" is the same lightness pattern at
// roughly 1.5x the chroma, for more color in the surfaces.
//
// Each palette is then FITTED to the readability rules (settings/
// paletteChecks.ts): a generated color that would miss a bar is nudged in OKLCH
// lightness (same hue and chroma) until it clears it. The tokens that are
// derived from these (accent-text, on-accent, ...) come from the same code as
// the Classics' (paletteDerive.ts).
//
// Generated at module load (deterministic, a few ms) and turned into CSS by
// `npm run palette` like any other Color, so the CSS is plain custom
// properties audited against the real cascade. Free of `document`, with only
// relative `.ts` imports: the node-side scripts load it.

import { oklchToHex, hexToOklch } from './colorMath.ts';
import { failures } from './paletteChecks.ts';
import type { ModeColors, Palette } from './palettes.ts';
import type { Mode } from './paletteDerive.ts';

export type Vividness = 'soft' | 'rich';
// The CSS key (data-hue / data-anim-hue): OKLCH hue in degrees + vividness.
export type PaletteKey = `h${string}-${Vividness}`;

// The hues on offer, by OKLCH hue in degrees, in wheel order (the order of
// Settings > Color's swatches). Picked 2026-10-04 from the 12 30-degree steps
// tried before.
export const HUES = [
  { name: 'rose', label: 'Rose', deg: 15 },
  { name: 'emerald', label: 'Emerald', deg: 165 },
  { name: 'sky', label: 'Sky', deg: 225 },
  { name: 'violet', label: 'Violet', deg: 285 },
  { name: 'magenta', label: 'Magenta', deg: 345 },
] as const;
export type ColorName = (typeof HUES)[number]['name'];

export const VIVIDNESS: readonly Vividness[] = ['soft', 'rich'];

// [L, C] per token, in OKLCH.
type LC = [number, number];
interface ModeRecipe {
  bg: LC | string; // Light's is plain white
  surface: LC;
  textPrimary: LC;
  textSecondary: LC;
  accent: LC;
  accentMuted: LC;
  border: LC;
}
interface Recipe {
  light: ModeRecipe;
  dark: ModeRecipe;
  highlight: LC;
  highlightSoft: LC;
}

const RECIPES: Record<Vividness, Recipe> = {
  soft: {
    light: {
      bg: '#ffffff',
      surface: [0.972, 0.02],
      textPrimary: [0.26, 0.022],
      textSecondary: [0.48, 0.04],
      accent: [0.8, 0.12],
      accentMuted: [0.93, 0.038],
      border: [0.91, 0.042],
    },
    dark: {
      bg: [0.205, 0.01],
      surface: [0.245, 0.013],
      textPrimary: [0.925, 0.018],
      textSecondary: [0.64, 0.035],
      accent: [0.71, 0.095],
      accentMuted: [0.35, 0.05],
      border: [0.335, 0.025],
    },
    highlight: [0.7, 0.16],
    highlightSoft: [0.93, 0.038],
  },
  rich: {
    light: {
      bg: '#ffffff',
      surface: [0.965, 0.032],
      textPrimary: [0.24, 0.03],
      textSecondary: [0.45, 0.055],
      accent: [0.74, 0.17],
      accentMuted: [0.915, 0.06],
      border: [0.885, 0.062],
    },
    dark: {
      bg: [0.195, 0.016],
      surface: [0.235, 0.022],
      textPrimary: [0.92, 0.022],
      textSecondary: [0.64, 0.05],
      accent: [0.68, 0.14],
      accentMuted: [0.32, 0.085],
      border: [0.32, 0.04],
    },
    highlight: [0.64, 0.2],
    highlightSoft: [0.915, 0.055],
  },
};

function paint(spec: LC | string, hue: number): string {
  return typeof spec === 'string' ? spec : oklchToHex([spec[0], spec[1], hue]);
}

function modeColors(r: ModeRecipe, hue: number): ModeColors {
  return {
    bg: paint(r.bg, hue),
    surface: paint(r.surface, hue),
    textPrimary: paint(r.textPrimary, hue),
    textSecondary: paint(r.textSecondary, hue),
    accent: paint(r.accent, hue),
    accentMuted: paint(r.accentMuted, hue),
    border: paint(r.border, hue),
  };
}

// ---------------------------------------------------------------------------
// Fitting: nudge a color's OKLCH lightness (same hue and chroma) away from its
// background until the pairing that failed clears its bar.
// ---------------------------------------------------------------------------

const NUDGE = 0.01;
const MAX_NUDGES = 80;

function nudged(hex: string, direction: 1 | -1): string {
  const [L, C, H] = hexToOklch(hex);
  return oklchToHex([Math.min(0.99, Math.max(0.01, L + direction * NUDGE)), C, H]);
}

// Which authored color a failing pairing is fixed by, and which way it moves
// (Light backgrounds are bright, so ink and fills go darker; Dark, lighter).
// Pairings that have no entry here are derived tokens (fixed by construction)
// or aren't affected by a single nudge; those leave the palette as generated and
// `npm run audit:palette -- --strict` reports it.
function culprit(label: string): 'textPrimary' | 'textSecondary' | 'accent' | 'highlight' | 'highlightSoft' | null {
  if (label.startsWith('text-primary')) return 'textPrimary';
  if (label.startsWith('text-secondary')) return 'textSecondary';
  if (label.startsWith('accent (fill/stroke)')) return 'accent';
  if (label.startsWith('anim-on (')) return 'highlight';
  if (label.startsWith('anim-on-soft')) return 'highlightSoft';
  return null;
}

function fit(p: Palette): Palette {
  const palette: Palette = { ...p, light: { ...p.light }, dark: { ...p.dark } };
  for (let i = 0; i < MAX_NUDGES; i++) {
    let changed = false;
    for (const mode of ['light', 'dark'] as const satisfies readonly Mode[]) {
      const direction = mode === 'light' ? -1 : 1;
      for (const { pair } of failures(palette, palette, mode)) {
        const what = culprit(pair.label);
        if (what === 'highlight' || what === 'highlightSoft') palette[what] = nudged(palette[what], direction);
        else if (what) palette[mode][what] = nudged(palette[mode][what], direction);
        else continue;
        changed = true;
        // Re-evaluate from the new colors before nudging anything else.
        break;
      }
    }
    if (!changed) break;
  }
  return palette;
}

// ---------------------------------------------------------------------------
// The palettes
// ---------------------------------------------------------------------------

const pad = (deg: number) => String(deg).padStart(3, '0');
const keyFor = (deg: number, v: Vividness): PaletteKey => `h${pad(deg)}-${v}`;

const generated: [PaletteKey, Palette][] = [];
for (const v of VIVIDNESS) {
  for (const { deg, label } of HUES) {
    const r = RECIPES[v];
    generated.push([
      keyFor(deg, v),
      fit({
        label: `${label} ${v === 'soft' ? 'Soft' : 'Rich'}`,
        light: modeColors(r.light, deg),
        dark: modeColors(r.dark, deg),
        highlight: paint(r.highlight, deg),
        highlightSoft: paint(r.highlightSoft, deg),
      }),
    ]);
  }
}

// Soft first, each in wheel order.
export const ALL_PALETTES = Object.fromEntries(generated) as Record<PaletteKey, Palette>;
export const ALL_KEYS = Object.keys(ALL_PALETTES) as PaletteKey[];

export function isPaletteKey(v: unknown): v is PaletteKey {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ALL_PALETTES, v);
}

export function paletteLabel(key: PaletteKey): string {
  return ALL_PALETTES[key].label;
}

export function paletteKey(name: ColorName, v: Vividness): PaletteKey {
  return keyFor(HUES.find((h) => h.name === name)!.deg, v);
}

export function isColorName(v: unknown): v is ColorName {
  return HUES.some((h) => h.name === v);
}

export function colorLabel(name: ColorName): string {
  return HUES.find((h) => h.name === name)!.label;
}

// The offered hue nearest an OKLCH hue angle (round the wheel; a tie goes to
// the first in HUES). For carrying over a saved Color that no longer exists.
export function nearestColorName(deg: number): ColorName {
  const dist = (d: number) => Math.min(Math.abs(d - deg) % 360, 360 - (Math.abs(d - deg) % 360));
  return HUES.reduce((best, h) => (dist(h.deg) < dist(best.deg) ? h : best)).name;
}
