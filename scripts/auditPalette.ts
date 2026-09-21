// Repeatable audit of the app's color palette (src/palette.generated.css + index.css) -- the numbers
// behind docs/color-audit.md.
//
//   npm run audit:palette             print the report
//   npm run audit:palette -- --strict exit 1 if any text/graphic pairing is below its bar
//
// It reads the CSS the way a browser would (specificity + source order, with
// the prefers-color-scheme media block ignored: "System" resolves to one of
// the explicit Light/Dark states, so those 12 hue x theme states cover it), then:
//   1. checks contrast for every foreground/background pairing the CSS really uses,
//   2. lists color tokens that are declared but never referenced (dead),
//   3. checks the palette has one source of truth (palettes.ts): the generated CSS is
//      current, and the apricot values in index.html / the manifest still match,
//   4. lists hardcoded color literals outside index.css.
//
// When a component starts using a token in a new way, add its pairing to PAIRS.
// Tiers: 'text' needs 4.5:1, 'graphic' (icons, thumbs, strokes) 3:1, 'decor'
// (tracks, faint ticks) is reported but never fails.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTES, PARTNER_HUE } from '../src/settings/palettes.ts';
import type { HueKey } from '../src/settings/palettes.ts';
import { contrastRgb } from './colorMath.ts';
import { generatePaletteCss } from './generatePalette.ts';

const SRC = new URL('../src/', import.meta.url).pathname;
const STRICT = process.argv.includes('--strict');

// ---------------------------------------------------------------------------
// CSS parsing: just enough of a cascade for index.css's `:root[...]` blocks.
// ---------------------------------------------------------------------------

interface Rule {
  inDarkMedia: boolean;
  attrs: [string, string][];
  specificity: number;
  order: number;
  decls: Record<string, string>;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  const re = /(@media \(prefers-color-scheme: dark\)\s*\{\s*)?(:root(?:\[[^\]]+\])*)(?:\s*,\s*\[data-anim-hue\])?\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stripComments(css)))) {
    const decls: Record<string, string> = {};
    for (const d of m[3].matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) decls[d[1]] = d[2].trim();
    const attrs = [...m[2].matchAll(/\[data-(hue|theme)='(\w+)'\]/g)].map((a): [string, string] => [a[1], a[2]]);
    rules.push({ inDarkMedia: !!m[1], attrs, specificity: 1 + attrs.length, order: rules.length, decls });
  }
  return rules;
}

interface State {
  hue: string | undefined; // undefined = apricot (no data-hue rules)
  theme: 'light' | 'dark';
}

function cascade(rules: Rule[], state: State): Record<string, string> {
  const value: Record<string, string> = {};
  const winner: Record<string, { specificity: number; order: number }> = {};
  for (const r of rules) {
    if (r.inDarkMedia) continue; // covered by the explicit theme states, see header
    const ctx: Record<string, string | undefined> = { hue: state.hue, theme: state.theme };
    if (!r.attrs.every(([k, v]) => ctx[k] === v)) continue;
    for (const [k, v] of Object.entries(r.decls)) {
      const w = winner[k];
      if (!w || r.specificity > w.specificity || (r.specificity === w.specificity && r.order > w.order)) {
        winner[k] = { specificity: r.specificity, order: r.order };
        value[k] = v;
      }
    }
  }
  return value;
}

// ---------------------------------------------------------------------------
// Color math (WCAG 2 relative luminance / contrast ratio).
// ---------------------------------------------------------------------------

type RGBA = [number, number, number, number];

function parseColor(s: string, tokens: Record<string, string>): RGBA {
  const alias = s.match(/^var\((--[a-z-]+)\)$/); // e.g. --anim-marker: var(--text-primary)
  if (alias) return parseColor(tokens[alias[1]], tokens);
  let m = s.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)).concat(1) as RGBA;
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(',').map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  // Derived tokens (see index.css): color-mix(in srgb, var(--x) N%, transparent)
  m = s.match(/^color-mix\(in srgb, var\((--[a-z-]+)\) (\d+)%, transparent\)$/);
  if (m) {
    const base = parseColor(tokens[m[1]], tokens);
    return [base[0], base[1], base[2], Number(m[2]) / 100];
  }
  throw new Error(`can't parse color: ${s}`);
}

function overBackground(fg: RGBA, bg: RGBA): [number, number, number] {
  return [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])) as [number, number, number];
}

function contrast(fg: RGBA, bg: RGBA): number {
  return contrastRgb(overBackground(fg, bg), [bg[0], bg[1], bg[2]]);
}

// ---------------------------------------------------------------------------
// The pairings the CSS actually uses. `fg`/`bg` are token names, or a literal
// hex for hardcoded colors (flagged so the fix is obvious).
// ---------------------------------------------------------------------------

type Tier = 'text' | 'graphic' | 'decor';
const MIN: Record<Tier, number> = { text: 4.5, graphic: 3, decor: 0 };

const PAIRS: { label: string; fg: string; bg: string; tier: Tier }[] = [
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
  // --- Held to no bar, on purpose ---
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

const PARTNER_KEYS = Object.keys(PARTNER_HUE) as HueKey[];
const HUES: (string | undefined)[] = [undefined, 'forestGreen', 'deepIndigo', 'antiqueBrass', 'burgundy', 'teal'];
const hueName = (h: string | undefined) => h ?? 'apricot';

// index.css @imports the generated palette first, so that's the source order.
const css = readFileSync(join(SRC, 'palette.generated.css'), 'utf8') + '\n' + readFileSync(join(SRC, 'index.css'), 'utf8');
const rules = parseRules(css);
const palettes = HUES.flatMap((hue) =>
  (['light', 'dark'] as const).map((theme) => ({
    name: `${hueName(hue)}/${theme}`,
    hue,
    tokens: cascade(rules, { hue, theme }) as Record<string, string>,
  })),
);

// ---------------------------------------------------------------------------
// 1. Contrast
// ---------------------------------------------------------------------------

console.log('=== 1. Contrast (fg on bg), 6 hues x light/dark ===');
let failures = 0;
for (const p of PAIRS) {
  const results = palettes.map((pal) => {
    const val = (t: string) => parseColor(t.startsWith('#') ? t : pal.tokens[t], pal.tokens);
    return { name: pal.name, ratio: contrast(val(p.fg), val(p.bg)) };
  });
  const min = MIN[p.tier];
  const bad = results.filter((r) => r.ratio < min);
  const ratios = results.map((r) => r.ratio);
  if (p.tier !== 'decor') failures += bad.length;
  const status = p.tier === 'decor' ? 'info' : bad.length ? 'FAIL' : 'ok  ';
  const range = `${Math.min(...ratios).toFixed(2)}..${Math.max(...ratios).toFixed(2)}`;
  const need = p.tier === 'decor' ? '   -' : `>=${min}`;
  console.log(`${status} ${p.label.padEnd(66)} need ${need.padEnd(5)} range ${range}`);
  if (bad.length) console.log(`       below bar: ${bad.map((r) => `${r.name}=${r.ratio.toFixed(2)}`).join('  ')}`);
}
console.log(`failing cells (text/graphic tiers): ${failures}`);

// ---------------------------------------------------------------------------
// 2. Dead color tokens
// ---------------------------------------------------------------------------

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(css|tsx?)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk(SRC);
const declared = new Set<string>();
for (const r of rules) for (const [k, v] of Object.entries(r.decls)) if (/^(#|rgb|color-mix|var\()/.test(v)) declared.add(k);

console.log('\n=== 2. Color token usage (var(--x) references; index.css aliases count) ===');
const dead: string[] = [];
for (const tok of [...declared].sort()) {
  let n = 0;
  for (const f of files) {
    if (f.endsWith('/palette.generated.css')) continue;
    n += (readFileSync(f, 'utf8').match(new RegExp(`var\\(${tok}[,) ]`, 'g')) ?? []).length;
  }
  console.log(`${n === 0 ? 'DEAD' : '    '} ${tok.padEnd(18)} ${n}`);
  if (n === 0) dead.push(tok);
}
console.log(dead.length ? `dead tokens: ${dead.join(', ')}` : 'no dead tokens');

// ---------------------------------------------------------------------------
// 3. One source of truth
// ---------------------------------------------------------------------------

console.log('\n=== 3. Single source of truth (settings/palettes.ts) ===');
let drift = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) drift++;
  console.log(`${ok ? 'ok  ' : 'DRIFT'} ${what}`);
};
check(
  readFileSync(join(SRC, 'palette.generated.css'), 'utf8') === generatePaletteCss(),
  'src/palette.generated.css matches palettes.ts (else run `npm run palette`)',
);
check(
  Object.keys(PALETTES).join() === HUES.map(hueName).join(),
  'this script models every palette in palettes.ts (update HUES when adding a Color)',
);
check(
  PARTNER_KEYS.length === Object.keys(PALETTES).length && PARTNER_KEYS.every((k) => PARTNER_HUE[PARTNER_HUE[k]] === k),
  'PARTNER_HUE covers every Color and pairs are mutual',
);
// The animation stylesheets read ONLY --anim-* colors (the whole point of the role tokens): a raw --accent or a
// hardcoded hex in there would silently ignore the Animation Color setting.
for (const f of files.filter((f) => /\/animation\/.*\.css$/.test(f))) {
  const bad = readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .match(/var\(--(?!anim-)[a-z-]+\)|#[0-9a-fA-F]{3,8}\b|rgba?\(/g);
  check(!bad, `${f.slice(SRC.length)} reads only --anim-* colors${bad ? ` (found ${bad.join(', ')})` : ''}`);
}
// The apricot values that live outside CSS: the static browser/PWA chrome
// colors can't follow the picked Color, but they should track apricot.
const apricot = PALETTES.apricot;
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const manifest = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
check(html.includes(`content="${apricot.light.accent}" media="(prefers-color-scheme: light)"`), 'index.html light theme-color = apricot light accent');
check(html.includes(`content="${apricot.dark.accent}" media="(prefers-color-scheme: dark)"`), 'index.html dark theme-color = apricot dark accent');
check(manifest.includes(`theme_color: '${apricot.light.accent}'`), 'manifest theme_color = apricot light accent');
check(manifest.includes(`background_color: '${apricot.light.surface}'`), 'manifest background_color = apricot light surface');

// ---------------------------------------------------------------------------
// 4. Hardcoded color literals outside index.css (dev-only panels and plain
// black shadows/scrims are noise, so they're filtered out).
// ---------------------------------------------------------------------------

console.log('\n=== 4. Hardcoded color literals outside index.css ===');
const NOISE = /Debug|debug|Panel|AppNamesModal|Sheet\.css|box-shadow|rgba\(0, 0, 0|rgba\(255, 255, 255/;
let literals = 0;
for (const f of files) {
  if (/\/(index|palette\.generated)\.css$|settings\/(theme|palettes)\.ts$/.test(f)) continue;
  // Blank out /* comments */ but keep their newlines, so line numbers stay right.
  const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  let selector = '';
  text.split('\n').forEach((line, i) => {
    if (/\{\s*$/.test(line) && !/^\s/.test(line)) selector = line; // the enclosing top-level rule
    if (!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(line) || NOISE.test(line) || NOISE.test(f) || /debug/i.test(selector)) return;
    literals++;
    console.log(`${f.slice(SRC.length - 4)}:${i + 1}: ${line.trim()}`);
  });
}
console.log(`${literals} literal(s)`);

if (STRICT && (failures || dead.length || drift)) process.exit(1);
