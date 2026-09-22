// App-name testing tool (Settings > Advanced > Fonts & Header > App Name
// Candidates) -- lets the app's own name/branding be tried out live on-device
// before a final choice is made. TEMPORARY, same rationale as testFonts.ts's
// BPM Font picker: this whole candidate field goes away once a final name is
// chosen, at which point hardcode that name directly into MainScreen.tsx's
// header row instead of leaving this dynamic cycler and its Advanced Settings
// row in place.
//
// The candidates are whatever the tester types into a comma-separated text
// box (AppNamesModal.tsx). The raw text is what's persisted and edited; it's
// only parsed here, on use, so half-typed input ("Foo, ") is never mangled.

// Always the first name in the header's cycle, and never part of the CSV.
// It's the original, already-shipped name, so with an empty CSV the header
// reads exactly as it always has.
export const PRIMARY_APP_HEADER_NAME = 'Metronome for Teachers';

export const DEFAULT_APP_HEADER_NAMES_CSV = '';

// Typing shorthand: every '$' in a candidate name expands to this word, so
// "$ Go" and "Mini$" read as "Metronome Go" and "MiniMetronome". Safe as a
// macro because no real candidate name contains a '$'.
const MACRO_CHAR = '$';
const MACRO_EXPANSION = 'Metronome';

// Splits the CSV into the *extra* candidate names (not including the primary
// one): commas separate names, whitespace around each name is stripped, '$'
// is expanded (see above), empty entries are dropped, and duplicates
// (case-insensitive, first spelling wins, and including the primary name) are
// dropped -- judged after expansion, so "$ for Teachers" is the primary name
// again. Line breaks count as commas so a pasted multi-line list still works.
// There's no quoting -- a name can't contain a comma.
export function parseAppHeaderNamesCsv(csv: string): string[] {
  const seen = new Set([PRIMARY_APP_HEADER_NAME.toLowerCase()]);
  const names: string[] = [];
  for (const part of csv.split(/[,\r\n]+/)) {
    const name = part.trim().replaceAll(MACRO_CHAR, MACRO_EXPANSION);
    if (name === '') continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

// Every name the header can show, in cycle order: the primary name, then the
// CSV's names in the order typed.
export function appHeaderNameCycle(csv: string): string[] {
  return [PRIMARY_APP_HEADER_NAME, ...parseAppHeaderNamesCsv(csv)];
}

// The name to actually show: `current` if it's still in the cycle, otherwise
// the primary name -- e.g. the tester deleted the currently-showing name from
// the CSV, or a saved name no longer matches anything.
export function resolveAppHeaderName(current: string, csv: string): string {
  const cycle = appHeaderNameCycle(csv);
  return cycle.includes(current) ? current : cycle[0];
}

// Swiping the header left (MainScreen.tsx) advances to the next name in the
// cycle, wrapping around. With no CSV names the cycle is just the primary
// name, so this returns it unchanged.
export function nextAppHeaderName(current: string, csv: string): string {
  const cycle = appHeaderNameCycle(csv);
  const currentIndex = cycle.indexOf(resolveAppHeaderName(current, csv));
  return cycle[(currentIndex + 1) % cycle.length];
}

// Swiping the header right (MainScreen.tsx) steps to the PREVIOUS name in the
// cycle, wrapping around -- the mirror of nextAppHeaderName above.
export function prevAppHeaderName(current: string, csv: string): string {
  const cycle = appHeaderNameCycle(csv);
  const currentIndex = cycle.indexOf(resolveAppHeaderName(current, csv));
  return cycle[(currentIndex - 1 + cycle.length) % cycle.length];
}
