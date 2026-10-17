import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getAudioSessionType, setAudioSessionType } from '../audio/audioSession';
import { error, info } from '../debug/log';

// The iOS Now Playing controls (Dynamic Island / Notch, Lock Screen, Control
// Center), via the Media Session API. They appear once the audio session is
// 'playback' (the default since 2026-10-15, audioSession.ts). Without
// handlers, their Pause suspended the AudioContext behind our back: the click
// and the animations (which read the audio clock) froze while the Play button
// still showed Stop. With these, Pause/Play/Stop call the same play/stop as
// the Play button. The title shows the BPM and the artwork is the app icon.
// On a real iPhone (iOS 26.6.2, 2026-10-15) the metadata works (the tiger in
// the Notch, the BPM when expanded), but iOS never called these handlers for
// Web Audio-only playback: its Pause/Play suspend and resume the AudioContext
// directly. useMetronomeEngine's statechange safety net turns that Pause into
// a real Stop; a Play then only resumes an idle context (silence, the button
// still shows Play). Kept for browsers that do call them.
//
// The Now Playing entry is useless here (the click stops off screen, so its
// Play is a dead button there), and it shows even while the app is on screen.
// iOS probably creates it for any 'playback' audio, metadata or not, so
// Settings > Advanced > Audio Session has a test-only "Now Playing Info" mode
// (2026-10-15, not saved) to find out what hides it:
// - on: the metadata, playbackState and handlers above;
// - stopped: the same while playing, cleared on Stop (does the entry still
//   linger after a stop?);
// - off (the default since 2026-10-15): never any metadata or handlers,
//   playbackState 'none'. On a real iPhone, switching to Off from On left the
//   tiger up until a Stop, then the Notch stayed empty on every later Play --
//   so iOS doesn't add an entry for 'playback' audio unless there's metadata.
//   But from a fresh launch Off still showed the tiger (iOS makes its own
//   entry, with the app icon), and a Stop never cleared it. Switching to
//   'ambient' and back to 'playback' by hand did, if not done too quickly.
//
// So a second test-only choice, "Notch Reset", does that switch by itself:
// 'ambient', then 'playback' again RESET_GAP_MS later, either RESET_AFTER_START_MS
// after Play starts or on Stop. While it's 'ambient' the silent switch mutes
// the click, so "after Play starts" can drop a click or two in Silent mode.

// TEMPORARY (2026-10-16): false = this app never touches navigator.mediaSession
// at all -- no metadata, no playbackState (not even 'none'/null), no action
// handlers -- to rule the Media Session API out while debugging why the tiger
// shows in the Dynamic Island on some Plays and not others. Settings > Audio
// Session hides its Now Playing Info choice while this is off. Notch Reset
// below only switches the audio session, so it still works.
export const MEDIA_SESSION_ENABLED = false;

const ARTWORK: MediaImage[] = [
  { src: `${import.meta.env.BASE_URL}icon-192.png`, sizes: '192x192', type: 'image/png' },
  { src: `${import.meta.env.BASE_URL}icon-512.png`, sizes: '512x512', type: 'image/png' },
];

export const NOW_PLAYING_MODES = ['on', 'stopped', 'off'] as const;
export type NowPlayingMode = (typeof NOW_PLAYING_MODES)[number];

let nowPlayingMode: NowPlayingMode = 'off';
const modeListeners = new Set<() => void>();

export function getNowPlayingMode(): NowPlayingMode {
  return nowPlayingMode;
}

export function setNowPlayingMode(mode: NowPlayingMode): void {
  info('[mediaSession] Now Playing mode ->', mode);
  nowPlayingMode = mode;
  modeListeners.forEach((listener) => listener());
}

export const NOTCH_RESET_MODES = ['none', 'afterStart', 'onStop'] as const;
export type NotchResetMode = (typeof NOTCH_RESET_MODES)[number];

const RESET_AFTER_START_MS = 1000;
const RESET_GAP_MS = 1000;

let notchResetMode: NotchResetMode = 'none';

export function getNotchResetMode(): NotchResetMode {
  return notchResetMode;
}

export function setNotchResetMode(mode: NotchResetMode): void {
  info('[mediaSession] Notch Reset mode ->', mode);
  notchResetMode = mode;
}

// Returns a cancel function. Skipped unless the session is 'playback' (e.g.
// not after a test switched it to ambient by hand).
function resetNotch(reason: string): () => void {
  if (getAudioSessionType() !== 'playback') return () => {};
  info(`[mediaSession] Notch Reset (${reason}): ambient, then playback in ${RESET_GAP_MS}ms`);
  setAudioSessionType('ambient');
  const timer = setTimeout(() => setAudioSessionType('playback'), RESET_GAP_MS);
  return () => {
    clearTimeout(timer);
    setAudioSessionType('playback');
  };
}

function subscribeMode(listener: () => void): () => void {
  modeListeners.add(listener);
  return () => modeListeners.delete(listener);
}

function setHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null): void {
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    // An action this browser doesn't know.
  }
}

export function useMediaSession(isPlaying: boolean, bpm: number, play: () => Promise<void>, stop: () => void): void {
  const playRef = useRef(play);
  const stopRef = useRef(stop);
  useEffect(() => {
    playRef.current = play;
    stopRef.current = stop;
  }, [play, stop]);

  const mode = useSyncExternalStore(subscribeMode, getNowPlayingMode);

  useEffect(() => {
    if (!MEDIA_SESSION_ENABLED || !('mediaSession' in navigator) || mode === 'off') return;
    setHandler('play', () => {
      // The click plays only while the app is on screen (useMetronomeEngine).
      if (document.visibilityState === 'hidden') {
        info('[mediaSession] play from the system controls ignored -- app not on screen');
        return;
      }
      info('[mediaSession] play from the system controls');
      playRef.current().catch((err: unknown) => error('[mediaSession] play() failed', err));
    });
    const stopFromSystem = (action: string) => () => {
      info(`[mediaSession] ${action} from the system controls`);
      stopRef.current();
    };
    setHandler('pause', stopFromSystem('pause'));
    setHandler('stop', stopFromSystem('stop'));
    return () => {
      setHandler('play', null);
      setHandler('pause', null);
      setHandler('stop', null);
    };
  }, [mode]);

  // Notch Reset (test only, see the top of the file). The cleanup puts
  // 'playback' straight back if Play/Stop changes again mid-reset.
  const wasPlayingRef = useRef(false);
  useEffect(() => {
    const wasPlaying = wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;
    if (isPlaying && !wasPlaying && notchResetMode === 'afterStart') {
      let cancelReset = () => {};
      const timer = setTimeout(() => (cancelReset = resetNotch('after Play started')), RESET_AFTER_START_MS);
      return () => {
        clearTimeout(timer);
        cancelReset();
      };
    }
    if (!isPlaying && wasPlaying && notchResetMode === 'onStop') return resetNotch('Stop');
  }, [isPlaying]);

  const showInfo = mode === 'on' || (mode === 'stopped' && isPlaying);

  useEffect(() => {
    if (!MEDIA_SESSION_ENABLED || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = showInfo
      ? new MediaMetadata({ title: `${bpm} BPM`, artist: 'EasyTiger Metronome', artwork: ARTWORK })
      : null;
  }, [bpm, showInfo]);

  useEffect(() => {
    if (!MEDIA_SESSION_ENABLED || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = showInfo ? (isPlaying ? 'playing' : 'paused') : 'none';
  }, [isPlaying, showInfo]);
}
