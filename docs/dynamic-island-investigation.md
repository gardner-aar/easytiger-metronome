# Dynamic Island / Now Playing investigation (2026-10-15 to 10-24)

**Goal, in order:** (1) the click must sound with the phone's Silent mode on -- that's why the audio session is
`playback` (`audioSession.ts`); (2) ideally, no Now Playing entry (the tiger, or a generic icon, in the Dynamic
Island / Notch) at all. The entry is useless: the click stops off screen, so its Play is a dead button, and it shows
even while the app is on screen. Background: `docs/install-onboarding-plan.md`, "Other issues" item 1.

All device tests: the user's iPhone, iOS 18.7 (Safari 26.6.1 UA), installed to the Home Screen. App logs are in the
conversation history; iPhone system logs (Console.app) in `temp/` (git-ignored, local only).

## Conclusion (2026-10-24)

**Goal 2 can be met most of the time in a PWA, never guaranteed -- it's WebKit's rule, not something more testing
will get around.** WebKit lets an AudioContext be iOS's Now Playing app only while `navigator.audioSession.type` is
`playback` (or `play-and-record`), and those are the only types whose iOS category (`MediaPlayback` /
`PlayAndRecord`) plays through the Silent switch. See "WebKit's rule" below, with source citations.

**Shipped:**

- **Resume under ambient, always on** (`enterAmbientForResume` / `leaveAmbientAfterResume`, `audioSession.ts`,
  called by `resumeAudioContext`): `ambient` just before `resume()`, back to `playback` on the context's `statechange`
  to `running`. WebKit evaluates Now Playing when playback starts, and sees `ambient` then. Later evaluations while
  `playback` can still show the entry (test04: a later Tap Tempo tap), so it's "mostly".
- **No suspend after Stop:** a Play on a running context needs no resume, so it starts in 50ms and starts no new
  evaluation of its own.
- **The first click after a resume waits longer** (`getFirstClickLeadMs`, default 120ms, vs the scheduler's usual
  50ms `START_LEAD_SEC`): in Silent mode iOS mutes the session while it's `ambient` and unmutes it ~60ms after the
  switch back (test06), which is where a 50ms first click lands. TEMPORARY knob: the Debug Overlay's Session page
  has a slider (50-300ms, saved in `localStorage` so it survives the app kills a fresh-launch test needs); once a
  safe value is found on devices, make it a constant and remove the slider. The `started` Info Log line says which
  lead a Play used. User heard the first click in test06 at 50ms, so 120ms is margin, not a known minimum.
- **Every sound sets `playback` first** (`ensurePlaybackForSound`: Play, Tap's ping, the two previews), so a type
  picked by hand on the Session page can't leave the next sound muted.
- **Removed:** `src/pwa/mediaSession.ts` (the metadata only made the unwanted entry prettier, finding 1; iOS's
  Play/Pause on the entry suspend/resume the context directly, which `useMetronomeEngine`'s `statechange` stop
  covers) and the Session Lab's experiment switches (`src/debug/sessionLab.ts`: Suspend after Stop, Ambient 1s after
  sound, Tap ping through output chain, Notch Reset, the Resume under ambient toggle). The Session page keeps the live
  readouts, the type chips, Suspend/Resume, the new slider and the audio events.

**Known gaps:** Tap Tempo's first ping after a resume plays while the session is still `ambient` (it's queued on the
touch, before the resume), so in Silent mode that one ping is likely muted -- the BPM is still measured. The Sound
sheet / Treble Reduction previews start 50ms after their resume and may clip their first click the same way. Neither
is device-checked.

## Findings

From the 2026-10-15 to 10-17 rounds (app logs only). Finding 6's ~15s window is a timing pattern, not a rule; WebKit's
event-driven evaluations (below) are the better explanation.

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
   instead (`427d18b`) fixed that path.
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

## WebKit's rule, with sources

Read 2026-10-24 from WebKit `main` (code may differ in the Safari on a given iPhone; the device logs agree with it):

- **[`AudioContext.cpp`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/webaudio/AudioContext.cpp)**,
  `isNowPlayingEligible()`: false if the destination isn't connected or the context was suspended by script
  (`m_wasSuspendedByScript`) or the page's media is suspended; otherwise `hasPlayBackAudioSession(document)`, which is
  true only for `DOMAudioSessionType::Playback` or `PlayAndRecord`. The type is read live, at each evaluation.
- **[`MediaSessionManagerCocoa.mm`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/audio/cocoa/MediaSessionManagerCocoa.mm)**:
  `updateNowPlayingInfo()` runs from `scheduleSessionStatusUpdate()` (on session admission, `clientCharacteristicsChanged`,
  `sessionCanProduceAudioChanged`, `removeSession`, ...) and from a repeating `m_nowPlayingUpdateTimer` (5s default)
  while a session is shown; with no eligible session it clears the entry at once. In `updateSessionState()`, a
  WebAudio-only page gets `AmbientSound` unless `categoryOverride()` is set -- the override is what
  `audioSession.type` sets (`AudioSession::setCategoryOverride` in the device logs).
- **[W3C Media Session issue #378](https://github.com/w3c/mediasession/issues/378)** ("When should a Web Audio only
  page become the active media session?"): describes Safari as activating Now Playing for Web Audio when the type is
  `playback`/`play-and-record` and the context is running, ignoring `playbackState` and action handlers; a commenter
  (jernoble) notes that on iOS only an app whose `AVAudioSession` is `MediaPlayback` can be the Now Playing app -- a
  platform requirement.
- **[WebKit commit for bug 270090](https://www.mail-archive.com/webkit-changes@lists.webkit.org/msg211074.html)**:
  AudioContext deliberately made usable "as media playback with AudioSession API", including Now Playing updates
  like `<video>`/`<audio>` -- intended behavior, not a side effect.
- **[WebKit commit for bug 279288](https://www.mail-archive.com/webkit-changes@lists.webkit.org/msg219085.html)**,
  "Support Now Playing presentation suppression": a way to hide it, but for apps embedding `WKWebView` -- a native
  wrapper could, a PWA can't.
- **[WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322)**: the default type is ambient (muted by the
  Silent switch); `playback` fixes that since iOS 17.
- **[W3C Audio Session draft, 2024-11](https://www.w3.org/TR/2024/WD-audio-session-20241113)**: a type change is
  applied through a queued task and also to an already-active session -- matches test06 (the switch back reached
  iOS ~55ms later while running).

## How to test with the iPhone's system log

Connect the iPhone, open Console.app, select the phone, Start (restart Console to clear it). Useful searches:
`updateNowPlayingInfo` (WebKit showing, `isPlaying = true`, or clearing the entry), `going active` (the category the
session really activated with, and `Ringer switch state`), `set audioCategory to` (each type change reaching iOS),
`cmsUpdateMuteStatus` (Silent-mode mute/unmute). Or, after a run: `sudo log collect --device --last 3m --output
temp/<name>.logarchive`.

## Commits

`94f47f5` Now Playing Info Off by default · `b432d58` Notch Reset test · `a9c02fd` mark buttons, Media Session off ·
`bdb9e84` audioSession state logging · `d2e5271` Play/Stop log lines · `fbebae9` Resume under ambient, Lock/Switch
marks · `427d18b` switch back to playback on the context's statechange
