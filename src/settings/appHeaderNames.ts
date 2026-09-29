// App-name testing tool -- lets the app's own name/branding be tried out live
// on-device before a final choice is made: tapping the header (MainScreen.tsx)
// cycles through the candidates. TEMPORARY, like the old BPM Font picker
// (settled on Open Sans 2026-09-28): once a final name is chosen, hardcode it directly into
// MainScreen.tsx's header row instead of leaving this dynamic cycler in place.
//
// The names come from docs/app-name-candidates.md, baked in at build time, so
// the list only changes with a deploy. There's no way to edit it in the app.
import candidatesMd from '../../docs/app-name-candidates.md?raw';

// Shown only if the candidates file has no names at all -- the original,
// already-shipped name.
const FALLBACK_APP_HEADER_NAME = 'Metronome for Teachers';

// The candidates file: one name per line, in cycle order. `#` headings (the
// file's sections), blank lines and <!-- comments --> are skipped, and so are
// repeats (case-insensitive, first spelling wins).
function parseCandidatesMd(md: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of md.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (name === '' || name.startsWith('#') || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

// Every name the header can show, in cycle order.
const parsedNames = parseCandidatesMd(candidatesMd);
const APP_HEADER_NAMES: readonly string[] = parsedNames.length > 0 ? parsedNames : [FALLBACK_APP_HEADER_NAME];

export const DEFAULT_APP_HEADER_NAME = APP_HEADER_NAMES[0];

// The name to actually show: `current` if it's still in the list, otherwise
// the first name -- e.g. a new deploy dropped the saved name from the
// candidates file. MainScreen also runs this once on load, so a dropped name
// is replaced in saved state too.
export function resolveAppHeaderName(current: string): string {
  return APP_HEADER_NAMES.includes(current) ? current : DEFAULT_APP_HEADER_NAME;
}

// Tapping the header advances to the next name, wrapping around. With a
// single name this returns it unchanged.
export function nextAppHeaderName(current: string): string {
  const currentIndex = APP_HEADER_NAMES.indexOf(resolveAppHeaderName(current));
  return APP_HEADER_NAMES[(currentIndex + 1) % APP_HEADER_NAMES.length];
}
