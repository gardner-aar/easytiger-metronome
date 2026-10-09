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
  | 'kitNext'
  | 'kitPrev'
  | 'animNext'
  | 'animPrev'
  | 'beatCounter'
  | 'flashNext'
  | 'flashPrev'
  | 'themeNext'
  | 'themePrev'
  | 'help'
  | 'settings'
  | 'appUpdate';

// Which layer is on top. The topmost scope decides what a key does:
// - main: nothing open, every shortcut.
// - sheet: Settings open -- transport keys and `?`; its own arrow/Esc
//   navigation is useSettingsKeyboardNav.ts.
// - keypad: the BPM Keypad owns digits/Enter/Backspace/Esc itself
//   (BPMKeypadSheet.tsx); only transport keys pass through.
// - help: the `?` overlay -- Space, P, `?` and Esc.
export type ShortcutScope = 'main' | 'sheet' | 'keypad' | 'help';

export interface Binding {
  // Omitted on display-only bindings (keys another component handles,
  // listed in the overlay for completeness -- e.g. the Keypad's own keys).
  id?: ShortcutId;
  // Shown as key chips, joined with "+" (e.g. ['Shift', '↑']).
  keys: readonly string[];
  match?: (e: KeyboardEvent) => boolean;
  // Scopes other than 'main' this also works in.
  alsoIn?: readonly ShortcutScope[];
  // Held-key auto-repeat acts, at the OS repeat rate (otherwise repeats are
  // swallowed).
  repeat?: boolean;
}

export interface ShortcutRow {
  label: string;
  // Alternative key sets for the same action, one line each in the overlay;
  // within a set, bindings are shown "A / B" (e.g. down / up).
  keySets: readonly (readonly Binding[])[];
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
        keySets: [
          [
            {
              id: 'playStop',
              keys: ['Space'],
              match: (e) => e.code === 'Space' || e.key === ' ',
              alsoIn: ['sheet', 'keypad', 'help'],
            },
          ],
          // P, for when a Tabbed-to button has focus: Space then presses that
          // button instead (see "Space and focus" in the spec); P never does.
          [{ id: 'playStop', keys: ['P'], match: plainLetter('p'), alsoIn: ['sheet', 'keypad', 'help'] }],
        ],
      },
      {
        label: 'Tap tempo',
        keySets: [[{ id: 'tap', keys: ['T'], match: (e) => letter(e, 't'), alsoIn: ['sheet', 'keypad'] }]],
      },
      {
        label: 'Close / end tap session',
        // In Settings, Esc is the sheet's own (back a page, then close --
        // useSettingsKeyboardNav.ts), so it isn't a shortcut there.
        keySets: [[{ id: 'escape', keys: ['Esc'], match: (e) => e.key === 'Escape', alsoIn: ['help'] }]],
      },
    ],
  },
  {
    title: 'Tempo',
    rows: [
      {
        label: 'BPM −1 / +1',
        keySets: [
          [
            { id: 'bpmDown', keys: ['J'], match: plainLetter('j'), repeat: true },
            { id: 'bpmUp', keys: ['K'], match: plainLetter('k'), repeat: true },
          ],
          [
            { id: 'bpmDown', keys: ['-'], match: (e) => e.key === '-', repeat: true },
            // Numpad + is +1 too: it's the plain "plus" key there.
            { id: 'bpmUp', keys: ['='], match: (e) => e.key === '=' || e.code === 'NumpadAdd', repeat: true },
          ],
          [
            { id: 'bpmDown', keys: ['↓'], match: plainKey('ArrowDown'), repeat: true },
            { id: 'bpmUp', keys: ['↑'], match: plainKey('ArrowUp'), repeat: true },
          ],
        ],
      },
      {
        // At the OS key-repeat rate, not the -/+ buttons' slow 600ms hold
        // pace: that pace gives a finger time to let go on the right mark,
        // but a keyboard user can just press the key once per mark.
        label: 'Previous / next MM mark',
        keySets: [
          [
            { id: 'mmPrev', keys: ['Shift', 'J'], match: shiftLetter('j'), repeat: true },
            { id: 'mmNext', keys: ['Shift', 'K'], match: shiftLetter('k'), repeat: true },
          ],
          [
            { id: 'mmPrev', keys: ['_'], match: (e) => e.key === '_', repeat: true },
            { id: 'mmNext', keys: ['+'], match: (e) => e.key === '+' && e.code !== 'NumpadAdd', repeat: true },
          ],
          [
            { id: 'mmPrev', keys: ['Shift', '↓'], match: shiftKey('ArrowDown'), repeat: true },
            { id: 'mmNext', keys: ['Shift', '↑'], match: shiftKey('ArrowUp'), repeat: true },
          ],
        ],
      },
      {
        label: 'Type a BPM',
        // No Shift check: on AZERTY the digits are the shifted characters.
        keySets: [[{ id: 'keypadDigit', keys: ['0–9'], match: (e) => /^[0-9]$/.test(e.key) }]],
      },
      { label: 'Open BPM keypad', keySets: [[{ id: 'keypadOpen', keys: ['B'], match: plainLetter('b') }]] },
    ],
  },
  {
    title: 'Pattern',
    rows: [
      { label: 'Click / Drums', keySets: [[{ id: 'soundMode', keys: ['D'], match: plainLetter('d') }]] },
      {
        label: 'Count (Click mode)',
        keySets: [
          [
            { id: 'countNext', keys: ['C'], match: plainLetter('c') },
            { id: 'countPrev', keys: ['Shift', 'C'], match: shiftLetter('c') },
          ],
        ],
      },
      {
        label: 'Subdivision (Click mode)',
        keySets: [
          [
            { id: 'subNext', keys: ['S'], match: plainLetter('s') },
            { id: 'subPrev', keys: ['Shift', 'S'], match: shiftLetter('s') },
          ],
        ],
      },
      {
        label: 'Groove (Drums mode)',
        keySets: [
          [
            { id: 'grooveNext', keys: ['G'], match: plainLetter('g') },
            { id: 'groovePrev', keys: ['Shift', 'G'], match: shiftLetter('g') },
          ],
        ],
      },
    ],
  },
  {
    title: 'Sound & View',
    rows: [
      {
        label: 'Volume down / up',
        keySets: [
          [
            { id: 'volumeDown', keys: ['['], match: (e) => e.key === '[', repeat: true },
            { id: 'volumeUp', keys: [']'], match: (e) => e.key === ']', repeat: true },
          ],
        ],
      },
      {
        label: 'Click Sound (Click mode)',
        keySets: [
          [
            { id: 'kitNext', keys: ['W'], match: plainLetter('w') },
            { id: 'kitPrev', keys: ['Shift', 'W'], match: shiftLetter('w') },
          ],
        ],
      },
      {
        label: 'Previous / next animation',
        keySets: [
          [
            { id: 'animPrev', keys: ['Shift', 'A'], match: shiftLetter('a') },
            { id: 'animNext', keys: ['A'], match: plainLetter('a') },
          ],
          [
            { id: 'animPrev', keys: ['←'], match: plainKey('ArrowLeft') },
            { id: 'animNext', keys: ['→'], match: plainKey('ArrowRight') },
          ],
          [
            { id: 'animPrev', keys: ['H'], match: plainLetter('h') },
            { id: 'animNext', keys: ['L'], match: plainLetter('l') },
          ],
        ],
      },
      {
        // V for View.
        label: 'Show Count & Subdiv on / off',
        keySets: [[{ id: 'beatCounter', keys: ['V'], match: plainLetter('v') }]],
      },
      {
        label: 'Flash Downbeat: Off → Header Line → Border → Background',
        keySets: [
          [
            { id: 'flashNext', keys: ['F'], match: plainLetter('f') },
            { id: 'flashPrev', keys: ['Shift', 'F'], match: shiftLetter('f') },
          ],
        ],
      },
    ],
  },
  {
    title: 'BPM Keypad',
    note: 'While the keypad is open',
    rows: [
      { label: 'Set BPM', keySets: [[{ keys: ['Enter'] }]] },
      { label: 'Delete last digit / clear', keySets: [[{ keys: ['⌫'] }, { keys: ['Del'] }]] },
      { label: 'Cancel', keySets: [[{ keys: ['Esc'] }]] },
    ],
  },
  {
    // Settings' own navigation (useSettingsKeyboardNav.ts), listed here so
    // it's discoverable; not dispatched from this file.
    title: 'Settings',
    note: 'While Settings is open',
    rows: [
      { label: 'Previous / next', keySets: [[{ keys: ['↑'] }, { keys: ['↓'] }], [{ keys: ['K'] }, { keys: ['J'] }]] },
      { label: 'Back / open', keySets: [[{ keys: ['←'] }, { keys: ['→'] }], [{ keys: ['H'] }, { keys: ['L'] }]] },
      { label: 'Back a page / close', keySets: [[{ keys: ['Esc'] }]] },
      { label: 'First / last', keySets: [[{ keys: ['Home'] }, { keys: ['End'] }]] },
    ],
  },
  {
    title: 'App',
    rows: [
      {
        label: 'Show / hide shortcuts',
        keySets: [[{ id: 'help', keys: ['?'], match: (e) => e.key === '?', alsoIn: ['sheet', 'help'] }]],
      },
      { label: 'Settings', keySets: [[{ id: 'settings', keys: [','], match: (e) => e.key === ',' }]] },
      {
        // One key for both: R only reloads while the "new version" banner
        // is showing, so it can't swap the app out unexpectedly.
        label: 'Check for update / reload to the new version',
        keySets: [[{ id: 'appUpdate', keys: ['R'], match: plainLetter('r'), alsoIn: ['sheet'] }]],
      },
      {
        // Z for zzz: night mode.
        label: 'Theme: Light → Dark → System',
        keySets: [
          [
            { id: 'themeNext', keys: ['Z'], match: plainLetter('z') },
            { id: 'themePrev', keys: ['Shift', 'Z'], match: shiftLetter('z') },
          ],
        ],
      },
    ],
  },
];

const ACTIVE_BINDINGS: readonly (Binding & { id: ShortcutId; match: (e: KeyboardEvent) => boolean })[] =
  SHORTCUT_GROUPS.flatMap((g) => g.rows.flatMap((r) => r.keySets.flat())).filter(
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

// The keys for some shortcuts, for a tooltip: "J, -, ↓". Every binding of
// each id, in registry order, so tooltips can't drift from the real keys.
export function keysFor(...ids: ShortcutId[]): string {
  const names = ids.flatMap((id) => ACTIVE_BINDINGS.filter((b) => b.id === id).map((b) => b.keys.join('+')));
  return [...new Set(names)].join(', ');
}
