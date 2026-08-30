# Implementation Details

## Web Audio API
Critical: setTimeout alone drifts under load — metronomes need a lookahead scheduler pattern. Schedule audio events ahead of time via Web Audio API's clock, not the JS timer.

During prototyping phase, testing revealed need to "warm up" Web Audio engine when PWA app wakes up to make sure there is no click timing issues.
From a user/product perspective, starting the metronome with a little delay is ok if needed, but once the metronome starts, the timing of the click/drums must be accurate and consistent (the animation can drift a little but audio must not).

## UI Color Theme
App should support configurable/swap-able Themes (even if that feature is not exposed at first)

Proposed semantic color roles (I'm open to suggestions/questions):
bg, surface, surfaceElevated, textPrimary, textSecondary, accent, accentMuted, tickMajor, tickMinor, tickActive, beatFlash, border


## Tap Tempo
Use an exponential moving average (EMA) algorithm.
Behavior:
- A tap button (and spacebar support) records a timestamp on each press.
- From the 2nd tap onward, compute `instantBPM = 60000 / intervalSinceLastTap`
- Update a running estimate using EMA: `emaBPM = alpha * instantBPM + (1 - alpha) * emaBPM_previous.` On the first interval (2nd tap), initialize `emaBPM = instantBPM.`
Expose `alpha` as a configurable prop/parameter in App Settings (see Features.md)
After each tap, update the displayed BPM immediately using the current `emaBPM` (rounded to the nearest whole number or one decimal — match the app's existing tempo display format).
If more than 1.5 seconds pass without a new tap, end the session: stop updating from taps, keep the last `emaBPM` as the resulting tempo, and reset internal tap-tracking state so the next tap starts a fresh session.
Ignore/reject taps that would imply a BPM outside the app's valid range 40-240 — treat as a mistap, don't let it corrupt the EMA.