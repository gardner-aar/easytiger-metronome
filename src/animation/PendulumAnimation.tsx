import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler } from '../audio/scheduler';
import { MAX_BPM, MIN_BPM, MM_TICKS } from '../bpm/constants';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, mostRecentBeat } from './animTiming';
import './animCommon.css';
import './PendulumAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most --
// see this file's `useEffect(() => {...}, [getScheduler])` comment below
// for why this loop specifically needs one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Geometry: an abstract mechanical metronome, loosely a Wittner Taktell
// super-mini (2026-09-26, replacing the VU-meter needle). A rounded case with
// a crossbar partway down; the arm pivots on the crossbar. Upright, its upper
// part pokes just ARM_OVERHANG above the case top (enough to read as the arm,
// not so much that it dominates), and at the ends of a wide swing it passes beyond the case sides, like the
// real thing. Its short lower part ends in a counterweight inside the case,
// sized so it clears the walls even at the widest swing -- the case's width is
// fixed, not tied to the Swing Width setting.
//
// The round bob slides along the upper arm to show the tempo, like a real
// metronome's sliding weight: 40 BPM at the top of the arm, 240 just above the
// pivot, with the MM values (MM_TICKS) evenly spaced between, snapping to the
// MM value nearest the BPM. It only displays the BPM -- it isn't a control.
//
// All in viewBox units. The view is at least 240x220 (animLayout.ts), and the
// case is centered in whatever height the view has above its bottomClearance.
// ---------------------------------------------------------------------------
const CASE_H = 168;
const CASE_W = 84;
const CASE_RADIUS = 14;
// The crossbar (and pivot), as a fraction of the case height from its top.
const PIVOT_FRACTION = 0.7;
const CASE_TOP_FROM_PIVOT = CASE_H * PIVOT_FRACTION;
const ARM_OVERHANG = 12;
const UPPER_ARM = CASE_TOP_FROM_PIVOT + ARM_OVERHANG; // pivot to the arm's top end
// The whole drawing's height, upright: the overhang plus the case.
const DRAWING_H = ARM_OVERHANG + CASE_H;
const BOB_R = 11;
// The bob's center along the arm, measured up from the pivot: at the top at
// MIN_BPM, just above the pivot's hub at MAX_BPM.
const HUB_R = 3;
const BOB_TOP = UPPER_ARM - BOB_R;
const BOB_BOTTOM = HUB_R + 3 + BOB_R;
const LOWER_ARM = 24; // pivot to the counterweight's center
const WEIGHT_W = 22;
const WEIGHT_H = 12;
const WEIGHT_RADIUS = 5;

// Swing Width (Settings > Advanced > Animations, pendulumArcWidth) is a 0..1
// fraction mapped into this degree range -- the arm's swing amplitude. The
// top of the range is as wide as the drawing allows: at 60 degrees the
// counterweight still clears the case walls (CASE_W / LOWER_ARM / WEIGHT_*
// above are sized for it) and the arm's tip still fits in the narrowest view
// (240 wide).
const AMPLITUDE_MIN_DEG = 10;
const AMPLITUDE_MAX_DEG = 60;

// Where the bob sits for a BPM, as a distance up the arm from the pivot. MM
// values are evenly spaced, and the bob sits on the MM value nearest the BPM
// (a midpoint rounds up) rather than proportionally between two: dragging the
// BPM dial around then moves it a notch at a time instead of constantly
// (2026-09-27). Rounding the fractional tick index is the same as picking the
// nearest MM value, since it's linear in BPM between two ticks.
function bobDistance(bpm: number): number {
  const last = MM_TICKS.length - 1;
  const clamped = Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
  let i = 0;
  while (i < last - 1 && MM_TICKS[i + 1] <= clamped) i++;
  const tick = Math.round(i + (clamped - MM_TICKS[i]) / (MM_TICKS[i + 1] - MM_TICKS[i]));
  return BOB_TOP - (BOB_TOP - BOB_BOTTOM) * (tick / last);
}

// Where the metronome sits for one view and swing. Rebuilt only on resize or
// a Swing Width change; the frame loop reads it through a ref.
interface PendulumGeom {
  pivot: { x: number; y: number };
  amplitude: number;
}

function pendulumGeom(view: AnimView, arcWidthFraction: number): PendulumGeom {
  const amplitude = AMPLITUDE_MIN_DEG + (AMPLITUDE_MAX_DEG - AMPLITUDE_MIN_DEG) * arcWidthFraction;
  const avail = view.h - view.bottomClearance;
  const top = Math.max(0, (avail - DRAWING_H) / 2);
  return { pivot: { x: view.w / 2, y: top + UPPER_ARM }, amplitude };
}

// 'fallback' mode's own timing (seconds), fixed regardless of bpm -- it
// never has far to travel (bounded by stopFallbackThreshold), so there's no
// need to move fast, and tying it to tempo would make it feel rushed at
// fast tempos and sluggish at slow ones for the same short distance. A
// brief full stop before easing back avoids reversing direction abruptly:
// right up to the moment Stop was pressed, progress was increasing at a
// constant rate (mid-swing); easing back immediately would flip that to a
// same-speed motion in the opposite direction, which reads as a jarring
// snap rather than a settle. Pausing first, then easing from a standstill
// (smoothstep -- zero velocity at both ends) makes the reversal feel
// deliberate instead of abrupt.
const FALLBACK_PAUSE_SEC = 0.08;
const FALLBACK_EASE_SEC = 0.3;

interface PendulumAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  arcWidthFraction: number;
  // Positions the bob on the arm (bobDistance). A prop, not read per frame:
  // it only changes when the tempo does.
  bpm: number;
  // Fraction (0..1) of the current half-swing's travel: pressing Stop
  // before this much has elapsed falls back to the near side instead of
  // continuing on to the far one (see the 'fallback' mode in the frame loop).
  stopFallbackThreshold: number;
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule -- the arm's rotation is written
// straight to the SVG DOM via a ref, bypassing render entirely. Count and
// subdivision aren't drawn here: the frame-level Beat Counter (BeatCounter.tsx)
// shows where in the bar you are, for every animation.
export function PendulumAnimation({
  isPlaying,
  getScheduler,
  arcWidthFraction,
  bpm,
  stopFallbackThreshold,
}: PendulumAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const geom = pendulumGeom(view, arcWidthFraction);
  // The frame loop is keyed only on getScheduler, so it reads the geometry here.
  const geomRef = useRef(geom);
  useEffect(() => {
    geomRef.current = geom;
  });
  const armGroupRef = useRef<SVGGElement | null>(null);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const stopFallbackThresholdRef = useRef(stopFallbackThreshold);
  useEffect(() => {
    stopFallbackThresholdRef.current = stopFallbackThreshold;
  }, [stopFallbackThreshold]);

  // Motion state. Refs, not React state -- they're mutated every frame and
  // must persist across the play/stop cycle (e.g. restSideRef remembers
  // which extreme the pendulum stopped at, for the next Play to resume from).
  const mainSideRef = useRef<1 | -1>(1); // the extreme the current half-swing starts from
  // Where to rest when idle -- -1 (left) so a fresh page load starts the arm
  // resting on the left rather than dead center, which read as visually
  // "stuck"/wrong rather than as a resting metronome. Every subsequent Stop
  // updates this to wherever the swing actually settles.
  const restSideRef = useRef<1 | -1>(-1);
  const lastBeatTimeRef = useRef<number | null>(null);
  // 'continue': Stop was pressed far enough into the swing to just finish it
  // at the normal rate, per the original design. 'fallback': Stop landed
  // early, so instead of a normal-rate swing all the way to the far side
  // (which can feel like a long wait at slow tempos), gently ease back to
  // the near side it just left.
  const stopModeRef = useRef<'none' | 'continue' | 'fallback'>('none');
  const fallbackStartProgressRef = useRef(0);
  const fallbackStartTimeRef = useRef(0);
  const wasPlayingRef = useRef(false);
  // How far through the current beat the swing is (animTiming.ts).
  const beatProgressRef = useRef(new BeatProgress());

  useEffect(() => {
    let rafId: number;
    // Throttled liveness ping for this closure specifically -- CLAUDE.md
    // documents a real bug where this exact `useEffect(..., [getScheduler])`
    // shape (a stable useCallback dependency) let React Fast Refresh skip
    // re-running the effect after a source edit, silently running a STALE
    // closure of `frame` with zero indication anything was wrong. If this
    // heartbeat ever stops updating or keeps reflecting pre-edit values after
    // a save, suspect a stale closure before suspecting the animation logic.
    let lastHeartbeatAt = 0;

    function applyAngle(angleDeg: number) {
      const g = armGroupRef.current;
      const p = geomRef.current.pivot;
      if (g) g.setAttribute('transform', `rotate(${angleDeg} ${p.x} ${p.y})`);
    }

    function restAngle(): number {
      return restSideRef.current * geomRef.current.amplitude;
    }

    function frame() {
      const now = getAudioContext().currentTime;
      const playing = isPlayingRef.current;
      const wasPlaying = wasPlayingRef.current;
      wasPlayingRef.current = playing;

      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[pendulum] frame loop alive, playing=', playing);
      }

      // Idle only counts once the Stop transition itself has been handled:
      // on the very frame Stop is pressed, `playing` is already false but
      // stopModeRef hasn't been armed yet (that happens further down, after
      // beat detection) -- short-circuiting here on `!playing` alone would
      // skip that arming step every single time and strand the pendulum
      // wherever it happened to be.
      if (!playing && !wasPlaying && stopModeRef.current === 'none') {
        applyAngle(restAngle());
        rafId = requestAnimationFrame(frame);
        return;
      }

      const prev = mostRecentBeat(getScheduler, now);
      if (!prev) {
        // No beat yet this session (just pressed Play), or the scheduler
        // was just restarted mid-finish (rapid Stop-then-Play) -- either
        // way there's nothing in-flight to keep finishing.
        stopModeRef.current = 'none';
        lastBeatTimeRef.current = null;
        applyAngle(restAngle());
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (lastBeatTimeRef.current !== prev.time) {
        const isFirstBeatThisSession = lastBeatTimeRef.current === null;
        mainSideRef.current = isFirstBeatThisSession ? restSideRef.current : mainSideRef.current === 1 ? -1 : 1;
        lastBeatTimeRef.current = prev.time;
      }

      const progress = beatProgressRef.current.update(getScheduler, now, prev.time, playing);

      // Falling edge (Stop pressed): decide once, using this frame's
      // up-to-date progress/side (resolved above, after any same-frame beat
      // detection -- deciding from a stale pre-beat value here could
      // mis-pick the mode or destination if Stop lands right on a beat).
      // Little progress into the swing (still close to the side it just
      // left) falls gently back there instead of continuing at the normal
      // rate all the way to the far side, which can feel like a long wait
      // at slow tempos for what was a very recent Stop press.
      if (wasPlaying && !playing) {
        if (progress < stopFallbackThresholdRef.current) {
          stopModeRef.current = 'fallback';
          fallbackStartProgressRef.current = progress;
          fallbackStartTimeRef.current = now;
        } else {
          stopModeRef.current = 'continue';
        }
      }

      if (stopModeRef.current === 'fallback') {
        const startProgress = fallbackStartProgressRef.current;
        const elapsed = now - fallbackStartTimeRef.current;
        const easeElapsed = Math.max(0, elapsed - FALLBACK_PAUSE_SEC);
        const t = Math.min(1, easeElapsed / FALLBACK_EASE_SEC);
        const eased = t * t * (3 - 2 * t); // smoothstep: zero velocity at both ends
        const fallbackProgress = startProgress * (1 - eased);
        const fallbackAngle = mainSideRef.current * shapeAt(geomRef.current.amplitude, fallbackProgress);
        applyAngle(fallbackAngle);
        if (elapsed >= FALLBACK_PAUSE_SEC + FALLBACK_EASE_SEC) {
          stopModeRef.current = 'none';
          restSideRef.current = mainSideRef.current; // fell back to the side it started from -- unchanged
          lastBeatTimeRef.current = null;
        }
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (stopModeRef.current === 'continue' && progress >= 1) {
        stopModeRef.current = 'none';
        mainSideRef.current = mainSideRef.current === 1 ? -1 : 1;
        restSideRef.current = mainSideRef.current;
        lastBeatTimeRef.current = null;
        applyAngle(restAngle());
        rafId = requestAnimationFrame(frame);
        return;
      }

      const angle = mainSideRef.current * shapeAt(geomRef.current.amplitude, progress);
      applyAngle(angle);
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  const { pivot: p } = geom;
  const caseW = CASE_W;
  const caseTop = p.y - CASE_TOP_FROM_PIVOT;
  return (
    <div className="pendulum" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="pendulum__svg" preserveAspectRatio="xMidYMid meet">
        <rect
          x={p.x - caseW / 2}
          y={caseTop}
          width={caseW}
          height={CASE_H}
          rx={CASE_RADIUS}
          className="pendulum__case"
        />
        <line x1={p.x - caseW / 2} y1={p.y} x2={p.x + caseW / 2} y2={p.y} className="pendulum__crossbar" />
        {/* The rotation is written only by the frame loop, which runs before
            the first paint. Drawn upright; rotating about the pivot swings the
            upper arm one way and the counterweight the other, like the real
            thing. */}
        <g ref={armGroupRef}>
          <line x1={p.x} y1={p.y - UPPER_ARM} x2={p.x} y2={p.y + LOWER_ARM} className="pendulum__arm" />
          <rect
            x={p.x - WEIGHT_W / 2}
            y={p.y + LOWER_ARM - WEIGHT_H / 2}
            width={WEIGHT_W}
            height={WEIGHT_H}
            rx={WEIGHT_RADIUS}
            className="pendulum__weight"
          />
          <circle cx={p.x} cy={p.y} r={HUB_R} className="pendulum__hub" />
          {/* Drawn at the pivot and moved up the arm by a CSS translate, so a
              tempo change glides it there (PendulumAnimation.css) instead of
              jumping. A plain translate doesn't depend on transform-origin,
              which iOS Safari gets wrong on SVG (see BeatCounter.tsx). */}
          <circle
            cx={p.x}
            cy={p.y}
            r={BOB_R}
            className="pendulum__bob"
            style={{ transform: `translateY(${-bobDistance(bpm)}px)` }}
          />
        </g>
      </svg>
    </div>
  );
}

// Pure linear sweep: +amplitude at progress 0 -> -amplitude at progress 1.
function shapeAt(amplitudeDeg: number, progress: number): number {
  return amplitudeDeg * (1 - 2 * progress);
}
