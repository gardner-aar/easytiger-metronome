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

**Decided 2026-10-24: Resume under ambient is on by default; Suspend after Stop is not shipped.** A Play while the
context is already running needs nothing (finding 2), so every in-app Play after the first stays instant and shows no
entry; only the first sound after launch or after returning to the app resumes, under `ambient`. Accepted: the entry
can still show on a return within ~15s of the last sound (finding 6). The switch back to `playback` still waits for
the context's `statechange`, so `play()` logs `[audioSession] first click scheduled while still ambient` if the
scheduler starts before it (the first click could then be muted in Silent mode; never heard missing so far). The
Session Lab stays for one more device round (its toggle now starts On), then the cleanup below.

Device check for this build, Silent mode on: first Play after a fresh launch; Play after a lock / app switch, under
15s and over 20s; Tap Tempo as the first touch after launch; with Spotify playing, does Play still pause it? And look
for the new log line.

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

## iPhone system log (Console.app, 2026-10-24)

First look at iOS's side, from a USB-connected Console.app capture (test04: fresh launch, Play, one click, Stop, a
few Tap Tempo taps; the entry showed, then went ~5s later). The captures stay local in `temp/` (git-ignored).

- **WebKit decides, in the page's own WebContent process:** the entry appeared at the exact line
  `MediaSessionManageriOS::updateNowPlayingInfo ... isPlaying = true, duration = NaN ... registered = false` (then
  `hasActiveNowPlayingSessionChanged 1`). ~20ms later audiomxd: `Now Playing App changed from com.spotify.client to
  com.apple.WebKit.GPU`, and mediaremoted `CanBeNowPlaying changed to true`. So the Dynamic Island just follows WebKit;
  the place to look is what makes WebKit call `updateNowPlayingInfo` with a playing session.
- **It ends exactly 5s after the last sound.** Every sound (each ping) logs `updateAudibleMediaAssertions: Taking
  MediaPlayback assertion`, then on its end `Starting timer to clear audible activity in 5 seconds`. 4.95s after the
  last ping: `updateNowPlayingInfo clearing now playing info` and iOS hands Now Playing back to Spotify. This is
  finding 3's 5-10s, and it means a type change after Stop (the Ambient-1s test) can't end it sooner unless it makes
  WebKit re-evaluate.
- **Not every sound triggers it:** taps 1 and 2 were audible (assertion taken/released) with no `updateNowPlayingInfo`
  at all; tap 3 triggered it. Between them: `NavigationState ... page load completed` (3s after launch) -- a lead,
  not a cause. Another lead: tap 3 came ~2.7s after the context started running, tap 2 ~1.9s.
- The audio session's category was `MediaPlayback` throughout (audiomxd), as expected under `playback`.

**test05/test06 (no entry), corrected 2026-10-24 -- what the type does, and when WebKit decides.**

- **Every `audioSession.type` change reaches iOS within ~2-90ms, even while the context is running:** WebKit logs
  `AudioSession::setCategoryOverride`, then audiomxd `cmsSetAudioCategory ... set audioCategory to 'MediaPlayback'`
  (or `'AmbientSound'`). (An earlier note here said the switch back to `playback` changed nothing -- wrong; the search
  missed the `set audioCategory` line.)
- **test06 had Silent mode on** (`Ringer switch state: Device is silenced`). The session went active as
  `[AmbientSound] [Mixable]` and audiomxd **muted** it (`cmsUpdateMuteStatus ... being muted`, `"Silent mute"`) at
  42.684; the switch to `playback` (JS 42.746) became `MediaPlayback` at 42.801 and **unmuted** it at 42.807. The
  first click was scheduled for ~42.796 -- right at that edge, so it may be cut or lost.
- **Whether the session first activates as Ambient is a race:** in test04 the ambient override never reached audiomxd
  before activation, so it went active as `[MediaPlayback] [NonMixable] [System Music]`.
- **WebKit's rule (`AudioContext.cpp`, `isNowPlayingEligible`):** an AudioContext is eligible when its destination is
  connected, it wasn't suspended by script, and `navigator.audioSession.type` is `playback` (or `play-and-record`)
  **at the moment WebKit evaluates**. `MediaSessionManagerCocoa` evaluates (`updateNowPlayingInfo`) on events --
  session admission/state changes, `clientCharacteristicsChanged`, `sessionCanProduceAudioChanged` -- then every 5s
  while a session is shown; with no eligible session it clears at once. Resume under ambient works because the
  resume-time evaluation sees `ambient`; the entry can still appear at any *later* evaluation while the type is
  `playback` (test04's tap 3, and several earlier runs after an Ambient start). Which later events trigger one is
  still unknown (not every sound: continuous Play and test06's ~25 taps triggered none).
- **No type both ignores the Silent switch and is ineligible:** only `playback`/`play-and-record` give
  `MediaPlayback`/`PlayAndRecord` (which ignore the ringer), and those are exactly the eligible ones. So in a PWA,
  goal 2 can only be met *mostly* (by keeping evaluations from landing under `playback`), never guaranteed.

**Live oracle for testing:** search Console.app for `going active` -- each line names the category the session
really activated with (`[AmbientSound]` or `[MediaPlayback]`), and the line also says `Ringer switch state`. Also: in Console.app, search for `updateNowPlayingInfo` -- each line is WebKit showing
(`isPlaying = true`) or clearing the entry, so a test needn't rely on watching the Dynamic Island.

## Session Lab (2026-10-17)

The Debug Overlay's Session page (double-tap the logo or press `~`) is now an interactive lab, replacing the
Shown/Gone/Lock/Switch mark buttons (removed):

- **Live readouts**, polled every 100ms: the AudioContext's state (green running / amber suspended / red anything
  else, e.g. Safari's `interrupted`), whether its clock is really ticking, the session type (and `state`, missing on
  iOS 18.7), playing/stopped and page visibility, and **Since Stop** -- seconds since the metronome last stopped, amber
  under 15s, green past it (finding 6).
- **Buttons:** session type playback / ambient / auto (set at once); AudioContext Suspend / Resume (Resume runs in
  the tap, so iOS allows it, and goes through `resumeAudioContext`, so Resume under ambient applies); Resume under
  ambient Off/On; **Suspend 1.5s after Stop** Off/On (`src/debug/sessionLab.ts`, the "Next step" below); Notch Reset.
- **Audio events:** the last 8 `[audioEngine]` / `[audioSession]` / `[useMetronomeEngine]` / `[sessionLab]` log lines,
  newest first, with times.

None of it is saved; a reload goes back to playback, everything off. Every button is in Info Logs.

## Next step (recommended)

One build, one in-app test round, no lock/switch:

- Done (Session Lab): **Suspend 1.5s after Stop** (after the last click's tail rings out -- never `stop()` a playing
  sample, CLAUDE.md). Then every in-app Play resumes, under ambient.
- Test, Silent mode on, Resume under ambient on, Suspend after Stop on: Stop, watch Since Stop, Play at ~5s / 10s /
  20s / 30s; two or three times each. Note whether the entry shows, and any missed first click.
- **If short waits show the entry and long ones don't:** the ~15s window is confirmed and is iOS's; we can't remove
  it. Then decide between shipping Resume under ambient as is (entry only on quick returns) or adding
  suspend-on-Stop too.
- **Costs of suspend-on-Stop** to weigh: every Play resumes, so ~80-100ms more touch-to-sound on Play, and iOS's
  occasional stuck first `resume()` (CLAUDE.md "AudioContext autoplay unlock") on every Play, not just the first after
  launch/return. Tap Tempo's ping and the Sound sheet preview would also resume more often.

### Closed: does looking at the phone keep the entry up? (2026-10-17)

**Dropped the same evening:** the user's look / look-away tests showed no pattern, and it can't be controlled anyway.
Any fix has to work whatever iOS does with attention -- judge results by whether the entry *appears* on a Play (which
we can influence), not by how long it lingers after Stop. The original question and test, for the record:

The user's impression: after Stop, the entry seems to go some seconds after they *stop looking* at the phone, not a
fixed time after Stop. That would fit Face ID's Attention Aware Features (Settings > Face ID & Passcode), which Apple
documents only for dimming, alert volume and Lock Screen notifications -- nothing about Now Playing. **A PWA can't read
or affect it:** no web API exposes gaze or attention, and not even native apps can steer it. If it's real, it's
iOS's and only explains noise in finding 3's 5-10s and maybe finding 6's ~15s.

To test it without code, with the Session Lab's Since Stop running:

- **Set Stay Awake After Stop to Phone first.** Its default 5 min holds a wake lock after Stop, which keeps the screen
  from dimming whether or not you look, so attention's effect on dimming can't show.
- Stop and keep looking (no touches -- the timer might count from the last touch instead); note when the entry goes.
  Then Stop and look away at once, glancing back now and then. Two or three of each.
- If they differ consistently, repeat both with Attention Aware Features off (turn it back on after). If the
  difference goes away, the hunch is confirmed.

## Shipping it (once decided)

Done 2026-10-24: the ambient switch is the default (flag on). After the device check: drop `isAmbientResumeEnabled`'s flag (and its check in `useMetronomeEngine`'s log line), keep `enterAmbientForResume` /
`leaveAmbientAfterResume` around `resume()` and on the `statechange`), then remove the temporary debug code:

- The Session Lab (`src/debug/overlay/AudioSessionPage.tsx`, `src/debug/sessionLab.ts` and its two calls in
  `useMetronomeEngine.ts`), unless Suspend after Stop ships -- then move that into `audioEngine.ts`. Notch Reset
  (never device-tested; superseded) goes with it. (The mark buttons were removed 2026-10-17; the Now Playing Info
  picker too, while `MEDIA_SESSION_ENABLED` is false.)
- `src/pwa/mediaSession.ts`: currently disabled by `MEDIA_SESSION_ENABLED = false`. Probably delete it (and
  `useMediaSession` in `MainScreen.tsx`), since the metadata only made the unwanted entry prettier.
- Maybe: the per-Play/Stop `[useMetronomeEngine] started/stopped` and `[audioSession] statechange event` info lines
  (cheap, but noisy).

Then update CLAUDE.md's audio session paragraph and the plan doc.

## Commits

`9da8b13` Now Playing Info Off by default · `7afcde5` Notch Reset test · `d5b4a63` mark buttons, Media Session off ·
`8c52e24` audioSession state logging · `3198f7d` Play/Stop log lines · `5550ce9` Resume under ambient, Lock/Switch
marks · `1bad921` switch back to playback on the context's statechange
