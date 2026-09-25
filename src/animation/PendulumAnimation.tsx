import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { BASE_W, useAnimView, type AnimView } from './animLayout';
import { beatProgress, CLICK_FLASH_SEC, mostRecentBeat, mostRecentSlice, subdivisionFractions } from './animTiming';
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
// is only rendered down to the seam, a static horizontal line standing in for
// the bottom edge of that face. The pivot's y is derived (not hand-picked) so the
// visible "meter area" -- from the top of the arc down to that seam -- ends
// up vertically centered in the viewBox; if ROD_LEN, the arc/rod radius gap,
// or SEAM_FRACTION ever change, this recenters itself automatically.
//
// The viewBox follows the frame's shape (animLayout.ts), so the pivot and the
// swing's width come from the view (pendulumGeom).
// ---------------------------------------------------------------------------
const ROD_LEN = 164;
const ARC_R = ROD_LEN + 8;

// Fraction of ROD_LEN, measured up from the pivot, where the rod's visible
// line stops and the static seam sits -- the bottom 12% of the rod's swing
// (nearest the now-hidden pivot) is never drawn. Was 0.2; lowering it lets
// the meter use more of the Animation Area's height.
const SEAM_FRACTION = 0.12;
const SEAM_DIST_FROM_PIVOT = ROD_LEN * SEAM_FRACTION;

// How far the seam's ends reach past the arc's ends at the widest Arc Width.
const SEAM_OVERHANG_X = 4;

// A small fixed end-cap, not a real metronome's sliding tempo weight --
// static and non-interactive, so it never reads as a second way to set
// BPM alongside the main dial.
const BOB_RADIUS = 3;

// The needle tapers like a VU meter's: this half-width at the (hidden)
// pivot, narrowing to NEEDLE_TIP_HALF_W at the tip.
const NEEDLE_BASE_HALF_W = 5;
const NEEDLE_TIP_HALF_W = 1.25;

const TICK_DEPTH = 10;

// Count pips: one small dot per beat of the bar in a row above the arc, the
// current beat's lit -- the Pendulum only has two sides, so without these the
// number beside the arc is the only way to tell where in the bar you are.
// PIP_ABOVE_ARC is from the arc's top down to the pips' centers (12 in the
// 240x220 design box), so on a taller frame they stay with the arc.
const PIP_ABOVE_ARC = 22;
const PIP_GAP = 13;
const PIP_R = 3.5;
const PIP_LIT_R = 5;
const NUM_GAP = 14;
const NUM_RADIUS = ARC_R + TICK_DEPTH + NUM_GAP;

// Arc Width (Settings > Advanced) is a 0..1 fraction mapped into this degree
// range -- it's also literally the pendulum's swing amplitude, so the ticks
// always sit exactly where the rod tip reaches. The range is for the 240-wide
// design box; a wider frame scales it up (pendulumGeom's ampScale).
const AMPLITUDE_MIN_DEG = 12;
const AMPLITUDE_MAX_DEG = 30;
// The pendulum's height is fixed by the view's (the rod length), so on a wide
// frame the only way to use the extra width is a wider swing: the range grows
// until the count number beside the arc's end would get within
// NUM_EDGE_MARGIN of the side, capped at this multiple. Never below 1, so a
// narrow frame looks exactly like the design box.
const MAX_AMP_SCALE = 1.6;
const NUM_EDGE_MARGIN = 16;

// Where the pendulum sits, and how wide it swings, for one view. Rebuilt only
// on resize; the frame loop reads it through a ref.
interface PendulumGeom {
  pivot: { x: number; y: number };
  // Multiplies the Arc Width degree range (see MAX_AMP_SCALE).
  ampScale: number;
  seamY: number;
  seamHalfW: number;
}

function numReach(w: number): number {
  const s = (w / 2 - NUM_EDGE_MARGIN) / NUM_RADIUS;
  return s >= 1 ? 90 : (Math.asin(s) * 180) / Math.PI;
}

function pendulumGeom(view: AnimView): PendulumGeom {
  // (topOfArc + seamY) / 2 === view.h / 2, solved for the pivot's y -- see
  // the block comment above.
  const pivot = { x: view.w / 2, y: view.h / 2 + (ARC_R + SEAM_DIST_FROM_PIVOT) / 2 };
  const ampScale = Math.min(MAX_AMP_SCALE, Math.max(1, numReach(view.w) / numReach(BASE_W)));
  const maxRad = (AMPLITUDE_MAX_DEG * ampScale * Math.PI) / 180;
  return {
    pivot,
    ampScale,
    seamY: pivot.y - SEAM_DIST_FROM_PIVOT,
    seamHalfW: ARC_R * Math.sin(maxRad) + SEAM_OVERHANG_X,
  };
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
  showArc: boolean;
  arcWidthFraction: number;
  count: CountValue;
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
// tempo-linked). The arc, ticks and count pips are built by separate
// geometry effects keyed off the props that shape them; the frame loop only
// lights them (updateLayers) and redraws the progress wedge. The only things
// driven by React props are structural (arc visibility, tick geometry, which
// pattern to draw boundaries for, how many pips) and change rarely, never
// per-frame.
export function PendulumAnimation({
  isPlaying,
  getScheduler,
  showArc,
  arcWidthFraction,
  count,
  subdivision,
  swing,
  stopFallbackThreshold,
}: PendulumAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const geom = pendulumGeom(view);
  // The frame loop is keyed only on getScheduler, so it reads the pivot here.
  const geomRef = useRef(geom);
  useEffect(() => {
    geomRef.current = geom;
  });
  const rodGroupRef = useRef<SVGGElement | null>(null);
  const arcPathRef = useRef<SVGPathElement | null>(null);
  const facePathRef = useRef<SVGPathElement | null>(null);
  const endTickLeftRef = useRef<SVGLineElement | null>(null);
  const endTickRightRef = useRef<SVGLineElement | null>(null);
  const subTicksGroupRef = useRef<SVGGElement | null>(null);
  const wedgeRef = useRef<SVGPathElement | null>(null);
  const pipGroupRef = useRef<SVGGElement | null>(null);
  // Built by the geometry effects, read by the frame loop to light the tick
  // the needle just crossed and the current beat's pip.
  const subTicksRef = useRef<{ angle: number; el: SVGLineElement }[]>([]);
  const pipsRef = useRef<SVGCircleElement[]>([]);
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
    const g = pendulumGeom(view);
    const amplitude = (AMPLITUDE_MIN_DEG + (AMPLITUDE_MAX_DEG - AMPLITUDE_MIN_DEG) * arcWidthFraction) * g.ampScale;
    amplitudeDegRef.current = amplitude;
    const p = g.pivot;

    const arcPath = arcPathRef.current;
    const facePath = facePathRef.current;
    const endTickLeft = endTickLeftRef.current;
    const endTickRight = endTickRightRef.current;
    const subTicksGroup = subTicksGroupRef.current;
    const numLeft = numLeftRef.current;
    const numRight = numRightRef.current;
    if (!arcPath || !facePath || !endTickLeft || !endTickRight || !subTicksGroup || !numLeft || !numRight) return;

    arcPath.setAttribute('d', arcPathD(p, amplitude));
    facePath.setAttribute('d', facePathD(p, amplitude));
    setLine(endTickLeft, armPoint(p, -amplitude, ARC_R), armPoint(p, -amplitude, ARC_R + TICK_DEPTH));
    setLine(endTickRight, armPoint(p, amplitude, ARC_R), armPoint(p, amplitude, ARC_R + TICK_DEPTH));

    const nl = armPoint(p, -amplitude, NUM_RADIUS);
    numLeft.setAttribute('x', String(nl.x));
    numLeft.setAttribute('y', String(nl.y));
    const nr = armPoint(p, amplitude, NUM_RADIUS);
    numRight.setAttribute('x', String(nr.x));
    numRight.setAttribute('y', String(nr.y));

    // One tick per physical angle; the frame loop finds the one to light by
    // angle (updateLayers), so it doesn't matter which direction or boundary
    // a tick was made for.
    subTicksGroup.innerHTML = '';
    const ticks: { angle: number; el: SVGLineElement }[] = [];
    const fractions = subdivisionFractions(subdivision, swing);
    fractions.forEach((f) => {
      const anglePlus = shapeAt(amplitude, f);
      ticks.push({ angle: anglePlus, el: makeTickLine(subTicksGroup, p, anglePlus) });
      const mirrorFrac = 1 - f;
      const hasMirror = fractions.some((g) => Math.abs(g - mirrorFrac) < ANGLE_EPS);
      if (!hasMirror) {
        // Swing: the two directions cross this boundary at genuinely
        // different physical angles, so each needs its own tick. Without
        // swing, the mirrored boundary's own tick already sits at the right
        // spot for the reverse direction, so no second line is needed.
        ticks.push({ angle: -anglePlus, el: makeTickLine(subTicksGroup, p, -anglePlus) });
      }
    });
    subTicksRef.current = ticks;
  }, [view, arcWidthFraction, subdivision, swing]);

  // Count pips (see PIP_ABOVE_ARC). Count=Off has no bar, so no pips. Pip 1 is the
  // downbeat, marked in its hue at rest like Box-Dots' box 1.
  useEffect(() => {
    const group = pipGroupRef.current;
    if (!group) return;
    group.innerHTML = '';
    const pips: SVGCircleElement[] = [];
    const n = count ?? 0;
    for (let i = 0; i < n; i++) {
      const pip = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      pip.setAttribute('cx', String(view.w / 2 + (i - (n - 1) / 2) * PIP_GAP));
      pip.setAttribute('cy', String(pendulumGeom(view).pivot.y - ARC_R - PIP_ABOVE_ARC));
      pip.setAttribute('r', String(PIP_R));
      pip.setAttribute('class', i === 0 ? 'pendulum__pip pendulum__pip--downbeat' : 'pendulum__pip');
      group.appendChild(pip);
      pips.push(pip);
    }
    pipsRef.current = pips;
  }, [view, count]);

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
      const p = geomRef.current.pivot;
      if (g) g.setAttribute('transform', `rotate(${angleDeg} ${p.x} ${p.y})`);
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

    // The teaching layers, redrawn every frame from the audio clock: the
    // progress wedge (the face filling behind the needle, from the extreme
    // it left to where it is now), the tick that just clicked (a
    // subdivision tick the needle crossed, or the end tick it's leaving on
    // the beat), and the current beat's pip. `beat` null clears them all;
    // `live` false (a Stop still finishing) keeps only the wedge.
    function updateLayers(beat: ScheduledBeat | null, angleDeg: number, now: number, live: boolean) {
      const wedge = wedgeRef.current;
      const amplitude = amplitudeDegRef.current;
      const side = mainSideRef.current;
      if (wedge) {
        wedge.setAttribute('d', beat ? wedgePathD(geomRef.current.pivot, side * amplitude, angleDeg) : '');
        wedge.classList.toggle('pendulum__wedge--downbeat', beat?.countPosition === 1);
      }

      let litTick: SVGLineElement | null = null;
      let litIsDownbeat = false;
      if (beat && live) {
        const slice = mostRecentSlice(getScheduler, now);
        if (slice && slice.time >= beat.time && now - slice.time < CLICK_FLASH_SEC) {
          if (slice.subIndex === 0) {
            litTick = side === 1 ? endTickRightRef.current : endTickLeftRef.current;
            litIsDownbeat = beat.countPosition === 1;
          } else {
            const f = subdivisionFractions(beat.subdivision, beat.swing)[slice.subIndex - 1];
            const angle = f === undefined ? NaN : side * shapeAt(amplitude, f);
            litTick = subTicksRef.current.find((t) => Math.abs(t.angle - angle) < ANGLE_EPS)?.el ?? null;
          }
        }
      }
      for (const el of [endTickLeftRef.current, endTickRightRef.current, ...subTicksRef.current.map((t) => t.el)]) {
        if (!el) continue;
        el.classList.toggle('pendulum__tick--lit', el === litTick);
        el.classList.toggle('pendulum__tick--downbeat', el === litTick && litIsDownbeat);
      }

      const litPip = beat && live && beat.countPosition != null ? beat.countPosition - 1 : -1;
      pipsRef.current.forEach((pip, i) => {
        const lit = i === litPip;
        if (pip.classList.contains('pendulum__pip--lit') !== lit) {
          pip.classList.toggle('pendulum__pip--lit', lit);
          pip.setAttribute('r', String(lit ? PIP_LIT_R : PIP_R));
        }
      });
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
        updateLayers(null, 0, now, false);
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
        updateLayers(null, 0, now, false);
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (lastBeatTimeRef.current !== prev.time) {
        const isFirstBeatThisSession = lastBeatTimeRef.current === null;
        mainSideRef.current = isFirstBeatThisSession ? restSideRef.current : mainSideRef.current === 1 ? -1 : 1;
        lastBeatTimeRef.current = prev.time;
        showBeatIndicators(prev.countPosition);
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
        const fallbackAngle = mainSideRef.current * shapeAt(amplitudeDegRef.current, fallbackProgress);
        applyAngle(fallbackAngle);
        updateLayers(prev, fallbackAngle, now, false);
        if (elapsed >= FALLBACK_PAUSE_SEC + FALLBACK_EASE_SEC) {
          stopModeRef.current = 'none';
          restSideRef.current = mainSideRef.current; // fell back to the side it started from -- unchanged
          lastBeatTimeRef.current = null;
          hideBeatIndicators();
          updateLayers(null, 0, now, false);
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
        updateLayers(null, 0, now, false);
        rafId = requestAnimationFrame(frame);
        return;
      }

      const angle = mainSideRef.current * shapeAt(amplitudeDegRef.current, progress);
      applyAngle(angle);
      updateLayers(prev, angle, now, playing);
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="pendulum" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="pendulum__svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* Rooted on a non-rotating ancestor (see the <g> below) so this
              stays fixed in screen space regardless of the rod's rotation --
              a rigid rotating rod's near-pivot end doesn't stay at a
              constant height as it swings (basic trig: y = r*cos(angle)
              moves as angle changes), so without this clip the rod's cut-off
              end visibly drifts a few pixels below the seam at wide swing
              angles instead of staying flush with it. */}
          <clipPath id="pendulum-rod-clip" clipPathUnits="userSpaceOnUse">
            <rect x={0} y={0} width={view.w} height={geom.seamY} />
          </clipPath>
        </defs>

        <g className={showArc ? 'pendulum__arc-group' : 'pendulum__arc-group pendulum__arc-group--hidden'}>
          <path ref={facePathRef} className="pendulum__face" />
          <path ref={wedgeRef} className="pendulum__wedge" />
          <path ref={arcPathRef} className="pendulum__arc" />
          <line ref={endTickLeftRef} className="pendulum__end-tick" />
          <line ref={endTickRightRef} className="pendulum__end-tick" />
          <g ref={subTicksGroupRef} />
        </g>

        <g ref={pipGroupRef} />

        <text ref={numLeftRef} textAnchor="middle" dominantBaseline="middle" className="anim-count-num" />
        <text ref={numRightRef} textAnchor="middle" dominantBaseline="middle" className="anim-count-num" />

        {/* The clip lives on this non-rotating wrapper, not on rodGroupRef
            itself -- a clip-path on a rotated element is interpreted in
            that same element's (rotated) coordinate space, which would
            rotate the clip rect right along with the rod and defeat the
            whole point. */}
        <g clipPath="url(#pendulum-rod-clip)">
          {/* The rotation is written only by the frame loop, which runs
              before the first paint. */}
          <g ref={rodGroupRef}>
            <path d={needlePathD(geom.pivot)} className="pendulum__rod" />
            <circle cx={geom.pivot.x} cy={geom.pivot.y - ROD_LEN} r={BOB_RADIUS} className="pendulum__bob" />
          </g>
        </g>

        {/* Static -- doesn't rotate with the rod. Stands in for a VU meter's
            face plate bottom edge; the rod's own pivot mechanism is never
            drawn, as if it were hidden below this seam. */}
        <line
          x1={geom.pivot.x - geom.seamHalfW}
          y1={geom.seamY}
          x2={geom.pivot.x + geom.seamHalfW}
          y2={geom.seamY}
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
type Point = { x: number; y: number };

function armPoint(pivot: Point, angleDeg: number, r: number): Point {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: pivot.x + r * Math.sin(rad), y: pivot.y - r * Math.cos(rad) };
}

// The needle, pointing straight up from the pivot (the frame loop rotates it).
function needlePathD(p: Point): string {
  return (
    `M ${p.x - NEEDLE_BASE_HALF_W} ${p.y} ` +
    `L ${p.x - NEEDLE_TIP_HALF_W} ${p.y - ROD_LEN} ` +
    `L ${p.x + NEEDLE_TIP_HALF_W} ${p.y - ROD_LEN} ` +
    `L ${p.x + NEEDLE_BASE_HALF_W} ${p.y} Z`
  );
}

function arcPathD(pivot: Point, amplitudeDeg: number): string {
  const p0 = armPoint(pivot, -amplitudeDeg, ARC_R);
  const p1 = armPoint(pivot, amplitudeDeg, ARC_R);
  return `M ${p0.x} ${p0.y} A ${ARC_R} ${ARC_R} 0 0 1 ${p1.x} ${p1.y}`;
}

// The meter face: the fan the needle sweeps, from the arc down to the seam
// (where the two extreme needle angles cross the seam line).
function facePathD(pivot: Point, amplitudeDeg: number): string {
  const seamR = SEAM_DIST_FROM_PIVOT / Math.cos((amplitudeDeg * Math.PI) / 180);
  const s0 = armPoint(pivot, -amplitudeDeg, seamR);
  const s1 = armPoint(pivot, amplitudeDeg, seamR);
  const a0 = armPoint(pivot, -amplitudeDeg, ARC_R);
  const a1 = armPoint(pivot, amplitudeDeg, ARC_R);
  return `M ${s0.x} ${s0.y} L ${a0.x} ${a0.y} A ${ARC_R} ${ARC_R} 0 0 1 ${a1.x} ${a1.y} L ${s1.x} ${s1.y} Z`;
}

// The progress wedge: the part of the face between two needle angles, from
// the arc down to the seam -- facePathD's shape, for any span.
function wedgePathD(pivot: Point, fromDeg: number, toDeg: number): string {
  const seamAt = (deg: number) => armPoint(pivot, deg, SEAM_DIST_FROM_PIVOT / Math.cos((deg * Math.PI) / 180));
  const s0 = seamAt(fromDeg);
  const s1 = seamAt(toDeg);
  const a0 = armPoint(pivot, fromDeg, ARC_R);
  const a1 = armPoint(pivot, toDeg, ARC_R);
  const sweep = toDeg > fromDeg ? 1 : 0;
  return `M ${s0.x} ${s0.y} L ${a0.x} ${a0.y} A ${ARC_R} ${ARC_R} 0 0 ${sweep} ${a1.x} ${a1.y} L ${s1.x} ${s1.y} Z`;
}

// Tick angles are compared with this tolerance (they're recomputed from the
// same fractions, so only float noise separates equal ones).
const ANGLE_EPS = 1e-6;

// Pure linear sweep: +amplitude at progress 0 -> -amplitude at progress 1.
// Matches docs/animations/bottom_pivot_prototype_v7.html's motion exactly,
// in place of the previous easeInOutSine.
function shapeAt(amplitudeDeg: number, progress: number): number {
  return amplitudeDeg * (1 - 2 * progress);
}

function setLine(el: SVGLineElement, p0: Point, p1: Point): void {
  el.setAttribute('x1', String(p0.x));
  el.setAttribute('y1', String(p0.y));
  el.setAttribute('x2', String(p1.x));
  el.setAttribute('y2', String(p1.y));
}

function makeTickLine(group: SVGGElement, pivot: Point, angleDeg: number): SVGLineElement {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('class', 'pendulum__sub-tick');
  setLine(line, armPoint(pivot, angleDeg, ARC_R), armPoint(pivot, angleDeg, ARC_R + TICK_DEPTH));
  group.appendChild(line);
  return line;
}
