// The role tokens DERIVED from a palette's authored colors so they meet a
// contrast bar against them: --accent-text, --on-accent, --on-highlight,
// --inverse-accent, and the animation downbeat colors (--downbeat,
// --downbeat-soft, --downbeat-text). Shared by scripts/generatePalette.ts (which writes them
// into src/palette.generated.css) and settings/paletteChecks.ts (which models
// the same tokens to check any main + animation pairing), so the two can't
// drift. Pure: no `document`, and only relative `.ts` imports, because the
// node-side scripts load it directly.

import type { ModeColors, Palette } from './palettes.ts';
import { contrastHex, hexToOklch, luminanceHex, mixHex, oklchToHex } from './colorMath.ts';

// WCAG bar for small text. Icons and large text only need 3:1, but one token
// serves both, so it's solved for the stricter one.
export const TEXT_MIN = 4.5;
const WHITE = '#ffffff';
const BLACK = '#000000';

export type Mode = 'light' | 'dark';

// Page vs. animation-area background: the animation panel is always the
// LIGHTER of the two, so the eye goes to it. In Light the page (--bg) is the
// authored white with this Color's accent mixed in, and the animation area
// sits on the plain white (--paper); in Dark the page is the authored bg and
// the animation panel is the tinted one. --bg is written already tinted into
// the generated CSS, so every contrast rule solves against the page as it
// really looks.
export const PAGE_TINT: Record<Mode, number> = { light: 0.08, dark: 0 };
// index.css: --anim-bg mixes the ANIMATION accent into --paper at this
// fraction (the generator writes it as --anim-bg-tint), and --anim-fill (the
// meter face, box faces, Orbit shape) at ANIM_FILL_TINT in both modes.
export const ANIM_BG_TINT: Record<Mode, number> = { light: 0, dark: 0.08 };
export const ANIM_FILL_TINT = 0.15;

// The page background as the CSS writes it (--bg).
export function pageBg(m: ModeColors, mode: Mode): string {
  return mixHex(m.bg, m.accent, PAGE_TINT[mode]);
}

// The animation area's backgrounds, given the page's --paper (the authored
// bg) and the animation accent.
export function animBg(paper: string, accent: string, mode: Mode): string {
  return mixHex(paper, accent, ANIM_BG_TINT[mode]);
}
export function animFill(paper: string, accent: string): string {
  return mixHex(paper, accent, ANIM_FILL_TINT);
}

// The downbeat (count position 1) is drawn in this Color's highlight rotated
// round the color wheel by a small step -- an ANALOGOUS hue, a near neighbor
// of the regular lit beat rather than its complement (a +150 partner hue was
// tried first and read as unrelated). Same OKLCH lightness and chroma (less
// chroma if it would leave sRGB), so it glows as strongly as the lit beat.
// The step goes whichever way lands farther from MUDDY_HUE: rotated into the
// olive/yellow-green band, oranges turned mustard and greens turned khaki.
const DOWNBEAT_HUE_STEP = 40;
const MUDDY_HUE = 105;
const DOWNBEAT_TEXT_MARGIN = 0.2;

// Walk `start` toward darker or lighter -- OKLCH lightness only, same hue and
// chroma, so a pastel orange becomes a burnt orange rather than brown -- until
// `ok` passes. null if it never does.
function deepen(start: string, direction: 'darker' | 'lighter', ok: (c: string) => boolean): string | null {
  const [L, C, H] = hexToOklch(start);
  const step = direction === 'darker' ? -0.005 : 0.005;
  for (let l = L + step; l > 0 && l < 1; l += step) {
    const c = oklchToHex([l, C, H]);
    if (ok(c)) return c;
  }
  return null;
}

// The accent as *ink* -- for text and icons sitting on bg / surface /
// accent-muted. The light-mode accents are pastel fills (1.5-2.9:1 on white),
// far too faint for text, so this is the accent made deeper (Light) or lighter
// (Dark) just until it clears TEXT_MIN on the worst of those three
// backgrounds; unchanged if it already passes.
function accentText(m: ModeColors, mode: Mode): string {
  const backgrounds = [pageBg(m, mode), m.surface, m.accentMuted];
  const worst = (c: string) => Math.min(...backgrounds.map((b) => contrastHex(c, b)));
  if (worst(m.accent) >= TEXT_MIN) return m.accent;
  return deepen(m.accent, mode === 'light' ? 'darker' : 'lighter', (c) => worst(c) >= TEXT_MIN) ?? (mode === 'light' ? BLACK : WHITE);
}

// The label color on a filled control: this Color's own dark ink if it reads,
// else white, else black (mid-tone fills -- a rose or a violet -- can fall
// between the ink and white); if none clears TEXT_MIN, the best of them.
export function onColor(fill: string, ink: string): string {
  const candidates = [ink, WHITE, BLACK];
  return (
    candidates.find((c) => contrastHex(c, fill) >= TEXT_MIN) ??
    candidates.reduce((best, c) => (contrastHex(c, fill) > contrastHex(best, fill) ? c : best))
  );
}

// An accent link/label that has to sit on an INVERSE surface (--inverse-bg is
// --text-primary, so it's dark in Light and light in Dark). The mode's own
// accent works on Light's dark surface; on Dark's light surface it doesn't, so
// take the other mode's accent and deepen it against the surface it will
// actually sit on.
function inverseAccent(p: Palette, mode: Mode): string {
  const surface = p[mode].textPrimary;
  const ok = (c: string) => contrastHex(c, surface) >= TEXT_MIN;
  if (ok(p[mode].accent)) return p[mode].accent;
  const other = p[mode === 'light' ? 'dark' : 'light'];
  const direction = luminanceHex(surface) > 0.5 ? 'darker' : 'lighter';
  return (ok(other.accent) ? other.accent : deepen(other.accent, direction, ok)) ?? (direction === 'darker' ? BLACK : WHITE);
}

function rotateHue(hex: string, degrees: number): string {
  const [L, C, H] = hexToOklch(hex);
  return oklchToHex([L, C, (H + degrees + 360) % 360]);
}

// Circular distance between two hues, in degrees (0..180).
function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

// --downbeat / --downbeat-soft: the lit downbeat's stroke/dot and box fill.
// Like --highlight(-soft), the same in Light and Dark. The direction is picked
// from the highlight and applied to both, so the pair stays matched.
export function downbeat(p: Palette): { downbeat: string; downbeatSoft: string } {
  const H = hexToOklch(p.highlight)[2];
  const away = (step: number) => hueDistance(H + step, MUDDY_HUE);
  const shift = away(DOWNBEAT_HUE_STEP) >= away(-DOWNBEAT_HUE_STEP) ? DOWNBEAT_HUE_STEP : -DOWNBEAT_HUE_STEP;
  return {
    downbeat: rotateHue(p.highlight, shift),
    downbeatSoft: rotateHue(p.highlightSoft, shift),
  };
}

// --downbeat-text: the downbeat as ink, for the "1" count number -- deepened
// (Light) or lightened (Dark) just until it clears TEXT_MIN on the animation
// area's backgrounds (--anim-bg and the faces' --anim-fill).
function downbeatText(p: Palette, mode: Mode): string {
  const m = p[mode];
  const backgrounds = [animBg(m.bg, m.accent, mode), animFill(m.bg, m.accent)];
  const worst = (c: string) => Math.min(...backgrounds.map((b) => contrastHex(c, b)));
  // A little headroom over TEXT_MIN: the animation area can sit on another
  // Color's page (a separate Animation Color), whose --paper differs slightly.
  const bar = TEXT_MIN + DOWNBEAT_TEXT_MARGIN;
  const start = downbeat(p).downbeat;
  if (worst(start) >= bar) return start;
  return deepen(start, mode === 'light' ? 'darker' : 'lighter', (c) => worst(c) >= bar) ?? (mode === 'light' ? BLACK : WHITE);
}

export interface Derived {
  accentText: string;
  onAccent: string;
  inverseAccent: string;
  downbeatText: string;
}

export function derive(p: Palette, mode: Mode): Derived {
  return {
    accentText: accentText(p[mode], mode),
    // The ink is always Light's text color, which is the dark one.
    onAccent: onColor(p[mode].accent, p.light.textPrimary),
    inverseAccent: inverseAccent(p, mode),
    downbeatText: downbeatText(p, mode),
  };
}

// --on-highlight: the label on the lit-beat highlight fill, same in Light and Dark.
export function onHighlight(p: Palette): string {
  return onColor(p.highlight, p.light.textPrimary);
}
