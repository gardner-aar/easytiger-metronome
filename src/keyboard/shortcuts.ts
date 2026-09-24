import { MM_SKIP_INTERVAL_MS } from '../bpm/useHoldToSkipMM';

// Hardware-keyboard shortcuts (docs/keyboard-shortcuts-spec.md). This list is
// the single source of truth for both dispatch (useKeyboardShortcuts.ts) and
// the `?` overlay (ShortcutHelp.tsx), so the overlay can never drift from
// what the keys actually do.

export type ShortcutId =
  | 'playStop'
  | 'tap'
  | 'escape'
  | 'bpmUp'
  | 'bpmDown'
  | 'bpmUp10'
  | 'bpmDown10'
  | 'mmNext'
  | 'mmPrev'
  | 'keypadDigit'
  | 'keypadOpen'
  | 'countNext'
  | 'countPrev'
  | 'subNext'
  | 'subPrev'
  | 'soundMode'
  | 'grooveNext'
  | 'groovePrev'
  | 'volumeUp'
  | 'volumeDown'
  | 'animNext'
  | 'animPrev'
  | 'help'
  | 'settings';

// Which layer is on top. The topmost scope decides what a key does:
// - main: nothing open, every shortcut.
// - sheet: Settings open -- transport keys, `?`, and Esc (closes it).
// - keypad: the BPM Keypad owns digits/Enter/Backspace/Esc itself
//   (BPMKeypadSheet.tsx); only transport keys pass through.
// - help: the `?` overlay -- Space, `?` and Esc.
// - modal: a text-entry modal (AppNamesModal) -- nothing.
export type ShortcutScope = 'main' | 'sheet' | 'keypad' | 'help' | 'modal';

export interface Binding {
  // Omitted on display-only bindings (keys another component handles,
  // listed in the overlay for completeness -- e.g. the Keypad's own keys).
  id?: ShortcutId;
  // Shown as key chips, joined with "+" (e.g. ['Shift', '↑']).
  keys: readonly string[];
  match?: (e: KeyboardEvent) => boolean;
  // Scopes other than 'main' this also works in.
  alsoIn?: readonly ShortcutScope[];
  // Held-key auto-repeat acts (otherwise repeats are swallowed).
  repeat?: boolean;
  // Minimum gap between repeated firings, when the OS repeat rate is too fast.
  repeatIntervalMs?: number;
}

export interface ShortcutRow {
  label: string;
  bindings: readonly Binding[];
}

export interface ShortcutGroup {
  title: string;
  // Shown under the title in the overlay.
  note?: string;
  rows: readonly ShortcutRow[];
}

// Letters match e.key case-insensitively (Shift+C arrives as "C"), falling
// back to the physical key when the layout isn't Latin (e.g. Cyrillic), so
// the same key position still works there.
function letter(e: KeyboardEvent, ch: string): boolean {
  const k = e.key.toLowerCase();
  if (k === ch) return true;
  return !/^[a-z]$/.test(k) && e.code === `Key${ch.toUpperCase()}`;
}

const plainLetter = (ch: string) => (e: KeyboardEvent) => !e.shiftKey && letter(e, ch);
const shiftLetter = (ch: string) => (e: KeyboardEvent) => e.shiftKey && letter(e, ch);
const plainKey = (key: string) => (e: KeyboardEvent) => !e.shiftKey && e.key === key;
const shiftKey = (key: string) => (e: KeyboardEvent) => e.shiftKey && e.key === key;

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'Transport',
    rows: [
      {
        label: 'Play / Stop',
        bindings: [
          {
            id: 'playStop',
            keys: ['Space'],
            match: (e) => e.code === 'Space' || e.key === ' ',
            alsoIn: ['sheet', 'keypad', 'help'],
          },
        ],
      },
      { label: 'Tap tempo', bindings: [{ id: 'tap', keys: ['T'], match: (e) => letter(e, 't'), alsoIn: ['sheet', 'keypad'] }] },
      {
        label: 'Close / end tap session',
        bindings: [{ id: 'escape', keys: ['Esc'], match: (e) => e.key === 'Escape', alsoIn: ['sheet', 'help'] }],
      },
    ],
  },
  {
    title: 'Tempo',
    rows: [
      {
        label: 'BPM +1 / −1',
        bindings: [
          { id: 'bpmUp', keys: ['↑'], match: plainKey('ArrowUp'), repeat: true },
          { id: 'bpmDown', keys: ['↓'], match: plainKey('ArrowDown'), repeat: true },
        ],
      },
      {
        label: 'BPM +10 / −10',
        bindings: [
          { id: 'bpmUp10', keys: ['Shift', '↑'], match: shiftKey('ArrowUp'), repeat: true },
          { id: 'bpmDown10', keys: ['Shift', '↓'], match: shiftKey('ArrowDown'), repeat: true },
        ],
      },
      {
        label: 'Next / previous MM mark',
        bindings: [
          { id: 'mmNext', keys: ['→'], match: plainKey('ArrowRight'), repeat: true, repeatIntervalMs: MM_SKIP_INTERVAL_MS },
          { id: 'mmPrev', keys: ['←'], match: plainKey('ArrowLeft'), repeat: true, repeatIntervalMs: MM_SKIP_INTERVAL_MS },
        ],
      },
      {
        label: 'Type a BPM',
        // No Shift check: on AZERTY the digits are the shifted characters.
        bindings: [{ id: 'keypadDigit', keys: ['0–9'], match: (e) => /^[0-9]$/.test(e.key) }],
      },
      { label: 'Open BPM keypad', bindings: [{ id: 'keypadOpen', keys: ['B'], match: plainLetter('b') }] },
    ],
  },
  {
    title: 'Pattern',
    rows: [
      { label: 'Click / Drums', bindings: [{ id: 'soundMode', keys: ['D'], match: plainLetter('d') }] },
      {
        label: 'Count (Click mode)',
        bindings: [
          { id: 'countNext', keys: ['C'], match: plainLetter('c') },
          { id: 'countPrev', keys: ['Shift', 'C'], match: shiftLetter('c') },
        ],
      },
      {
        label: 'Subdivision (Click mode)',
        bindings: [
          { id: 'subNext', keys: ['S'], match: plainLetter('s') },
          { id: 'subPrev', keys: ['Shift', 'S'], match: shiftLetter('s') },
        ],
      },
      {
        label: 'Groove (Drums mode)',
        bindings: [
          { id: 'grooveNext', keys: ['G'], match: plainLetter('g') },
          { id: 'groovePrev', keys: ['Shift', 'G'], match: shiftLetter('g') },
        ],
      },
    ],
  },
  {
    title: 'Sound & View',
    rows: [
      {
        label: 'Volume up / down',
        bindings: [
          { id: 'volumeUp', keys: [']'], match: (e) => e.key === ']', repeat: true },
          { id: 'volumeDown', keys: ['['], match: (e) => e.key === '[', repeat: true },
        ],
      },
      {
        label: 'Next / previous animation',
        bindings: [
          { id: 'animNext', keys: ['N'], match: plainLetter('n') },
          { id: 'animPrev', keys: ['P'], match: plainLetter('p') },
        ],
      },
    ],
  },
  {
    title: 'BPM Keypad',
    note: 'While the keypad is open',
    rows: [
      { label: 'Set BPM', bindings: [{ keys: ['Enter'] }] },
      { label: 'Delete last digit / clear', bindings: [{ keys: ['⌫'] }, { keys: ['Del'] }] },
      { label: 'Cancel', bindings: [{ keys: ['Esc'] }] },
    ],
  },
  {
    title: 'App',
    rows: [
      {
        label: 'Show / hide shortcuts',
        bindings: [{ id: 'help', keys: ['?'], match: (e) => e.key === '?', alsoIn: ['sheet', 'help'] }],
      },
      { label: 'Settings', bindings: [{ id: 'settings', keys: [','], match: (e) => e.key === ',' }] },
    ],
  },
];

const ACTIVE_BINDINGS: readonly (Binding & { id: ShortcutId; match: (e: KeyboardEvent) => boolean })[] =
  SHORTCUT_GROUPS.flatMap((g) => g.rows.flatMap((r) => r.bindings)).filter(
    (b): b is Binding & { id: ShortcutId; match: (e: KeyboardEvent) => boolean } => !!b.id && !!b.match,
  );

// The binding a key event triggers in the given scope, if any.
export function findBinding(e: KeyboardEvent, scope: ShortcutScope) {
  for (const b of ACTIVE_BINDINGS) {
    if (!b.match(e)) continue;
    if (scope === 'main' || b.alsoIn?.includes(scope)) return b;
    return null;
  }
  return null;
}
