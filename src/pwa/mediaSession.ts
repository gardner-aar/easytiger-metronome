import { useEffect, useRef } from 'react';
import { error, info } from '../debug/log';

// The iOS Now Playing controls (Dynamic Island / Notch, Lock Screen, Control
// Center), via the Media Session API. They appear once the audio session is
// 'playback' (the default since 2026-10-15, audioSession.ts). Without
// handlers, their Pause suspended the AudioContext behind our back: the click
// and the animations (which read the audio clock) froze while the Play button
// still showed Stop. With these, Pause/Play/Stop call the same play/stop as
// the Play button. The title shows the BPM and the artwork is the app icon.
// Unverified on a device: whether iOS calls these for Web Audio-only playback
// (it does for <audio>/<video>), whether Play from there counts as a gesture
// for resume(), and whether the artwork replaces the compact Notch icon.
// useMetronomeEngine's statechange safety net covers the cases these miss.

const ARTWORK: MediaImage[] = [
  { src: `${import.meta.env.BASE_URL}icon-192.png`, sizes: '192x192', type: 'image/png' },
  { src: `${import.meta.env.BASE_URL}icon-512.png`, sizes: '512x512', type: 'image/png' },
];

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

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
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
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${bpm} BPM`,
      artist: 'EasyTiger Metronome',
      artwork: ARTWORK,
    });
  }, [bpm]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying]);
}
