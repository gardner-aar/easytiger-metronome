import { hexToOklch } from './colorMath';
import { PARTNER_HUE } from './palettes';
import {
  ALL_KEYS,
  ALL_PALETTES,
  CLASSIC_KEYS,
  EXPLORER_PALETTES,
  explorerPartner,
  isExplorerKey,
  isPaletteKey,
  type PaletteKey,
} from './explorerPalettes';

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
// HueTheme covers every Color in Settings > Color: the 6 Classics plus the
// generated candidates (explorerPalettes.ts). A saved one that no longer
// exists falls back to apricot in appState.ts's validation like any unknown key.
export type HueTheme = PaletteKey;

// Every valid HueTheme, for validating saved state.
export const HUE_KEYS: readonly HueTheme[] = ALL_KEYS;
export const isHueTheme = (v: unknown): v is HueTheme => isPaletteKey(v);

export interface HueOption {
  key: HueTheme;
  label: string;
  swatch: string; // the Color's --highlight
}

const option = (key: HueTheme): HueOption => ({
  key,
  label: ALL_PALETTES[key].label,
  swatch: ALL_PALETTES[key].highlight,
});

// Settings > Color's swatch grid, one section per group. Soft and Rich are
// the same 12 hues in wheel order, so a hue sits in the same spot in both;
// the Classics are sorted round the wheel too (by their swatch's hue).
const byHue = (keys: readonly HueTheme[]) =>
  [...keys].sort((a, b) => hexToOklch(ALL_PALETTES[a].highlight)[2] - hexToOklch(ALL_PALETTES[b].highlight)[2]);
const explorerKeys = Object.keys(EXPLORER_PALETTES) as HueTheme[];

export const HUE_GROUPS: readonly { label: string; options: readonly HueOption[] }[] = [
  { label: 'Classic', options: byHue(CLASSIC_KEYS).map(option) },
  { label: 'Soft', options: explorerKeys.filter((k) => k.endsWith('-soft')).map(option) },
  { label: 'Rich', options: explorerKeys.filter((k) => k.endsWith('-rich')).map(option) },
];

// A Color's color-wheel partner. Only used to carry over a saved
// animationHue of 'partner' from before Settings > Color had its own
// animation-area picker (appState.ts).
export function partnerHue(hue: HueTheme): HueTheme {
  return isExplorerKey(hue) ? explorerPartner(hue) : PARTNER_HUE[hue];
}

export function applyHue(hue: HueTheme): void {
  document.documentElement.setAttribute('data-hue', hue);
}
