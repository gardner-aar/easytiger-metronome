# Install / onboarding plan (brainstorm, 2026-10-15)

## Where it stands (2026-11-05)

Code: `src/pwa/` -- `installContext.ts`, `guides.ts`, `AboutCard.tsx`, `WelcomeCard.tsx`, `InstallGuide.tsx` (iOS Safari,
with `installPictures.tsx`), `WrittenGuide.tsx` + `writtenSteps.tsx` (the other four, a Settings page:
`src/settings/pages/GuidePage.tsx`), `DesktopPanel.tsx`; Settings > Add to Home Screen (Guides) is
`src/settings/pages/GuidesPage.tsx`. docs/Features.md "Install help" has the details.

**Finished**
- Silent switch (Other issues 1): `playback` by default, clicks only while on screen; the Spotify stall fix is
  confirmed on a device.
- Dense instructions (Pain point 1): the iOS Safari guide -- pinned one-line summary, steps as a timeline, drawn
  close-ups of Safari's buttons, Trouble?, and a second picture set for iOS 16-18 (Other issues 9). Its Home Screen
  layout and scroll fixes are confirmed on an iPhone.
- Website vs Home Screen version (Pain point 2, item 1, done differently): the version marks -- "Home Screen Version"
  under the dial, a 1px line at the bottom of the website.
- First-launch welcome (Pain point 2, item 3): "Success!" in the About card's look, with the Auto-Lock note on iPhones
  before iOS 18.4 (Other issues 8).
- QR codes (Other issues 4 and 5): the About card's share QR in every version, carrying `?via=`; arriving with one
  opens the About card.

**Changed from the plan**
- The permanent "In Safari" strip became the version marks (2026-10-27/28): a clear difference, not a warning.
- The post-install screen and "I've added it" (Pain point 2, item 2) were built 2026-10-25 and **removed 2026-11-04**,
  with "Did it work?" / "Yes, it's there" and `installMarkedAt`: every device and browser gets the same screens. So
  nothing guards against a duplicate Home Screen copy; Good to know says how to remove one.
- A QR arrival opens the About card, not the steps (step 4's idea); it points to Settings for them, with no button --
  card > button > full-screen steps > close was disorienting on a device.
- "Ready offline" (Other issues 3) was on the welcome 2026-10-25 to 11-04, then removed; Good to know still says to
  open it once online.
- One install sheet became a list, Settings > Add to Home Screen (Guides), one guide per kind of device, this device's
  first; only iOS Safari's has pictures (full screen), the other four are written Settings pages.
- The website's first-visit welcome (2026-10-27) was replaced by the About card (2026-11-04), which opens by itself
  only on a QR arrival -- no other surprise popups.
- Tap Tempo with music playing: deferred to a future version (Other issues 1).

**Still to do: device tests**
- iOS Safari guide's iOS 16-18 pictures, and anything on iOS 16.4.
- The four written guides (another iOS browser, Android, an app's built-in browser, computer) and Android's Install
  button.
- A real update through the new banner and through Settings > Check for Update's Update Now.
- The About card's shrink into the tiger on close.
- Restore Defaults on the website (Colors back to Violet / Rose; confirmed in the Home Screen version 2026-11-05).

**Open decisions**
1. **In-app browsers** (Other issues 6): they can't add to the Home Screen, and today nothing says so unless the person
   finds the guide in Settings. The plan's full-screen block would be a surprise popup, against the 2026-11-04 rule.
   Options: leave it; a quiet note only there (like the website's bottom line); or the block anyway.
2. **Settings carry-over** (Other issues 2, step 5): still waits on the device test of whether iOS installs from the
   current URL or the manifest's `start_url: '/'`. If always `/`, the URL route is out and only a typed code is left.
3. **Duplicate Home Screen copies:** with "Did it work?" gone, is Good to know enough, or should the welcome (which
   every new copy shows) get back a short "See two tigers?" line?

---

The rest is the original brainstorm (2026-10-15) and its progress notes, kept as history.

Originally ideas only. Came from a tester (technical, first PWA install) on 2026-10-14:
(1) the written install steps were dense/overwhelming; (2) the Safari tab and the installed app look almost
identical, and he ended up back in the Safari tab thinking it was the installed app.

## Model: places + handoffs

| Place | Its one job | Handoff out |
|---|---|---|
| Desktop | Get it onto the phone | QR -> phone browser |
| Phone browser | Lobby: try it, then install | Share sheet -> Home Screen (Safari's UI, not ours) |
| Installed | The real app | Returning later: Home Screen icon or app switcher (where the tester got lost) |
| Detours | In-app browsers, Chrome on iOS | -> open in Safari |

Two iOS facts drive everything:
- Safari can't know when the install is done (no `appinstalled`, no `beforeinstallprompt` on iOS).
- The installed app has separate storage from Safari, so the Safari copy can't learn it was installed and settings
  don't carry over.

So the app can't follow the user through the install; each place has to look clearly like what it is and show one
obvious next action.

## Pain point 1: dense instructions

Common iOS PWA patterns (Pinterest, X Lite, Starbucks, the `pwa-install` library):
1. Pictures, not prose: a small bottom card with the real Safari buttons, as a short looping clip or 2-3 screenshots,
   one line each ("Tap ⋯ -> Share -> Add to Home Screen").
2. One action at a time, in a bottom sheet near Safari's toolbar. No arrow pointing at the button: iOS 26 has three
   toolbar layouts (Compact, Bottom, Top), so it would often point at the wrong place.
3. Hide the caveats behind a "Trouble?" link ("Not there? Scroll down", the older-iPhone variant, other browsers). Move
   "Good to know" out of the install flow, and turn the useful items into things the app does itself (below).
4. Show the real icon in the last step: "Find this tiger, **EasyTiger**, on your Home Screen."

Recommendation: replace the banner's "How" with a compact install sheet: 3 large picture-steps with ~5 words each, plus
the icon, and a big **"I've added it"** button. This means dropping the earlier "no screenshots for beta" decision.
Screenshots go stale with each iOS release; retake them each year.

## Pain point 2: browser vs. installed look the same

Make the browser version look visibly different; the installed one stays clean, like a native app.
1. **A slim, permanent "In Safari" strip in browser mode only** (e.g. "Browser version · Get the app", inverse colors),
   which opens the install sheet. Costs one line of height (already lost to `100svh`). Unlike the current banner it
   never goes away after 3 sessions: its job is telling the user where they are, not prompting them.
2. **A screen after the install:** "I've added it" saves a flag in Safari's storage. From then on the Safari copy opens
   to a full page: "EasyTiger is on your Home Screen -- open it there" with the icon, and a small "Use in browser
   anyway" link. Also say "you can close this Safari tab" in the last install step. This is the one that would have
   prevented the tester's confusion.
3. **A welcome on the installed app's first launch:** "✓ You're in the app. Works offline. Open it from your Home Screen
   from now on." Easy, since the installed app's storage starts empty.

Do all three.

## Other issues to plan for

1. **The silent switch mutes the click.** Safari 17+ has `navigator.audioSession.type = 'playback'`, which makes Web
   Audio play even on silent. Not used anywhere in `src` (checked 2026-10-15). Probably the highest-value item: a
   teacher who hears no sound assumes it's broken. Feature-detect it (not on iOS 16.4), keep the hint as a fallback,
   test on a device.
   **But `'playback'` doesn't mix with other apps** (per the spec; iOS's Playback category without mix-with-others).
   Starting Spotify would stop the clicks (AudioContext interrupted), starting the metronome would pause Spotify, and
   even Tap Tempo's ping would probably pause the song a teacher is tapping along to in order to find its BPM. Today's
   default (`'auto'`, roughly ambient) mixes but obeys the silent switch. The web API has no "ignore the switch *and*
   mix" option, so this is a trade-off:

   | | Silent switch on | Playing along with Spotify / YouTube |
   |---|---|---|
   | `auto` (today) | No sound | Works |
   | `playback` | Works | Pauses the other app |

   Options: a "Play with music apps" setting (pick the default by which case is more common); keep `auto` and rely on
   a silent-switch hint; and/or switch the type at runtime before `resume()` (does a mid-session change take effect?).
   Device test page: Settings > Advanced > Audio Session (`AudioSessionPage.tsx`, buttons for auto / ambient /
   playback, not saved, logged as `[audioSession]`). To check in each mode: silent switch, Spotify then metronome,
   metronome then Spotify (does our scheduler recover from `'interrupted'`?), Spotify + Tap Tempo.
   **Tested 2026-10-15 (iPhone, iOS 26.6.2): `playback` plays through Silent mode.** It also brings up a Now Playing
   entry in the Dynamic Island, whose Pause froze the click and animations while the Play button still showed Stop.
   Then `src/pwa/mediaSession.ts` wired those controls to play/stop (title "N BPM", app icon artwork; removed
   2026-10-24), and `useMetronomeEngine` stops for real if the context leaves `running` while playing.
   **Second device test, same day:** the tiger icon shows in the Notch, and tapping it shows the BPM. But with the app
   in the background the clicks got very slow, then returned to the right tempo back in the app: iOS throttles a
   hidden page's timers to about one a second, and the main-thread scheduler skips every click it wakes up too late
   for. `auto` never showed this because iOS suspends the audio in the background there.
   **Decided 2026-10-15: `playback` is the default (set at startup, `applyDefaultAudioSessionType` in `main.tsx`), and
   the click plays only while the app is on screen.** Going hidden is a real Stop in every mode, the Notch's Play is
   ignored while hidden, and audioEngine no longer resumes the context on return. Background playback and mixing are
   left for a native version (an AudioWorklet scheduler would also fix the throttling). Device-tested the same day:
   going hidden stops it; the Notch's Play/Pause in the background make no sound, but iOS never calls our Media
   Session handlers -- Info Logs show only `[audioEngine] AudioContext statechange -> "suspended"` / `"running"`, so
   iOS suspends/resumes the context itself.
   **Bug found the same day (Spotify):** play, switch to Spotify and start a song, come back, press Play: the button
   changed but there was no click and no animation, and Info Logs had nothing after the press. The context still said
   `'running'` (so `resumeAudioContext` returned early) but its clock had stopped once Spotify took the audio session,
   with no `statechange`. Fix: audioEngine suspends the context when the page goes hidden, so the next Play resumes it
   from the tap; and `resumeAudioContext` treats a "running" context whose output is >500ms stale
   (`getOutputTimestamp`) as stalled and suspends + resumes it (logged as an error). The suspend-on-hidden fix is
   confirmed on device (2026-10-15): Play after returning from Spotify clicks, and Spotify pauses, as expected with
   `playback`. The stall check itself hasn't been seen to fire yet.
   **Tap Tempo with music playing: deferred to a future version (2026-10-15).** On device, with Spotify playing, the
   first Play or Tap takes ~1s (`resume() completed in 954.0ms`, vs ~100ms otherwise) and pauses Spotify. Ideas for
   later: `ambient` just for Tap Tempo, or a "Play with music apps" setting.
   **Stop animation on return (decided 2026-10-15, leave as is):** a Stop made off screen snaps Bounce/Pendulum to rest
   on the first frame back (`takeSkipStopTransition`, `animTiming.ts`), but returning shows the pre-switch pose for a
   moment first (the iOS app-switcher snapshot, then the page's last drawn frame) before the jump to rest. A possible
   follow-up: have each animation write its rest pose straight to the DOM in the `visibilitychange` handler, not on the
   next frame. That would likely shorten the freeze, probably not change the snapshot (taken before or as the page
   learns it's hidden). Try only if it bothers anyone. Still
   to check: Spotify + Tap Tempo (does the ping pause the song?), and Settings > Install App's "No sound? Check the
   silent switch" line, which is now only true on iOS 16.
   **Hiding the Notch (concluded 2026-10-24):** Resume under ambient shipped; it keeps the entry away most of the
   time but can't guarantee it -- WebKit only makes Web Audio Now Playing-eligible under the same `playback` type that
   plays through Silent mode. Details, source citations and Console.app recipes: `docs/dynamic-island-investigation.md`.
2. **Settings don't carry over** (separate storage). Options: accept it and make the defaults good; a handoff code;
   or pass settings in the URL. The URL route depends on whether iOS installs from the current URL or from the
   manifest's `start_url: '/'` -- needs a device test. For now, drop it from the up-front reading.
3. **Offline readiness, shown instead of explained.** Replace "Open it once with internet on" with a small
   "✓ Ready offline" once the service worker has finished caching, or "Finishing setup… stay online" until then.
4. **Desktop -> phone.** Let the QR carry `?via=desktop` so the phone opens straight to the install sheet ("Welcome! One
   more step").
5. **Teacher -> student** is probably the main way new users arrive. A "Share with a student" QR in the installed app:
   the student scans the teacher's phone and lands on the install sheet.
6. **In-app browsers** (links from Gmail, Slack, Instagram): make it a full-screen block, not a banner, since they can't
   install from there at all. Links from Messages open in Safari, which is fine.
7. **The current banner disappears too readily** (closes on playback, after 3 sessions, on dismiss). Item 1 of pain
   point 2 fixes this.
8. **Wake lock** silently does nothing when installed on iOS before 18.4. One line on the first-launch welcome, for
   those devices only.
9. **iOS 16.x** Safari's share-sheet layout differs from iOS 26 (Share sits directly in the toolbar). The pictures need
   two versions, picked by iOS version. Untested on any real device.

## Suggested order

1. Audio session (silent switch). **Done.**
2. Permanent browser strip, post-install screen, first-launch welcome. **Built 2026-10-25** (with "Other issues" 3 and 8 folded into the welcome, and 7 fixed by the strip). The strip was amber, at the top; the wording avoids "install"/"app" (Add to Home Screen, Website version). Replaced 2026-10-27/28: the user wanted the website to feel like the Home Screen version, with the difference clear at a glance but not a warning. The post-install screen was removed 2026-11-04, and the welcome lost its offline line the same day (see Where it stands).
3. Picture-based install sheet. **Built 2026-10-25** (`InstallGuide.tsx`): one scrolling screen with a pinned one-line summary of the taps and the steps as a timeline (a swipeable one-step card was tried first and failed on a device: a swipe closes Safari's ⋯ menu), drawn close-ups of Safari's buttons matched to iOS 26.2 screenshots (theme-aware, no assets, less to go stale), two sets picked by Safari's version ("Other issues" 9), caveats behind Trouble?, and "Did it work?" on returning to Safari to cut down duplicate Home Screen copies (removed 2026-11-04). Since 2026-11-04 it's the iOS Safari guide only; the other platforms have written guides in Settings.
4. QR `?via=desktop` and the student-share QR. **Done 2026-11-04** as the About card's QR, in every version (`?via=` says where it was shown); arriving with one opens the About card.
5. Settings carry-over (after the `start_url` device test). Open.
