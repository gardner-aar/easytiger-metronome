import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler } from '../audio/scheduler';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { beatProgress, mostRecentBeat } from './animTiming';
import './animCommon.css';
import './PendulumAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most --
// see this file's `useEffect(() => {...}, [getScheduler])` comment below
// for why this loop specifically needs one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Geometry: an abstract mechanical metronome, loosely a Wittner Taktell
// super-mini (2026-09-26, replacing the VU-meter needle). A rounded case with
// a crossbar partway down; the arm pivots on the crossbar, its long upper part
// poking out of the case top at the extremes and carrying a fixed round
// "thumb" (a real metronome's sliding tempo weight -- here it never moves, so
// it can't read as a second way to set BPM), its short lower part ending in a
// counterweight inside the case below the crossbar.
//
// All in viewBox units, in a design box DESIGN_H tall; the view is at least
// 240x220 (animLayout.ts), and the drawing is centered in whatever height the
// view has above the page dots. The case's width follows the swing: just wide
// enough that the counterweight never touches the walls.
// ---------------------------------------------------------------------------
const CASE_H = 140;
const CASE_RADIUS = 14;
// The crossbar (and pivot), as a fraction of the case height from its top.
const PIVOT_FRACTION = 0.62;
const UPPER_ARM = 116; // pivot to the arm's top end
const THUMB_DIST = 78; // pivot to the thumb's center
const THUMB_R = 11;
const LOWER_ARM = 36; // pivot to the counterweight's center
const WEIGHT_W = 26;
const WEIGHT_H = 16;
const WEIGHT_RADIUS = 5;
// Clearance between the counterweight's widest swing and the case wall.
const WALL_GAP = 7;
const MIN_CASE_W = 72;

const CASE_TOP_FROM_PIVOT = CASE_H * PIVOT_FRACTION;
const CASE_BOTTOM_FROM_PIVOT = CASE_H - CASE_TOP_FROM_PIVOT;
// From the arm's top end (upright) down to the case bottom.
const DESIGN_H = UPPER_ARM + CASE_BOTTOM_FROM_PIVOT;

// Arc Width (Settings > Advanced) is a 0..1 fraction mapped into this degree
// range -- the arm's swing amplitude. Narrower than the VU meter's needle
// range: the arm is long, and past ~26 degrees the case gets squat.
const AMPLITUDE_MIN_DEG = 12;
const AMPLITUDE_MAX_DEG = 26;

// Where the metronome sits for one view and swing. Rebuilt only on resize or
// an Arc Width change; the frame loop reads it through a ref.
interface PendulumGeom {
  pivot: { x: number; y: number };
  amplitude: number;
  caseW: number;
}

function pendulumGeom(view: AnimView, arcWidthFraction: number): PendulumGeom {
  const amplitude = AMPLITUDE_MIN_DEG + (AMPLITUDE_MAX_DEG - AMPLITUDE_MIN_DEG) * arcWidthFraction;
  const rad = (amplitude * Math.PI) / 180;
  // The counterweight's outer bottom corner is its farthest point sideways.
  const reach = LOWER_ARM * Math.sin(rad) + (WEIGHT_W / 2) * Math.cos(rad) + (WEIGHT_H / 2) * Math.sin(rad);
  const caseW = Math.max(MIN_CASE_W, 2 * (reach + WALL_GAP));
  const avail = view.h - view.dotsClearance;
  const top = Math.max(0, (avail - DESIGN_H) / 2);
  return { pivot: { x: view.w / 2, y: top + UPPER_ARM }, amplitude, caseW };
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
export function PendulumAnimation({ isPlaying, getScheduler, arcWidthFraction, stopFallbackThreshold }: PendulumAnimationProps) {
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
      const scheduler = getScheduler();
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

      const progress = beatProgress(now, prev.time, scheduler.getBpm());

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

  const { pivot: p, caseW } = geom;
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
          <circle cx={p.x} cy={p.y - THUMB_DIST} r={THUMB_R} className="pendulum__thumb" />
          <rect
            x={p.x - WEIGHT_W / 2}
            y={p.y + LOWER_ARM - WEIGHT_H / 2}
            width={WEIGHT_W}
            height={WEIGHT_H}
            rx={WEIGHT_RADIUS}
            className="pendulum__weight"
          />
          <circle cx={p.x} cy={p.y} r={3} className="pendulum__hub" />
        </g>
      </svg>
    </div>
  );
}

// Pure linear sweep: +amplitude at progress 0 -> -amplitude at progress 1.
function shapeAt(amplitudeDeg: number, progress: number): number {
  return amplitudeDeg * (1 - 2 * progress);
}
