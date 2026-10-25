# Keyboard shortcuts

Spec and keymap: `docs/keyboard-shortcuts-spec.md` (the keymap is the user's call).

- **One capture-phase window listener** (`useKeyboardShortcuts.ts`) handles every shortcut; `shortcuts.ts` is the single registry that both dispatch and the `?` overlay read -- add a key there, never as a new `window` listener in a component.
- The two deliberate exceptions are a layer's *own* keys, which work even with the Keyboard Shortcuts setting off: the BPM Keypad's digit/Enter/Esc listener and Settings' navigation (`useSettingsKeyboardNav.ts`). The dispatcher stays out of their way via its `keypad`/`sheet` scopes (computed in `MainScreen.tsx` as `shortcutScope` -- a new layer needs a scope there).
- Actions go through `MainScreen.tsx`'s `handleShortcut`, calling the same setters the on-screen controls use. Modifier combos, text fields, a focused slider's own keys, and Space on a Tabbed-to (`:focus-visible`) control are always left to the browser.
- **Space/T produce sound, so they follow `src/audio/CLAUDE.md`'s autoplay-unlock rules:** resume from keydown, plus an independent call on the same key's keyup (unverified on a real iPad keyboard / desktop Safari).
- **A layer opened by a key that listens for keys itself must ignore events from before it opened** (`e.timeStamp < openedAt`, see `src/bpm/BPMKeypadSheet.tsx`): with a real keypress React commits between listeners of the same event, so the new listener otherwise receives the key that opened it (the digit-typed-twice bug). Script-dispatched `KeyboardEvent`s can't reproduce this, and the automated tab doesn't deliver `computer` key presses (hidden tab) -- such bugs need a real keyboard.

## Focus and dialogs

- Settings has its own keyboard navigation (`useSettingsKeyboardNav.ts`: arrows or vim h/j/k/l, Esc back/close, Home/End), and every `Sheet` is `inert` while closed, traps Tab while open, and returns focus on close -- a new sheet gets that for free, and only has to decide its own initial focus (the spec's "Dialog behavior of sheets and modals").
- A new modal that takes focus should call `useRestoreFocus(isOpen)`.
- A new main-screen control with a shortcut should get a tooltip via `useShortcutTitle(label, ...ids)` (`shortcutHints.ts`), which is empty unless hints are showing.
- Only move focus programmatically for a keyboard user (`lastInputWasKeyboard()` in `inputModality.ts`).
- **Testing in the automated tab:** Chrome doesn't fire `focus`/`focusin` or match `:focus`/`:focus-visible` while the tab's window isn't focused (`document.hasFocus()` is false there), even though `element.focus()` does move `document.activeElement` -- so don't build on `focusin`, and the focus ring can only be judged on a real, foregrounded browser. Chain short steps across separate `javascript_tool` calls: one script with many `await sleep()`s blows the 45s tool timeout under the tab's ~1s timer throttling.
