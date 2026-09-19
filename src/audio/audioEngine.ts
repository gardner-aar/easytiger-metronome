import { error, info } from '../debug/log';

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

    // A real state transition (e.g. 'running' -> 'suspended' from an iOS
    // interruption -- a phone call, Siri, Control Center) is exactly what
    // you'd want in a "metronome silently stopped" bug report, so this is
    // `info` (always captured), not `debug`.
    audioContext.addEventListener('statechange', () => {
      info('[audioEngine] AudioContext statechange ->', audioContext?.state);
    });

    // iOS suspends the AudioContext when the tab/PWA is backgrounded; resume
    // it as soon as the page is visible again so the next tap-to-play isn't
    // fighting a suspended context (see docs/Implementation.md "warm up" note).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && audioContext?.state === 'suspended') {
        void audioContext.resume();
      }
    });
  }
  return audioContext;
}

// A bug report (2026-09) matched Chrome's exact autoplay-block console
// warning ("AudioContext was not allowed to start... must be resumed after
// a user gesture") on a real device: pressing Play sometimes did nothing
// (no click, no animation) on the first press, reliably working on the
// second. First attempted fix: coalesce concurrent resume() calls into one
// shared in-flight promise, on the theory that two independent callers
// racing for the same gesture (the module-level "unlock" listener below,
// and this function's own call from play()) was the problem.
//
// REGRESSION, reverted: real iPhone Safari logs proved that theory
// backwards. Safari's FIRST resume() call (triggered by the generic
// page-wide "unlock" listener, not overtly tied to an obvious
// "play audio" intent) can simply never resolve -- staying permanently
// pending, not rejecting, no error, nothing -- while a LATER, independent
// resume() call from a fresh, direct gesture (a second Play press) can
// still succeed entirely on its own. The old "usually works on the second
// press" behavior depended entirely on that second press getting its own
// independent ctx.resume() attempt; coalescing threw that away, so once
// the first attempt got stuck, EVERY later press just awaited the same
// dead promise forever and Play stopped working at all, permanently, for
// the rest of the session. Back to independent calls: every call to
// resumeAudioContext() gets its own ctx.resume() attempt whenever state
// isn't 'running', regardless of whether an earlier attempt is still
// (possibly permanently) pending. Not a real fix for the underlying
// Safari behavior -- just restores the known "eventually works on retry"
// path instead of a hard permanent failure, with better observability via
// the info()/error() calls below (see Settings > Advanced > Info Logs)
// than the original, unlogged version of this function had.
let inFlightCount = 0;

export async function resumeAudioContext(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state === 'running') return;

  inFlightCount += 1;
  if (inFlightCount > 1) {
    info(`[audioEngine] resume() called with ${inFlightCount - 1} earlier attempt(s) still pending -- issuing an independent attempt anyway`);
  }
  const start = performance.now();
  // info, not debug: this is a rare (roughly once-per-session), meaningful
  // event -- exactly the resume() timing this bug report needs to be
  // captured even when Console Debug Logging was never turned on.
  info('[audioEngine] resume() requested, state=', ctx.state);
  try {
    await ctx.resume();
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
    error('[audioEngine] resume() rejected', err);
    throw err;
  } finally {
    inFlightCount -= 1;
  }
}

// Web Audio only leaves 'suspended' in response to a user gesture. If Play
// isn't literally the user's first touch on the page (e.g. they drag the
// BPM dial first, or open Settings), this fires on whichever gesture
// actually comes first instead, so the context is already 'running' by the
// time Play is pressed and resumeAudioContext() there has nothing left to
// await. That removes the async resume() latency from the moment that
// matters most for syncing the click to a live performer or a track.
// Harmless if Play really is the first touch -- resumeAudioContext() calls
// are independent (see its own comment on why), so this listener's call
// and Play's own call for that same tap don't interfere with each other
// either way, and this listener has detached itself by the time any later
// tap happens regardless.
if (typeof window !== 'undefined') {
  let unlocked = false;
  const unlock = (e: Event) => {
    if (unlocked) return;
    unlocked = true;
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    // info, not debug -- fires at most once per page load, and whether/when
    // this fired before Play's own tap is central to diagnosing the
    // "first Play press does nothing" bug this file's resumeAudioContext()
    // comment describes.
    info(`[audioEngine] unlocked via "${e.type}" at ${performance.now().toFixed(1)}ms`);
    void resumeAudioContext();
  };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true });
}
