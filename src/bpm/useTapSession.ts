import { useCallback, useEffect, useRef, useState } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import { playTapClick } from '../audio/clickSound';
import { info } from '../debug/log';
import { MAX_BPM, MIN_BPM } from './constants';
import { TAP_HINT_MAX, TapSession, type TapPhase } from './tapTempo';

const TAP_HINT_TOAST_MS = 2500;
const TIMEOUT_MIN_MS = 1200;

export interface TapSessionConfig {
  anchorIntervals: number;
  tolerancePct: number;
  reanchorAfter: number;
  alpha: number;
  timeoutBeats: number;
}

export interface TapSessionState {
  active: boolean;
  phase: TapPhase;
  // Anchoring: trailing intervals that agree (see TapSession), out of
  // anchorIntervals (the session's own setting).
  progress: number;
  anchorIntervals: number;
  // Increments on every tap that registered (not a dropped mistap), for
  // the Tap button's flash.
  tapPulseId: number;
  // Increments each time the session anchors, for the ring's flash.
  anchorPulseId: number;
}

const IDLE: TapSessionState = {
  active: false,
  phase: 'anchoring',
  progress: 0,
  anchorIntervals: 0,
  tapPulseId: 0,
  anchorPulseId: 0,
};

interface Options {
  config: TapSessionConfig;
  volume: number;
  setBpm: (bpm: number) => void;
  hintsShown: number;
  onHintsShownChange: (shown: number) => void;
}

// The dial's Tap button: a live tap session on the main screen (TapSession
// holds the phase logic). The session starts on the first tap, and ends
// after the silence timeout or when anything other than Tap is pressed --
// the capture listener below, so Start, -/+, the dial, Settings... all end
// it before their own handlers run. An anchored session keeps its BPM; there
// is no undo. Owned by MainScreen (like useHoldToSkipMM) because it needs
// setBpm and the keyboard's T shortcut, and the dial only renders it.
export function useTapSession({ config, volume, setBpm, hintsShown, onHintsShownChange }: Options) {
  const tapButtonRef = useRef<HTMLButtonElement | null>(null);
  const sessionRef = useRef<TapSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<TapSessionState>(IDLE);
  const [hintVisible, setHintVisible] = useState(false);

  // Read at tap time, so tap() stays stable and a session always uses the
  // settings it started with.
  const latest = useRef({ config, volume, setBpm, hintsShown, onHintsShownChange });
  useEffect(() => {
    latest.current = { config, volume, setBpm, hintsShown, onHintsShownChange };
  });

  const end = useCallback((reason: 'timeout' | 'control') => {
    const session = sessionRef.current;
    if (!session) return;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    sessionRef.current = null;
    info(`[tap] session ended (${reason}), ${session.hasAnchored ? 'BPM kept' : 'never anchored'}`);
    setState((s) => ({ ...s, active: false, phase: 'anchoring', progress: 0 }));
    const { hintsShown: shown, onHintsShownChange: setShown } = latest.current;
    if (reason === 'timeout' && !session.hasAnchored && shown < TAP_HINT_MAX) {
      setShown(shown + 1);
      setHintVisible(true);
      if (hintTimerRef.current !== null) clearTimeout(hintTimerRef.current);
      hintTimerRef.current = setTimeout(() => setHintVisible(false), TAP_HINT_TOAST_MS);
    }
  }, []);

  // Timing capture never waits on audio: the click is best-effort feedback
  // (see CLAUDE.md "AudioContext autoplay unlock"), played first so nothing
  // else delays it.
  // `at` is the moment of the press on performance.now()'s clock -- a key's
  // e.timeStamp, which isn't delayed by whatever ran before this handler.
  const tap = useCallback((at?: number) => {
    const { config: c, volume: vol, setBpm: set } = latest.current;
    const ctx = getAudioContext();
    if (ctx.state !== 'running') info('[tap] tap while AudioContext not running, state=', ctx.state);
    playTapClick(ctx, vol);

    let session = sessionRef.current;
    if (!session) {
      session = new TapSession({
        anchorIntervals: c.anchorIntervals,
        tolerance: c.tolerancePct / 100,
        reanchorAfter: c.reanchorAfter,
        alpha: c.alpha,
        minBpm: MIN_BPM,
        maxBpm: MAX_BPM,
      });
      sessionRef.current = session;
      setHintVisible(false);
    }
    const r = session.registerTap(at ?? performance.now());
    info(
      `[tap] ${r.event} phase=${r.phase} progress=${r.progress} raw=${r.rawBpm?.toFixed(1) ?? '-'} ` +
        `est=${r.estimate?.toFixed(2) ?? '-'} bpm=${r.bpm ?? '-'}`,
    );
    if (r.bpm !== null) set(r.bpm);
    if (r.event !== 'mistap') {
      setState((s) => ({
        active: true,
        phase: r.phase,
        progress: r.progress,
        anchorIntervals: c.anchorIntervals,
        tapPulseId: s.tapPulseId + 1,
        anchorPulseId: r.event === 'anchored' ? s.anchorPulseId + 1 : s.anchorPulseId,
      }));
    }

    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => end('timeout'), session.timeoutMs(c.timeoutBeats, TIMEOUT_MIN_MS));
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
      if (hintTimerRef.current !== null) clearTimeout(hintTimerRef.current);
    },
    [],
  );

  // For controls that don't go through a pointerdown (keyboard shortcuts).
  const endSession = useCallback(() => end('control'), [end]);

  return { state, hintVisible, tap, endSession, tapButtonRef };
}
