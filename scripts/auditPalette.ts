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
import { PALETTES } from '../src/settings/palettes.ts';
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

// Also drops `@supports not (...) { ... }` blocks: those are fallbacks for old
// browsers, and every browser this audit models supports the real value.
function stripComments(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@supports not \((?:[^()]|\([^()]*\))*\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
}

function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  const re = /(@media \(prefers-color-scheme: dark\)\s*\{\s*)?(:root(?:\[[^\]]+\])*)\s*\{([^}]*)\}/g;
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

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: RGBA, bg: RGBA): number {
  const a = luminance(overBackground(fg, bg));
  const b = luminance([bg[0], bg[1], bg[2]]);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ---------------------------------------------------------------------------
// The pairings the CSS actually uses. `fg`/`bg` are token names, or a literal
// hex for hardcoded colors (flagged so the fix is obvious).
// ---------------------------------------------------------------------------

type Tier = 'text' | 'graphic' | 'decor';
const MIN: Record<Tier, number> = { text: 4.5, graphic: 3, decor: 0 };

const PAIRS: { label: string; fg: string; bg: string; tier: Tier }[] = [
  { label: 'text-primary on bg', fg: '--text-primary', bg: '--bg', tier: 'text' },
  { label: 'text-primary on surface', fg: '--text-primary', bg: '--surface', tier: 'text' },
  { label: 'text-primary on accent-muted (Click/Drums pills, selected row)', fg: '--text-primary', bg: '--accent-muted', tier: 'text' },
  { label: 'text-primary on accent (update-banner button)', fg: '--text-primary', bg: '--accent', tier: 'text' },
  { label: 'text-secondary on bg', fg: '--text-secondary', bg: '--bg', tier: 'text' },
  { label: 'text-secondary on surface', fg: '--text-secondary', bg: '--surface', tier: 'text' },
  { label: '#000 on accent-muted (Tap label, rocker icons -- hardcoded)', fg: '#000000', bg: '--accent-muted', tier: 'text' },
  { label: 'bg on accent (Play button)', fg: '--bg', bg: '--accent', tier: 'graphic' },
  { label: 'bg on accent-bright (QueuedBadge)', fg: '--bg', bg: '--accent-bright', tier: 'text' },
  { label: 'accent as text/icon on bg (Done, checkmarks, count numbers)', fg: '--accent', bg: '--bg', tier: 'graphic' },
  { label: 'accent thumb/progress on bg', fg: '--accent', bg: '--bg', tier: 'graphic' },
  { label: 'accent-bright stroke/dot on bg (Box-Dots active box)', fg: '--accent-bright', bg: '--bg', tier: 'graphic' },
  { label: 'accent-bright dot on surface (Orbit active dot)', fg: '--accent-bright', bg: '--surface', tier: 'graphic' },
  { label: 'tick-major on bg', fg: '--tick-major', bg: '--bg', tier: 'graphic' },
  { label: 'tick-major on surface (Orbit outline)', fg: '--tick-major', bg: '--surface', tier: 'graphic' },
  { label: '#4a4a4a on surface (Orbit idle dot -- hardcoded)', fg: '#4a4a4a', bg: '--surface', tier: 'graphic' },
  { label: '#2b2420 on bg (Pendulum bob -- hardcoded)', fg: '#2b2420', bg: '--bg', tier: 'graphic' },
  { label: 'neutral on bg (Volume fill)', fg: '--neutral', bg: '--bg', tier: 'graphic' },
  { label: 'accent-muted dial track on bg', fg: '--accent-muted', bg: '--bg', tier: 'decor' },
  { label: 'tick-minor on bg', fg: '--tick-minor', bg: '--bg', tier: 'decor' },
  { label: 'accent-pale ticks on surface (Orbit)', fg: '--accent-pale', bg: '--surface', tier: 'decor' },
  { label: 'accent dot on accent-pale (Box-Dots idle dot in lit box)', fg: '--accent', bg: '--accent-pale', tier: 'decor' },
];

const HUES: (string | undefined)[] = [undefined, 'forestGreen', 'deepIndigo', 'antiqueBrass', 'burgundy', 'teal'];
const hueName = (h: string | undefined) => h ?? 'apricot';

// index.css @imports the generated palette first, so that's the source order.
const css = readFileSync(join(SRC, 'palette.generated.css'), 'utf8') + '\n' + readFileSync(join(SRC, 'index.css'), 'utf8');
const rules = parseRules(css);
const palettes = HUES.flatMap((hue) =>
  (['light', 'dark'] as const).map((theme) => ({
    name: `${hueName(hue)}/${theme}`,
    hue,
    tokens: { '--neutral': '#9a9a9a', ...cascade(rules, { hue, theme }) } as Record<string, string>,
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
for (const r of rules) for (const [k, v] of Object.entries(r.decls)) if (/^(#|rgb|color-mix)/.test(v)) declared.add(k);

console.log('\n=== 2. Color token usage (var(--x) references outside index.css) ===');
const dead: string[] = [];
for (const tok of [...declared].sort()) {
  let n = 0;
  for (const f of files) {
    if (/\/(index|palette\.generated)\.css$/.test(f)) continue;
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
const NOISE = /Debug|debug|Panel|AppNamesModal|Sheet\.css|box-shadow|rgba\(0, 0, 0/;
let literals = 0;
for (const f of files) {
  if (/\/(index|palette\.generated)\.css$|settings\/(theme|palettes)\.ts$/.test(f)) continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(line) || NOISE.test(line) || NOISE.test(f)) return;
    literals++;
    console.log(`${f.slice(SRC.length - 4)}:${i + 1}: ${line.trim()}`);
  });
}
console.log(`${literals} literal(s)`);

if (STRICT && (failures || dead.length || drift)) process.exit(1);
