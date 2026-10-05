// The readability rules for a Color, as code: every foreground/background
// pairing the app's CSS really uses, and a token model that resolves them for
// any (main palette, animation palette, Light/Dark) combination.
//
// Used by scripts/auditPalette.ts (which enumerates every combination
// Settings > Color can make and fails if any is unreadable) and by the
// generator of the candidate palettes (settings/explorerPalettes.ts, which
// fits its colors to these bars). Pure: no `document`, relative `.ts` imports only, so the
// node-side scripts can load it.
//
// The token model mirrors index.css + the generated palette CSS. The audit
// checks it against the REAL cascaded CSS for the shipped Colors, so if a
// component starts using a token differently, add the pairing to PAIRS and
// the audit tells you if the model and the CSS have drifted apart.
//
// Two areas: the page ("main") and the animation area, which can run its own
// palette (Settings > Color > Animation Area). The animation area re-declares --surface/--text-*/--accent*/
// --highlight* on its own element, so every --anim-* token comes from the
// animation palette, while --bg / --paper (the page it sits on) always come
// from the main palette. --anim-bg / --anim-fill mix the two (the animation
// accent into the main --paper), so a pairing like "anim-line on anim-bg" is a CROSS
// pairing.

import type { Palette } from './palettes.ts';
import { contrastRgb, hexToRgb, type RGB } from './colorMath.ts';
import { animBg, animFill, derive, pageBg, downbeat, onHighlight, TEXT_MIN, type Mode } from './paletteDerive.ts';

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
  { label: 'anim-count on anim-bg (count numbers)', fg: '--anim-count', bg: '--anim-bg', tier: 'text' },
  { label: 'anim-count-downbeat on anim-bg (the "1" count number)', fg: '--anim-count-downbeat', bg: '--anim-bg', tier: 'text' },
  // Animation-Color text on the page's --bg (the Animation Row's lists until 2026-09-30):
  // --anim-marker/--anim-count are the animation palette's --text-primary/--accent-text.
  { label: 'anim-marker on bg (Animation Row list labels)', fg: '--anim-marker', bg: '--bg', tier: 'text' },
  { label: 'anim-count on bg (Animation Row list checkmark)', fg: '--anim-count', bg: '--bg', tier: 'text' },
  { label: 'anim-marker on anim-bg (Pendulum rod + bob)', fg: '--anim-marker', bg: '--anim-bg', tier: 'graphic' },
  { label: 'anim-marker on anim-fill (Pendulum arm over its case)', fg: '--anim-marker', bg: '--anim-fill', tier: 'graphic' },
  { label: 'anim-count on anim-fill (Karaoke box digit + Count-off heart)', fg: '--anim-count', bg: '--anim-fill', tier: 'graphic' },
  // Large bold text (30px), so the 3:1 large-text bar.
  { label: 'anim-count-downbeat on anim-fill (Karaoke box "1")', fg: '--anim-count-downbeat', bg: '--anim-fill', tier: 'graphic' },
  { label: 'anim-line on anim-bg (box, arc, end ticks)', fg: '--anim-line', bg: '--anim-bg', tier: 'graphic' },
  // --- Other graphics ---
  { label: 'neutral on bg (Volume fill)', fg: '--neutral', bg: '--bg', tier: 'graphic' },
  // --- Held to no bar, on purpose (but never worse than what already ships) ---
  // Fill-grade accent: the dial arc/thumb, dots, Volume thumb, Play fill, Tap/rocker outlines. On the pastel
  // Light accents these are 1.5-2.9:1 against white, but the value is ALSO carried by a number, a position or a
  // label, so the color is not the only cue. Deepening them would change the app's signature look.
  { label: 'accent (fill/stroke) on bg', fg: '--accent', bg: '--bg', tier: 'decor' },
  // Fill-grade accent strokes: the Pendulum's case outline, the Karaoke box's. Also carried by shape/position.
  { label: 'anim-mark (Pendulum case, Karaoke box outline) on anim-bg', fg: '--anim-mark', bg: '--anim-bg', tier: 'decor' },
  // The lit-beat highlight (a lit dot or stroke): also signalled by size and timing.
  { label: 'anim-on (lit stroke/dot) on anim-bg', fg: '--anim-on', bg: '--anim-bg', tier: 'decor' },
  // The downbeat (count 1): also signalled by position (box 1, the first vertex) and the "1" count number.
  { label: 'anim-downbeat (lit stroke/dot/cursor) on anim-bg', fg: '--anim-downbeat', bg: '--anim-bg', tier: 'decor' },
  { label: 'anim-downbeat (lit dot) on anim-downbeat-soft (lit box 1)', fg: '--anim-downbeat', bg: '--anim-downbeat-soft', tier: 'decor' },
  { label: 'anim-mark (idle dot) on anim-on-soft (lit box)', fg: '--anim-mark', bg: '--anim-on-soft', tier: 'decor' },
  { label: 'anim-mark (Box-Dots idle dots) on anim-fill (box face)', fg: '--anim-mark', bg: '--anim-fill', tier: 'decor' },
  { label: 'anim-on-soft (lit box fill) on anim-bg', fg: '--anim-on-soft', bg: '--anim-bg', tier: 'decor' },
  { label: 'anim-line-faint on anim-bg', fg: '--anim-line-faint', bg: '--anim-bg', tier: 'decor' },
  // Phase-3 teaching layers: the Pendulum's progress wedge on its face, the lit box's progress bar and played
  // dots, the Pendulum's idle count pips. All also carried by position/motion.
  { label: 'anim-on-wash (Pendulum progress wedge) on anim-fill (meter face)', fg: '--anim-on-wash', bg: '--anim-fill', tier: 'decor' },
  { label: 'anim-downbeat-wash (Pendulum beat-1 wedge) on anim-fill (meter face)', fg: '--anim-downbeat-wash', bg: '--anim-fill', tier: 'decor' },
  { label: 'anim-on (progress bar, played dots) on anim-on-soft (lit box)', fg: '--anim-on', bg: '--anim-on-soft', tier: 'decor' },
  { label: 'anim-mark (Pendulum count pips) on anim-bg', fg: '--anim-mark', bg: '--anim-bg', tier: 'decor' },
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
const NEUTRAL = '#8e8e8e';
// index.css: --tick-major / --tick-minor are --text-primary at these alphas.
const TICK_MAJOR = 0.75;
const TICK_MINOR = 0.35;
// index.css: --anim-on-wash / --anim-downbeat-wash are those colors at this alpha.
const ANIM_WASH = 0.3;

export type Tokens = Record<string, Ink>;

// Every token the PAIRS use, for one palette in one mode -- what the CSS
// resolves on an element carrying that palette.
export function tokensFor(p: Palette, mode: Mode): Tokens {
  const m = p[mode];
  const d = derive(p, mode);
  const db = downbeat(p);
  return {
    '--bg': ink(pageBg(m, mode)),
    '--paper': ink(m.bg),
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
    '--inverse-fg': ink(pageBg(m, mode)),
    '--track': ink(m.border),
    '--neutral': ink(NEUTRAL),
    // index.css aliases:
    '--anim-line': ink(m.textPrimary, TICK_MAJOR),
    '--anim-line-faint': ink(m.textPrimary, TICK_MINOR),
    '--anim-bg': ink(animBg(m.bg, m.accent, mode)),
    '--anim-fill': ink(animFill(m.bg, m.accent, mode)),
    '--anim-marker': ink(m.textPrimary),
    '--anim-mark': ink(m.accent),
    '--anim-on': ink(p.highlight),
    '--anim-on-soft': ink(p.highlightSoft),
    '--anim-count': ink(d.accentText),
    '--anim-downbeat': ink(db.downbeat),
    '--anim-downbeat-soft': ink(db.downbeatSoft),
    '--anim-on-wash': ink(p.highlight, ANIM_WASH),
    '--anim-downbeat-wash': ink(db.downbeat, ANIM_WASH),
    '--anim-count-downbeat': ink(d.downbeatText),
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
  // The animation backgrounds mix the ANIMATION accent into the MAIN page's
  // --paper (the animation area doesn't re-declare --paper).
  const paper = main[mode].bg;
  const accent = anim[mode].accent;
  t['--anim-bg'] = ink(animBg(paper, accent, mode));
  t['--anim-fill'] = ink(animFill(paper, accent, mode));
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

// For each 'decor' pairing, the faintest it may be. Frozen 2026-10-04 at the
// lowest ratio over every combination of the 6 hand-tuned Colors (the
// "Classics": Apricot, Burgundy, Teal, ...), which the app shipped for weeks,
// when the Color set was cut to 5 hues x Soft/Rich and the Classics were
// removed. Until then they were computed from the Classics on every run, so
// without them every decor floor would become 0 (anything passes), and
// recomputing from the remaining palettes would be circular (each checked
// against a minimum taken over itself, so nothing could ever fail). Frozen,
// the audit still catches a recipe change that fades a decor pair. (Not
// needed to keep the kept palettes' colors: none of them were ever nudged for
// a decor pair, so they come out the same with no floors at all.) A new decor
// pair needs its floor added here; without one it has no floor at all.
const DECOR_FLOORS: ReadonlyMap<string, number> = new Map<string, number>([
  ["accent (fill/stroke) on bg", 1.4830727290169554],
  ["anim-mark (Pendulum case, Karaoke box outline) on anim-bg", 1.4488562274663854],
  ["anim-on (lit stroke/dot) on anim-bg", 2.1278053400708576],
  ["anim-downbeat (lit stroke/dot/cursor) on anim-bg", 2.170144369164857],
  ["anim-downbeat (lit dot) on anim-downbeat-soft (lit box 1)", 1.9259400910254818],
  ["anim-mark (idle dot) on anim-on-soft (lit box)", 1.2690535343462064],
  ["anim-mark (Box-Dots idle dots) on anim-fill (box face)", 1.3601258839348676],
  ["anim-on-soft (lit box fill) on anim-bg", 1.1155251425470647],
  ["anim-line-faint on anim-bg", 2.069098115773421],
  ["anim-on-wash (Pendulum progress wedge) on anim-fill (meter face)", 1.220750107521444],
  ["anim-downbeat-wash (Pendulum beat-1 wedge) on anim-fill (meter face)", 1.230054076433558],
  ["anim-on (progress bar, played dots) on anim-on-soft (lit box)", 1.8850080198925503],
  ["anim-mark (Pendulum count pips) on anim-bg", 1.4488562274663854],
  ["track (empty slider/dial track) on bg", 1.1860310922420132],
]);

export function decorFloors(): ReadonlyMap<string, number> {
  return DECOR_FLOORS;
}

// The pairings a combination fails, in one mode.
export function failures(main: Palette, anim: Palette, mode: Mode): PairResult[] {
  return evaluate(comboTokens(main, anim, mode)).filter((r) => !r.ok);
}
