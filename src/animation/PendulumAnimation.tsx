import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { mostRecentBeat, subdivisionFractions } from './animTiming';
import './animCommon.css';
import './PendulumAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most --
// see this file's `useEffect(() => {...}, [getScheduler])` comment below
// for why this loop specifically needs one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Geometry. Rod/pivot numbers are unchanged from the original center-relative
// design (per CLAUDE.md-adjacent product direction: arm length/height stays
// fixed, only the arc width is configurable) -- the viewBox is simply widened
// to give the new arc/ticks/count-number elements room to sit beside the
// rod's existing sweep without touching its length.
//
// VU-meter look: the rod's own pivot/base are never actually drawn -- like a
// VU meter's needle mechanism sitting below its visible meter face, the rod
// is only rendered down to SEAM_Y, a static horizontal line standing in for
// the bottom edge of that face. PIVOT.y is derived (not hand-picked) so the
// visible "meter area" -- from the top of the arc down to that seam -- ends
// up vertically centered in the viewBox; if ROD_LEN, the arc/rod radius gap,
// or SEAM_FRACTION ever change, this recenters itself automatically.
// ---------------------------------------------------------------------------
const VIEW_W = 240;
const VIEW_H = 220;
const ROD_LEN = 164;
const ARC_R = ROD_LEN + 8;

// Fraction of ROD_LEN, measured up from the pivot, where the rod's visible
// line stops and the static seam sits -- the bottom 12% of the rod's swing
// (nearest the now-hidden pivot) is never drawn. Was 0.2; lowering it lets
// the meter use more of the Animation Area's height.
const SEAM_FRACTION = 0.12;
const SEAM_DIST_FROM_PIVOT = ROD_LEN * SEAM_FRACTION;

const PIVOT_X = 120;
// (topOfArc + seamY) / 2 === VIEW_H / 2, solved for PIVOT.y -- see the block
// comment above.
const PIVOT_Y = VIEW_H / 2 + (ARC_R + SEAM_DIST_FROM_PIVOT) / 2;
const PIVOT = { x: PIVOT_X, y: PIVOT_Y };

const ROD_TIP_Y = PIVOT.y - ROD_LEN;
const SEAM_Y = PIVOT.y - SEAM_DIST_FROM_PIVOT;
// How far the seam's ends sit in from the viewBox's left/right edges.
const SEAM_INSET_X = 30;

// A small fixed end-cap, not a real metronome's sliding tempo weight --
// static and non-interactive, so it never reads as a second way to set
// BPM alongside the main dial.
const BOB_RADIUS = 3;

// The needle tapers like a VU meter's: this half-width at the (hidden)
// pivot, narrowing to NEEDLE_TIP_HALF_W at the tip.
const NEEDLE_BASE_HALF_W = 5;
const NEEDLE_TIP_HALF_W = 1.25;
const NEEDLE_D =
  `M ${PIVOT_X - NEEDLE_BASE_HALF_W} ${PIVOT_Y} ` +
  `L ${PIVOT_X - NEEDLE_TIP_HALF_W} ${PIVOT_Y - ROD_LEN} ` +
  `L ${PIVOT_X + NEEDLE_TIP_HALF_W} ${PIVOT_Y - ROD_LEN} ` +
  `L ${PIVOT_X + NEEDLE_BASE_HALF_W} ${PIVOT_Y} Z`;

const TICK_DEPTH = 10;
const NUM_GAP = 14;
const NUM_RADIUS = ARC_R + TICK_DEPTH + NUM_GAP;

// Arc Width (Settings > Advanced) is a 0..1 fraction mapped into this degree
// range -- it's also literally the pendulum's swing amplitude, so the ticks
// always sit exactly where the rod tip reaches.
const AMPLITUDE_MIN_DEG = 12;
const AMPLITUDE_MAX_DEG = 30;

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
  showArc: boolean;
  arcWidthFraction: number;
  subdivision: SubdivisionValue;
  swing: boolean;
  // Fraction (0..1) of the current half-swing's travel: pressing Stop
  // before this much has elapsed falls back to the near side instead of
  // continuing on to the far one (see the 'fallback' mode in the frame loop).
  stopFallbackThreshold: number;
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule -- rod rotation and the
// count-number text are written straight to the SVG DOM via refs, bypassing
// render entirely. The bob is a small static end-cap (not interactive, not
// tempo-linked), and the arc and tick marks are purely static reference
// lines (no per-beat lighting) built once by a separate geometry effect
// keyed off the props that shape them. The only things driven by React
// props are structural (arc visibility, tick geometry, which pattern to
// draw boundaries for) and change rarely, never per-frame.
export function PendulumAnimation({
  isPlaying,
  getScheduler,
  showArc,
  arcWidthFraction,
  subdivision,
  swing,
  stopFallbackThreshold,
}: PendulumAnimationProps) {
  const rodGroupRef = useRef<SVGGElement | null>(null);
  const arcPathRef = useRef<SVGPathElement | null>(null);
  const facePathRef = useRef<SVGPathElement | null>(null);
  const endTickLeftRef = useRef<SVGLineElement | null>(null);
  const endTickRightRef = useRef<SVGLineElement | null>(null);
  const subTicksGroupRef = useRef<SVGGElement | null>(null);
  const numLeftRef = useRef<SVGTextElement | null>(null);
  const numRightRef = useRef<SVGTextElement | null>(null);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const stopFallbackThresholdRef = useRef(stopFallbackThreshold);
  useEffect(() => {
    stopFallbackThresholdRef.current = stopFallbackThreshold;
  }, [stopFallbackThreshold]);

  const amplitudeDegRef = useRef((AMPLITUDE_MIN_DEG + AMPLITUDE_MAX_DEG) / 2);

  // Motion state. Refs, not React state -- they're mutated every frame and
  // must persist across the play/stop cycle (e.g. restSideRef remembers
  // which extreme the pendulum stopped at, for the next Play to resume from).
  const mainSideRef = useRef<1 | -1>(1); // the extreme the current half-swing starts from
  // Where to rest when idle -- -1 (left) so a fresh page load starts the rod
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

  // Rebuild static geometry (arc path, end ticks, subdivision ticks, count
  // label positions) whenever the shape of what's being drawn changes.
  // This never runs per-frame -- these props change only on user action.
  useEffect(() => {
    const amplitude = AMPLITUDE_MIN_DEG + (AMPLITUDE_MAX_DEG - AMPLITUDE_MIN_DEG) * arcWidthFraction;
    amplitudeDegRef.current = amplitude;

    const arcPath = arcPathRef.current;
    const facePath = facePathRef.current;
    const endTickLeft = endTickLeftRef.current;
    const endTickRight = endTickRightRef.current;
    const subTicksGroup = subTicksGroupRef.current;
    const numLeft = numLeftRef.current;
    const numRight = numRightRef.current;
    if (!arcPath || !facePath || !endTickLeft || !endTickRight || !subTicksGroup || !numLeft || !numRight) return;

    arcPath.setAttribute('d', arcPathD(amplitude));
    facePath.setAttribute('d', facePathD(amplitude));
    setLine(endTickLeft, armPoint(-amplitude, ARC_R), armPoint(-amplitude, ARC_R + TICK_DEPTH));
    setLine(endTickRight, armPoint(amplitude, ARC_R), armPoint(amplitude, ARC_R + TICK_DEPTH));

    const nl = armPoint(-amplitude, NUM_RADIUS);
    numLeft.setAttribute('x', String(nl.x));
    numLeft.setAttribute('y', String(nl.y));
    const nr = armPoint(amplitude, NUM_RADIUS);
    numRight.setAttribute('x', String(nr.x));
    numRight.setAttribute('y', String(nr.y));

    // Static reference lines only -- these never light up, so there's no
    // need to track which element belongs to which boundary/direction,
    // just draw the right physical tick marks and leave them alone.
    subTicksGroup.innerHTML = '';
    const fractions = subdivisionFractions(subdivision, swing);
    const EPS = 1e-6;
    fractions.forEach((f) => {
      const anglePlus = shapeAt(amplitude, f);
      makeTickLine(subTicksGroup, anglePlus);
      const mirrorFrac = 1 - f;
      const hasMirror = fractions.some((g) => Math.abs(g - mirrorFrac) < EPS);
      if (!hasMirror) {
        // Swing: the two directions cross this boundary at genuinely
        // different physical angles, so each needs its own tick. Without
        // swing, the mirrored boundary's own tick already sits at the right
        // spot for the reverse direction, so no second line is needed.
        makeTickLine(subTicksGroup, -anglePlus);
      }
    });
  }, [arcWidthFraction, subdivision, swing]);

  useEffect(() => {
    let rafId: number;
    // Throttled liveness ping for this closure specifically -- CLAUDE.md
    // documents a real bug where this exact `useEffect(..., [getScheduler])`
    // shape (a stable useCallback dependency) let React Fast Refresh skip
    // re-running the effect after a source edit, silently running a STALE
    // closure of `frame` with zero indication anything was wrong (cost real
    // debugging time on this file's predecessor, FallingNotesAnimation.tsx).
    // If this heartbeat ever stops updating or keeps reflecting pre-edit
    // values after a save, suspect a stale closure before suspecting the
    // animation logic itself -- see also `debug`'s own module comment.
    let lastHeartbeatAt = 0;

    function applyAngle(angleDeg: number) {
      const g = rodGroupRef.current;
      if (g) g.setAttribute('transform', `rotate(${angleDeg} ${PIVOT.x} ${PIVOT.y})`);
    }

    function showBeatIndicators(countPosition: number | null) {
      const isRight = mainSideRef.current === 1;
      const label = countPosition != null ? String(countPosition) : '';
      const numLeft = numLeftRef.current;
      const numRight = numRightRef.current;
      const isDownbeat = countPosition === 1;
      if (numLeft) {
        numLeft.textContent = !isRight ? label : '';
        numLeft.classList.toggle('anim-count-num--on', !isRight && label !== '');
        numLeft.classList.toggle('anim-count-num--downbeat', isDownbeat);
      }
      if (numRight) {
        numRight.textContent = isRight ? label : '';
        numRight.classList.toggle('anim-count-num--on', isRight && label !== '');
        numRight.classList.toggle('anim-count-num--downbeat', isDownbeat);
      }
    }

    function hideBeatIndicators() {
      if (numLeftRef.current) {
        numLeftRef.current.textContent = '';
        numLeftRef.current.classList.remove('anim-count-num--on');
      }
      if (numRightRef.current) {
        numRightRef.current.textContent = '';
        numRightRef.current.classList.remove('anim-count-num--on');
      }
    }

    function restAngle(): number {
      return restSideRef.current * amplitudeDegRef.current;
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
        showBeatIndicators(prev.countPosition);
      }

      const secondsPerBeat = 60 / scheduler.getBpm();
      const rawProgress = (now - prev.time) / secondsPerBeat;
      const progress = Math.min(1, Math.max(0, rawProgress));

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
        applyAngle(mainSideRef.current * shapeAt(amplitudeDegRef.current, fallbackProgress));
        if (elapsed >= FALLBACK_PAUSE_SEC + FALLBACK_EASE_SEC) {
          stopModeRef.current = 'none';
          restSideRef.current = mainSideRef.current; // fell back to the side it started from -- unchanged
          lastBeatTimeRef.current = null;
          hideBeatIndicators();
        }
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (stopModeRef.current === 'continue' && progress >= 1) {
        stopModeRef.current = 'none';
        mainSideRef.current = mainSideRef.current === 1 ? -1 : 1;
        restSideRef.current = mainSideRef.current;
        lastBeatTimeRef.current = null;
        hideBeatIndicators();
        applyAngle(restAngle());
        rafId = requestAnimationFrame(frame);
        return;
      }

      applyAngle(mainSideRef.current * shapeAt(amplitudeDegRef.current, progress));
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="pendulum">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="pendulum__svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* Rooted on a non-rotating ancestor (see the <g> below) so this
              stays fixed in screen space regardless of the rod's rotation --
              a rigid rotating rod's near-pivot end doesn't stay at a
              constant height as it swings (basic trig: y = r*cos(angle)
              moves as angle changes), so without this clip the rod's cut-off
              end visibly drifts a few pixels below the seam at wide swing
              angles instead of staying flush with it. */}
          <clipPath id="pendulum-rod-clip" clipPathUnits="userSpaceOnUse">
            <rect x={0} y={0} width={VIEW_W} height={SEAM_Y} />
          </clipPath>
        </defs>

        <g className={showArc ? 'pendulum__arc-group' : 'pendulum__arc-group pendulum__arc-group--hidden'}>
          <path ref={facePathRef} className="pendulum__face" />
          <path ref={arcPathRef} className="pendulum__arc" />
          <line ref={endTickLeftRef} className="pendulum__end-tick" />
          <line ref={endTickRightRef} className="pendulum__end-tick" />
          <g ref={subTicksGroupRef} />
        </g>

        <text ref={numLeftRef} textAnchor="middle" dominantBaseline="middle" className="anim-count-num" />
        <text ref={numRightRef} textAnchor="middle" dominantBaseline="middle" className="anim-count-num" />

        {/* The clip lives on this non-rotating wrapper, not on rodGroupRef
            itself -- a clip-path on a rotated element is interpreted in
            that same element's (rotated) coordinate space, which would
            rotate the clip rect right along with the rod and defeat the
            whole point. */}
        <g clipPath="url(#pendulum-rod-clip)">
          <g ref={rodGroupRef} transform={`rotate(0 ${PIVOT.x} ${PIVOT.y})`}>
            <path d={NEEDLE_D} className="pendulum__rod" />
            <circle cx={PIVOT.x} cy={ROD_TIP_Y} r={BOB_RADIUS} className="pendulum__bob" />
          </g>
        </g>

        {/* Static -- doesn't rotate with the rod. Stands in for a VU meter's
            face plate bottom edge; the rod's own pivot mechanism is never
            drawn, as if it were hidden below this seam. */}
        <line
          x1={SEAM_INSET_X}
          y1={SEAM_Y}
          x2={VIEW_W - SEAM_INSET_X}
          y2={SEAM_Y}
          className="pendulum__seam"
        />
      </svg>
    </div>
  );
}

// Single arm rooted at the bottom pivot, pointing up -- angleDeg follows the
// same sign convention as the rod's `rotate()` transform (positive = toward
// the right), so tick/label positions computed here always line up with
// where the rotated rod actually swings.
function armPoint(angleDeg: number, r: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: PIVOT.x + r * Math.sin(rad), y: PIVOT.y - r * Math.cos(rad) };
}

function arcPathD(amplitudeDeg: number): string {
  const p0 = armPoint(-amplitudeDeg, ARC_R);
  const p1 = armPoint(amplitudeDeg, ARC_R);
  return `M ${p0.x} ${p0.y} A ${ARC_R} ${ARC_R} 0 0 1 ${p1.x} ${p1.y}`;
}

// The meter face: the fan the needle sweeps, from the arc down to the seam
// (where the two extreme needle angles cross the seam line).
function facePathD(amplitudeDeg: number): string {
  const seamR = SEAM_DIST_FROM_PIVOT / Math.cos((amplitudeDeg * Math.PI) / 180);
  const s0 = armPoint(-amplitudeDeg, seamR);
  const s1 = armPoint(amplitudeDeg, seamR);
  const a0 = armPoint(-amplitudeDeg, ARC_R);
  const a1 = armPoint(amplitudeDeg, ARC_R);
  return `M ${s0.x} ${s0.y} L ${a0.x} ${a0.y} A ${ARC_R} ${ARC_R} 0 0 1 ${a1.x} ${a1.y} L ${s1.x} ${s1.y} Z`;
}

// Pure linear sweep: +amplitude at progress 0 -> -amplitude at progress 1.
// Matches docs/animations/bottom_pivot_prototype_v7.html's motion exactly,
// in place of the previous easeInOutSine.
function shapeAt(amplitudeDeg: number, progress: number): number {
  return amplitudeDeg * (1 - 2 * progress);
}

function setLine(el: SVGLineElement, p0: { x: number; y: number }, p1: { x: number; y: number }): void {
  el.setAttribute('x1', String(p0.x));
  el.setAttribute('y1', String(p0.y));
  el.setAttribute('x2', String(p1.x));
  el.setAttribute('y2', String(p1.y));
}

function makeTickLine(group: SVGGElement, angleDeg: number): SVGLineElement {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('class', 'pendulum__sub-tick');
  setLine(line, armPoint(angleDeg, ARC_R), armPoint(angleDeg, ARC_R + TICK_DEPTH));
  group.appendChild(line);
  return line;
}
