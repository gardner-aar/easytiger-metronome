# PWA, install help, wake lock

## Offline

`vite-plugin-pwa` (`generateSW`, `registerType: 'prompt'`, `vite.config.ts`) precaches the built app -- JS, CSS, HTML, the sample Click-Kit WAVs and the Open Sans woff2 (`workbox.globPatterns` includes `wav` and `woff2`; Workbox's default omits them) -- so it's designed to run with zero network after the first load. The one deliberate exception is the desktop panel's Bree Serif subset (`src/fonts/bree-serif-wordmark.woff2`, `globIgnores`): it's only used beside the desktop card, so phones never download it, and it's runtime-cached on first use (offline before that, the name shows in the fallback font). Updates are applied through the update-available banner (`PwaUpdatePrompt.tsx`), never silently; `clientsClaim` is deliberately off (see the comment in `vite.config.ts`). Real-device airplane-mode behavior hasn't been verified yet. Service workers need their own `error`/`unhandledrejection` handlers inside the SW, and their logs show in DevTools' Service Worker panel, not the main console.

## App icons

From `npm run icons` (`scripts/generateIcons.ts`): `public/favicon.svg`, `apple-touch-icon.png` and the manifest's PNGs are rendered from the header logo's path (`src/brand/tigerPath.ts`, used by `TigerLogo.tsx`) in the default Color, so never hand-edit them -- change the path or the script and re-run. The maskable icon keeps the tiger inside Android's center 80% circle. The favicon alone has no tile: a transparent tiger whose fill switches to a lighter violet under `prefers-color-scheme: dark` inside the SVG (on the tile it was hard to read at tab size). iOS takes the home-screen icon when the app is added, so an existing install keeps the old one until it's re-added.

## Install help (docs/Features.md "Install help")

- `installContext.ts` decides where the app is open (installed / iOS Safari / other iOS browser / in-app browser / Android / desktop) and holds the `beforeinstallprompt` captured in `src/main.tsx` -- keep that capture before React mounts, since Chrome fires it once, early.
- The phone banner (`InstallBanner.tsx`, mounted in `MainScreen.tsx`) never shows while playing or over a sheet.
- The desktop panel (`DesktopPanel.tsx`, one left-hand column: logo, name in Bree Serif, the blurbs, QR and the shortcuts pointer; mounted by `MainScreen.tsx`, portaled to `<body>`) adds a third copy of the desktop-card query (`desktopPanels.ts`), widened to `min-width: 1040px` -- change it with the others (`src/mainScreen/CLAUDE.md`). Its QR stays dark modules on a light tile in both themes on purpose (scanning): `--surround-qr`, an off-white tinted toward the surround in Light (so it doesn't outshine the card) and grey in Dark, where the panels' text is also toned down (`--surround-text`). `qrcode-generator` is a dynamic import so phones never load it.

## Screen wake lock

`screenWakeLock.ts` (`useScreenWakeLock`, called in `MainScreen.tsx`) holds a Screen Wake Lock while playing and for Settings > Stay Awake After Stop's minutes after Stop (docs/Features.md "App Settings"), so Auto-Lock can't lock the screen mid-practice -- on iOS a locked screen suspends Web Audio and the click stops. The browser drops the lock whenever the page is hidden and never restores it, so it's re-requested on `visibilitychange` while still wanted; it's requested from an effect on `isPlaying` (the API needs a visible page, not a gesture), so a failed or never-resolving `play()` can't leave the screen on. Info Logs record `[wakeLock] acquired / released (reason) / request failed`. Installed to the Home Screen on iOS before 18.4, `request()` resolves but does nothing (WebKit bug), so "acquired" there proves nothing; no NoSleep-style video workaround, by decision. Confirmed on a real iPhone 2026-10-14.
