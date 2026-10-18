# Dynamic Island / Now Playing investigation (2026-10-15 to 10-17)

**Goal, in order:** (1) the click must sound with the phone's Silent mode on -- that's why the audio session is
`playback` (`audioSession.ts`); (2) ideally, no Now Playing entry (the tiger, or a generic icon, in the Dynamic
Island / Notch) at all. The entry is useless: the click stops off screen, so its Play is a dead button, and it shows
even while the app is on screen. Background: `docs/install-onboarding-plan.md`, "Other issues" item 1.

All device tests: the user's iPhone, iOS 18.7 (Safari 26.6.1 UA), installed to the Home Screen. Logs are in the
conversation history, not the repo; the numbers below are read from them.

## Where it stands (2026-10-17)

**Resume under ambient works for goal 1 and mostly for goal 2.** With it on, each resume of a suspended AudioContext
switches the session to `ambient` first, then back to `playback` on the context's `statechange` to `running`. The
first click was heard in Silent mode every time (user, two test rounds). The entry never appeared on a fresh launch's
first Play (3 of 3 tests) or on a Play that came 19s or more after the app's last sound. It still appeared on Plays
that came within about 14s of the last sound.

**Not yet decided:** whether to ship it as the default as is, or first run the test below.

## Findings

1. **Media Session isn't the cause.** With `MEDIA_SESSION_ENABLED = false` (the app never touches
   `navigator.mediaSession`), iOS still makes its own entry (a generic icon) for `playback` audio. So the old
   metadata (title/BPM/artwork) only decided what the entry looked like, not whether it existed.
2. **The entry only appears on a Play that has to resume a suspended context.** A Play while the context is already
   running never shows it (10+ such Plays in one test, none marked). The context is suspended at launch and whenever
   the app goes hidden (`audioEngine.ts`), and stays running after an in-app Stop.
3. **It goes away about 5-10s after Stop** (marks minus reaction time), while the context keeps running silently.
   (The 2026-10-15 note "a Stop never clears it" was from the metadata era; without metadata it does clear.) After
   that, in-app Plays don't bring it back, because the context never suspended.
4. **Without the ambient switch, every resume under `playback` showed it**, except one after an ~8s lock.
5. **Switching back to `playback` when `resume()`'s promise resolved was too early.** The promise sometimes resolved
   before iOS had activated the session (an `[audioSession] statechange` event came after it), so the session went
   active under `playback` and the entry appeared (3 of 3 such Plays). Switching on the context's `statechange`
   instead (`1bad921`) fixed that path.
6. **The rule that fits every ambient-resume Play so far:** the entry shows only if the app last made sound less than
   about 15s before the Play (shown at 9.6s, 12.5s, 13.5s, 13.9s; not shown at 19.2s, 28.8s, 32s, or a fresh launch).
   The cutoff is between 14s and 19s. Likely iOS keeps a recently audible app as the "now playing" app for a while,
   and a resume within that window brings the entry back even under `ambient`. Lock vs. app switch didn't matter once
   timing is accounted for. Small sample (~10 Plays), so a strong lead, not proven.
7. **`navigator.audioSession.state` is missing on iOS 18.7** (logs `?`), but `statechange` events do fire --
   sometimes on resume, sometimes on going hidden, not consistently. Not useful as a signal so far.

## Next step (recommended)

One build, one in-app test round, no lock/switch:

- Add a test-only option (the Debug Overlay's Session page (double-tap the logo; Settings > Advanced > Audio Session until 2026-10-17), not saved): **suspend the AudioContext ~1s after
  Stop** (after the last click's tail rings out -- never `stop()` a playing sample, CLAUDE.md). Then every in-app Play
  resumes, under ambient.
- Test, Silent mode on, Resume under ambient on: Stop, wait ~5s / 10s / 20s / 30s, Play; two or three times each.
  Mark Shown/Gone; note any missed first click.
- **If short waits show the entry and long ones don't:** the ~15s window is confirmed and is iOS's; we can't remove
  it. Then decide between shipping Resume under ambient as is (entry only on quick returns) or adding
  suspend-on-Stop too.
- **Costs of suspend-on-Stop** to weigh: every Play resumes, so ~80-100ms more touch-to-sound on Play, and iOS's
  occasional stuck first `resume()` (CLAUDE.md "AudioContext autoplay unlock") on every Play, not just the first after
  launch/return. Tap Tempo's ping and the Sound sheet preview would also resume more often.

## Shipping it (once decided)

Make the ambient switch the default (drop `isAmbientResumeEnabled`'s flag, keep `enterAmbientForResume` /
`leaveAmbientAfterResume` around `resume()` and on the `statechange`), then remove the temporary debug code:

- `src/mainScreen/DebugMarkButtons.tsx` / `.css` and their use in `MainScreen.tsx` (the Shown/Gone/Lock/Switch marks, on the Debug Overlay's Session page since 2026-10-17: double-tap the logo or press `~`)
- The Debug Overlay's Session page's test choices: Resume under ambient, Now Playing Info, Notch Reset (never
  device-tested; superseded by this). Decide whether the page stays at all.
- `src/pwa/mediaSession.ts`: currently disabled by `MEDIA_SESSION_ENABLED = false`. Probably delete it (and
  `useMediaSession` in `MainScreen.tsx`), since the metadata only made the unwanted entry prettier.
- Maybe: the per-Play/Stop `[useMetronomeEngine] started/stopped` and `[audioSession] statechange event` info lines
  (cheap, but noisy).

Then update CLAUDE.md's audio session paragraph and the plan doc.

## Commits

`9da8b13` Now Playing Info Off by default · `7afcde5` Notch Reset test · `d5b4a63` mark buttons, Media Session off ·
`8c52e24` audioSession state logging · `3198f7d` Play/Stop log lines · `5550ce9` Resume under ambient, Lock/Switch
marks · `1bad921` switch back to playback on the context's statechange
