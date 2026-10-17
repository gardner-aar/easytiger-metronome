import { useEffect, useRef } from 'react';
import { debug, info } from '../debug/log';

// Keeps the screen on while the metronome plays, and for a while after Stop
// (Settings > Stay Awake After Stop), with the Screen Wake Lock API. Without
// it the phone's own Auto-Lock (iPhone) / Screen timeout (Android) dims and
// locks the screen mid-practice -- and on iOS a locked screen suspends Web
// Audio, so the click stops too.
//
// - The browser drops the lock whenever the page is hidden (another app,
//   Control Center, a call, the side button), and never brings it back, so
//   it's requested again on `visibilitychange` while it's still wanted.
// - Requested from an effect after isPlaying flips, not from Play's gesture
//   handler: the API needs a visible page, not a user activation, and this
//   way a play() that fails or never resolves can't leave the screen on.
// - Installed to the Home Screen on iOS before 18.4, request() resolves but
//   the screen sleeps anyway (a WebKit bug), so "acquired" in Info Logs
//   doesn't prove it worked there. Those phones get plain Auto-Lock (no
//   video workaround -- decided 2026-10-13).

// (A 1-minute choice for device testing, 2026-10-13, was removed 2026-10-14;
// a saved 1 loads as the default.)
export type StayAwakeMinutes = 0 | 5 | 10 | 15 | 30;

export const DEFAULT_STAY_AWAKE_MINUTES: StayAwakeMinutes = 5;

// 0: the phone's own setting takes over right at Stop.
export const STAY_AWAKE_OPTIONS: { minutes: StayAwakeMinutes; label: string }[] = [
  { minutes: 5, label: '5 Minutes' },
  { minutes: 10, label: '10 Minutes' },
  { minutes: 15, label: '15 Minutes' },
  { minutes: 30, label: '30 Minutes' },
  { minutes: 0, label: 'Phone Setting' },
];

export function isStayAwakeMinutes(value: unknown): value is StayAwakeMinutes {
  return STAY_AWAKE_OPTIONS.some((o) => o.minutes === value);
}

// Settings' row value.
export function stayAwakeSummary(minutes: StayAwakeMinutes): string {
  return minutes === 0 ? 'Phone Setting' : `${minutes} min`;
}

// One lock for the whole page. `wanted` is what the app asked for; the
// sentinel can be gone while it's still true (the page was hidden).
let sentinel: WakeLockSentinel | null = null;
let pending = false;
let wanted = false;
let releaseReason: string | null = null;
let unsupportedLogged = false;

function acquire(reason: string): void {
  wanted = true;
  if (sentinel || pending) return;
  if (!('wakeLock' in navigator)) {
    if (!unsupportedLogged) {
      unsupportedLogged = true;
      info('[wakeLock] not supported here -- the screen follows the phone\'s Auto-Lock');
    }
    return;
  }
  // request() rejects on a hidden page; visibilitychange tries again.
  if (document.visibilityState !== 'visible') return;
  pending = true;
  navigator.wakeLock.request('screen').then(
    (lock) => {
      pending = false;
      sentinel = lock;
      info(`[wakeLock] acquired (${reason})`);
      lock.addEventListener('release', () => {
        if (sentinel === lock) sentinel = null;
        info(`[wakeLock] released (${releaseReason ?? 'by the browser, page hidden'})`);
        releaseReason = null;
      });
      // Released while the request was in flight.
      if (!wanted) void releaseLock('no longer wanted');
    },
    (err: unknown) => {
      pending = false;
      const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      info(`[wakeLock] request failed (${reason})`, detail);
    },
  );
}

async function releaseLock(reason: string): Promise<void> {
  wanted = false;
  const lock = sentinel;
  if (!lock) return;
  sentinel = null;
  releaseReason = reason;
  try {
    await lock.release();
  } catch {
    // Already released by the browser.
  }
}

// Holds the lock while playing and for stayAwakeMinutes after Stop.
export function useScreenWakeLock(isPlaying: boolean, stayAwakeMinutes: StayAwakeMinutes): void {
  // When Stop was pressed; null outside an after-Stop window.
  const stoppedAtRef = useRef<number | null>(null);
  const wasPlayingRef = useRef(false);

  useEffect(() => {
    if (isPlaying) {
      wasPlayingRef.current = true;
      stoppedAtRef.current = null;
      acquire('playing');
      return;
    }
    if (wasPlayingRef.current) {
      wasPlayingRef.current = false;
      stoppedAtRef.current = Date.now();
      if (stayAwakeMinutes > 0) debug(`[wakeLock] stopped -- staying awake ${stayAwakeMinutes} min`);
    }
    const stoppedAt = stoppedAtRef.current;
    if (stoppedAt === null) return;
    // Re-run on a setting change during the window: it counts from Stop.
    const remaining = stoppedAt + stayAwakeMinutes * 60_000 - Date.now();
    const reason = stayAwakeMinutes === 0 ? 'Stop, Phone Setting' : `${stayAwakeMinutes} min after Stop`;
    if (remaining <= 0) {
      stoppedAtRef.current = null;
      void releaseLock(reason);
      return;
    }
    const timer = setTimeout(() => {
      stoppedAtRef.current = null;
      void releaseLock(reason);
    }, remaining);
    return () => clearTimeout(timer);
  }, [isPlaying, stayAwakeMinutes]);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      const stoppedAt = stoppedAtRef.current;
      // The timer may not have fired yet while hidden (background throttling).
      const inWindow = stoppedAt !== null && Date.now() < stoppedAt + stayAwakeMinutes * 60_000;
      if (isPlaying || inWindow) acquire('visible again');
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [isPlaying, stayAwakeMinutes]);

  useEffect(() => () => void releaseLock('unmounted'), []);
}
