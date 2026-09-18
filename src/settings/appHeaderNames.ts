// App-name testing tool (Settings > Advanced > App Name Candidates) -- lets
// the app's own name/branding be tried out live on-device before a final
// choice is made. TEMPORARY, same rationale as testFonts.ts's BPM Font
// picker: this whole candidate list + multi-select page goes away once a
// final name is chosen, at which point hardcode that name directly into
// MainScreen.tsx's header row instead of leaving this dynamic
// picker/cycler and its Advanced Settings row in place.
export interface AppHeaderNameOption {
  key: string;
  label: string;
}

export const APP_HEADER_NAME_OPTIONS: readonly AppHeaderNameOption[] = [
  { key: 'metronomeForTeachers', label: 'Metronome for Teachers' },
  { key: 'metronomeGo', label: 'Metronome Go' },
  { key: 'metronomeU', label: 'Metronome U' },
  { key: 'miniMetronome', label: 'MiniMetronome' },
  { key: 'megaMetronome', label: 'MegaMetronome' },
  { key: 'simpleMetronome', label: 'SimpleMetronome' },
  { key: 'bareMetronome', label: 'BareMetronome' },
  { key: 'tempoCat', label: 'TempoCat' },
  { key: 'tempoTutor', label: 'TempoTutor' },
  { key: 'tempoCoach', label: 'TempoCoach' },
  { key: 'tempoFinder', label: 'TempoFinder' },
  { key: 'tempoLock', label: 'TempoLock' },
] as const;

export const APP_HEADER_NAME_KEYS: readonly string[] = APP_HEADER_NAME_OPTIONS.map((o) => o.key);

export const DEFAULT_APP_HEADER_NAME_KEY = 'metronomeForTeachers';

// Enabled-by-default set for a fresh install -- just the original,
// already-shipped name, so the header reads exactly as it always has until
// a teacher/tester opts into more candidates via Advanced Settings.
export const DEFAULT_ENABLED_APP_HEADER_NAMES: readonly string[] = [DEFAULT_APP_HEADER_NAME_KEY];

export function appHeaderNameLabel(key: string): string {
  return APP_HEADER_NAME_OPTIONS.find((o) => o.key === key)?.label ?? APP_HEADER_NAME_OPTIONS[0].label;
}

// Tapping the header (MainScreen.tsx) advances to the next enabled
// candidate, wrapping around -- in the FIXED canonical order above, not
// enabled-order, so the cycle is stable regardless of the order names were
// checked in. Falls back to the first enabled name if the currently-shown
// one was since disabled (its old index no longer means anything), and is a
// no-op (returns the same key) if nothing is enabled at all -- a dev tool
// with everything unchecked has nothing to cycle to, not a crash.
export function nextEnabledAppHeaderName(currentKey: string, enabledKeys: readonly string[]): string {
  const enabledSet = new Set(enabledKeys);
  const cycle = APP_HEADER_NAME_OPTIONS.filter((o) => enabledSet.has(o.key));
  if (cycle.length === 0) return currentKey;
  const currentIndex = cycle.findIndex((o) => o.key === currentKey);
  const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % cycle.length;
  return cycle[nextIndex].key;
}
