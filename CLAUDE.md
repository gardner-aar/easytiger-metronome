# Project: EasyTiger Metronome (easytiger-metronome)

A browser-based metronome, installable as a PWA, aimed first at music teachers and their students during lessons. Two product priorities, in order:

1. **Audio click timing must be rock solid.** This is the core purpose of the app — timing accuracy is non-negotiable.
2. **UI must feel polished** — especially the BPM Dial and Count/Subdivision grid — so teachers enjoy using it daily with students. Visual smoothness matters, but never at the expense of #1.

It supports a variety of animations that show students how tempo BPM, subdivisions, and beat groups work together.

It is optimized for usability for 2 modes: holding phone with 1 hand, tapping phone when it's on music stand or piano.

## Where the details live

Area rules live in a `CLAUDE.md` next to the code (Claude Code loads them when it reads files in that folder). **Before changing an area from outside its folder, read its file anyway** — the rules below are only the summary.

| Area | File |
|---|---|
| Audio scheduling, audio session / Dynamic Island, autoplay unlock, Click-Kits, verifying audio offline | `src/audio/CLAUDE.md` |
| Animation sync (rAF on the audio clock, `BeatProgress`, iOS SVG pitfalls) | `src/animation/CLAUDE.md` |
| BPM Dial gestures, -/+ hold, Tap Tempo | `src/bpm/CLAUDE.md` |
| Viewport sizing chain, layouts, locked layout tokens | `src/mainScreen/CLAUDE.md` |
| Settings structure, color palette, backup/restore | `src/settings/CLAUDE.md` |
| Debug Overlay | `src/debug/CLAUDE.md` |
| Keyboard shortcuts, focus | `src/keyboard/CLAUDE.md` |
| Sheets | `src/sheet/CLAUDE.md` |
| PWA/offline, icons, install help, wake lock | `src/pwa/CLAUDE.md` |
| Testing in the automated Chrome tab | the `test-in-chrome` skill (`.claude/skills/`) |

Product spec: `docs/Features.md`. Investigations and plans: `docs/`.

## Tech stack

- **Framework:** React (functional components + hooks). Chosen deliberately over Svelte/vanilla JS. Prefer idiomatic, modern React patterns (hooks, composition, lightweight state) over unusual abstractions.
- **Build tool:** Vite. Verify TypeScript changes with `npm run build` (`tsc -b`), and gate any commit on its exit code (never through a pipe).
- **PWA tooling:** `vite-plugin-pwa` (Workbox-based); see `src/pwa/CLAUDE.md`.
- **Audio:** Web Audio API directly (no Tone.js or similar library, unless a future decision changes this).
- **Persistence:** `localStorage` for config values (`src/persistence/appState.ts`). A new persisted setting needs its field in `normalizePersistedState` and in MainScreen's `persistedSnapshot`.
- **Deployment:** Vercel, deployed from the GitHub repo, auto-deploy on push to main.

## Browser floor: iOS / Safari 16.4

The app targets iOS/Safari **16.4 and newer** (iPhone 8 and later, 2017+) — decided 2026-09-20 to cover the older phones and hand-me-down iPads non-technical music teachers actually have. iOS 15 and older are explicitly unsupported. On iOS, Safari's version *is* the iOS version (every iOS browser uses WebKit, and it can't be updated separately), so the phone's age sets the ceiling.

- `build.target` in `vite.config.ts` is pinned to this floor (it equals Vite's current `baseline-widely-available` default, pinned so a Vite upgrade can't silently raise it). Vite lowers JS syntax and Lightningcss rewrites *CSS syntax* newer than the target (it's why the built CSS has inert `--lightningcss-*` properties), but nothing polyfills newer JS/Web APIs.
- Before using a CSS feature or Web API that arrived after Safari 16.4 (check caniuse), give it an `@supports`/feature-detect fallback or don't use it. `color-mix()` (16.2), `100lvh` (15.4) and the Web Audio features in use are all inside the floor.
- Still unverified on a real iOS 16.x device — most real-device testing so far has been on a current iPhone.

## Rules that apply everywhere

Each is explained, with the bug behind it, in the area file.

- **Audio timing never depends on React, the main thread or UI state.** A lookahead scheduler outside React (AudioWorklet is the eventual goal); nothing in its hot path awaits anything; a late click is skipped, never played late.
- **Every sound-producing control calls `resumeAudioContext()` from its own gesture handler, never proactively.** One that reacts on pointerdown (or keydown) also needs an independent companion call on `click` (or keyup). Never coalesce `resume()` calls. Never resume on returning to the page. A control that schedules a timeline awaits the resume first.
- **Beat visuals run on `requestAnimationFrame` reading `audioContext.currentTime`**, never driven by the scheduler or per-beat React state. A beat's end comes from `getNextBeatTime` via `BeatProgress`.
- **Viewport sizing:** `html`, `body`, `#root` and `.main-screen` all use `var(--app-height)`. Never `100dvh`, never `position: fixed`/`inset: 0` for full-screen sizing, never mixed units. This has regressed twice; read `src/mainScreen/CLAUDE.md` before touching it in `index.css` or `MainScreen.css`.
- **Colors:** components read role tokens (text uses `--accent-text`, never `--accent`), animations read only `--anim-*`, no hardcoded theme colors, and `src/palette.generated.css` is generated (`npm run palette`, then `npm run audit:palette`).
- **iOS Safari is the real target and Chrome lies about it** (autoplay gating, SVG transforms, render-quantum bugs, repaint during drags). Claims about iOS behavior need a device build and Info Logs.
- **Touch thresholds come from device data** (the BPM Gesture Overlay), never guesses.

## Logging & error reporting

- During solo development: plain `console.log`, gated behind `import.meta.env.DEV` so verbose logs are stripped from production builds. On-device diagnostics go to Info Logs (`src/debug/log.ts`, read in the Debug Overlay).
- Crashes (2026-12-08): a top-level error boundary (`src/components/ErrorBoundary.tsx`, the crash screen) and global `error`/`unhandledrejection` handlers (`src/debug/globalErrors.ts`) log to Info Logs; see `src/debug/CLAUDE.md`.
- **Error reporting is a `mailto:` Report a Problem, not Sentry** (decided 2026-12-08): Settings > Report a Problem and the crash screen open an email pre-filled with the build, device and recent Info Logs (`src/debug/problemReport.ts`). `REPORT_EMAIL` is the dedicated feedback address `easytiger.metronome@gmail.com` (since 2026-12-14; it's public in the bundle: never a personal address).
- Include an app version/build identifier in every log or report — the service worker can serve a stale cached build, and without a version stamp a "bug" report might just be an already-fixed old build.
- Do not log full state objects or anything containing tester-identifying info without a clear reason; keep captured data scoped to what's needed to diagnose a bug.

## Deployment

- Production: `www.easytiger-metronome.com` since 2026-12-10 (www canonical, the bare domain redirects; DNS at Cloudflare, DNS-only; `SITE_ORIGIN` in `src/pwa/installContext.ts`: shared links and QR codes from any production host use it; other hosts share their own address). Before that `easytiger-metronome.vercel.app`, which since 2026-12-10 308-redirects to www (a browser that used it keeps its service-worker copy until its site data is cleared) (Vercel project and GitHub repo `easytiger-metronome`, renamed from `m4teachers` 2026-10-11; the old `m4teachers.vercel.app` was removed, so it 404s).
- Vercel, connected to the GitHub repo. **Treat everything committed as public** (open sourced under MIT, prepared 2026-12-28): no personal emails, private notes, secrets, or assets whose license doesn't allow sharing them as files. A new bundled font needs its `-OFL.txt` (or other license file) next to it.
- **Two branches (2026-12-10, before beta testers):** day-to-day work is committed and pushed to **`dev`**, which Vercel deploys as a Preview to `dev.easytiger-metronome.com` (the user's own device testing; its own origin, so its own saved settings and Home Screen install). **`main` is production** (`www.easytiger-metronome.com`, what testers use) and only moves on a release: when the user says "release", fast-forward it to `dev` (`git checkout main && git merge --ff-only dev && git push && git checkout dev`), never committing to `main` directly. If the fast-forward fails, stop and ask. Production's URL is public (linked from the README).
- **Last-resort source backup: `npm run archive`** (`scripts/archiveSource.sh`) zips everything needed to rebuild without GitHub into `archives/` (git-ignored; `-- --out <dir>` elsewhere, `-- --verify` runs `npm ci && npm run build` on a clean unzip). It takes git's view of the working tree (tracked + untracked-not-ignored, so uncommitted edits too, named `-dirty`) and leaves out `samples-src/` and the images under `docs/`. A new folder or file type that isn't needed to rebuild belongs in the script's `excludes`; anything the build needs is picked up automatically as long as it isn't git-ignored.
- **`git push` to this repo's remote is pre-authorized** — Claude may push without asking for confirmation first. This does not cover force-pushes, rebasing published commits, or any other destructive/history-rewriting operation, which still require asking first.

## The user's working files

`BACKLOG.md`, `docs/tasks-defer.md`, `docs/tasks-done.md`, `docs/app-name-candidates.md` and `docs/app-name-ideas.md` are the user's own notes: git-ignored and local only, removed from the history on 2026-12-28. Never commit them (no `git add -f`). Nothing in the build reads them; the top row's left corner holds the EasyTiger logo.

## Coding style

Idiomatic modern React; match the surrounding code: single quotes, ~120-column lines. **There is no Prettier config, so don't run `prettier --write`**: its defaults (double quotes, 80 columns) reformat a whole file (it happened to `BeatCounter.tsx` on 2026-09-26 and had to be undone).

## Open decisions / TBD

- Final app name and branding. Working name since 2026-10-11: **EasyTiger Metronome** (short name EasyTiger; repo and Vercel project `easytiger-metronome`), with the tiger logo (`src/brand/`). The saved-state key (`easytiger.appState.v1`) and backup `APP_ID` (`easytiger`) were renamed from `m4teachers` the same day, before any beta tester, which reset saved settings once; backups with the old `app` still import (`LEGACY_APP_IDS`). Don't rename the storage key again.
