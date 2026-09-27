// App-name testing tool (Settings > Advanced > Fonts & Header > App Name
// Candidates) -- lets the app's own name/branding be tried out live on-device
// before a final choice is made. TEMPORARY, same rationale as testFonts.ts's
// BPM Font picker: this whole candidate field goes away once a final name is
// chosen, at which point hardcode that name directly into MainScreen.tsx's
// header row instead of leaving this dynamic cycler and its Advanced Settings
// row in place.
//
// The names come from docs/app-name-candidates.md, baked in at build time
// (so the list only changes with a deploy), plus any extra names typed into
// the comma-separated text box on this device (AppNamesModal.tsx). That raw
// text is what's persisted and edited; it's only parsed here, on use, so
// half-typed input ("Foo, ") is never mangled.
import candidatesMd from '../../docs/app-name-candidates.md?raw';

// Shown only if there's no other name at all (an empty candidates file and
// no typed extras) -- the original, already-shipped name.
export const FALLBACK_APP_HEADER_NAME = 'Metronome for Teachers';

export const DEFAULT_APP_HEADER_NAMES_CSV = '';

// Typing shorthand: every '$' in a candidate name expands to this word, so
// "$ Go" and "Mini$" read as "Metronome Go" and "MiniMetronome". Safe as a
// macro because no real candidate name contains a '$'.
const MACRO_CHAR = '$';
const MACRO_EXPANSION = 'Metronome';

// Appends each name to `names` unless it's empty or already there
// (case-insensitive, first spelling wins).
function addUnique(names: string[], candidates: Iterable<string>): string[] {
  const seen = new Set(names.map((n) => n.toLowerCase()));
  for (const name of candidates) {
    const key = name.toLowerCase();
    if (name === '' || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

// The candidates file: one name per line, in cycle order. `#` headings (the
// file's sections), blank lines and <!-- comments --> are skipped.
function parseCandidatesMd(md: string): string[] {
  const lines = md
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => !line.startsWith('#'));
  return addUnique([], lines);
}

// The deployed list, in file order. Its first name is the default.
export const DEPLOYED_APP_HEADER_NAMES: readonly string[] = parseCandidatesMd(candidatesMd);

// Splits the typed CSV into names, in the order typed: commas separate names,
// whitespace around each name is stripped, '$' is expanded (see above), and
// empty entries and duplicates are dropped -- judged after expansion. Line
// breaks count as commas so a pasted multi-line list still works. There's no
// quoting -- a name can't contain a comma.
function parseAppHeaderNamesCsv(csv: string): string[] {
  return addUnique(
    [],
    csv.split(/[,\r\n]+/).map((part) => part.trim().replaceAll(MACRO_CHAR, MACRO_EXPANSION)),
  );
}

// The typed names that aren't already in the deployed list (Settings' "N
// added" summary).
export function extraAppHeaderNames(csv: string): string[] {
  const deployed = new Set(DEPLOYED_APP_HEADER_NAMES.map((n) => n.toLowerCase()));
  return parseAppHeaderNamesCsv(csv).filter((n) => !deployed.has(n.toLowerCase()));
}

// Every name the header can show, in cycle order: the deployed list, then the
// typed extras -- or just the fallback name if both are empty.
export function appHeaderNameCycle(csv: string): string[] {
  const cycle = addUnique([...DEPLOYED_APP_HEADER_NAMES], parseAppHeaderNamesCsv(csv));
  return cycle.length > 0 ? cycle : [FALLBACK_APP_HEADER_NAME];
}

export const DEFAULT_APP_HEADER_NAME = appHeaderNameCycle(DEFAULT_APP_HEADER_NAMES_CSV)[0];

// The name to actually show: `current` if it's still in the cycle, otherwise
// the first name -- e.g. a new deploy dropped the saved name from the
// candidates file, or the tester deleted it from the CSV. MainScreen also runs
// this once on load, so a dropped name is replaced in saved state too.
export function resolveAppHeaderName(current: string, csv: string): string {
  const cycle = appHeaderNameCycle(csv);
  return cycle.includes(current) ? current : cycle[0];
}

// Tapping the header (MainScreen.tsx) advances to the next name in the cycle,
// wrapping around. With a single name this returns it unchanged.
export function nextAppHeaderName(current: string, csv: string): string {
  const cycle = appHeaderNameCycle(csv);
  const currentIndex = cycle.indexOf(resolveAppHeaderName(current, csv));
  return cycle[(currentIndex + 1) % cycle.length];
}
