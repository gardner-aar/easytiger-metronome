import { error, info } from '../debug/log';
import { ensurePlaybackForSound, enterAmbientForResume, leaveAmbientAfterResume } from './audioSession';
import { getOutputBus } from './outputBus';

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

let audioContext: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) {
      throw new Error('Web Audio API is not supported in this browser');
    }
    audioContext = new AudioContextClass();
    // Build the shared output chain (Filter) now so the scheduler's hot path
    // only ever looks it up.
    getOutputBus(audioContext);
    // info, not debug: the context's sample rate is the first thing to check
    // if a sample Click-Kit ever sounds off on a device (the WAVs are 48kHz
    // and get resampled at decode when the context runs at another rate --
    // see sampleBank.ts) and it's logged once per session at most.
    info(`[audioEngine] AudioContext created, sampleRate=${audioContext.sampleRate} state=${audioContext.state}`);

    // A real state transition (e.g. 'running' -> 'suspended' from an iOS
    // interruption -- a phone call, Siri, Control Center) is exactly what
    // you'd want in a "metronome silently stopped" bug report, so this is
    // `info` (always captured), not `debug`.
    audioContext.addEventListener('statechange', () => {
      info('[audioEngine] AudioContext statechange ->', audioContext?.state);
      // Resume under ambient (test, audioSession.ts): back to 'playback' only
      // on this event, not when resume()'s promise resolves. On a real iPhone
      // (2026-10-17) the promise sometimes resolved before iOS had really
      // activated the audio session (an [audioSession] statechange event
      // came after it): switching there meant the session went active under
      // 'playback', and the tiger showed. Every time this event came first
      // (the session went active under 'ambient'), it didn't.
      if (audioContext?.state === 'running') leaveAmbientAfterResume('context running');
    });

    // No resume on returning to the page (removed 2026-10-15): the metronome
    // stops when the page is hidden (useMetronomeEngine), so there's nothing to
    // bring back, and under the 'playback' audio session a resume without a
    // tap could pause another app's music just because the app came back on
    // screen. Every control resumes from its own gesture.
    //
    // Suspend on going hidden instead (2026-10-15). On a real iPhone, with
    // Spotify started while we were in the background, the context still said
    // 'running' on return but its clock had stopped (no statechange at all),
    // so Play skipped resume() and nothing sounded or moved. Suspending gives
    // up the audio session, and the next Play's resume() takes it back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && audioContext?.state === 'running') {
        info('[audioEngine] page hidden -- suspending the AudioContext');
        void audioContext.suspend();
      }
    });
  }
  return audioContext;
}

// A bug report (2026-09) matched Chrome's exact autoplay-block console
// warning ("AudioContext was not allowed to start... must be resumed after
// a user gesture") on a real device: pressing Play sometimes did nothing
// (no click, no animation) on the first press, reliably working on the
// second.
//
// First attempted fix: coalesce concurrent resume() calls into one shared
// in-flight promise, on the theory that two independent callers racing for
// the same gesture (a since-removed module-level "unlock" listener, and
// this function's own call from play()) was the problem. REGRESSION,
// reverted: real iPhone Safari logs proved that theory backwards --
// Safari's first resume() call could simply never resolve (staying
// permanently pending, not rejecting), while a later, independent call
// from a fresh gesture could still succeed on its own. Coalescing threw
// away every later chance to be that independent call, so once the first
// attempt got stuck, Play stopped working at all, permanently.
//
// Second finding, per MDN's Web Audio API best practices
// (https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices#autoplay_policy):
// resume() should only ever be called directly in response to an
// intentional user action on the specific control being activated, not
// proactively/generically. The module-level "unlock" listener this file
// used to have -- a page-wide pointerdown/keydown capture listener that
// called resumeAudioContext() on literally the first touch anywhere, to
// "pre-warm" audio before Play was ever pressed -- was exactly the
// generic, indirect pattern that guidance warns against. In the trace that
// caught the coalescing regression, that listener's own resume() call was
// the FIRST one issued and the SLOWEST to resolve (2129ms) despite having
// a head start, while calls made directly inside Play's own handler
// resolved faster -- consistent with the generic call not being trusted
// the same way. Removed entirely: resumeAudioContext() is now only ever
// called from play() itself, directly inside the Play button's own
// gesture handler, which is as close to "in direct response to a user
// click" as this app gets. This does mean audio is no longer pre-warmed
// if the user's first touch is something other than Play (dragging the
// BPM dial, opening Settings) -- acceptable tradeoff to test against the
// documented guidance, and easy to reintroduce in a more targeted, per
// -control form later if that pre-warming turns out to matter in practice.
//
// Independent (non-coalesced) calls are kept regardless of the above,
// since that part of the fix is orthogonal and already proven necessary.
let inFlightCount = 0;

// How far behind the page clock the last rendered audio can be before a
// 'running' context counts as stalled.
const STALLED_OUTPUT_MS = 500;

// A context that says 'running' but whose output stopped advancing (see the
// visibilitychange suspend above: another app took the audio session and iOS
// didn't tell us). getOutputTimestamp() isn't on every browser.
// Returns how long it's been stalled, or null. A performanceTime of 0 means
// nothing rendered yet (just resumed), not a stall.
function stalledForMs(ctx: AudioContext): number | null {
  if (typeof ctx.getOutputTimestamp !== 'function') return null;
  const { performanceTime } = ctx.getOutputTimestamp();
  if (!performanceTime) return null;
  const behind = performance.now() - performanceTime;
  return behind > STALLED_OUTPUT_MS ? behind : null;
}

export async function resumeAudioContext(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state === 'running') {
    const stalled = stalledForMs(ctx);
    if (stalled === null) return;
    // Suspend, then resume within this same gesture: queued in order, so the
    // resume() below reactivates the session. Unverified on a device.
    error(`[audioEngine] AudioContext running but stalled ${stalled.toFixed(0)}ms -- suspend + resume`);
    void ctx.suspend();
  }

  inFlightCount += 1;
  if (inFlightCount > 1) {
    info(`[audioEngine] resume() called with ${inFlightCount - 1} earlier attempt(s) still pending -- issuing an independent attempt anyway`);
  }
  const start = performance.now();
  // info, not debug: this is a rare (roughly once-per-session), meaningful
  // event -- exactly the resume() timing this bug report needs to be
  // captured even when Console Debug Logging was never turned on.
  info('[audioEngine] resume() requested, state=', ctx.state);
  // No ensurePlaybackForSound() on the running path above: Play/Stop's
  // companion click calls this on every Stop too, and would undo the Session
  // Lab's ambient-after-Stop. The sound makers call it themselves.
  if (!enterAmbientForResume()) ensurePlaybackForSound('before resume()');
  try {
    await ctx.resume();
    // Only a fallback (see the statechange listener above), in case that
    // event never comes.
    setTimeout(() => leaveAmbientAfterResume('fallback, 100ms after resume() completed'), 100);
    info(`[audioEngine] resume() completed in ${(performance.now() - start).toFixed(1)}ms`);
    // TS narrows ctx.state's type from the early-return guard above and
    // (incorrectly, since a real AudioContextState value can change
    // asynchronously across the await) treats that narrowing as still
    // valid here -- the cast tells it to re-read the live value instead of
    // trusting the stale narrowing.
    if ((ctx.state as AudioContextState) !== 'running') {
      // resume() resolved per spec (it only resolves once running), but
      // logging this anyway as a canary in case a browser quirk ever
      // resolves without actually transitioning state -- exactly the kind
      // of silent-failure mode this whole investigation is about.
      error('[audioEngine] resume() resolved but state is still', ctx.state);
    }
  } catch (err) {
    leaveAmbientAfterResume('resume() rejected');
    error('[audioEngine] resume() rejected', err);
    throw err;
  } finally {
    inFlightCount -= 1;
  }
}
