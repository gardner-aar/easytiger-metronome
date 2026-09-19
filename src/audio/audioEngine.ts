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
// second. The suspect: this function used to call `ctx.resume()`
// unconditionally whenever state wasn't 'running', with NO coordination
// between callers -- and there are two independent callers that can both
// fire for the exact same tap (the module-level pointerdown/keydown
// "unlock" listener below, capture phase, and this same function called
// again from play() in the bubble phase for that same event). That meant a
// single tap could issue two concurrent, independent `ctx.resume()` calls
// against a still-suspended context -- a non-standard pattern relative to
// "one resume() call per gesture" that browsers are best-tested against.
// Coalescing into one shared in-flight promise means only ONE actual
// `ctx.resume()` call is ever outstanding at a time; a second caller
// racing the first just awaits the same result instead of issuing its own
// competing call. This is a strict improvement regardless of whether it
// turns out to be the full explanation -- see the info() log below, which
// will make it obvious if resume() ever resolves without actually reaching
// 'running'.
let resumePromise: Promise<void> | null = null;

export async function resumeAudioContext(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state === 'running') return;

  if (!resumePromise) {
    const start = performance.now();
    // info, not debug: this is a rare (roughly once-per-session), meaningful
    // event -- exactly the resume() timing this bug report needs to be
    // captured even when Console Debug Logging was never turned on.
    info('[audioEngine] resume() requested, state=', ctx.state);
    resumePromise = ctx
      .resume()
      .then(() => {
        info(`[audioEngine] resume() completed in ${(performance.now() - start).toFixed(1)}ms`);
        if (ctx.state !== 'running') {
          // resume() resolved per spec (it only resolves once running), but
          // logging this anyway as a canary in case a browser quirk ever
          // resolves without actually transitioning state -- exactly the
          // kind of silent-failure mode this whole investigation is about.
          error('[audioEngine] resume() resolved but state is still', ctx.state);
        }
      })
      .catch((err: unknown) => {
        error('[audioEngine] resume() rejected', err);
        throw err;
      })
      .finally(() => {
        resumePromise = null;
      });
  }

  await resumePromise;
}

// Web Audio only leaves 'suspended' in response to a user gesture. If Play
// isn't literally the user's first touch on the page (e.g. they drag the
// BPM dial first, or open Settings), this fires on whichever gesture
// actually comes first instead, so the context is already 'running' by the
// time Play is pressed and resumeAudioContext() there has nothing left to
// await. That removes the async resume() latency from the moment that
// matters most for syncing the click to a live performer or a track.
// Harmless if Play really is the first touch -- resumeAudioContext()'s own
// in-flight-promise coalescing (above) means this listener's call and
// Play's own call for that same tap safely share one resume() rather than
// racing two independent ones, and this listener has detached itself by
// the time any later tap happens either way.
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
