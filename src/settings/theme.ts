import { PALETTES, type HueKey, type Palette } from './palettes';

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
export type HueTheme = HueKey;

// In palettes.ts order. The swatch is the Color's --accent-bright.
export const HUE_OPTIONS: readonly { key: HueTheme; label: string; swatch: string }[] = (
  Object.entries<Palette>(PALETTES) as [HueTheme, Palette][]
).map(([key, p]) => ({ key, label: p.label, swatch: p.glowBright }));

export function applyHue(hue: HueTheme): void {
  document.documentElement.setAttribute('data-hue', hue);
}
