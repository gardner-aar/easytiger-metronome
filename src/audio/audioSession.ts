import { info } from '../debug/log';

// Safari 17+'s Audio Session API (navigator.audioSession). Not in iOS 16.4 or
// most other browsers, so everything here is feature-detected. Used only by
// the device-test page Settings > Advanced > Audio Session for now: 'playback'
// plays through the silent switch but doesn't mix with other apps (Spotify
// pauses, or pauses us); 'auto'/'ambient' mix but obey the switch. See
// docs/install-onboarding-plan.md "Other issues" item 1.

export const AUDIO_SESSION_TYPES = ['auto', 'ambient', 'playback'] as const;
export type AudioSessionType = (typeof AUDIO_SESSION_TYPES)[number];

interface AudioSessionLike {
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
