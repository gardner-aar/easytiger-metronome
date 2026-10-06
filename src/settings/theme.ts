import { nearestColorName, type ColorName, type PaletteKey, type Vividness } from './explorerPalettes';

export type Theme = 'light' | 'dark' | 'system';

// Settings > Theme's choices, in order (also the Z shortcut's cycle).
export const THEME_OPTIONS: readonly { key: Theme; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

export function themeLabel(theme: Theme): string {
  return THEME_OPTIONS.find((o) => o.key === theme)?.label ?? 'System';
}

// "System" leaves data-theme unset so index.css's prefers-color-scheme
// media query takes over; Light/Dark set it so the higher-specificity
// :root[data-theme=...] rules win regardless of the OS setting.
export function applyTheme(theme: Theme): void {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

// The Color (independent of Theme above): Settings > Color picks a hue for the
// main area and one for the animation area, plus Soft or Rich for both. Each
// Color defines its own Light AND Dark values; they're generated from a recipe
// (explorerPalettes.ts) and turned into CSS by `npm run palette`
// (src/palette.generated.css), keyed by PaletteKey (e.g. 'h285-rich').
export type HueTheme = PaletteKey;

export function applyHue(hue: HueTheme): void {
  document.documentElement.setAttribute('data-hue', hue);
}

// Carrying over a saved Color from before 2026-10-04, when Settings > Color
// offered 30 (12 hues x Soft/Rich, e.g. 'h105-soft', plus 6 hand-tuned
// "Classics"): the nearest of the 5 hues kept, by OKLCH hue, and its
// vividness (the Classics were Soft-like). Apricot, the old default, returns
// null: it was what every install had unless someone picked otherwise, so it
// takes the new defaults instead.
const CLASSIC_HUE_DEG: Record<string, number> = {
  burgundy: 5,
  antiqueBrass: 93,
  forestGreen: 158,
  teal: 203,
  deepIndigo: 290,
};

export function legacyColor(v: unknown): { name: ColorName; vividness: Vividness } | null {
  if (typeof v !== 'string') return null;
  const m = /^h(\d{3})-(soft|rich)$/.exec(v);
  if (m) return { name: nearestColorName(Number(m[1])), vividness: m[2] as Vividness };
  if (v in CLASSIC_HUE_DEG) return { name: nearestColorName(CLASSIC_HUE_DEG[v]), vividness: 'soft' };
  return null;
}
