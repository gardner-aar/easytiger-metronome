import { error, info } from '../debug/log';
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
