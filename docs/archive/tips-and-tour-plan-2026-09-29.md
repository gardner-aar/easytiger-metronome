# ARCHIVED 2026-09-29 -- not in scope

Deferred by the user until after the beta-testing phase (date TBD). Nothing here was built; the header's Tips placeholder button was removed the same day. This is the draft plan from 2026-09-28/29, kept for reference when help content is picked up again.


## Context
The header's **Tips** button, added 2026-09-28, is a placeholder that does nothing yet (`MainScreen.tsx` `.main-screen__tips`). The user wants in-app help for non-technical music teachers. The worry is that tips and tours often confuse or annoy new users.

What already exists:
- Two behaviour-triggered one-time toasts: "Double-tap sets BPM" (`DOUBLE_TAP_HINT_MAX` = 3) and the M.M. snap toast (`SNAP_TOAST_MAX` = 5), both in `relativeDrag.ts` / `BPMDial.tsx`.
- Their persisted counters (`dialDoubleTapHintsShown`, `dialSnapToastsShown`), reset by Advanced > Debug > **Restore Tip Counters** (`SettingsSheet.tsx`, `MainScreen.tsx` `onRestoreTipCounters`).
- The `?` shortcut overlay (`ShortcutHelp.tsx`), which is the nearest existing "help" surface.

## What the evidence says (best practices)
- **Up-front tours mostly get skipped, and what they teach is quickly forgotten.** People want to do the task they came for; Nielsen Norman Group's research on onboarding tutorials finds deck-of-cards tours rarely improve outcomes.
- **Pull beats push.** Help that people open themselves (a Tips button, a "?") respects their time. Unrequested pop-ups are the part that annoys.
- **Just-in-time beats all-at-once.** A tip shown right when someone does or reaches something sticks. This app's double-tap and snap toasts already work this way.
- **The core task must need no help.** A teacher who opens the app should be able to press Play without reading anything. Help is for discovering the rest: tap tempo, the dial's gestures, Count/Sub, the keypad, and so on.
- **Point at the real thing.** For non-technical users, a coach mark (a spotlight on the actual control, with a short label next to it) teaches much better than a description of a screen.
- **Short, skippable, resumable, repeatable.** 5–8 steps, a visible Skip, Back and Next, step dots, and the whole tour can be replayed from the Tips button any time.
- **One idea per step, in the user's language.** Use task titles ("Set the tempo") and name the gesture ("Drag around the ring"). Explain jargon in teacher terms: "Count = beats in a bar", "Sub = split each beat into 2, 3 or 4 (le li, e & ah)". About 20 words per step.
- **Never interrupt performance.** Nothing appears on its own while the metronome is playing. It's used mid-lesson, and an unexpected overlay is the worst possible moment.
- **Few contextual tips, each retiring on its own.** Every one-time tip shows at most N times, and doing the thing it teaches retires it; the double-tap toast already does this. Keep one registry so they're easy to audit and reset.

## Recommendation: three layers, all opt-in except one gentle hint

### 1. Nothing automatic on first launch, except one gentle hint
- The app opens straight to the metronome.
- On a first run, the Tips button gets a small "new" dot or pulse, and maybe a one-line toast: "New here? Tap Tips for a 1-minute tour."
- The dot clears once Tips has been opened, or after a few launches.
- The toast never appears while playing.

### 2. Tips button → a Tips sheet (pull)
A bottom sheet, reusing `Sheet` / `SheetHeader` like Settings, containing:
- **"Take the tour"** (about 1 minute): the guided coach-mark tour below.
- **Question-style topics** that each highlight one control, written in the teacher's own words:
  - "Set a tempo fast": the BPM number opens the keypad; double-tap the dial.
  - "Find the tempo of a piece": Tap.
  - "Count in and accent beat 1": Count.
  - "Practice eighths, triplets, sixteenths": Sub and swing.
  - "Change the sound or use drums": Click/Drums and Click Sound.
  - "Mute quickly": double-tap the speaker.
  - "Show students the beat": the animations, and swiping between them.

  Each topic runs a single coach-mark step, so the Tips sheet is both a menu and a reference.

### 3. The guided tour (coach marks)
- A spotlight dims everything except the target control. A callout next to it has a title, 1–2 sentences, "2 of 7" dots, and Back / Next / Skip.
- Suggested steps:
  1. **Play / Stop**
  2. **BPM number:** tap to type a tempo.
  3. **Dial:** drag around the ring; double-tap to jump.
  4. **Tap:** tap along to set the tempo.
  5. **Click · Count · Sub**
  6. **Animation area:** swipe to switch; ⋯ for options.
  7. **Volume** (double-tap to mute) **and Settings**
- **Look, don't touch:** the spotlighted control is highlighted but not live. Letting people try it inside the tour tends to strand them mid-step, and a Play press would start sound. A "Try it" variant could come later for one or two steps.
- **Playback:** the tour can be started while playing, but it doesn't stop playback.

### 4. Contextual one-time tips (push, sparingly)
- Keep the double-tap and snap toasts.
- Move all tip counters into one small registry (`src/tips/tips.ts`: id, max shows, trigger, text) so Restore Tip Counters resets everything from one list.
- Only add a new one when testers show a real stumbling point, for example "Swipe to see other animations" after the animation area has been ignored for N sessions.

## Implementation outline
- **`src/tips/tourSteps.ts`:** one registry of steps and topics (id, target, title, body, placement). This is the same single-source pattern as `keyboard/shortcuts.ts`.
- **Targets:** a `data-tour="play"` attribute on each control, never CSS class names, so a restyle can't break the tour.
- **`src/tips/CoachMark.tsx`:**
  - Measures the target with `getBoundingClientRect` and re-measures on resize and orientation change (ResizeObserver, `resize`).
  - Draws the spotlight as a single element with a huge `box-shadow` cut-out and rounded corners, plus the callout, which flips above or below and is clamped to the screen with a 16px gutter.
  - Lives inside `.main-screen` using `position: absolute`. No `position: fixed` / `100dvh` full-screen sizing, per CLAUDE.md's viewport rules; this also works inside the desktop card's containment.
  - Stays correct in phone landscape and the desktop card, where the controls move.
- **Accessibility:** focus trap, Esc closes, arrow keys or Enter step through. The dialog gets `role="dialog"` and its callout text is announced. It reuses `useRestoreFocus` and gets a keyboard shortcut scope like the other layers (`shortcutScope` in `MainScreen.tsx`).
- **Persistence (`appState.ts`):**
  - `tipsSeen`, for the new-dot and first-run hint.
  - `tourCompletedAt` (optional).
  - The tip registry's counters.
  - Restore Tip Counters resets all of them.
- **No tour library.** Libraries like driver.js or react-joyride work but add weight and fight this app's constraints: iOS SVG quirks, inert sheets, the desktop card's containment, and the palette tokens. A roughly 200-line component covers 7 steps.
- **Palette:** the callout uses the inverse tokens that the toasts use (`--inverse-bg` / `--inverse-fg`, `--inverse-accent` for links), so it passes the palette audit with no new color pairs.

## Things to decide / consider
- **Content ownership:** tour and tip wording is product voice. Drafting it in `docs/tips-content.md` first, for the user to edit, would work like the app-name candidates.
- **Scope of the tour:** 7 steps is the ceiling. Anything more belongs in the Tips topics.
- **When features change:** the registry plus `data-tour` targets mean a step missing its target is skipped, not broken. Tie that to a dev-only warning.
- **Testing:** beta teachers are the real test. Watch one teacher open the app cold and see whether they find Play, tempo and Count without help. That decides how much the tour needs to carry.
- **Not recommended:** auto-starting the tour, tooltips on hover-only (phones have no hover), badges on many buttons, and tips that block a control until dismissed.

## Suggested phasing
1. The Tips sheet, with "Take the tour" and the 7-step coach-mark tour, plus the first-run dot.
2. Single-step topics in the Tips sheet.
3. The contextual tips registry, and folding the existing toasts into it.

## Verification (when built)
- Run the tour in iframes at 390x844, 375x667 (iPhone SE), phone landscape and the desktop card. Check that every target is found, the callout never leaves the screen, and it re-positions on rotation.
- Keyboard only: open with Tips, step with arrows and Enter, and Esc returns focus to the Tips button.
- While playing: nothing appears on its own.
- Restore Tip Counters brings back the first-run dot and every tip.
- `npm run build`, and `npm run audit:palette -- --strict` stays at 0.
