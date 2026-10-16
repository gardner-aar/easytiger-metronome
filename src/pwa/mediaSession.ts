import { useEffect, useRef, useSyncExternalStore } from 'react';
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
//   Next: confirm from a fresh launch, then remove the other modes.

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
    if (!('mediaSession' in navigator) || mode === 'off') return;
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

  const showInfo = mode === 'on' || (mode === 'stopped' && isPlaying);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = showInfo
      ? new MediaMetadata({ title: `${bpm} BPM`, artist: 'EasyTiger Metronome', artwork: ARTWORK })
      : null;
  }, [bpm, showInfo]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = showInfo ? (isPlaying ? 'playing' : 'paused') : 'none';
  }, [isPlaying, showInfo]);
}
