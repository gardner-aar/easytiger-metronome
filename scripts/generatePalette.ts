// Turns src/settings/palettes.ts (the one place Colors are defined) into
// src/palette.generated.css, which index.css @imports.
//
//   npm run palette              (re)write src/palette.generated.css
//   npm run palette -- --check   exit 1 if the committed file is stale
//
// The output is deliberately plain CSS custom properties in the 4-block
// structure the app has always used, NOT light-dark(): the app's browser floor
// is iOS/Safari 16.4 (CLAUDE.md). The generated file is committed, like the
// sample WAVs from `npm run samples`, so the build never has to run this.
//
// Besides the authored colors it derives the role tokens that have to meet a
// contrast bar against the authored ones (--accent-text, --on-accent,
// --on-highlight, --inverse-accent), so a new Color gets them for free and
// they can't drift from the palette they belong to.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_HUE, PALETTES } from '../src/settings/palettes.ts';
import type { ModeColors, Palette } from '../src/settings/palettes.ts';
import { contrastHex, hexToOklch, luminanceHex, oklchToHex } from './colorMath.ts';

export const OUTPUT_PATH = fileURLToPath(new URL('../src/palette.generated.css', import.meta.url));

// WCAG bar for small text. Icons and large text only need 3:1, but one token
// serves both, so it's solved for the stricter one.
const TEXT_MIN = 4.5;
const WHITE = '#ffffff';
const BLACK = '#000000';

// palettes.ts field -> CSS custom property. Order is the order they're written.
const MODE_TOKENS: [keyof ModeColors, string][] = [
  ['bg', '--bg'],
  ['surface', '--surface'],
  ['textPrimary', '--text-primary'],
  ['textSecondary', '--text-secondary'],
  ['accent', '--accent'],
  ['accentMuted', '--accent-muted'],
  ['border', '--border'],
];

type Mode = 'light' | 'dark';

// ---------------------------------------------------------------------------
// Derived role tokens
// ---------------------------------------------------------------------------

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
function onColor(fill: string, ink: string): string {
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

interface Derived {
  accentText: string;
  onAccent: string;
  inverseAccent: string;
}

function derive(p: Palette, mode: Mode): Derived {
  return {
    accentText: accentText(p[mode], mode),
    // The ink is always Light's text color, which is the dark one.
    onAccent: onColor(p[mode].accent, p.light.textPrimary),
    inverseAccent: inverseAccent(p, mode),
  };
}

// ---------------------------------------------------------------------------
// CSS emission
// ---------------------------------------------------------------------------

const HEADER = `/* GENERATED by scripts/generatePalette.ts from src/settings/palettes.ts.
   Don't edit this file by hand: change palettes.ts and run \`npm run palette\`
   (\`npm run audit:palette\` fails if this file is stale).

   The color palette as plain CSS custom properties -- no light-dark(), so it
   works on every browser the app supports (iOS/Safari 16.4+, see CLAUDE.md).

   Two independent axes: Theme (Settings > Theme: System/Light/Dark) and Color
   (Settings > Color, settings/theme.ts's HueTheme). Every Color defines its own
   Light AND Dark values, in 4 blocks: the unscoped default, a
   prefers-color-scheme: dark media block, and explicit [data-theme='light'] /
   [data-theme='dark'] blocks. The explicit blocks are more specific than the
   media block, so an explicit Light/Dark choice wins over the OS setting
   whichever one the OS is in; "System" leaves data-theme unset so the media
   block takes over.

   'apricot' is the original palette and has no [data-hue] rules: it's the bare
   :root and [data-theme] blocks, what applies when data-hue isn't set (or is
   'apricot'), so an install with no saved Color sees no change. Every other
   Color's blocks come later in source, so they win on specificity ties.

   --highlight / --highlight-soft (the Box-Dots/Orbit "VU-meter glow", also the
   Settings > Color swatch) and --on-highlight are the same value in Light and
   Dark within a Color -- like a real VU meter's face, the glow doesn't change
   with room lighting -- so they're written once, in each Color's first
   (unscoped) block, and differ across Colors so each glow still feels native
   to its theme.

   --accent-text, --on-accent and --inverse-accent are DERIVED from the authored
   colors to meet a contrast bar (see the generator): the accent as text/icon
   ink, the label color on an accent fill, and the accent link color on an
   inverse (--text-primary) surface.

   The [data-anim-hue] blocks at the bottom re-declare just the colors the
   animation area uses, so it can run a different Color than the rest of the UI
   (Settings > Advanced > Animations > Animation Color). They apply on the
   element itself, so they win over the values it would inherit from :root
   regardless of specificity. */
`;

function block(selector: string, lines: string[], indent = ''): string {
  return `${indent}${selector} {\n${lines.join('\n')}\n${indent}}`;
}

function modeDecls(p: Palette, mode: Mode, indent: string): string[] {
  const d = derive(p, mode);
  return [
    ...MODE_TOKENS.map(([key, prop]) => `${indent}${prop}: ${p[mode][key]};`),
    `${indent}--accent-text: ${d.accentText};`,
    `${indent}--on-accent: ${d.onAccent};`,
    `${indent}--inverse-accent: ${d.inverseAccent};`,
  ];
}

function glowDecls(p: Palette, indent: string): string[] {
  return [
    `${indent}--highlight: ${p.highlight};`,
    `${indent}--highlight-soft: ${p.highlightSoft};`,
    `${indent}--on-highlight: ${onColor(p.highlight, p.light.textPrimary)};`,
  ];
}

// One Color's 4 blocks. `hue` is undefined for the default Color, whose
// selectors carry no [data-hue].
function paletteBlocks(hue: string | undefined, p: Palette): string[] {
  const at = hue ? `:root[data-hue='${hue}']` : ':root';
  return [
    block(at, ['  color-scheme: light dark;', ...modeDecls(p, 'light', '  '), ...glowDecls(p, '  ')]),
    `@media (prefers-color-scheme: dark) {\n${block(at, modeDecls(p, 'dark', '    '), '  ')}\n}`,
    block(`${at}[data-theme='light']`, ['  color-scheme: light;', ...modeDecls(p, 'light', '  ')]),
    block(`${at}[data-theme='dark']`, ['  color-scheme: dark;', ...modeDecls(p, 'dark', '  ')]),
  ];
}

// The subset of a Color the animation area reads, scoped to an element with
// data-anim-hue instead of :root. Deliberately leaves out --bg and --border
// (the frame and page chrome around the animation stay the page's Color).
const SCOPED_TOKENS = new Set(['--surface', '--text-primary', '--text-secondary', '--accent', '--accent-text']);

function scopedDecls(p: Palette, mode: Mode, indent: string): string[] {
  return modeDecls(p, mode, indent).filter((line) => SCOPED_TOKENS.has(line.trim().split(':')[0]));
}

function scopedBlocks(hue: string, p: Palette): string[] {
  const at = `[data-anim-hue='${hue}']`;
  const glow = glowDecls(p, '  ').filter((line) => !line.includes('--on-highlight'));
  return [
    block(at, [...scopedDecls(p, 'light', '  '), ...glow]),
    `@media (prefers-color-scheme: dark) {\n${block(at, scopedDecls(p, 'dark', '    '), '  ')}\n}`,
    block(`:root[data-theme='light'] ${at}`, scopedDecls(p, 'light', '  ')),
    block(`:root[data-theme='dark'] ${at}`, scopedDecls(p, 'dark', '  ')),
  ];
}

export function generatePaletteCss(): string {
  const parts = [HEADER, ...paletteBlocks(undefined, PALETTES[DEFAULT_HUE])];
  const entries = Object.entries<Palette>(PALETTES);
  for (const [hue, p] of entries) {
    if (hue === DEFAULT_HUE) continue;
    parts.push(`/* ---- ${hue} ---- */`, ...paletteBlocks(hue, p));
  }
  parts.push('/* ---- animation area: [data-anim-hue] ---- */');
  for (const [hue, p] of entries) parts.push(...scopedBlocks(hue, p));
  return parts.join('\n\n') + '\n';
}

// Run only when executed directly, not when the audit script imports us.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const css = generatePaletteCss();
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(OUTPUT_PATH, 'utf8');
    } catch {
      // missing file counts as stale
    }
    if (current !== css) {
      console.error('src/palette.generated.css is stale -- run `npm run palette`.');
      process.exit(1);
    }
    console.log('src/palette.generated.css is up to date.');
  } else {
    writeFileSync(OUTPUT_PATH, css);
    console.log(`wrote ${OUTPUT_PATH}`);
  }
}
