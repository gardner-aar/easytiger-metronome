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
  | 'volumeUp'
  | 'volumeDown'
  | 'soundSheet'
  | 'visualSheet'
  | 'animNext'
  | 'animPrev'
  | 'themeNext'
  | 'themePrev'
  | 'help'
  | 'settings'
  | 'appUpdate'
  | 'debugOverlay';

// Which layer is on top. The topmost scope decides what a key does:
// - main: nothing open, every shortcut.
// - sheet: Settings, Sound or Visual open -- transport keys and `?`; its own arrow/Esc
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
  // Works, but left out of the `?` list (developer-only).
  hidden?: boolean;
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
            { id: 'mmPrev', keys: ['Shift', 'M'], match: shiftLetter('m'), repeat: true },
            { id: 'mmNext', keys: ['M'], match: plainLetter('m'), repeat: true },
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
        // The sheets' settings have no keys of their own (2026-10-12): open the
        // sheet and use its arrow keys, like Settings.
        label: 'Sound: Count, Subdivision, Click Sound, Drums',
        keySets: [[{ id: 'soundSheet', keys: ['S'], match: plainLetter('s') }]],
      },
      {
        label: 'Visual: Animation, Show Count & Subdiv, Flash Downbeat',
        keySets: [[{ id: 'visualSheet', keys: ['V'], match: plainLetter('v') }]],
      },
      {
        label: 'Previous / next animation',
        keySets: [
          [
            { id: 'animPrev', keys: ['Shift', 'A'], match: shiftLetter('a') },
            { id: 'animNext', keys: ['A'], match: plainLetter('a') },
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
    // The sheets' own navigation (useSettingsKeyboardNav.ts), listed here so
    // it's discoverable; not dispatched from this file.
    title: 'Settings, Sound and Visual',
    note: 'While a sheet is open',
    rows: [
      { label: 'Previous / next', keySets: [[{ keys: ['↑'] }, { keys: ['↓'] }], [{ keys: ['K'] }, { keys: ['J'] }]] },
      {
        label: 'Previous / next choice in a row; back / open',
        keySets: [[{ keys: ['←'] }, { keys: ['→'] }], [{ keys: ['H'] }, { keys: ['L'] }]],
      },
      { label: 'Back a page / close', keySets: [[{ keys: ['Esc'] }]] },
      { label: 'Pick', keySets: [[{ keys: ['Enter'] }]] },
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
        // One key for both: U only reloads while the "new version" banner
        // is showing, so it can't swap the app out unexpectedly. (R until
        // 2026-12-09.)
        label: 'Check for update / update to the new version',
        keySets: [[{ id: 'appUpdate', keys: ['U'], match: plainLetter('u'), alsoIn: ['sheet'] }]],
      },
      // Handled as 'escape' (MainScreen's handleShortcut); listed here so the
      // ? overlay shows it.
      { label: 'Update later (hide the new-version banner)', keySets: [[{ keys: ['Esc'] }]] },
      {
        // TEMPORARY, like the gear corner swipe it pairs with: a two-key combo in
        // the keyboard's corner, so it isn't hit by accident. The physical key
        // too, for layouts where Shift+` isn't ~.
        label: 'Debug Overlay',
        hidden: true,
        keySets: [
          [
            {
              id: 'debugOverlay',
              keys: ['~'],
              match: (e) => e.key === '~' || (e.shiftKey && e.code === 'Backquote'),
            },
          ],
        ],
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
