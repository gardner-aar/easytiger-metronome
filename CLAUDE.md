# Project: Metronome for Teachers (m4teachers)

A browser-based metronome, installable as a PWA, aimed first at music teachers and their students during lessons. Two product priorities, in order:

1. **Audio click timing must be rock solid.** This is the core purpose of the app — timing accuracy is non-negotiable.
2. **UI must feel polished** — especially the BPM Dial and Count/Subdivision grid — so teachers enjoy using it daily with students. Visual smoothness matters, but never at the expense of #1.

It supports a variety of animations that show students how tempo BPM, subdivisions, and beat groups work together. 

It is optimized for usability for 2 modes: holding phone with 1 hand, tapping phone when it's on music stand or piano.

## Tech stack

- **Framework:** React (functional components + hooks). Chosen deliberately over Svelte/vanilla JS. Prefer idiomatic, modern React patterns (hooks, composition, lightweight state) over unusual abstractions.
- **Build tool:** Vite.
- **PWA tooling:** `vite-plugin-pwa` (Workbox-based) for manifest + service worker generation — not yet implemented, but planned. See "PWA / offline" below.
- **Audio:** Web Audio API directly (no Tone.js or similar library, unless a future decision changes this).
- **Persistence:** `localStorage` for config values.
- **Deployment:** Vercel, deployed from a private GitHub repo, auto-deploy on push to main.

## Critical architecture: audio scheduling

The audio click's timing accuracy must never depend on React's render cycle, the main thread being free, or any UI state update.

- Use a **lookahead scheduler pattern**: schedule click events some window ahead of real time using `AudioContext.currentTime` and `AudioBufferSourceNode.start(time)`, rather than triggering sounds directly from a `setInterval`/`setTimeout` tick.
- **Preferred implementation:** run the scheduler loop inside an `AudioWorkletNode`, on the dedicated audio rendering thread. This makes timing immune to main-thread jank from React re-renders, garbage collection, or anything else — the gold-standard approach used by professional web-audio tools.
- **Acceptable fallback for early prototyping:** a main-thread scheduler (`setTimeout`-driven loop refilling a schedule queue) with a generous lookahead window (75–100ms+), so ordinary React render costs have no realistic chance of eating into it. Treat this as a stepping stone, not the final implementation, if timing precision issues ever show up.
- Audio scheduling logic should live outside React's state/render flow entirely — e.g. in a plain JS module or a ref-held object — not modeled as React state.

## Critical architecture: animation sync

Beat visualizations (BPM Dial pulse, Count/Subdivision grid highlight) must never be driven by the audio scheduler or by state updates timed to the audio clock.

- Drive all beat-synced visuals with `requestAnimationFrame`, reading the current time from `audioContext.currentTime` each frame to decide what should be visually "active" right now.
- This decouples animation frame rate from audio scheduling entirely. Visual lag of a frame or two is acceptable (per product priorities above); audio click lag is not.
- Do not use React state updates as the mechanism for triggering per-beat visual changes at fast tempos/subdivisions — prefer reading audio-clock time directly in the animation loop and updating DOM/canvas or minimal React state only as needed for rendering.
- **Derive a beat's period from `bpm` directly (`60 / bpm`), never from the scheduler's own pre-scheduled future events.** `MetronomeScheduler` only queues events a short `SCHEDULE_AHEAD_SEC` (~100ms) ahead — plenty for audio robustness, but far less than one beat period at any normal tempo. The Pendulum's first implementation computed progress by interpolating between the *previous* fired beat and the *next already-scheduled* one from `getRecentBeats()`; since that "next" entry only exists ~100ms before it fires, the animation sat frozen at the extreme for most of every beat and only moved in a last-100ms snap. The fix: compute progress as `(audioContext.currentTime - lastBeatTime) / (60 / bpm)` — this only needs the *previous* beat's real fire time (always known) plus the live `bpm`, giving smooth motion across the entire beat regardless of scheduler lookahead. Any future beat-synced animation should do the same, not reach for `getRecentBeats()`'s next entry as a timing source.

## Critical architecture: full-screen viewport sizing

`html`, `body`, `#root`, and `.main-screen` must all size to the viewport using the **same static, computed-once unit** — currently `100lvh` (large viewport height, valid because the app is always `display: standalone` per the manifest, so there's never a real toolbar to accordion in/out).

- Never use `100dvh`, or `position: fixed` / `inset: 0` for full-screen sizing anywhere in this chain. Both track the *live* visual viewport, which hits a known iOS WebKit bug: on first paint (or when pinned via fixed positioning) it can report the small/toolbar-visible reading and only self-correct after a touch or scroll — leaving a white gap at the bottom of the screen (with the closed Sheet's box-shadow bleeding through it) until then.
- Never let levels of that chain use *different* static units (e.g. `body` on `svh` while a child is on `lvh`) — a mismatch there is what caused a separate bug, where a BPM dial drag with any vertical component nudged the whole page into a bounce-and-settle rubber-band scroll on iOS Safari, because the shorter element didn't fully contain the taller one and left real scrollable overflow.
- This has already regressed twice (see `git log` for `9a7c073`, `1a0a587`, and the `index.css`/`MainScreen.css` history from 2026-08-31) — most recently when a fix for the rubber-band bug used `position: fixed` on `body` and reintroduced the gap bug. If you touch viewport sizing in either file, re-read the comment above the `html`/`body` rules in `index.css` and the top of `.main-screen` in `MainScreen.css` first, and keep every level of the chain in sync.

## PWA / offline

Not yet implemented, but the app is a strong candidate for full offline support: no server dependency after initial load, so a cache-first service worker (via `vite-plugin-pwa`) can serve the entire app — JS, CSS, and click/drum sound assets — with zero network connectivity. Recommended when ready: cache-first strategy for static assets, with an update-available prompt for new deploys.

## Logging & error reporting

- During solo development: plain `console.log`, gated behind `import.meta.env.DEV` so verbose logs are stripped from production builds.
- Add early, regardless of other tooling: a top-level React error boundary, plus global `window.addEventListener('error', ...)` and `('unhandledrejection', ...)` handlers — these catch crashes a local try/catch won't.
- **Before beta testers are involved**, add a way to learn about failures you can't see: either (a) Sentry free tier (~10 min setup via its Vite plugin — gives source-mapped stack traces, browser/device info, no backend needed), or (b) a zero-dependency "Report a problem" button that opens a `mailto:` pre-filled with a small in-memory ring buffer of recent logs/errors, app version, and `navigator.userAgent`. Decide which before the first external test round — testers won't open DevTools themselves, and PWAs have no built-in crash reporting the way native app stores provide.
- Include an app version/build identifier in every log or report — the service worker can serve a stale cached build, and without a version stamp a "bug" report might just be an already-fixed old build.
- Service workers run in a separate execution context: register their own `error`/`unhandledrejection` handlers inside the SW file itself, and check the separate Service Worker panel in DevTools — SW logs don't appear in the main console by default.
- Do not log full state objects or anything containing tester-identifying info without a clear reason; keep captured data scoped to what's needed to diagnose a bug.

## Testing dial gestures and rAF-driven animation via Chrome automation

The BPM Dial's drag/tap logic uses real elapsed time (`RELEASE_LOOKBACK_MS`, `HISTORY_MAX_AGE_MS`, etc. in `BPMDial.tsx`), and the Pendulum's motion (`PendulumAnimation.tsx`) is driven entirely by `requestAnimationFrame` — both make it easy to get misleading results through `mcp__claude-in-chrome__*` tools. Lessons from sessions that burned real time on this (2026-08-31, 2026-09-02, 2026-09-03):

- **The automated tab reports `document.hidden === true`**, and Chrome suspends its `requestAnimationFrame` loop almost entirely as a result — not literally zero, but only a handful of frames fire across many real seconds, and they appear to get nudged through by `computer` tool actions (a screenshot or a click) rather than firing on any steady clock. A plain synchronous script (`el.click(); await sleep(ms); el.click();`) can run start-to-finish with **zero** animation frames executing during it. `setTimeout`/`sleep()` are a separate mechanism and mostly keep firing accurately even hidden (confirmed via the scheduler's own `[scheduler] beat ...` DEV logs staying on-tempo throughout) — it's specifically rAF that's suppressed, matching the standard (non-buggy) browser behavior for a non-visible document. This is a real, useful confirmation of this project's own animation/audio split (CLAUDE.md's "Critical architecture: animation sync") working as designed: audio timing is unaffected by the tab not being visible, only the animation is.
  - **Consequence:** screenshots taken moments apart can show an animation stuck mid-transition, or a value that looks stale/wrong, purely because too few real frames ran in between — this can look exactly like a product bug and cost significant time to correctly diagnose as a test-environment artifact instead.
  - **Fix — get ground truth instead of guessing from screenshots:** temporarily instrument the animation's frame loop (or whichever function applies the per-frame state) to push a snapshot to a `window.__xTrace` array on every call, gated behind `import.meta.env.DEV`. Drive the interaction with real `computer` clicks (interspersed with `computer` screenshots to encourage nudges — not pure `javascript_tool` sleep loops, which may get zero nudges at all), then dump/diff the trace via `javascript_tool`. This reveals the actual sequence and timing of frame executions regardless of how sparse they were, and is what caught a real bug in the stop/finish logic that looked, from screenshots alone, like a timing-environment artifact. Remove the instrumentation before committing.
  - For anything with a fixed short duration (e.g. a ~300–400ms eased transition), the automated tab's frame sparsity makes it effectively impossible to observe the live animation frame-by-frame at all — verify the easing/timing formula numerically instead (e.g. via a quick `node -e`), rather than trying to catch it live in the browser.
- **The first synthetic (or even real `computer`) click on Play right after a fresh page load/navigation sometimes doesn't actually start playback** — the button's icon stays showing Play, `isPlaying` never flips. This looks like a broken handler but is very likely the browser declining to treat that first synthetic gesture as sufficient for `AudioContext.resume()`, since `play()` awaits that before setting state. A second click immediately after reliably works. Always confirm the icon actually changed to Stop before treating a session as "now playing."
- **`setTimeout`/`sleep()` calls inside a multi-step test script get clamped to ~1000ms after the first one** (Chrome's background-tab timer throttling) — even though the script's own `await sleep(50)` asks for 50ms. This silently corrupts any test relying on short real gaps between events: e.g. a genuine drag got misclassified as a tap because the ~1s gaps between synthetic `pointermove`s exceeded `HISTORY_MAX_AGE_MS` (500ms) and aged out all but the most recent history sample, making the release look like it never moved.
  - **Fix:** fire an event sequence's `pointerdown`/`pointermove`(s)/`pointerup` back-to-back with **no `await`/`sleep` between them** (a plain synchronous loop), then `await sleep(...)` **once** at the end before reading results, giving React time to flush.
- **Dispatching `pointerup` with zero gap after `pointerdown`** (no await between the two calls, in the same synchronous script) makes the up handler silently no-op: it closes over the pre-commit React state (`dragging` still `false` from the last real render), so its `if (!dragging) return` guard bails with no error and no debug report. Real touches always have tens of ms between down and up, so this never happens on-device — but include at least a short real gap (e.g. `await sleep(80)`) between a synthetic down and the next event, or it'll look like the handler is broken when it's actually a test-script artifact.
- **`mcp__claude-in-chrome__computer`'s `left_click_drag` teleports directly from the start to the end coordinate** — it does not generate intermediate `pointermove` events. Anything in this dial that depends on move samples (like the tap-vs-drag distinction) can't be exercised with it; use raw `javascript_tool` `PointerEvent` dispatch with explicit intermediate `pointermove`s instead (see above for timing).
- **`computer` tool screenshot/click coordinates are scaled**, not 1:1 with the page's real CSS pixels — compare `window.innerWidth`/`innerHeight` to the screenshot's reported dimensions to get the scale factor before converting a `getBoundingClientRect()`-derived point into a `computer` click coordinate. Simpler: skip `computer` entirely for precision dial-angle testing and drive `PointerEvent`s with real `clientX`/`clientY` via `javascript_tool`, which needs no conversion.
- **Editing a file mid-session and relying on Vite HMR to pick it up in the already-open tab can silently keep the *old* animation loop running**, even though the served source and the component's own re-render are both up to date. This bit `BoxDotsAnimation.tsx`'s predecessor, `FallingNotesAnimation.tsx` (removed 2026-09-04): its `requestAnimationFrame` loop lived in a `useEffect` keyed only on `[getScheduler]`, which is a `useCallback`-memoized, referentially-stable function — so when React Fast Refresh re-rendered the component after an edit, that dependency hadn't changed and React did **not** re-run the effect. The component visually re-rendered (so unrelated prop/JSX changes appeared correctly), but the rAF loop kept calling the *previous* module evaluation's `frame` closure, so any edit to that closure's logic (new state-machine branches, new `console.log`/debug instrumentation, changed constants) had no effect at all. This looked exactly like a real product bug — added debug logging never fired, not even once, across several genuine Stop presses — until fetching the served module source confirmed the edit *was* there, which narrowed it to a stale-closure problem rather than broken logic. `BoxDotsAnimation.tsx`'s rAF effect has the same `[getScheduler]`-only dependency shape, so the same risk applies there (and to `PendulumAnimation.tsx`) going forward.
  - **Fix:** after editing any animation file with an rAF loop in a `useEffect` whose deps won't have changed, do a full `navigate` (reload) of the tab before testing again — never trust HMR alone to have picked up the change. If a `window.__xTrace`/debug value stays `undefined` or stuck at an old value right after an edit despite clicks that should have updated it, suspect this before suspecting the app logic.

## Deployment

- Vercel, connected to a **private** GitHub repo (ruled out GitHub Pages for this reason — its free tier requires a public repo).
- Every push to main auto-deploys; deployed URL is unlisted but not access-controlled — don't post it publicly when sharing with test users (a handful of friends for early feedback).
- **`git push` to this repo's remote is pre-authorized** — Claude may push without asking for confirmation first. This does not cover force-pushes, rebasing published commits, or any other destructive/history-rewriting operation, which still require asking first.

## Open decisions / TBD

- Final app name and branding direction (logo concepts explored separately)
- Coding style conventions beyond "idiomatic modern React"
