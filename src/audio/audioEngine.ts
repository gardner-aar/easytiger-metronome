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
    await ctx.resume();
  }
}
