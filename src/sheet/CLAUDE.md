# Sheets

Bottom sheets use `Sheet.tsx`.

- **The swipe-down area is the grabber strip plus the whole header** (a tester expected it): a swipe from either closes, a tap closes only on the strip, and header buttons keep their own touches. Its listeners are native, not React props, because the header is a portal and React bubbles a portal's events up its *React* parents (the content), not up the DOM.
- **The main screen behind an open sheet stays as it is, dimmed by the backdrop** -- don't hide main-screen controls while a sheet is open (the BPM row used to be, and a short page exposed it as an empty strip; fixed `09e99e5`). The backdrop catches taps, so covered controls are safe.
- **Any sheet with a header uses `SheetHeader.tsx`** (portaled into the sheet's header slot, outside the scroll area -- see `Sheet.tsx` for why), so Settings and the BPM Keypad share one header look (40px buttons with a 52px touch area). New sheets should use it rather than their own header markup.
- **A button in a sheet that commits and closes it reacts on `pointerup` with `preventDefault()` on `pointerdown`**, never `onClick`/pointerdown, or the tap punches through to the control underneath once the sheet slides away (`BPMKeypadSheet.tsx`'s ✓, docs/Features.md "BPM Keypad Sheet").
- **Settings-style sheets:** the Visual and Sound sheets (the main screen's pills) are built from `src/settings/settingsParts.tsx` (`SettingsPageShell`, `LookSlider`, `LookToggle` -- shared with Settings) plus `ChipRow.tsx`, and pass `backdrop="light"` so the change being made stays visible (`--ml-picker-backdrop`, 40%). A new settings-style sheet should reuse those and call `useSettingsKeyboardNav` with its own page name. `SettingsPageShell`'s `peekOnSlide` fades the whole sheet except the held slider (`data-peek`, `SettingsSheet.css`); use it for any page whose sliders change the main screen.
- Every `Sheet` is `inert` while closed, traps Tab while open, and returns focus on close (`src/keyboard/CLAUDE.md`).
