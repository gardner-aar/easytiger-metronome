// The Color Explorer's palettes (Settings > Advanced > Color Explorer, a
// temporary beta-testing feature -- see docs/color-explorer.md): 12 hues x 2
// vividness levels, generated from a recipe, next to the 6 hand-tuned Colors in
// palettes.ts (the "Classics"). 24 + 6 = 30 palettes, and testers pick from
// them rather than creating colors, so every combination can be checked ahead
// of time (scripts/auditPalette.ts enumerates them all).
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
//
// To promote a winner into a permanent, hand-tunable Color: copy its values
// (printed by `npm run palette -- --print h165-rich`) into a new PALETTES entry
// in palettes.ts, add a PARTNER_HUE row, and drop the explorer.

import { oklchToHex, hexToOklch } from './colorMath.ts';
import { failures } from './paletteChecks.ts';
import { PALETTES, type HueKey, type ModeColors, type Palette } from './palettes.ts';
import type { Mode } from './paletteDerive.ts';

export type Vividness = 'soft' | 'rich';
export type ExplorerKey = `h${string}-${Vividness}`;
export type PaletteKey = HueKey | ExplorerKey;

// 30-degree steps of OKLCH hue; the names are just handles for testers, "which
// part of the wheel". (The Classics sit at Burgundy ~5, Apricot ~59, Antique
// Brass ~93, Forest Green ~158, Teal ~203, Deep Indigo ~290.)
const HUES: readonly { deg: number; name: string }[] = [
  { deg: 15, name: 'Rose' },
  { deg: 45, name: 'Vermilion' },
  { deg: 75, name: 'Amber' },
  { deg: 105, name: 'Yellow' },
  { deg: 135, name: 'Lime' },
  { deg: 165, name: 'Emerald' },
  { deg: 195, name: 'Aqua' },
  { deg: 225, name: 'Sky' },
  { deg: 255, name: 'Blue' },
  { deg: 285, name: 'Violet' },
  { deg: 315, name: 'Purple' },
  { deg: 345, name: 'Magenta' },
];

const VIVIDNESS: readonly Vividness[] = ['soft', 'rich'];

// The partner Color: 5 hue steps (150 degrees) round the wheel, same vividness
// -- the same ~145-165 degree "triad pair" spacing the Classics' partners use.
const PARTNER_STEPS = 5;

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
// the explorer's gate (isReadable) keeps it out of the deck.
function culprit(label: string): 'textPrimary' | 'textSecondary' | 'accent' | 'highlight' | 'highlightSoft' | null {
  if (label.startsWith('text-primary')) return 'textPrimary';
  if (label.startsWith('text-secondary') || label.startsWith('anim-count-off')) return 'textSecondary';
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
export const explorerKey = (deg: number, v: Vividness): ExplorerKey => `h${pad(deg)}-${v}`;

const LABELS = new Map<string, string>();
const generated: [ExplorerKey, Palette][] = [];
for (const v of VIVIDNESS) {
  for (const { deg, name } of HUES) {
    const r = RECIPES[v];
    const key = explorerKey(deg, v);
    LABELS.set(key, `${name} ${v === 'soft' ? 'Soft' : 'Rich'}`);
    generated.push([
      key,
      fit({
        label: LABELS.get(key)!,
        light: modeColors(r.light, deg),
        dark: modeColors(r.dark, deg),
        highlight: paint(r.highlight, deg),
        highlightSoft: paint(r.highlightSoft, deg),
      }),
    ]);
  }
}

export const EXPLORER_PALETTES = Object.fromEntries(generated) as Record<ExplorerKey, Palette>;

// Classics first (their order is the Settings > Color order), then the explorer set.
export const ALL_PALETTES: Record<PaletteKey, Palette> = { ...PALETTES, ...EXPLORER_PALETTES };
export const ALL_KEYS = Object.keys(ALL_PALETTES) as PaletteKey[];
export const CLASSIC_KEYS = Object.keys(PALETTES) as HueKey[];

export function isPaletteKey(v: unknown): v is PaletteKey {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ALL_PALETTES, v);
}

export function isExplorerKey(key: PaletteKey): key is ExplorerKey {
  return key in EXPLORER_PALETTES;
}

export function paletteLabel(key: PaletteKey): string {
  return ALL_PALETTES[key].label;
}

// The hue an explorer palette sits at (the swatch is always its --highlight).
export function explorerPartner(key: ExplorerKey): ExplorerKey {
  const at = HUES.findIndex((h) => key.startsWith(`h${pad(h.deg)}-`));
  const v = key.endsWith('-rich') ? 'rich' : 'soft';
  return explorerKey(HUES[(at + PARTNER_STEPS) % HUES.length].deg, v);
}
