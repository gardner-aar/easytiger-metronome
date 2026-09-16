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
}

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
  },
  {
    key: 'poppins',
    label: 'Poppins',
    cssFamily: '"Poppins", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Poppins:wght@700;800&display=swap',
  },
  {
    key: 'robotoMono',
    label: 'Roboto Mono',
    cssFamily: '"Roboto Mono", monospace',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@700&display=swap',
  },
  {
    key: 'spaceMono',
    label: 'Space Mono',
    cssFamily: '"Space Mono", monospace',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Space+Mono:wght@700&display=swap',
  },
  {
    key: 'jetbrainsMono',
    label: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", monospace',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700;800&display=swap',
  },
  {
    key: 'orbitron',
    label: 'Orbitron',
    cssFamily: '"Orbitron", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Orbitron:wght@700;800&display=swap',
  },
  {
    key: 'bebasNeue',
    label: 'Bebas Neue',
    cssFamily: '"Bebas Neue", sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap',
  },
] as const;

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
