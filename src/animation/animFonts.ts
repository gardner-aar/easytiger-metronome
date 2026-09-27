import type { TestFontOption } from '../settings/testFonts';

// Font-testing tool for the animation area's count numbers (the Beat Counter's
// numerals and the animations' .anim-count-num), Settings > Animation >
// Count Number Font. TEMPORARY, like the BPM Font picker (testFonts.ts): once
// one is chosen, self-host its woff2 for offline use and hardcode the family
// in animCommon.css / BeatCounter.css, then delete this file and its row.
//
// Why: the original face (ui-serif / Georgia) has old-style figures -- 1 and 2
// sit at x-height while 3 and 4 drop below the baseline -- so a row of count
// numbers looks uneven. Every option here has lining figures (all digits cap
// height) at a bold weight. Loaded with testFonts.ts's ensureTestFontLoaded.
export const ANIM_FONT_OPTIONS: readonly TestFontOption[] = [
  {
    key: 'georgia',
    label: 'Georgia (original)',
    cssFamily: 'ui-serif, Georgia, serif',
  },
  {
    key: 'system',
    label: 'System (SF Pro)',
    cssFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
  {
    key: 'atkinson',
    label: 'Atkinson Hyperlegible',
    cssFamily: '"Atkinson Hyperlegible", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@700&display=swap',
  },
  {
    key: 'lexend',
    label: 'Lexend',
    cssFamily: '"Lexend", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Lexend:wght@700&display=swap',
  },
  {
    key: 'nunito',
    label: 'Nunito',
    cssFamily: '"Nunito", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Nunito:wght@700&display=swap',
  },
  {
    key: 'oswald',
    label: 'Oswald',
    cssFamily: '"Oswald", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Oswald:wght@700&display=swap',
  },
  {
    key: 'barlowCondensed',
    label: 'Barlow Condensed',
    cssFamily: '"Barlow Condensed", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&display=swap',
  },
  {
    key: 'inter',
    label: 'Inter',
    cssFamily: '"Inter", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@700&display=swap',
  },
  {
    key: 'robotoSlab',
    label: 'Roboto Slab',
    cssFamily: '"Roboto Slab", serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@700&display=swap',
  },
  {
    key: 'bitter',
    label: 'Bitter',
    cssFamily: '"Bitter", serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Bitter:wght@700&display=swap',
  },
];

export const ANIM_FONT_KEYS: readonly string[] = ANIM_FONT_OPTIONS.map((f) => f.key);
export const DEFAULT_ANIM_FONT_KEY = 'georgia';

export function animFontByKey(key: string): TestFontOption {
  return ANIM_FONT_OPTIONS.find((f) => f.key === key) ?? ANIM_FONT_OPTIONS[0];
}
