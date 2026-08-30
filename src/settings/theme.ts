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
