// The role tokens DERIVED from a palette's authored colors so they meet a
// contrast bar against them: --accent-text, --on-accent, --on-highlight,
// --inverse-accent. Shared by scripts/generatePalette.ts (which writes them
// into src/palette.generated.css) and settings/paletteChecks.ts (which models
// the same tokens to check any main + animation pairing), so the two can't
// drift. Pure: no `document`, and only relative `.ts` imports, because the
// node-side scripts load it directly.

import type { ModeColors, Palette } from './palettes.ts';
import { contrastHex, hexToOklch, luminanceHex, oklchToHex } from './colorMath.ts';

// WCAG bar for small text. Icons and large text only need 3:1, but one token
// serves both, so it's solved for the stricter one.
export const TEXT_MIN = 4.5;
const WHITE = '#ffffff';
const BLACK = '#000000';

export type Mode = 'light' | 'dark';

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
  const backgrounds = [m.bg, m.surface, m.accentMuted];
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

export interface Derived {
  accentText: string;
  onAccent: string;
  inverseAccent: string;
}

export function derive(p: Palette, mode: Mode): Derived {
  return {
    accentText: accentText(p[mode], mode),
    // The ink is always Light's text color, which is the dark one.
    onAccent: onColor(p[mode].accent, p.light.textPrimary),
    inverseAccent: inverseAccent(p, mode),
  };
}

// --on-highlight: the label on the lit-beat highlight fill, same in Light and Dark.
export function onHighlight(p: Palette): string {
  return onColor(p.highlight, p.light.textPrimary);
}
