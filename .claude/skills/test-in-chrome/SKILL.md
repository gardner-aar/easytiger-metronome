---
name: test-in-chrome
description: Pitfalls and recipes for testing EasyTiger in the automated Chrome tab (mcp__claude-in-chrome__*) -- rAF and timers throttled in the hidden tab, synthetic PointerEvents for the BPM dial, Tap Tempo timing, phone-size iframes, seeding localStorage, stale HMR loops. Read before driving the app in Chrome to verify gestures, animations, sheets or layout.
---

# Testing EasyTiger in the automated Chrome tab

The BPM Dial's drag/tap logic uses real elapsed time (`RELEASE_LOOKBACK_MS`, `HISTORY_MAX_AGE_MS`, etc. in `src/bpm/BPMDial.tsx`), and the animations (e.g. `PendulumAnimation.tsx`) are driven entirely by `requestAnimationFrame` -- both make it easy to get misleading results here. These lessons each cost real time.

## The tab is hidden: rAF barely runs

- **The automated tab reports `document.hidden === true`**, and Chrome suspends its rAF loop almost entirely -- only a handful of frames fire across many real seconds, and they seem to get nudged through by `computer` actions (a screenshot or a click) rather than any steady clock. A plain synchronous script (`el.click(); await sleep(ms); el.click();`) can run start to finish with **zero** frames. `setTimeout` keeps firing (the scheduler stays on tempo) -- that's the app's audio/animation split working as designed.
  - **Consequence:** screenshots moments apart can show an animation stuck mid-transition or a stale value purely because too few frames ran -- it looks exactly like a product bug.
  - **Get ground truth instead:** temporarily instrument the frame loop to push a snapshot to a `window.__xTrace` array on every call, gated behind `import.meta.env.DEV`. Drive the interaction with real `computer` clicks interspersed with `computer` screenshots (pure `javascript_tool` sleep loops may get zero nudges), then dump the trace via `javascript_tool`. This caught a real bug in the stop/finish logic that looked like an environment artifact. Remove the instrumentation before committing.
  - For a fixed short duration (a ~300-400ms eased transition), verify the easing/timing formula numerically (`node -e`) instead of trying to watch it.
- **`getComputedStyle()` can read back the pre-transition value of a plain CSS `transition` indefinitely** (an `opacity: 0.55` with `transition: opacity 0.3s` read `"0"` no matter how long the wait; `transition-duration` read correctly). Fine for confirming which rule matched, never for sampling a value mid-transition. A double-`requestAnimationFrame` wait hung until the 45s tool timeout. Whether a fade *looks* right can only be judged on a real, foregrounded device.
- **Sampling an animation over time:** actions inside one `browser_batch` run ~0.1s apart. Put `computer` `wait` steps (e.g. 1.3s) between samples to span beats, and keep a screenshot in each step so a frame actually runs.
- **After editing an animation with an rAF loop in a `useEffect` with stable deps, `navigate` (reload) before testing** -- HMR keeps the old loop's closure running (`src/animation/CLAUDE.md`). If a debug value stays `undefined` after an edit, suspect this first.

## Starting playback

**Clicks land at the wrong place after the window changes size.** `computer` coordinates are in the screenshot's frame, which follows the window: re-read `innerWidth` against the screenshot width and recompute (a Play click missed silently after a resize, so a whole test ran stopped). Confirm a session is really playing before reading results.

**Glitches in the first frame or two after Play can't be seen here** (the first throttled frame lands after the first beat). Log what the component receives instead: a temporary line in its props-sync effect pushing e.g. `` `${isPlaying} ${count}/${subdivision}` `` to a `window` array, then dump it de-duplicated (how the Play flicker in `useActivePattern` was confirmed before and after the fix). Remove the probe before committing.

**The first click on Play after a fresh load sometimes doesn't start playback** -- a real iOS bug too, not just automation (`src/audio/CLAUDE.md`, autoplay unlock). Always confirm the icon changed to Stop before treating a session as playing; a second click right after then *stops* it.

## Timers are throttled to ~1s

- **`setTimeout`/`sleep()` inside a multi-step script get clamped to ~1000ms after the first one**, even `await sleep(50)`. This silently corrupts tests that rely on short gaps: a genuine drag got misclassified as a tap because ~1s gaps between `pointermove`s exceeded `HISTORY_MAX_AGE_MS` (500ms) and aged out the history.
  - **Fix:** fire `pointerdown`/`pointermove`(s)/`pointerup` back-to-back with no `await` between them (a synchronous loop), then `await sleep(...)` once at the end before reading results.
- **But not zero gap between down and up:** dispatching `pointerup` in the same synchronous run as `pointerdown` makes the up handler silently no-op -- it closes over pre-commit React state (`dragging` still `false`) and bails. Put one short real gap (e.g. `await sleep(80)`) after the down. (Real touches always have tens of ms.)
- **A tap's own down-to-up gap must be genuinely short:** a single `sleep(80)` was stretched to ~480ms real time, past `TAP_MAX_MS`, misclassifying the tap as a drag. Balance the two rules above by checking how the touch was classified (BPM Gesture Overlay / debug report).
- **Tap Tempo timing:** space synthetic Tap `pointerdown`s with a synchronous busy-wait (`while (performance.now() < t);`), never `await sleep()` (500ms sleeps became ~2s gaps, below 40 BPM, so every interval was thrown out). To keep a session alive for a screenshot, `setInterval(tap, 1000)` works. Sessions end on their own timeout between tool calls, so check the state inside the same script.
- One script with many `await sleep()`s can blow the 45s tool timeout; chain short steps across separate `javascript_tool` calls.

## Driving the BPM Dial

- The dial ignores non-primary pointers: synthetic `PointerEvent`s need `isPrimary: true` and a `pointerId`.
- Dispatch each event on `document.elementFromPoint(x, y)` (bubbling), not on the SVG, so buttons really compete for the touch -- that's how the BPM-number overlap was found.
- **`computer`'s `left_click_drag` teleports from start to end** with no intermediate `pointermove`s, so it can't exercise tap-vs-drag; dispatch `PointerEvent`s with explicit moves instead.
- **`computer` screenshot/click coordinates are scaled**, not CSS pixels: compare `window.innerWidth`/`innerHeight` to the screenshot's dimensions first. For precision dial-angle tests, skip `computer` and dispatch `PointerEvent`s with real `clientX`/`clientY`.

## Setup recipes

- **Seeding settings: unload the app page first.** Writing `localStorage` then reloading an iframe still running the app can lose the write: the old page's debounced save (MainScreen's `persistedSnapshot`) can fire before it unloads and write its own state back (a whole test once ran with the setting under test silently off). Point the iframe at `about:blank`, wait, write `localStorage`, then load `/`; do the same before restoring the backup at the end.
- **In dev, the PWA "A new version is ready" banner covers the top row** (Visual pill, gear) in every freshly loaded iframe. Dismiss it (its Later button) before screenshots or clicks there -- it isn't a layout bug.
- **Phone sizes: use iframes, not `resize_window`** (which didn't change `innerWidth`). Replace the tab's body with same-origin `<iframe src="/">`s at e.g. 390x844 and 375x667 (iPhone SE), wait for them to load, then drive and measure via `iframe.contentWindow.document`.
- **Sheets won't finish their CSS slide-in** (transitions stall like rAF). To screenshot one, set its `.sheet-overlay__slider` to `transition: none; transform: none`; for measurements subtract the slider's current translate (panel bottom minus overlay bottom) to get its resting position -- the same math `BPMKeypadSheet.tsx`'s anchor spacer uses.
- Driving Settings: DOM `.click()` on `.settings-row` buttons is more reliable than `computer` clicks.
- Keyboard and focus can't be tested well here (no `focus` events in an unfocused window, no `computer` key presses in a hidden tab) -- see `src/keyboard/CLAUDE.md`.
- Audio levels and scheduler timing: use offline renders and a hand-advanced clock (`src/audio/CLAUDE.md`, "Verifying audio without ears"), never real time in this tab.
