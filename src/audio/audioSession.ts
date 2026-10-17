import { info } from '../debug/log';

// Safari 17+'s Audio Session API (navigator.audioSession). Not in iOS 16.4 or
// most other browsers, so everything here is feature-detected. 'playback'
// plays through the silent switch but doesn't mix with other apps (Spotify
// pauses, or pauses us); 'auto'/'ambient' mix but obey the switch. The app
// sets 'playback' at startup (2026-10-15): a teacher who hears nothing assumes
// it's broken, and since the click only plays while the app is on screen
// (useMetronomeEngine), mixing with background music matters less. Settings >
// Advanced > Audio Session switches it for testing, not saved. See
// docs/install-onboarding-plan.md "Other issues" item 1.

export const AUDIO_SESSION_TYPES = ['auto', 'ambient', 'playback'] as const;
export type AudioSessionType = (typeof AUDIO_SESSION_TYPES)[number];

interface AudioSessionLike extends Partial<EventTarget> {
  type: string;
  state?: string;
}

function getAudioSession(): AudioSessionLike | null {
  return (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession ?? null;
}

export function isAudioSessionSupported(): boolean {
  return getAudioSession() !== null;
}

export function getAudioSessionType(): string | null {
  return getAudioSession()?.type ?? null;
}

export function getAudioSessionState(): string | null {
  return getAudioSession()?.state ?? null;
}

// Debug (2026-10-16, the Dynamic Island investigation): every change of the
// session's own state -- inactive / active / interrupted -- in Info Logs, the
// closest thing we can read to what iOS thinks the app's audio is doing.
function logStateChanges(session: AudioSessionLike): void {
  if (typeof session.addEventListener !== 'function') return;
  info(`[audioSession] state at startup: ${session.state ?? '?'}`);
  session.addEventListener('statechange', () => {
    info(`[audioSession] statechange -> ${session.state ?? '?'} (type=${session.type}, ${document.visibilityState})`);
  });
}

// Returns the type the browser reports after the change (it may refuse one).
export function setAudioSessionType(type: AudioSessionType): string | null {
  const session = getAudioSession();
  if (!session) {
    info('[audioSession] not supported, ignored type=', type);
    return null;
  }
  try {
    session.type = type;
  } catch (e) {
    info(`[audioSession] setting type ${type} failed: ${String(e)}`);
  }
  info(`[audioSession] type set to ${type}, now type=${session.type} state=${session.state ?? '?'}`);
  return session.type;
}

export const DEFAULT_AUDIO_SESSION_TYPE: AudioSessionType = 'playback';

// Called once at startup (main.tsx), before any sound. Needs no gesture.
export function applyDefaultAudioSessionType(): void {
  const session = getAudioSession();
  if (!session) return;
  logStateChanges(session);
  setAudioSessionType(DEFAULT_AUDIO_SESSION_TYPE);
}
