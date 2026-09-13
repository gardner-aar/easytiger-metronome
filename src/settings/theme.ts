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
// its own light AND dark pair in index.css. 'apricot' is the original,
// already-shipped default and deliberately has no [data-hue='apricot'] rules
// of its own in index.css -- it's what you get when data-hue isn't set at
// all, so existing installs (persisted state with no hueTheme yet) see zero
// visual change until they explicitly pick something else.
export type HueTheme = 'apricot' | 'forestGreen' | 'deepIndigo' | 'antiqueBrass' | 'burgundy' | 'teal';

export const HUE_OPTIONS: readonly { key: HueTheme; label: string; swatch: string }[] = [
  { key: 'apricot', label: 'Apricot', swatch: '#ff8a3d' },
  { key: 'forestGreen', label: 'Forest Green', swatch: '#2cba6e' },
  { key: 'deepIndigo', label: 'Deep Indigo', swatch: '#856edd' },
  { key: 'antiqueBrass', label: 'Antique Brass', swatch: '#cea727' },
  { key: 'burgundy', label: 'Burgundy', swatch: '#cf3058' },
  { key: 'teal', label: 'Teal', swatch: '#25a5b1' },
];

export function applyHue(hue: HueTheme): void {
  document.documentElement.setAttribute('data-hue', hue);
}
