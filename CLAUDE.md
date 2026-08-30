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

## PWA / offline

Not yet implemented, but the app is a strong candidate for full offline support: no server dependency after initial load, so a cache-first service worker (via `vite-plugin-pwa`) can serve the entire app — JS, CSS, and click/drum sound assets — with zero network connectivity. Recommended when ready: cache-first strategy for static assets, with an update-available prompt for new deploys.

## Logging & error reporting

- During solo development: plain `console.log`, gated behind `import.meta.env.DEV` so verbose logs are stripped from production builds.
- Add early, regardless of other tooling: a top-level React error boundary, plus global `window.addEventListener('error', ...)` and `('unhandledrejection', ...)` handlers — these catch crashes a local try/catch won't.
- **Before beta testers are involved**, add a way to learn about failures you can't see: either (a) Sentry free tier (~10 min setup via its Vite plugin — gives source-mapped stack traces, browser/device info, no backend needed), or (b) a zero-dependency "Report a problem" button that opens a `mailto:` pre-filled with a small in-memory ring buffer of recent logs/errors, app version, and `navigator.userAgent`. Decide which before the first external test round — testers won't open DevTools themselves, and PWAs have no built-in crash reporting the way native app stores provide.
- Include an app version/build identifier in every log or report — the service worker can serve a stale cached build, and without a version stamp a "bug" report might just be an already-fixed old build.
- Service workers run in a separate execution context: register their own `error`/`unhandledrejection` handlers inside the SW file itself, and check the separate Service Worker panel in DevTools — SW logs don't appear in the main console by default.
- Do not log full state objects or anything containing tester-identifying info without a clear reason; keep captured data scoped to what's needed to diagnose a bug.

## Deployment

- Vercel, connected to a **private** GitHub repo (ruled out GitHub Pages for this reason — its free tier requires a public repo).
- Every push to main auto-deploys; deployed URL is unlisted but not access-controlled — don't post it publicly when sharing with test users (a handful of friends for early feedback).
- **`git push` to this repo's remote is pre-authorized** — Claude may push without asking for confirmation first. This does not cover force-pushes, rebasing published commits, or any other destructive/history-rewriting operation, which still require asking first.

## Open decisions / TBD

- Final app name and branding direction (logo concepts explored separately)
- Coding style conventions beyond "idiomatic modern React"
