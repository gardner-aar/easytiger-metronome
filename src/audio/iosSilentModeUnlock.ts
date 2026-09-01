// iOS Safari mutes the Web Audio API (and everything else) when the
// hardware Ring/Silent switch is flipped, UNLESS the page has already played
// a native <audio>/<video> element during a user gesture -- that one play()
// call switches WebKit's audio session category to "playback" for the rest
// of the page's lifetime, and every AudioBufferSourceNode click scheduled
// afterwards (see scheduler.ts) then ignores the switch too. This has no
// effect on Android (Chrome already routes media playback around ringer/
// silent mode) and can't do anything about the physical volume being all
// the way down -- see the "silent mode" thread in project history.
//
// Gated behind Settings > Advanced > "Bypass Silent Mode (iOS)" (off by
// default) so it can be tested deliberately on a real device rather than
// silently changing iOS audio-session behavior for everyone.

const SILENT_WAV_SAMPLE_RATE = 8000;
const SILENT_WAV_DURATION_SEC = 0.05;

function writeAsciiString(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

// Builds a minimal valid 8-bit PCM WAV file, entirely at runtime, so this
// doesn't need a bundled audio asset just for a few hundred bytes of
// silence. 128 is the zero/silence level for unsigned 8-bit PCM.
function buildSilentWavBlob(): Blob {
  const numSamples = Math.round(SILENT_WAV_SAMPLE_RATE * SILENT_WAV_DURATION_SEC);
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  writeAsciiString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeAsciiString(view, 8, 'WAVE');
  writeAsciiString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SILENT_WAV_SAMPLE_RATE, true);
  view.setUint32(28, SILENT_WAV_SAMPLE_RATE, true); // byte rate (1 byte/sample * 1 channel)
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeAsciiString(view, 36, 'data');
  view.setUint32(40, numSamples, true);
  for (let i = 0; i < numSamples; i++) view.setUint8(44 + i, 128);

  return new Blob([buffer], { type: 'audio/wav' });
}

let silentAudioEl: HTMLAudioElement | null = null;
let unlocked = false;

// Call synchronously from the same click/tap handler that starts playback --
// browsers only honor the audio-session-switching side effect when play()
// is reachable from a real user gesture.
export function unlockIOSAudioSession(): void {
  if (unlocked) return;

  if (!silentAudioEl) {
    silentAudioEl = new Audio(URL.createObjectURL(buildSilentWavBlob()));
    silentAudioEl.setAttribute('playsinline', 'true');
  }

  silentAudioEl
    .play()
    .then(() => {
      unlocked = true;
      if (import.meta.env.DEV) console.log('[iosSilentModeUnlock] unlocked -- clicks should now ignore the Ring/Silent switch');
    })
    .catch((err: unknown) => {
      if (import.meta.env.DEV) console.log('[iosSilentModeUnlock] play() rejected, will retry next Start tap', err);
    });
}
