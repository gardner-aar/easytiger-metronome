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
//   4. lists hardcoded color literals outside index.css,
//   5. checks the token model in settings/paletteChecks.ts gives the same contrast as the real CSS,
//   6. enumerates EVERY combination Settings > Color can make (main palette x animation
//      palette x Light/Dark) against the same pairings, so an unreadable one can't ship.
//
// When a component starts using a token in a new way, add its pairing to PAIRS
// (settings/paletteChecks.ts, shared with the app's own gate).
// Tiers: 'text' needs 4.5:1, 'graphic' (icons, thumbs, strokes) 3:1, 'decor'
// (tracks, faint ticks, the lit-beat highlight) has no fixed bar but may never be
// fainter than the faintest combination the shipped Colors can already make.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_HUE, PALETTES, PARTNER_HUE } from '../src/settings/palettes.ts';
import type { HueKey } from '../src/settings/palettes.ts';
import { ALL_KEYS, ALL_PALETTES, EXPLORER_PALETTES, explorerPartner } from '../src/settings/explorerPalettes.ts';
import { contrastRgb } from '../src/settings/colorMath.ts';
import { PAIRS, TIER_MIN as MIN, comboTokens, decorFloors, evaluate, failures as comboFailures } from '../src/settings/paletteChecks.ts';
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
    const attrs = [...m[2].matchAll(/\[data-(hue|theme)='([\w-]+)'\]/g)].map((a): [string, string] => [a[1], a[2]]);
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
  // Tinted backgrounds (see index.css --anim-bg): color-mix(in srgb, var(--a) N%, var(--b)), both opaque;
  // N may itself be a var() holding a percentage (--anim-bg-tint).
  m = s.match(/^color-mix\(in srgb, var\((--[a-z-]+)\) (\d+%|var\(--[a-z-]+\)), var\((--[a-z-]+)\)\)$/);
  if (m) {
    const a = parseColor(tokens[m[1]], tokens);
    const b = parseColor(tokens[m[3]], tokens);
    const pct = m[2].startsWith('var(') ? tokens[m[2].slice(4, -1)] : m[2];
    const t = parseFloat(pct) / 100;
    // Rounded to 8-bit, as it's displayed (and as paletteChecks' mixHex models it).
    return [0, 1, 2].map((i) => Math.round(a[i] * t + b[i] * (1 - t))).concat(1) as RGBA;
  }
  throw new Error(`can't parse color: ${s}`);
}

function overBackground(fg: RGBA, bg: RGBA): [number, number, number] {
  return [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])) as [number, number, number];
}

function contrast(fg: RGBA, bg: RGBA): number {
  return contrastRgb(overBackground(fg, bg), [bg[0], bg[1], bg[2]]);
}

// The pairings live in settings/paletteChecks.ts (PAIRS), shared with the app.

const PARTNER_KEYS = Object.keys(PARTNER_HUE) as HueKey[];
// Every Color, the Classics and the generated candidates; the default has no data-hue rules.
const HUES: (string | undefined)[] = ALL_KEYS.map((k) => (k === DEFAULT_HUE ? undefined : k));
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

console.log(`=== 1. Contrast (fg on bg), ${HUES.length} hues x light/dark ===`);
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
  'src/palette.generated.css matches palettes.ts + the candidate palettes (else run `npm run palette`)',
);
check(
  Object.keys(ALL_PALETTES).join() === HUES.map(hueName).join(),
  'this script models every Color (palettes.ts + the candidates)',
);
check(
  PARTNER_KEYS.length === Object.keys(PALETTES).length && PARTNER_KEYS.every((k) => PARTNER_HUE[PARTNER_HUE[k]] === k),
  'PARTNER_HUE covers every Classic and pairs are mutual',
);
check(
  Object.keys(EXPLORER_PALETTES).every((k) => {
    const key = k as keyof typeof EXPLORER_PALETTES;
    return explorerPartner(explorerPartner(key)) !== key ? true : explorerPartner(key) in EXPLORER_PALETTES;
  }),
  'every candidate palette has a partner that exists',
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
  if (/\/(index|palette\.generated)\.css$|settings\/(theme|palettes|palette[A-Za-z]*|colorMath|explorerPalettes)\.ts$/.test(f)) continue;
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

// ---------------------------------------------------------------------------
// 5. The token model (settings/paletteChecks.ts) vs. the real CSS
// ---------------------------------------------------------------------------

console.log('\n=== 5. Token model matches the cascaded CSS (every Color x Light/Dark, same-palette) ===');
let modelDrift = 0;
for (const pal of palettes) {
  const key = (pal.hue ?? DEFAULT_HUE) as keyof typeof ALL_PALETTES;
  const mode = pal.name.endsWith('/dark') ? 'dark' : 'light';
  const model = evaluate(comboTokens(ALL_PALETTES[key], ALL_PALETTES[key], mode));
  for (const r of model) {
    const val = (t: string) => parseColor(t.startsWith('#') ? t : pal.tokens[t], pal.tokens);
    const css = contrast(val(r.pair.fg), val(r.pair.bg));
    if (Math.abs(css - r.ratio) > 0.01) {
      modelDrift++;
      console.log(`DRIFT ${pal.name} ${r.pair.label}: model ${r.ratio.toFixed(3)} vs css ${css.toFixed(3)}`);
    }
  }
}
console.log(modelDrift ? `${modelDrift} pairing(s) differ` : 'ok   model and CSS agree on every pairing');

// ---------------------------------------------------------------------------
// 6. Every combination Settings > Color can make
// ---------------------------------------------------------------------------

console.log(`\n=== 6. Every combination: ${ALL_KEYS.length} main x ${ALL_KEYS.length} animation x light/dark ===`);
const floors = decorFloors();
console.log('decor floors (the faintest the shipped Colors already make; candidates may not go below):');
for (const [label, v] of floors) console.log(`       ${v.toFixed(2)}  ${label}`);
let combos = 0;
let combosBad = 0;
const worst = new Map<string, { ratio: number; min: number; where: string }>();
for (const main of ALL_KEYS) {
  for (const anim of ALL_KEYS) {
    for (const mode of ['light', 'dark'] as const) {
      combos++;
      const bad = comboFailures(ALL_PALETTES[main], ALL_PALETTES[anim], mode);
      if (bad.length) combosBad++;
      for (const r of bad) {
        const w = worst.get(r.pair.label);
        if (!w || r.ratio < w.ratio) worst.set(r.pair.label, { ratio: r.ratio, min: r.min, where: `${main} + ${anim} / ${mode}` });
      }
    }
  }
}
for (const [label, w] of worst) console.log(`FAIL  ${label}: worst ${w.ratio.toFixed(2)} < ${w.min.toFixed(2)} at ${w.where}`);
console.log(`${combos} combinations checked, ${combosBad} below a bar`);

if (STRICT && (failures || dead.length || drift || modelDrift || combosBad)) process.exit(1);
