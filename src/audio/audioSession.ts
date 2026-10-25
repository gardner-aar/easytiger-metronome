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

// Resume under ambient (2026-10-24): every resume() of a suspended context
// switches to 'ambient' first and back to 'playback' once it's running
// (resumeAudioContext() calls these). WebKit only lets an AudioContext be
// iOS's Now Playing app (the Dynamic Island entry) while the type is
// 'playback', and it checks on events, the start of playback among them; that
// check then sees 'ambient'. iOS mutes the session in Silent mode until the
// switch back lands (~60ms on an iPhone), hence the first click's longer lead
// below. It can't keep the entry away every time: a later check while the
// type is 'playback' can still show it, and no type both plays through Silent
// mode and is ineligible. docs/dynamic-island-investigation.md.

// True from enterAmbientForResume() until leaveAmbientAfterResume(): the
// session is 'ambient' on purpose and switches itself back.
let ambientResumePending = false;

// Before a resume(). Returns whether it switched (so the caller switches back).
export function enterAmbientForResume(): boolean {
  if (!isAudioSessionSupported()) return false;
  ambientResumePending = true;
  if (getAudioSessionType() !== 'ambient') {
    info('[audioSession] Resume under ambient: ambient before resume()');
    setAudioSessionType('ambient');
  }
  return true;
}

// Once the context is running: back to 'playback', so Silent mode doesn't mute
// the click. Safe to call more than once.
export function leaveAmbientAfterResume(why: string): void {
  if (!ambientResumePending) return;
  ambientResumePending = false;
  info(`[audioSession] Resume under ambient: playback (${why})`);
  setAudioSessionType('playback');
}

export function isAmbientResumePending(): boolean {
  return ambientResumePending;
}

// Before any sound: 'playback', or Silent mode mutes it (e.g. after a type
// picked on the Debug Overlay's Session page). Left alone while a resume under
// ambient is switching back by itself.
export function ensurePlaybackForSound(why: string): void {
  if (ambientResumePending) return;
  const type = getAudioSessionType();
  if (type === null || type === 'playback') return;
  info(`[audioSession] ${type} -> playback before sound (${why})`);
  setAudioSessionType('playback');
}

// How far ahead the first click goes after a Play that had to resume (so
// under ambient). In test06 (Silent mode on) iOS unmuted the session ~61ms
// after the switch back to 'playback', and the scheduler's usual 50ms lead put
// the first click right at that edge. TEMPORARY tuning knob (the Debug
// Overlay's Session page, saved in localStorage) until a safe value is found
// on devices; then make it a constant.
export const FIRST_CLICK_LEAD_RANGE = { min: 50, max: 300, step: 10 } as const;
const DEFAULT_FIRST_CLICK_LEAD_MS = 120;
const FIRST_CLICK_LEAD_KEY = 'easytiger.debug.firstClickLeadMs';

export function getFirstClickLeadMs(): number {
  try {
    const saved = Number(localStorage.getItem(FIRST_CLICK_LEAD_KEY));
    const { min, max } = FIRST_CLICK_LEAD_RANGE;
    if (saved >= min && saved <= max) return saved;
  } catch {
    // Storage unavailable: the default.
  }
  return DEFAULT_FIRST_CLICK_LEAD_MS;
}

// Not logged here (a slider drag calls it per step); play()'s "started" line
// says which lead it used.
export function setFirstClickLeadMs(ms: number): void {
  try {
    localStorage.setItem(FIRST_CLICK_LEAD_KEY, String(ms));
  } catch {
    // Not saved; fine for a debug knob.
  }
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
