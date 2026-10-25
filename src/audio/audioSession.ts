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

// Debug (2026-10-16, the Dynamic Island investigation): every statechange
// event in Info Logs, the closest thing we can read to what iOS thinks the
// app's audio is doing. On iOS 18.7 the event fires but `state` is missing,
// so each line also lists every attribute the session object really has.
function describeSession(session: AudioSessionLike): string {
  const parts: string[] = [];
  for (const key in session) {
    const value = (session as unknown as Record<string, unknown>)[key];
    if (typeof value !== 'function' && value !== null) parts.push(`${key}=${String(value)}`);
  }
  return parts.join(' ') || '(no attributes)';
}

function logStateChanges(session: AudioSessionLike): void {
  if (typeof session.addEventListener !== 'function') return;
  info(`[audioSession] at startup: ${describeSession(session)}`);
  session.addEventListener('statechange', (e) => {
    info(`[audioSession] ${e.type} event: ${describeSession(session)} (${document.visibilityState})`);
  });
}

// Resume under ambient (on by default since 2026-10-24): an AudioContext that
// starts running under 'ambient', then switches to 'playback', keeps iOS's Now
// Playing entry (Dynamic Island) away, and the first click still sounds in
// Silent mode. resumeAudioContext() calls these around its resume(). The
// Debug Overlay's Session page can turn it off for comparison (not saved).
// docs/dynamic-island-investigation.md.
let ambientResume = true;

export function isAmbientResumeEnabled(): boolean {
  return ambientResume;
}

export function setAmbientResumeEnabled(next: boolean): void {
  info(`[audioSession] Resume under ambient -> ${next ? 'on' : 'off'}`);
  ambientResume = next;
}

// True from enterAmbientForResume() until leaveAmbientAfterResume(): the
// session is 'ambient' on purpose and switches itself back.
let ambientResumePending = false;

// Before a resume(): 'ambient' if the mode is on. Returns whether it did (so
// the caller switches back).
export function enterAmbientForResume(): boolean {
  if (!ambientResume || !isAudioSessionSupported()) return false;
  cancelAmbientAfterSound();
  ambientResumePending = true;
  if (getAudioSessionType() !== 'ambient') {
    info('[audioSession] Resume under ambient: ambient before resume()');
    setAudioSessionType('ambient');
  }
  return true;
}

// Once the context is running: back to 'playback' (before the first click is
// scheduled, so Silent mode doesn't mute it). Safe to call more than once.
export function leaveAmbientAfterResume(why: string): void {
  if (!ambientResumePending) return;
  ambientResumePending = false;
  info(`[audioSession] Resume under ambient: playback (${why})`);
  setAudioSessionType('playback');
}

// Before any sound (2026-10-24): 'playback', or Silent mode mutes it -- after
// "Ambient 1s after sound" below, or a type picked on the Session page (which
// this overrides on the next sound). Left alone while a resume under ambient
// is switching back by itself.
export function ensurePlaybackForSound(why: string): void {
  cancelAmbientAfterSound();
  if (ambientResumePending) return;
  const type = getAudioSessionType();
  if (type === null || type === 'playback') return;
  info(`[audioSession] ${type} -> playback before sound (${why})`);
  setAudioSessionType('playback');
}

// Test only, not saved (2026-10-24, the Session page): does switching to
// 'ambient' shortly after the last sound (Stop, or Tap Tempo's last ping)
// take the Now Playing entry away? ensurePlaybackForSound() switches back.
const AMBIENT_AFTER_SOUND_MS = 1000;
let ambientAfterSound = false;
let ambientTimer: number | null = null;

export function isAmbientAfterSoundEnabled(): boolean {
  return ambientAfterSound;
}

export function setAmbientAfterSoundEnabled(next: boolean): void {
  info(`[audioSession] Ambient 1s after sound -> ${next ? 'on' : 'off'}`);
  ambientAfterSound = next;
  if (!next) cancelAmbientAfterSound();
}

// After the last sound: Stop (sessionLab's noteMetronomeStopped) and each Tap
// Tempo ping (restarted by the next one, so it fires once the taps pause).
export function scheduleAmbientAfterSound(): void {
  if (!ambientAfterSound) return;
  cancelAmbientAfterSound();
  ambientTimer = window.setTimeout(() => {
    ambientTimer = null;
    if (getAudioSessionType() !== 'playback') return;
    info(`[audioSession] ambient ${AMBIENT_AFTER_SOUND_MS}ms after the last sound`);
    setAudioSessionType('ambient');
  }, AMBIENT_AFTER_SOUND_MS);
}

function cancelAmbientAfterSound(): void {
  if (ambientTimer === null) return;
  window.clearTimeout(ambientTimer);
  ambientTimer = null;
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
