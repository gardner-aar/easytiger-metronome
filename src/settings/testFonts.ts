// Font-testing tool for the BPM display/label (Settings > Advanced > BPM
// Font) -- lets the user try several web fonts live before committing to
// one. TEMPORARY: per product direction, this whole picker goes away once
// a final font is chosen -- at that point, self-host the winner's woff2
// (per CLAUDE.md's PWA/offline goal of zero network dependency) and hardcode
// its font-family in BpmStepperRow.css instead of leaving this dynamic
// loader and its Advanced Settings row in place.
export interface TestFontOption {
  key: string;
  label: string;
  // Value applied to the CSS custom property that BpmStepperRow.css reads
  // -- must list its own fallback stack, since this fully replaces the
  // property rather than layering on top of it.
  cssFamily: string;
  // Omitted for 'system' -- the one option that needs no font loaded at
  // all, just the system stack above.
  googleFontsUrl?: string;
  // Per-digit min-width (em, relative to .bpm-row__value's own font-size)
  // for BpmStepperRow.css's .bpm-row__digit -- see that file's comment on
  // why font-variant-numeric: tabular-nums alone isn't enough. Measured as
  // (widest 0-9 glyph's rendered width at 48px/weight 800) / 48, +~0.02
  // buffer, via a canvas/DOM text probe -- NOT a guess. Re-measure this the
  // same way for any font added here; the fallback below (0.62, this
  // codebase's original guessed value) is close for fonts with genuinely
  // tabular default figures but too narrow for a font like Orbitron or too
  // wide for a very narrow one like Bebas Neue.
  digitBoxEm?: number;
}

const DEFAULT_DIGIT_BOX_EM = 0.62;

export const TEST_FONT_OPTIONS: readonly TestFontOption[] = [
  {
    key: 'system',
    label: 'System Default',
    cssFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
  {
    key: 'inter',
    label: 'Inter',
    cssFamily: '"Inter", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@700;800&display=swap',
    digitBoxEm: 0.72,
  },
  {
    key: 'poppins',
    label: 'Poppins',
    cssFamily: '"Poppins", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Poppins:wght@700;800&display=swap',
    // Poppins' digits are fully proportional (no tabular-figures variant at
    // all) -- widest/narrowest measured at 33.2px/18.6px, a ~79% spread, at
    // 48px/weight 800. This is what made the shifting visible enough to
    // notice and report in the first place.
    digitBoxEm: 0.72,
  },
  {
    key: 'robotoMono',
    label: 'Roboto Mono',
    cssFamily: '"Roboto Mono", monospace',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@700&display=swap',
    digitBoxEm: 0.62,
  },
  {
    key: 'spaceMono',
    label: 'Space Mono',
    cssFamily: '"Space Mono", monospace',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Space+Mono:wght@700&display=swap',
    digitBoxEm: 0.64,
  },
  {
    key: 'jetbrainsMono',
    label: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", monospace',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700;800&display=swap',
    digitBoxEm: 0.62,
  },
  {
    key: 'orbitron',
    label: 'Orbitron',
    cssFamily: '"Orbitron", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Orbitron:wght@700;800&display=swap',
    digitBoxEm: 0.86,
  },
  {
    key: 'bebasNeue',
    label: 'Bebas Neue',
    cssFamily: '"Bebas Neue", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap',
    digitBoxEm: 0.44,
  },
  {
    key: 'dmSans',
    label: 'DM Sans',
    cssFamily: '"DM Sans", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@700;800&display=swap',
    digitBoxEm: 0.73,
  },
  {
    key: 'lexend',
    label: 'Lexend',
    cssFamily: '"Lexend", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Lexend:wght@700;800&display=swap',
    digitBoxEm: 0.73,
  },
  {
    key: 'montserrat',
    label: 'Montserrat',
    cssFamily: '"Montserrat", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800&display=swap',
    digitBoxEm: 0.73,
  },
  {
    key: 'openSans',
    label: 'Open Sans',
    cssFamily: '"Open Sans", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@700;800&display=swap',
    // Already genuinely tabular by default (measured all 10 digits at
    // exactly 28.13px, 48px/weight 800) -- this box just needs to fit that
    // one width, no proportional-width slack to cover.
    digitBoxEm: 0.61,
  },
  {
    key: 'spectral',
    label: 'Spectral',
    cssFamily: '"Spectral", serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Spectral:wght@700;800&display=swap',
    // Same as Open Sans -- already tabular by default (all 10 digits
    // measured at exactly 28.81px, 48px/weight 800).
    digitBoxEm: 0.63,
  },
  {
    key: 'lora',
    label: 'Lora',
    // Variable font tops out at weight 700 (no 800) -- .bpm-row__value's
    // font-weight: 800 will fall back to the nearest available real face
    // plus the browser's own synthetic "faux bold" for the difference.
    cssFamily: '"Lora", serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Lora:wght@700&display=swap',
    digitBoxEm: 0.66,
  },
  {
    key: 'breeSerif',
    label: 'Bree Serif',
    // Ships only a single (regular, ~400) weight -- .bpm-row__value's
    // font-weight: 800 renders as the browser's synthetic "faux bold" over
    // that one real face, not a true bold design.
    cssFamily: '"Bree Serif", serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Bree+Serif&display=swap',
    digitBoxEm: 0.56,
  },
] as const;

export function digitBoxEm(font: TestFontOption): number {
  return font.digitBoxEm ?? DEFAULT_DIGIT_BOX_EM;
}

export const TEST_FONT_KEYS: readonly string[] = TEST_FONT_OPTIONS.map((f) => f.key);

export const DEFAULT_TEST_FONT_KEY = 'system';

export function testFontByKey(key: string): TestFontOption {
  return TEST_FONT_OPTIONS.find((f) => f.key === key) ?? TEST_FONT_OPTIONS[0];
}

const loadedKeys = new Set<string>([DEFAULT_TEST_FONT_KEY]);

// Fetches the Google Fonts CSS as text and injects it as an inline <style>,
// rather than a <link rel="stylesheet">. Deliberate: index.html installs a
// capture-phase window 'error' listener that treats ANY failed <script>/
// <link> load as a sign of a stale cached build, and responds by wiping the
// service worker + all caches and hard-reloading -- exactly the kind of
// "stale asset" signal a flaky/ad-blocked request to fonts.googleapis.com
// could accidentally produce. A fetch() failure is just a rejected promise
// here, invisible to that listener, so a blocked/offline font request can
// never trigger it.
export async function ensureTestFontLoaded(font: TestFontOption): Promise<void> {
  if (!font.googleFontsUrl || loadedKeys.has(font.key)) return;
  loadedKeys.add(font.key);
  try {
    const res = await fetch(font.googleFontsUrl);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const css = await res.text();
    const style = document.createElement('style');
    style.setAttribute('data-test-font', font.key);
    style.textContent = css;
    document.head.appendChild(style);
  } catch (err) {
    // Allow a retry (e.g. picking it again after regaining connectivity)
    // rather than permanently giving up on this font for the session.
    loadedKeys.delete(font.key);
    if (import.meta.env.DEV) {
      console.warn(`[testFonts] failed to load "${font.label}"`, err);
    }
  }
}
