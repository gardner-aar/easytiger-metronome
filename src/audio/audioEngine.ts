import { debug, info } from '../debug/log';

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

export async function resumeAudioContext(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state !== 'running') {
    const start = performance.now();
    debug('[audioEngine] resume() requested, state=', ctx.state);
    await ctx.resume();
    debug(`[audioEngine] resume() completed in ${(performance.now() - start).toFixed(1)}ms`);
  }
}

// Web Audio only leaves 'suspended' in response to a user gesture. The
// Play/Stop button already resumes on its own pointerdown (see
// BPMDial.tsx), which is as early as that specific gesture can possibly
// unlock it -- but if Play isn't literally the user's first touch (e.g.
// they drag the BPM dial first), this fires on whichever gesture actually
// comes first instead, so the context is already 'running' by the time
// Play is pressed and resumeAudioContext() there has nothing left to await.
// That removes the async resume() latency from the moment that matters most
// for syncing the click to a live performer or a track. Harmless if Play
// really is the first touch -- resuming an already-running context is a
// no-op, and this listener has already detached itself by then anyway.
if (typeof window !== 'undefined') {
  let unlocked = false;
  const unlock = (e: Event) => {
    if (unlocked) return;
    unlocked = true;
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    debug(`[audioEngine] unlocked via "${e.type}" at ${performance.now().toFixed(1)}ms`);
    void resumeAudioContext();
  };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true });
}
