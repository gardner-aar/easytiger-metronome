# Debug Overlay

**Developer tools live in the Debug Overlay (`overlay/`), not Settings. A new debug tool is a new page here.**

- Double-tapping the logo's corner (`TopBar.tsx`) or `~` (`debugOverlay` in `shortcuts.ts`, a `hidden` row so the `?` list leaves it out) -- both TEMPORARY and not discoverable on purpose -- opens and closes it. It spans from the logo's top edge (its bar repeats the logo for the double-tap; not the top of `.main-screen`, whose safe-area padding put the tabs under the Dynamic Island) down to the BPM row.
- Swipeable pages (native CSS scroll-snap, plus tabs): **Logs** (Info Logs, with Share as a `.txt` file for AirDrop, Copy, Clear and Console Debug Logging), **Queue** (the queue log, polled only while the overlay is open, and the BPM Gesture Overlay switch), **Backup** (Backup & Restore, see `src/settings/CLAUDE.md`), **Tips** (every one-time tip's counter and what it is, with Reset; a new tip adds an entry to `tipCounters` in `MainScreen.tsx`) and **Session** (the Dynamic Island Session Lab: live AudioContext/session readouts, buttons to switch the session type, suspend/resume, the tests' toggles, and recent audio events -- `docs/dynamic-island-investigation.md`).
- A page's parts never shrink (`.debug-overlay__page > *`): a rounded `settings-list` (overflow: hidden) shrank to nothing in the page's flex column.
- It reopens on the page it was left on (`localStorage`, a convenience). It stops pointer events from reaching the animation area's tap-to-start and swipe, and isn't a Sheet: the dial and Play stay usable under it.
- `rotationMonitor.ts` logs `[rotation]` frame-gap lines next to the scheduler's stall/skip lines (`src/audio/CLAUDE.md`).
