# Keyboard Shortcuts (desktop / hardware keyboard)

Status: **done** (2026-09-24), including the hints. Real-keyboard checks passed on macOS Safari and
Chrome for the key items; see "Verification".
Inspiration: Gmail with keyboard shortcuts on -- comprehensive, single-key, discoverable via `?`.

## Code map

| File | Role |
|---|---|
| `src/keyboard/shortcuts.ts` | The registry: every binding, grouped for the `?` list, with its scope and repeat flag. Single source of truth for dispatch **and** the overlay. |
| `src/keyboard/useKeyboardShortcuts.ts` | The one capture-phase `window` keydown/keyup dispatcher: ignore rules, scopes, repeat, the keyup audio-unlock companion. |
| `src/mainScreen/MainScreen.tsx` `handleShortcut` | What each shortcut does -- always through the same setters/handlers the on-screen controls use. Also owns `shortcutScope` and the Click Sound toast state. |
| `src/keyboard/ShortcutHelp.tsx` (+ `.css`) | The `?` overlay, rendered from the registry. |
| `src/keyboard/useSettingsKeyboardNav.ts` | Settings' own navigation keys (arrows, vim h/j/k/l, Esc, Home/End). |
| `src/keyboard/inputModality.ts` | `lastInputWasKeyboard()` (only move focus for keyboard users) and `tabbables()`. |
| `src/keyboard/useRestoreFocus.ts` | Modals hand focus back on close (shortcut list). |
| `src/keyboard/shortcutHints.ts` | `ShortcutHintsContext` (provided by `MainScreen`) and `useShortcutTitle(label, ...ids)` for tooltips; key names come from `keysFor()` in the registry. |
| `src/sheet/Sheet.tsx` | Every sheet: `inert` while closed, Tab wraps while open, focus returned on close. |
| `src/bpm/BPMKeypadSheet.tsx` | `initialDigits` (digit opens it pre-typed); ignores key events from before it opened. |
| `src/mainScreen/BpmSoundRow.tsx` | `modeToast`: the Click Sound / Theme toast above the Sound pill. |
| `src/persistence/appState.ts` | `keyboardShortcuts` (default `true`), `keyboardSeen` (default `false`). (`keyboardHints`, the Show Hints toggle, was removed 2026-10-11; hints are always on.) |
| `src/index.css` | Global `:focus-visible` ring. |

## Decisions

- **Space = Play/Stop, `T` = Tap tempo.** Space used to be Tap; changed to the convention of
  practically every desktop audio/video tool. Tap is rare enough.
- **Digits open the BPM Keypad with that digit already typed.** Doesn't conflict with the Keypad's
  "never prefill the current BPM" rule -- the digit is the user's own first keystroke.
- **Single keys, Shift reverses.** No Gmail-style two-key sequences (`g` then `i`): the function set is
  small enough that they'd add learning cost for no benefit.
- **vim-friendly:** `J`/`K` are down/up for BPM on the main screen, and `h`/`j`/`k`/`l` navigate
  Settings like the arrows.
- **Never hijack modifier combos.** Anything with Ctrl, Cmd (Meta) or Alt held is ignored, so browser
  shortcuts (Cmd+R, Cmd+L, Cmd+W...) always work.
- **Held keys repeat at the OS rate**, including MM-mark skipping. The -/+ buttons' 600ms hold pace
  exists so a finger has time to let go on the right mark; a keyboard user just presses once per mark.
- **Nothing affects click timing** (CLAUDE.md priority #1): shortcuts only call the same handlers the
  UI does, never the scheduler directly.

## Keymap (main screen)

| Group | Keys | Action | Repeats when held |
|---|---|---|---|
| Transport | `Space`, `P` | Play / Stop (`P` added 2026-09-27: it works even when a Tabbed-to button has focus, where Space presses that button instead) | no |
| | `T` | Tap tempo (timestamped with the key event's own `timeStamp`) | no |
| | `Esc` | Close the shortcut list; otherwise end a tap session | no |
| Tempo | `J` / `K`, `-` / `=`, `↓` / `↑` (numpad `-` / `+` too) | BPM -1 / +1, clamped to 40-240 | yes |
| | `M` / `Shift+M` | Next / previous MM mark (2026-10-12; `Shift+J`/`Shift+K`, `_`/`+` and `Shift+↓`/`Shift+↑` before) | yes |
| | `0`-`9` (incl. numpad) | Open BPM Keypad with that digit typed | no |
| | `B` | Open BPM Keypad empty | no |
| Sound & View | `]` / `[` | Volume up / down, 5% steps, with a "Volume N%" toast above the speaker (a focused volume slider's own arrows stay 1%) | yes |
| | `S` | Open the Sound sheet: Click / Drums, Count, Subdivision, Click Sound, Groove -- picked with the sheet's own keys (below) | no |
| | `V` | Open the Visual sheet: Animation, Show Count & Subdiv, Flash Downbeat | no |
| | `A` / `Shift+A` | Next / previous animation (same as a swipe; `→`/`←` and `L`/`H` until 2026-10-12) | no |
| App | `?` | Show / hide the shortcut list | no |
| | `,` | Open Settings | no |
| | `Z` / `Shift+Z` | Cycle Theme: Light -> Dark -> System (Z for zzz, night); always shows a "Theme: Dark" toast, since e.g. Dark -> System on a dark OS changes nothing visible | no |
| | `~` | Open / close the Debug Overlay (2026-10-17; developer only and temporary, like the logo double-tap; left out of the `?` list via the row's `hidden`) | no |
| | `U` | Updates (`R` until 2026-12-09): while the "new version" banner is showing, Update Now (same as its button -- the only time U reloads). If a new version is already waiting but its banner was dismissed, show the banner again. Otherwise check now (like Settings > Check for Updates) with a toast: "Checking for updates…", then "You're on the latest version" or the banner. One key rather than two: the cases never overlap, and "U to check, U again to update" reads naturally. Also works with Settings open | no |
| | `Esc` | While the "new version" banner is showing on the main screen: Later (hides it). In a sheet, the keypad or the `?` overlay, Esc closes that first. The banner never takes focus (it comes up by itself, maybe mid-lesson, and Space must stay Play / Stop), but it's first in the Tab order, so one Tab reaches Update Now. With hints on, its buttons show their keys | no |

- **The Sound and Visual sheets' settings have no keys of their own** (2026-10-12; until then `D`, `C`,
  `S`, `G`, `W`, `V` and `F` each cycled one, with toasts for Click Sound, Show Count & Subdiv and Flash
  Downbeat). `S` / `V` open the sheet, which uses Settings' keyboard navigation (useSettingsKeyboardNav):
  focus lands on the first control, ↑/↓ move between rows, ←/→ along a chip row (or open Click Sound's
  list), Enter picks, Esc closes. Every setting stays reachable, a step or two further away. The
  animation keeps `A` / `Shift+A`, as the keyboard version of the swipe. Changes made while playing queue
  on the beat exactly as taps do (the sheets call the same setters).
- Any shortcut other than `T` ends a tap session, like any other control (`useTapSession`'s
  `endSession`).
- Only the Click Sound and Theme get a toast (above the Sound pill, 1.5s): everything else a
  shortcut changes is already visible (BPM, the Sound and Visual pills, the animation).

**While the BPM Keypad is open** (its own keys, `BPMKeypadSheet.tsx`): digits type, `Enter` sets,
`Backspace` deletes the last digit, `Delete` clears, `Esc` cancels.

## Settings keyboard navigation

Shortcuts don't reach into Settings (Gmail's don't reach its settings either); the sheet behaves like a
standard keyboard-navigable dialog instead (`useSettingsKeyboardNav.ts`):

| Keys | In Settings |
|---|---|
| `↑` / `↓`, or `k` / `j` | Previous / next control, by on-screen position (so it moves by row in the Color swatch grid) |
| `←` / `→`, or `h` / `l` | In a grid (`[data-kbd-grid]`: the Color swatches and the Main/Animation area tabs), previous / next item. Elsewhere `←` goes back a page and `→` opens a row with a chevron |
| `Home` / `End` | First / last control |
| `Esc` | Back a page; on the top page, close |
| `Enter` / `Space` | Activate the focused control (Space only on a control focused by keyboard -- see "Space and focus") |
| `Tab` / `Shift+Tab` | Every control, including the header's Back / Done, wrapping within the sheet |

- A focused slider keeps `←` / `→` / `Home` / `End` for its value; `↑` / `↓` still move on. `h` / `l`
  step a slider too (`stepUp`/`stepDown` plus the `input` and `change` events the native arrows fire,
  so React's `onChange` and release handlers like the Filter preview behave normally).
- vim keys are unshifted only, and match by physical key on non-Latin layouts.
- Back and close click the header's own Back / Done buttons, so they do exactly what a tap does.
- Focus moves on its own only for a keyboard user (`lastInputWasKeyboard()`): into the first control
  on opening, onto the first control of a new page, and back onto the row you came from when going
  back. A tap or click never moves focus.
- These are the sheet's own keys, not shortcuts, so they work with Keyboard Shortcuts off.
- The `?` list shows them as a display-only "Settings" group (and the Keypad's keys as "BPM Keypad").

## How it works

### Scopes

`MainScreen` computes the topmost layer and passes it to the dispatcher; each binding works in
`main` plus any scopes in its `alsoIn`:

| Scope | When | What the dispatcher does |
|---|---|---|
| `main` | nothing open | every shortcut |
| `sheet` | Settings open | `Space`, `P`, `T`, `?`, `U` (Settings' own keys handle the rest, including `Esc`) |
| `keypad` | BPM Keypad open | `Space`, `P`, `T` (the Keypad handles digits/Enter/Backspace/Delete/Esc) |
| `help` | `?` list open | `Space`, `P`, `?`, `Esc` |

### Ignore rules

The dispatcher leaves a key to the browser (or the focused control) when:
- Ctrl, Cmd or Alt is held, or `e.isComposing` (IME);
- the target is a text field (`input` other than range/checkbox/radio/button types, `textarea`,
  `select`, `[contenteditable]`);
- the target is a slider (`[role="slider"]`, `input[type=range]`) and the key is one it uses itself
  (arrows, Home/End, PageUp/PageDown) -- Space and letters still work while it has focus;
- the key is Space on a button/link matching `:focus-visible` (reached by keyboard);
- the setting is off (the listener isn't attached at all).

A matched key is `preventDefault()`ed even when a non-repeating binding swallows the repeat, so a held
Space never scrolls or presses a focused button.

### Space and focus

A mouse-clicked button keeps focus (Chrome), so Space would press it natively *and* run the shortcut.
The capture-phase dispatcher claims Space (`preventDefault()` on keydown and keyup) and runs
Play/Stop -- unless the focused control matches `:focus-visible`, i.e. was reached by keyboard, where
Space presses that control as keyboard users expect. A mouse-clicked button doesn't match
`:focus-visible`, so it never steals Space.

The Play button is the one exception (`data-space-shortcut`): pressing Space on it would run the
same action anyway, but a native button press fires on *keyup*, and starting in time with an
outside sound needs *keydown*. So Space on a keyboard-focused Play button still goes through the
shortcut, like Tap's `T`.

### Key matching

- Symbols by `e.key` (`?`, `[`, `]`, `,`, `-`, `=`, `_`, `+`), so they follow the user's layout.
  Numpad `+` (`NumpadAdd`) is BPM +1, not an MM skip.
- Letters by `e.key`, case-insensitive with the Shift state checked separately; falls back to `e.code`
  (`KeyC`...) when `e.key` isn't Latin (e.g. a Cyrillic layout).
- Digits by `e.key` with no Shift check (on AZERTY the digits are the shifted characters).

### Audio unlock (read CLAUDE.md "AudioContext autoplay unlock" first)

- `keydown` is a user-activation event, so `Space` (via `play()`) and `T` call `resumeAudioContext()`
  synchronously inside the keydown handler.
- The keyboard twin of the Play/Tap buttons' `onClick` companion: a second, **independent**
  `resumeAudioContext()` on the same key's `keyup`. Never coalesced.
- Script-dispatched `KeyboardEvent`s are untrusted and never unlock audio.

### Dialog behavior of sheets and modals

- Every `Sheet` stays mounted when closed (just slid off-screen), so it's `inert` then -- otherwise Tab
  could land on its hidden buttons, and a focused button inside it would keep focus after closing.
- While open, Tab / Shift+Tab wrap inside the panel.
- Closing hands focus back to where it was before opening (keyboard users) or drops it. The shortcut
  list does the same (`useRestoreFocus`).
- Focus ring: a global `:focus-visible` outline in `--accent-text` (`index.css`; `--accent` is too faint
  as ink in Light). Settings rows draw it inset, since `.settings-list` clips its rows.

### A layer opened by a key must ignore that key

With a real keypress the browser runs a microtask checkpoint after each listener, so React can commit
a newly opened layer -- and attach that layer's own `keydown` listener -- *while the same event is still
dispatching*; the new listener then receives the key that opened it. This typed every digit twice in
the Keypad (fixed: it ignores events whose `timeStamp` is before it opened). Any future layer that is
opened by a key and listens for keys itself needs the same guard. Script-dispatched events don't
reproduce this.

## Hints

- **Desktop panel** (`src/pwa/DesktopPanel.tsx`; 2026-10-11 as its own right-hand column, merged into
  the left one 2026-10-12): where it fits (`DESKTOP_PANEL_QUERY`, `src/pwa/desktopPanels.ts`), its
  last section is "Also great on computers" with "> press ? to see them all", which opens the list. Elsewhere there's no on-screen pointer to the list:
  `?` itself, which Settings > Keyboard Shortcuts names (its label reads "Keyboard Shortcuts (Press ? for list)" while on; a View Shortcuts row there until 2026-11-04). (A "?" button in the top row's
  left corner did this from 2026-09-30 -- a "? Shortcuts" chip in the app name header before that --
  until 2026-10-11: the header is just the logo now, and the button showed even in a phone-emulating
  DevTools once a key had been pressed.)
- **Tooltips:** a `title` naming the keys on each main-screen control -- "Play / Stop (Space)", "BPM −1
  (J, -, ↓)", "Tap tempo (T)", "Sound (S)", "Settings (,)", "Volume ([, ])", the animation
  arrows... Built with `useShortcutTitle(label, ...ids)`, whose key names come from the registry
  (`keysFor`), so they can't drift. Absent (no `title` at all) when hints are off.
- **When they show** (`hintsActive` in `MainScreen`): Keyboard Shortcuts on (a Show Hints toggle
  existed until 2026-10-11), and a keyboard is likely -- a fine pointer (`(hover: hover) and (pointer: fine)`, live), or a real keypress
  has been seen (`keyboardSeen`, persisted; set by the first trusted keydown outside a text field, so
  an on-screen keyboard doesn't count, and an iPad with a keyboard keeps its hints).

## Setting and keyboard detection

Settings (main list) > **Keyboard Shortcuts**: an On/Off toggle (default On), no heading above it; while on, its label adds " (Press ? for list)" in plain weight. (Until 2026-11-04 a "Keyboard" heading, a hint under it and a "View Shortcuts" row.) The section only shows where a keyboard is likely, so `?` is always at hand there. A main setting like Theme;
Advanced > Restore Defaults turns it back on (a full reset since 2026-11-05; it was left alone before). The switch satisfies WCAG 2.1.4 (single-character
shortcuts must be switchable off). With it off, the Keypad's and Settings' own keys still work.

There is no reliable web API for "a physical keyboard is attached" (`(pointer: fine)` detects a mouse,
not a keyboard; `navigator.keyboard` and `userAgentData.mobile` are Chromium-only). None is needed to
*disable* anything: without a keyboard, `keydown` only comes from an on-screen keyboard while a text
field has focus, which the ignore rules skip. Detection only decides whether to show the hints (above).

## Verification

Tested in desktop Chrome (automated tab, script-dispatched events): every binding, scopes, ignore rules,
Settings navigation (arrows, hjkl, grid, sliders, back-to-the-row, Tab wrap), the setting and its
persistence, the overlay at 375px wide.

Confirmed with a real keyboard (2026-09-24, macOS Safari and Chrome, after a page reload): `T` always
started the sound; digits open the Keypad showing the digit once; the focus ring looks right in Dark.

Still unverified: Space starting audio from a fresh load (T shares the same unlock path, so likely
fine); the focus ring in Light; Space pressing a keyboard-focused Settings row instead of playing;
anything on an iPad with a keyboard (including the hints appearing there via `keyboardSeen`).

## Not done

- Main-screen Tab order and a review of the focus ring there (the global ring applies, unreviewed).
- A desktop-optimized layout (larger BPM number / animation on a laptop on the piano).
- User-remappable keys.

## Acceptance checks

- Space starts and stops playback from a fresh load (real keyboard), including right after the Play
  button was clicked with the mouse (no double toggle).
- `T` taps; holding `T` doesn't add taps; any other shortcut ends the tap session.
- `K` / `↑` held ramps BPM by 1s and clamps at 240; `M` held steps MM marks at the OS repeat rate.
- A digit opens the Keypad showing that digit once; `1 2 0 Enter` sets 120; `3 5 Enter` shakes it.
- `S` opens the Sound sheet with focus on its first control; `↓` `→` `Enter` changes Count; `Esc`
  closes. `V` likewise for Visual. `A` / `Shift+A` switch animations; `Z` cycles Theme with its toast.
- On a Mac in a wide window the desktop keyboard panel shows, and hovering a control names its keys;
  Keyboard Shortcuts off removes both; on a phone neither ever appears.
- Cmd+R / Ctrl+R still reload; typing in the App Names textarea never triggers shortcuts.
- `,` then `j j l` opens the third Settings row's page; `Esc` returns to that row; `Esc` again closes.
- With the shortcut list open over Settings, `Esc` closes only the list and focus returns to "View
  Shortcuts".
- With the setting off, no shortcut acts; the Keypad's and Settings' own keys still do.
- The `?` list shows exactly the bindings in `shortcuts.ts`.

## History (2026-09-24)

1. Spec and first build: one dispatcher, `?` overlay, setting; Space moved from Tap to Play/Stop.
   Initial keymap had `←`/`→` for MM marks, `Shift+↑`/`↓` for ±10 BPM, `N`/`P` for animations.
2. First desktop use: fixed the digit-typed-twice bug. Keymap revision: `J`/`K` and `-`/`=` added for
   ±1, their Shift forms for MM marks; ±10 dropped; Click Sound shortcut added (`V`, with its toast).
3. Settings keyboard navigation and sheet dialog behavior; animations moved to `A` / `Shift+A` and
   `→` / `←`; `N`/`P` removed.
4. vim `h/j/k/l` in Settings; Click Sound moved to `W`.
5. MM-mark skipping switched from a 600ms throttle to the OS key-repeat rate.
6. After real-keyboard testing: `Z` / `Shift+Z` Theme cycle; hints ("?" button, tooltips, Show Hints).
7. 2026-10-12: MM marks moved to `M` / `Shift+M`; the Sound and Visual sheets' per-setting keys
   (`D`, `C`, `S`, `G`, `W`, `V`, `F`) replaced by `S` / `V` opening the sheets; the animation's `→`/`←`
   and `L`/`H` removed (`A` / `Shift+A` stay).
