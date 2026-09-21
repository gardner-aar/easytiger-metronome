// The readability rules for a Color, as code: every foreground/background
// pairing the app's CSS really uses, and a token model that resolves them for
// any (main palette, animation palette, Light/Dark) combination.
//
// Used by scripts/auditPalette.ts (which enumerates every combination the
// Color Explorer can show and fails if any is unreadable), by the generator of
// the explorer palettes (settings/explorerPalettes.ts, which fits its colors to
// these bars), and by the explorer itself as a last-line gate before it shows
// a combination. Pure: no `document`, relative `.ts` imports only, so the
// node-side scripts can load it.
//
// The token model mirrors index.css + the generated palette CSS. The audit
// checks it against the REAL cascaded CSS for the shipped Colors, so if a
// component starts using a token differently, add the pairing to PAIRS and
// the audit tells you if the model and the CSS have drifted apart.
//
// Two areas: the page ("main") and the animation area, which can run its own
// palette (Settings > Advanced > Animations > Animation Color, and the Color
// Explorer). The animation area re-declares --surface/--text-*/--accent*/
// --highlight* on its own element, so every --anim-* token comes from the
// animation palette, while --bg (the page it sits on) always comes from the
// main palette. A pairing like "anim-line on bg" is therefore a CROSS pairing.

import { PALETTES, type Palette } from './palettes.ts';
import { contrastRgb, hexToRgb, type RGB } from './colorMath.ts';
import { derive, onHighlight, TEXT_MIN, type Mode } from './paletteDerive.ts';

export type Tier = 'text' | 'graphic' | 'decor';

// 'text' and 'graphic' are hard bars. 'decor' pairs are deliberately held to no
// fixed bar (see docs/color-audit.md, "Held to no bar, on purpose"), but no
// combination may be WORSE than the worst one the shipped app can already make:
// see decorFloors().
export const TIER_MIN: Record<Tier, number> = { text: TEXT_MIN, graphic: 3, decor: 0 };

export interface Pair {
  label: string;
  fg: string;
  bg: string;
  tier: Tier;
}

export const PAIRS: Pair[] = [
  // --- Text on the page's surfaces ---
  { label: 'text-primary on bg', fg: '--text-primary', bg: '--bg', tier: 'text' },
  { label: 'text-primary on surface', fg: '--text-primary', bg: '--surface', tier: 'text' },
  { label: 'text-primary on accent-muted (Tap label, rocker icons, Click/Drums pills, selected row)', fg: '--text-primary', bg: '--accent-muted', tier: 'text' },
  { label: 'text-secondary on bg', fg: '--text-secondary', bg: '--bg', tier: 'text' },
  { label: 'text-secondary on surface', fg: '--text-secondary', bg: '--surface', tier: 'text' },
  // --- The accent as ink (Done, slider values, BPM label, chevrons, checkmarks) ---
  { label: 'accent-text on bg', fg: '--accent-text', bg: '--bg', tier: 'text' },
  { label: 'accent-text on surface', fg: '--accent-text', bg: '--surface', tier: 'text' },
  { label: 'accent-text on accent-muted (Click/Drums chevrons)', fg: '--accent-text', bg: '--accent-muted', tier: 'text' },
  // --- Labels on filled controls ---
  { label: 'on-accent on accent (Play button, update Reload button)', fg: '--on-accent', bg: '--accent', tier: 'text' },
  { label: 'on-highlight on highlight (QueuedBadge)', fg: '--on-highlight', bg: '--highlight', tier: 'text' },
  { label: 'inverse-fg on inverse-bg (update banner, keypad confirm key, toasts)', fg: '--inverse-fg', bg: '--inverse-bg', tier: 'text' },
  { label: 'inverse-accent on inverse-bg (Tap toast Undo link)', fg: '--inverse-accent', bg: '--inverse-bg', tier: 'text' },
  // --- Animation area (see index.css --anim-*) ---
  { label: 'anim-count on bg (count numbers)', fg: '--anim-count', bg: '--bg', tier: 'text' },
  { label: 'anim-count on anim-fill (Orbit count number)', fg: '--anim-count', bg: '--anim-fill', tier: 'text' },
  { label: 'anim-count-off on bg (Pendulum count numbers)', fg: '--anim-count-off', bg: '--bg', tier: 'text' },
  { label: 'anim-marker on bg (Pendulum rod + bob)', fg: '--anim-marker', bg: '--bg', tier: 'graphic' },
  { label: 'anim-marker on anim-fill (Orbit idle dots)', fg: '--anim-marker', bg: '--anim-fill', tier: 'graphic' },
  { label: 'anim-line on bg (box, arc, end ticks)', fg: '--anim-line', bg: '--bg', tier: 'graphic' },
  { label: 'anim-line on anim-fill (Orbit outline)', fg: '--anim-line', bg: '--anim-fill', tier: 'graphic' },
  // --- Other graphics ---
  { label: 'neutral on bg (Volume fill)', fg: '--neutral', bg: '--bg', tier: 'graphic' },
  // --- Held to no bar, on purpose (but never worse than what already ships) ---
  // Fill-grade accent: the dial arc/thumb, dots, Volume thumb, Play fill, Tap/rocker outlines. On the pastel
  // Light accents these are 1.5-2.9:1 against white, but the value is ALSO carried by a number, a position or a
  // label, so the color is not the only cue. Deepening them would change the app's signature look.
  { label: 'accent (fill/stroke) on bg', fg: '--accent', bg: '--bg', tier: 'decor' },
  // The lit-beat highlight (Box-Dots active stroke, Orbit active dot): also signalled by fill and stroke weight.
  { label: 'anim-on (lit stroke/dot) on bg', fg: '--anim-on', bg: '--bg', tier: 'decor' },
  { label: 'anim-on (lit dot) on anim-fill', fg: '--anim-on', bg: '--anim-fill', tier: 'decor' },
  { label: 'anim-mark (idle dot) on anim-on-soft (lit box)', fg: '--anim-mark', bg: '--anim-on-soft', tier: 'decor' },
  { label: 'anim-on-soft (Orbit subdivision ticks) on anim-fill', fg: '--anim-on-soft', bg: '--anim-fill', tier: 'decor' },
  { label: 'anim-line-faint on bg', fg: '--anim-line-faint', bg: '--bg', tier: 'decor' },
  { label: 'track (empty slider/dial track) on bg', fg: '--track', bg: '--bg', tier: 'decor' },
];

// ---------------------------------------------------------------------------
// Token model
// ---------------------------------------------------------------------------

// An opaque #rrggbb, or (the dial/animation tick marks) that color at an alpha,
// composited over whatever background it's paired with.
interface Ink {
  hex: string;
  alpha: number;
}

const ink = (hex: string, alpha = 1): Ink => ({ hex, alpha });

// index.css: --neutral, deliberately independent of Color and Light/Dark.
const NEUTRAL = '#949494';
// index.css: --tick-major / --tick-minor are --text-primary at these alphas.
const TICK_MAJOR = 0.75;
const TICK_MINOR = 0.35;

export type Tokens = Record<string, Ink>;

// Every token the PAIRS use, for one palette in one mode -- what the CSS
// resolves on an element carrying that palette.
export function tokensFor(p: Palette, mode: Mode): Tokens {
  const m = p[mode];
  const d = derive(p, mode);
  return {
    '--bg': ink(m.bg),
    '--surface': ink(m.surface),
    '--text-primary': ink(m.textPrimary),
    '--text-secondary': ink(m.textSecondary),
    '--accent': ink(m.accent),
    '--accent-muted': ink(m.accentMuted),
    '--accent-text': ink(d.accentText),
    '--on-accent': ink(d.onAccent),
    '--inverse-accent': ink(d.inverseAccent),
    '--highlight': ink(p.highlight),
    '--highlight-soft': ink(p.highlightSoft),
    '--on-highlight': ink(onHighlight(p)),
    '--inverse-bg': ink(m.textPrimary),
    '--inverse-fg': ink(m.bg),
    '--track': ink(m.border),
    '--neutral': ink(NEUTRAL),
    // index.css aliases:
    '--anim-line': ink(m.textPrimary, TICK_MAJOR),
    '--anim-line-faint': ink(m.textPrimary, TICK_MINOR),
    '--anim-fill': ink(m.surface),
    '--anim-marker': ink(m.textPrimary),
    '--anim-mark': ink(m.accent),
    '--anim-on': ink(p.highlight),
    '--anim-on-soft': ink(p.highlightSoft),
    '--anim-count': ink(d.accentText),
    '--anim-count-off': ink(m.textSecondary),
  };
}

// The tokens on a page whose main area runs `main` and whose animation area
// runs `anim`: everything from `main` except the --anim-* roles, which come
// from `anim` (see the header comment).
export function comboTokens(main: Palette, anim: Palette, mode: Mode): Tokens {
  const t = tokensFor(main, mode);
  for (const [name, value] of Object.entries(tokensFor(anim, mode))) {
    if (name.startsWith('--anim-')) t[name] = value;
  }
  return t;
}

function ratio(fg: Ink, bg: Ink): number {
  const b = hexToRgb(bg.hex);
  const f = hexToRgb(fg.hex);
  const over = f.map((v, i) => v * fg.alpha + b[i] * (1 - fg.alpha)) as RGB;
  return contrastRgb(over, b);
}

export interface PairResult {
  pair: Pair;
  ratio: number;
  // The bar this pairing has to clear: TIER_MIN for text/graphic, the shipped
  // floor for decor.
  min: number;
  ok: boolean;
}

// Compared against the floor with a hair of tolerance: the floor is the
// worst ratio the shipped app can make, so a palette that ties it is fine.
const EPSILON = 0.005;

export function evaluate(tokens: Tokens, floors: ReadonlyMap<string, number> = decorFloors()): PairResult[] {
  return PAIRS.map((pair) => {
    const r = ratio(tokens[pair.fg], tokens[pair.bg]);
    const min = pair.tier === 'decor' ? (floors.get(pair.label) ?? 0) : TIER_MIN[pair.tier];
    return { pair, ratio: r, min, ok: r + EPSILON >= min };
  });
}

// For each 'decor' pairing, the lowest ratio over every combination of the
// shipped Colors (PALETTES) in Light and Dark -- Animation Color already lets
// any of them mix, so this is the worst the app can look today. Explorer
// palettes are held to it: a new Color may be as faint as the faintest shipped
// one, never fainter.
let floorCache: Map<string, number> | undefined;
export function decorFloors(): ReadonlyMap<string, number> {
  if (floorCache) return floorCache;
  const floors = new Map<string, number>();
  const shipped = Object.values<Palette>(PALETTES);
  for (const mode of ['light', 'dark'] as const) {
    for (const main of shipped) {
      for (const anim of shipped) {
        const t = comboTokens(main, anim, mode);
        for (const pair of PAIRS) {
          if (pair.tier !== 'decor') continue;
          const r = ratio(t[pair.fg], t[pair.bg]);
          floors.set(pair.label, Math.min(floors.get(pair.label) ?? Infinity, r));
        }
      }
    }
  }
  floorCache = floors;
  return floors;
}

// The pairings a combination fails, in one mode.
export function failures(main: Palette, anim: Palette, mode: Mode): PairResult[] {
  return evaluate(comboTokens(main, anim, mode)).filter((r) => !r.ok);
}

// Readable in BOTH Light and Dark -- what the explorer requires before it will
// show a combination, since the tester can flip the mode at any time.
export function isReadable(main: Palette, anim: Palette): boolean {
  return (['light', 'dark'] as const).every((mode) => failures(main, anim, mode).length === 0);
}
