# Keyboard Shortcuts Spec (desktop / hardware keyboard)

Status: phases 1-2 implemented 2026-09-24 (everything below except the phase 3 hints) -- verified in desktop Chrome with synthetic events; not yet on a real keyboard/device.
Code: `src/keyboard/` (`shortcuts.ts` registry, `useKeyboardShortcuts.ts` dispatcher, `ShortcutHelp.tsx`
overlay), actions in `MainScreen.tsx`'s `handleShortcut`.
Inspiration: Gmail with keyboard shortcuts on -- comprehensive, single-key, discoverable via `?`.

## Goals

- Every common metronome function is reachable from the keyboard when the app runs in a desktop
  browser (or an iPad with a hardware keyboard).
- A `?` overlay lists all shortcuts, grouped.
- A Settings switch turns shortcuts off entirely.
- Nothing about this may affect click timing (CLAUDE.md priority #1). Shortcuts call the same
  handlers the UI does; they never touch the scheduler directly.

## Decisions

- **Keymap revision (2026-09-24, after first desktop use):** `J`/`K` and `-`/`=` join `↓`/`↑` for
  BPM -1/+1; their Shift versions (`Shift+J`/`K`, `_`/`+`, `Shift+↓`/`↑`) skip MM marks. Left/Right
  arrows are unbound, and the +-10 BPM step is gone (Shift+arrows now skip MM marks). With `K` taken,
  Click Sound moved to `V` (the spec's first draft had it on `K`), then to `W` ("W for Wood", easier
  to remember).
- **Animations (2026-09-24, second revision):** `A` / `Shift+A` and `→` / `←` for next / previous;
  `N` / `P` removed. The main-screen arrows are free for this because Settings, where ←/→ mean
  back/open, has its own navigation (below).

- **Space = Play/Stop, `T` = Tap tempo** (2026-09-24). Space used to be Tap; changed to match the
  convention of practically every desktop audio/video tool. Tap is used rarely enough.
- **Digits open the BPM Keypad with that digit already typed** (2026-09-24, to try). Doesn't conflict
  with the Keypad's "never prefill the current BPM" rule -- the digit is the user's first keystroke,
  not the current BPM. The Keypad's own hardware keys (digits, Backspace, Delete, Enter, Escape) take
  over from there.
- **Single keys, Shift reverses.** No Gmail-style two-key sequences (`g` then `i`): the function set
  is small enough that they'd add learning cost with no benefit.
- **Never hijack modifier combos.** Anything with Ctrl, Cmd (Meta) or Alt held is ignored, so browser
  shortcuts (Cmd+R, Cmd+L, Cmd+W...) always work.

## Keymap

| Group | Key | Action | Repeat when held? |
|---|---|---|---|
| Transport | `Space` | Play / Stop | no |
| | `T` | Tap tempo | no |
| | `Esc` | Close topmost overlay/sheet; else end tap session | no |
| Tempo | `J` / `K`, `-` / `=`, `↓` / `↑` | BPM -1 / +1 (numpad `-`/`+` too) | yes (OS repeat) |
| | `Shift+J` / `Shift+K`, `_` / `+`, `Shift+↓` / `Shift+↑` | Previous / next MM mark | yes, at the OS key-repeat rate |
| | `0`-`9` (incl. numpad) | Open BPM Keypad with that digit typed | no |
| | `B` | Open BPM Keypad empty | no |
| Pattern | `C` / `Shift+C` | Cycle Count forward / back (`-` 2 3 4) | no |
| | `S` / `Shift+S` | Cycle Subdivision forward / back (`SUBDIVISION_OPTIONS` order: @- @2 @2s @3 @4 @4s) | no |
| | `D` | Switch Click <-> Drums mode | no |
| | `G` / `Shift+G` | Cycle Drum Groove forward / back (`DRUM_GROOVE_ORDER`) | no |
| Sound | `]` / `[` | Volume up / down, 5% steps (the focused slider's own arrows stay 1%) | yes |
| | `W` / `Shift+W` | Cycle Click Sound forward / back (Click mode), with a toast above the Click button (W for Wood) | no |
| View | `A` / `Shift+A`, `→` / `←` | Next / previous animation (same as a swipe) | no |
| App | `?` | Toggle shortcut overlay | no |
| | `,` | Open Settings | no |

Notes:
- BPM changes clamp to 40-240. Count/Subdivision/Groove/Mode changes while playing go through the
  existing handlers, so they queue exactly as taps do (pending transitions, `useActivePattern`).
- Stop's "reset Count/Subdivision or Groove" behavior comes free by calling the same Play/Stop handler.
- Any shortcut other than `T` ends a tap session, same as "any other control ends the session" in
  `useTapSession.ts`.
- Cycling Subdivision into an option with swing sets swing too (the merged list already encodes it).
- `C`/`S` only act in Click mode and `G` only in Drums mode (those controls are what's on screen);
  otherwise they do nothing.

## Architecture

### One dispatcher, one registry

Today there are four independent `keydown` listeners (`MainScreen.tsx` Space->tap,
`BPMKeypadSheet.tsx`, `InlinePicker.tsx` Escape, `VolumeSlider.tsx` arrows on focus). Replace the
window-level ones with a single capture-phase listener.

- `src/keyboard/shortcuts.ts` -- declarative definitions: `{ id, keys, label, group, scope, repeat }`.
  This is the single source of truth for **both** dispatch and the `?` overlay, so the overlay can't
  drift from the real bindings.
- `useKeyboardShortcuts(handlers: Record<ShortcutId, (e) => void>)` -- called from `MainScreen.tsx`
  (the common ancestor that owns BPM, pattern, tap and play state), maps ids to the same callbacks
  the UI controls use. Never `setState` directly.

### Scopes

A small scope stack: **main -> sheet -> modal/overlay**. The topmost scope gets first refusal.

- Transport keys (`Space`, `T`) are global: they work with a sheet open, since the Play button stays
  visible above sheets.
- `Esc` closes the topmost layer only (fixes the current picker-and-sheet double-close).
- Everything else is main-scope only.
- The BPM Keypad keeps its own digit/Backspace/Enter handling as its scope.
- While the `?` overlay is open, only `?`, `Esc` and `Space` act.

### Ignore rules (checked first)

Skip the event (let the browser handle it) when:
- `e.ctrlKey || e.metaKey || e.altKey`
- `e.isComposing` (IME)
- the target is a text field: `input` (other than range/checkbox/radio/button types), `textarea`,
  `select`, `[contenteditable]` (e.g. AppNamesModal's textarea)
- the target is a slider (`[role="slider"]`, `input[type=range]`) and the key is one it uses itself
  (arrows, Home/End, PageUp/PageDown) -- other keys, like Space, still work while it has focus
- the key is Space and the target is a button/link that matches `:focus-visible` (someone Tabbed to
  it, so Space activates it as usual)
- the setting is off (the listener isn't attached at all)

### Space and focus

After a mouse click on Play the button keeps focus, so Space would fire the button natively **and**
the shortcut (a double toggle). The current handler avoids this with `activeElement === body`, which
also means Space silently does nothing half the time. Instead: the capture-phase handler owns Space
outright -- `preventDefault()` on keydown and keyup, and run Play/Stop -- unless the ignore rules
apply. The exception is a control reached with Tab (`:focus-visible`): Space presses that control, as
keyboard users expect. A mouse-clicked button doesn't match `:focus-visible`, so it doesn't steal Space.

### Key matching and layouts

- Use `e.key` for symbols (`?`, `[`, `]`, `,`) so non-US layouts work. Accept `=`/`+`
  interchangeably if a +/- binding is ever added.
- Letters: match `e.key` case-insensitively; fall back to `e.code` (`KeyC` etc.) when `e.key` isn't
  Latin (e.g. a Cyrillic layout).
- Digits: `Digit0-9` and `Numpad0-9`; numpad Enter commits in the Keypad.
- `e.repeat`: ignored except for bindings marked repeatable, which repeat at the OS rate. MM-mark
  skipping was first throttled to the -/+ buttons' 600ms hold pace (`MM_SKIP_INTERVAL_MS`); removed
  2026-09-24 as too slow on a desktop. That pace exists so a finger has time to let go on the right
  mark; a keyboard user just presses the key once per mark.

### Tap timing

`tap()` currently timestamps with `performance.now()` at handler time. For a key, `e.timeStamp` is the
moment of the physical keypress (same clock) and is immune to main-thread delay before the handler
runs. Pass it through.

## Audio unlock (read CLAUDE.md "AudioContext autoplay unlock" first)

- By spec `keydown` is a user-activation event (except `Esc` and modifier keys), so the `Space` and `T`
  handlers must call `resumeAudioContext()` **directly and synchronously** inside the handler -- never
  deferred, never from a generic listener.
- iOS needed a "completed gesture" companion (`click` after `pointerdown`). The keyboard analog: a
  second, **independent** `resumeAudioContext()` on `keyup` of the same key, not touching the real
  action. Keep calls independent -- never coalesce them (see CLAUDE.md).
- Synthetic `KeyboardEvent`s in Chrome automation have `isTrusted: false` and will never unlock audio.
  Automation can test dispatch logic; unlock must be verified with a real keyboard (desktop Chrome,
  desktop Safari, iPad + hardware keyboard).

## Keyboard detection and the setting

There is **no reliable web API for "a physical keyboard is attached"**:
- `(hover: hover) and (pointer: fine)` detects a mouse/trackpad, not a keyboard; an iPad with a
  keyboard but no trackpad reports `coarse`.
- `navigator.keyboard` is Chromium-only and exists without a keyboard; `userAgentData.mobile` is
  Chromium-only.

Detection isn't needed to *disable* anything: without a keyboard, `keydown` only arrives from an
on-screen keyboard while a text field has focus, which the ignore rules already skip. An idle listener
costs nothing.

Detection is used only for **discoverability**: show hints (a small "? Shortcuts" chip, key names in
tooltips like "Play (Space)") when a fine pointer is present **or** a real keydown has ever been seen
(persist `keyboardSeen`).

**Setting:** Settings (main list, not Advanced) > "Keyboard Shortcuts" page: an On/Off toggle, default
**On**, and a "View Shortcuts" row that opens the overlay. Persisted in `appState.ts`
(`keyboardShortcuts: boolean`). A main setting like Theme, so Advanced > Restore Defaults leaves it alone. It also
satisfies WCAG 2.1.4 (single-character shortcuts must be switchable off).

## `?` overlay

- A centered modal card (portaled to `<body>`, above the Settings sheet). At phone widths the same card
  fills the width and scrolls -- a separate Sheet version wasn't worth it for a list that's reached
  there only from Settings.
- Groups (Transport, Tempo, Pattern, Sound, View, App) in columns, like Gmail's.
- Keys drawn as `<kbd>` chips using role tokens (e.g. `--accent-muted` fill + `--accent-text`, or
  `--inverse-*`) -- no raw colors (see "Color palette" in CLAUDE.md).
- Rendered from the registry in `shortcuts.ts`.
- `Esc` or `?` closes. Footer: "Shortcuts can be turned off in Settings."
- Also reachable from a "View shortcuts" row in Settings -- the only way in on touch devices.

## Feedback for invisible changes

Changes with no visible trace on the main screen get a brief toast, reusing the double-tap hint's
toast styling. Only the Click Sound actually needs one -- "Click Sound: Wood", shown above the
Click/Drums button (`PatternControlsRow`'s `modeToast`) for 1.5s -- volume moves the
visible footer slider, and BPM, Count, Subdivision, Mode, Groove and animation are all on screen.

## Phases

1. Done: dispatcher + scopes + ignore rules, setting, Transport and Tempo keys (incl. digits ->
   Keypad), `?` overlay. The old Space->tap listener is gone.
2. Done: Pattern, Volume, Click Sound (`V`, with its toast) and View keys.
3. Done: Settings keyboard navigation (above).
4. To do: discoverability -- hint chip, tooltips with key names, `keyboardSeen`.

## Settings keyboard navigation

Implemented 2026-09-24. Shortcuts don't reach into Settings (Gmail's don't reach its settings either);
instead the sheet behaves like a standard keyboard-navigable dialog. `useSettingsKeyboardNav.ts`:

| Key | In Settings |
|---|---|
| `↑` / `↓`, or vim's `k` / `j` | Previous / next control, by on-screen position (so it moves by row in the Color swatch grid) |
| `←` / `→`, or vim's `h` / `l` | In a grid (`[data-kbd-grid]`: the swatches, the Main/Animation area tabs): previous / next item. Elsewhere `←` goes back a page and `→` opens a row with a chevron |
| `Home` / `End` | First / last control |
| `Esc` | Back a page; on the top page, close |
| `Enter` / `Space` | Activate the focused control (Space only on a control focused by keyboard -- see "Space and focus") |
| `Tab` / `Shift+Tab` | Every control, including the header's Back / Done, wrapping within the sheet |

- A focused slider keeps `←` / `→` / `Home` / `End` for its value; `↑` / `↓` still move on. `h` / `l`
  step a slider the same way (`stepUp`/`stepDown` plus `input` and `change` events, as the native
  arrows fire). vim keys are unshifted only, and match by physical key on non-Latin layouts.
- The `?` list shows these keys as a display-only "Settings" group.
- Back and close click the header's own Back / Done buttons, so they behave exactly like a tap.
- Focus moves on its own only for a keyboard user (`inputModality.ts`, last input keyboard vs.
  pointer): into the first control on opening (e.g. with `,`), onto the first control of a new page,
  and back onto the row you came from when going back (recorded when a row is *activated*, not on
  `focusin` -- Chrome holds back focus events while its window isn't focused). A tap never focuses
  anything.
- These are the sheet's own keys, not shortcuts, so they work with Keyboard Shortcuts off. Esc in
  Settings is no longer a shortcut (the dispatcher's `sheet` scope leaves it alone).
- Every sheet (`Sheet.tsx`): `inert` while closed (it stays mounted, just off-screen -- before this,
  Tab could land on a closed sheet's hidden buttons, and a focused button inside it kept focus after
  closing), Tab wraps inside while open, and closing hands focus back to where it was before opening
  (keyboard users) or drops it. AppNamesModal and the shortcut list hand focus back on close too
  (`useRestoreFocus.ts`).
- Focus ring: a global `:focus-visible` outline in `--accent-text` (`index.css`); Settings rows use
  it inset, since their list clips its rows. `:focus-visible` never matches a tap.

## Bug found on first desktop use: digit typed twice

A digit on the main screen opened the Keypad showing it twice ("_99"), in Safari and Chrome on macOS.
With a real keypress the browser runs a microtask checkpoint after each listener, so React committed the
open Keypad -- and its effect attached the Keypad's own `keydown` listener -- *while the same event was
still dispatching*; that listener then got the digit too. Script-dispatched `KeyboardEvent`s (the only
kind the automated test tab can deliver) don't hit a checkpoint mid-dispatch, so testing missed it. Fix:
the Keypad ignores any key event whose `timeStamp` is before it opened. Any new layer opened by a key
and listening for keys itself needs the same guard.

## Out of scope (separate tasks)

- Main-screen Tab order and a focus ring review there (the global ring applies, unreviewed).
- A desktop-optimized layout (larger BPM number / animation on a laptop on the piano).
- User-remappable keys.

## Acceptance checks

- Space starts and stops playback from a fresh load (real keyboard, trusted event), including right
  after the Play button was clicked with the mouse (no double toggle).
- `T` taps; holding `T` doesn't register repeat taps; any other shortcut ends the tap session.
- `↑` held ramps BPM by 1s and clamps at 240; `Shift+↑` held steps MM marks at the OS repeat rate.
- A digit key opens the Keypad showing that digit **once** (real keypresses; see the bug note below).
- Typing `1 2 0 Enter` on the main screen sets 120 BPM; `3 5 Enter` shakes the Keypad.
- Cmd+R / Ctrl+R still reload; typing in the AppNames textarea never triggers shortcuts.
- `Esc` with the Count picker open over a sheet closes only the picker.
- With the setting off, no key does anything outside the Keypad's own entry.
- `?` overlay lists exactly the bindings in `shortcuts.ts`.
- Unverified until tested on device: audio unlock via keyboard on desktop Safari and iPad + keyboard.
