import { useCallback, useEffect, useRef, useState } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import { playTapClick } from '../audio/clickSound';
import { info } from '../debug/log';
import { MAX_BPM, MIN_BPM } from './constants';
import { TapSession, type TapTimeoutMode } from './tapTempo';

// Dynamic timeout's floor: however fast the tapped tempo, a pause shorter
// than this never ends the session.
const TIMEOUT_MIN_MS = 1200;

export interface TapSessionConfig {
  averageGaps: number;
  minTaps: number;
  emaAlpha: number;
  timeoutMode: TapTimeoutMode;
  timeoutMs: number;
  timeoutBeats: number;
}

export interface TapSessionState {
  active: boolean;
  // Taps are setting the live BPM (the session reached minTaps).
  live: boolean;
  // Taps still needed before that, for the "N more to set BPM" toast.
  tapsToGo: number;
  // Unrounded BPMs of the average and the test EMA (see TapSession), or null
  // before the session's first gap. Kept after the session ends, so the last
  // values stay readable.
  average: number | null;
  ema: number | null;
  // Increments on every tap that registered (not a dropped mistap), for
  // the Tap button's flash.
  tapPulseId: number;
  // Increments when a session first sets the BPM, for the ring's flash.
  setPulseId: number;
}

const IDLE: TapSessionState = {
  active: false,
  live: false,
  tapsToGo: 0,
  average: null,
  ema: null,
  tapPulseId: 0,
  setPulseId: 0,
};

interface Options {
  config: TapSessionConfig;
  volume: number;
  setBpm: (bpm: number) => void;
}

// The dial's Tap button: a live tap session on the main screen (TapSession
// holds the averaging). The session starts on the first tap, and ends
// after the silence timeout or when anything other than Tap is pressed --
// the capture listener below, so Start, -/+, the dial, Settings... all end
// it before their own handlers run. A session that set the BPM keeps it; there
// is no undo. Owned by MainScreen (like useHoldToSkipMM) because it needs
// setBpm and the keyboard's T shortcut, and the dial only renders it.
export function useTapSession({ config, volume, setBpm }: Options) {
  const tapButtonRef = useRef<HTMLButtonElement | null>(null);
  const sessionRef = useRef<TapSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<TapSessionState>(IDLE);

  // Read at tap time, so tap() stays stable and a session always uses the
  // settings it started with.
  const latest = useRef({ config, volume, setBpm });
  useEffect(() => {
    latest.current = { config, volume, setBpm };
  });

  const end = useCallback((reason: 'timeout' | 'control') => {
    const session = sessionRef.current;
    if (!session) return;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    sessionRef.current = null;
    info(`[tap] session ended (${reason}), ${session.isLive ? 'BPM kept' : 'BPM never set'}`);
    setState((s) => ({ ...s, active: false, live: false, tapsToGo: 0 }));
  }, []);

  // Timing capture never waits on audio: the click is best-effort feedback
  // (see CLAUDE.md "AudioContext autoplay unlock"), played first so nothing
  // else delays it.
  // `at` is the moment of the press on performance.now()'s clock -- the
  // pointer or key event's e.timeStamp, which isn't delayed by whatever ran
  // before this handler.
  const tap = useCallback((at?: number) => {
    const { config: c, volume: vol, setBpm: set } = latest.current;
    const ctx = getAudioContext();
    if (ctx.state !== 'running') info('[tap] tap while AudioContext not running, state=', ctx.state);
    playTapClick(ctx, vol);

    let session = sessionRef.current;
    if (!session) {
      session = new TapSession({
        averageGaps: c.averageGaps,
        minTaps: c.minTaps,
        emaAlpha: c.emaAlpha,
        minBpm: MIN_BPM,
        maxBpm: MAX_BPM,
      });
      sessionRef.current = session;
    }
    const r = session.registerTap(at ?? performance.now());
    info(
      `[tap] ${r.event} toGo=${r.tapsToGo} raw=${r.rawBpm?.toFixed(1) ?? '-'} ` +
        `avg=${r.average?.toFixed(2) ?? '-'} ema=${r.ema?.toFixed(2) ?? '-'} bpm=${r.bpm ?? '-'}`,
    );
    if (r.bpm !== null) set(r.bpm);
    if (r.event !== 'mistap') {
      setState((s) => ({
        active: true,
        live: r.bpm !== null,
        tapsToGo: r.tapsToGo,
        average: r.average,
        ema: r.ema,
        tapPulseId: s.tapPulseId + 1,
        setPulseId: r.event === 'set' ? s.setPulseId + 1 : s.setPulseId,
      }));
    }

    if (timerRef.current !== null) clearTimeout(timerRef.current);
    const timeout =
      c.timeoutMode === 'fixed' ? c.timeoutMs : session.beatTimeoutMs(c.timeoutBeats, TIMEOUT_MIN_MS);
    timerRef.current = setTimeout(() => end('timeout'), timeout);
  }, [end]);

  // Any press outside Tap ends the session first.
  useEffect(() => {
    if (!state.active) return;
    function onPointerDown(e: PointerEvent) {
      if (e.target instanceof Node && tapButtonRef.current?.contains(e.target)) return;
      end('control');
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [state.active, end]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  // For controls that don't go through a pointerdown (keyboard shortcuts).
  const endSession = useCallback(() => end('control'), [end]);

  return { state, tap, endSession, tapButtonRef };
}
