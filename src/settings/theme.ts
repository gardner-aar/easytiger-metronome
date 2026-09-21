import { PALETTES, PARTNER_HUE, type Palette } from './palettes';
import { ALL_KEYS, explorerPartner, isExplorerKey, isPaletteKey, type PaletteKey } from './explorerPalettes';

export type Theme = 'light' | 'dark' | 'system';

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

// The color palette (independent of Theme/Appearance above) -- each defines
// its own light AND dark pair. Every Color is defined once, in palettes.ts,
// and turned into CSS by `npm run palette` (src/palette.generated.css); the
// type and list below derive from it. 'apricot' is the original,
// already-shipped default and deliberately has no [data-hue='apricot'] rules
// in the generated CSS -- it's what you get when data-hue isn't set at all,
// so existing installs (persisted state with no hueTheme yet) see zero visual
// change until they explicitly pick something else.
//
// HueTheme also covers the Color Explorer's generated palettes (see
// explorerPalettes.ts), so a tester can keep one with "Use this". They have
// their own [data-hue] rules in the generated CSS but are deliberately NOT in
// HUE_OPTIONS below, which is the plain Settings > Color list: the explorer is
// how you browse them, and a saved one that no longer exists falls back to
// apricot in appState.ts's validation like any unknown key.
export type HueTheme = PaletteKey;

// Every valid HueTheme, for validating saved state.
export const HUE_KEYS: readonly HueTheme[] = ALL_KEYS;
export const isHueTheme = (v: unknown): v is HueTheme => isPaletteKey(v);
export const isExplorerHue = (hue: HueTheme): boolean => isExplorerKey(hue);

// In palettes.ts order -- the Classics only (see the HueTheme comment). The
// swatch is the Color's --highlight.
export const HUE_OPTIONS: readonly { key: HueTheme; label: string; swatch: string }[] = (
  Object.entries<Palette>(PALETTES) as [HueTheme, Palette][]
).map(([key, p]) => ({ key, label: p.label, swatch: p.highlight }));

// Which Color the animation area (Pendulum / Box-Dots / Orbit) runs, set in
// Settings > Advanced > Animations. 'match' (the default) is the same Color as
// the rest of the UI; 'partner' is that Color's PARTNER_HUE; or any Color.
export type AnimationHue = 'match' | 'partner' | HueTheme;

export const isAnimationHue = (v: unknown): v is AnimationHue => v === 'match' || v === 'partner' || isPaletteKey(v);

export const ANIMATION_HUE_OPTIONS: readonly { key: AnimationHue; label: string; swatch?: string }[] = [
  { key: 'match', label: 'Match Color' },
  { key: 'partner', label: 'Partner Color' },
  ...HUE_OPTIONS,
];

// The value for the animation area's data-anim-hue attribute, or undefined
// when it should simply follow the page's Color.
export function resolveAnimationHue(animationHue: AnimationHue, hue: HueTheme): HueTheme | undefined {
  if (animationHue === 'match') return undefined;
  if (animationHue !== 'partner') return animationHue;
  return isExplorerKey(hue) ? explorerPartner(hue) : PARTNER_HUE[hue];
}

export function applyHue(hue: HueTheme): void {
  document.documentElement.setAttribute('data-hue', hue);
}
