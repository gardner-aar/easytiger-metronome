import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import './PendulumAnimation.css';

// ---------------------------------------------------------------------------
// Geometry. Rod/pivot/bob-radius numbers are unchanged from the original
// center-relative design (per CLAUDE.md-adjacent product direction: arm
// length/height stays fixed, only the arc width and bob position are
// configurable) -- the viewBox is simply widened to give the new arc/ticks/
// count-number elements room to sit beside the rod's existing sweep without
// touching its length.
// ---------------------------------------------------------------------------
const VIEW_W = 240;
const VIEW_H = 220;
const PIVOT = { x: 120, y: 204 };
const ROD_LEN = 164;
const ROD_TIP_Y = PIVOT.y - ROD_LEN;
const BOB_RADIUS = 13;

const BPM_MIN = 40;
const BPM_MAX = 240;
// Like a real metronome's sliding weight: farther from the pivot (near the
// rod tip) at slow tempos, closer to the pivot at fast tempos.
const BOB_FRAC_SLOW = 1.0;
const BOB_FRAC_FAST = 0.32;

const ARC_R = ROD_LEN + 8;
const TICK_DEPTH = 10;
const NUM_GAP = 14;
const NUM_RADIUS = ARC_R + TICK_DEPTH + NUM_GAP;

// Arc Width (Settings > Advanced) is a 0..1 fraction mapped into this degree
// range -- it's also literally the pendulum's swing amplitude, so the ticks
// always sit exactly where the rod tip reaches.
const AMPLITUDE_MIN_DEG = 12;
const AMPLITUDE_MAX_DEG = 30;

interface BoundaryTickEntry {
  plus: SVGLineElement;
  minusOwn: SVGLineElement | null;
  minusRef: number | null;
}

interface PendulumAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  showArc: boolean;
  arcWidthFraction: number;
  subdivision: SubdivisionValue;
  swing: boolean;
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule -- rod rotation, bob position,
// tick/arc lighting, and the count-number text are all written straight to
// the SVG DOM via refs, bypassing render entirely. The only things driven by
// React props are structural (arc visibility, tick geometry, which pattern
// to draw boundaries for) and change rarely, never per-frame.
export function PendulumAnimation({ isPlaying, getScheduler, showArc, arcWidthFraction, subdivision, swing }: PendulumAnimationProps) {
  const rodGroupRef = useRef<SVGGElement | null>(null);
  const bobRef = useRef<SVGCircleElement | null>(null);
  const arcPathRef = useRef<SVGPathElement | null>(null);
  const endTickLeftRef = useRef<SVGLineElement | null>(null);
  const endTickRightRef = useRef<SVGLineElement | null>(null);
  const subTicksGroupRef = useRef<SVGGElement | null>(null);
  const numLeftRef = useRef<SVGTextElement | null>(null);
  const numRightRef = useRef<SVGTextElement | null>(null);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const amplitudeDegRef = useRef((AMPLITUDE_MIN_DEG + AMPLITUDE_MAX_DEG) / 2);
  const boundaryFractionsRef = useRef<number[]>([]);
  const boundaryElsRef = useRef<BoundaryTickEntry[]>([]);

  // Motion state. Refs, not React state -- they're mutated every frame and
  // must persist across the play/stop cycle (e.g. restSideRef remembers
  // which extreme the pendulum stopped at, for the next Play to resume from).
  const mainSideRef = useRef<1 | -1>(1); // the extreme the current half-swing starts from
  const restSideRef = useRef<1 | -1>(1); // where to resume from / rest at when idle
  const hasArrivedRef = useRef(false); // false only for the very first idle render (centered)
  const lastBeatTimeRef = useRef<number | null>(null);
  const lastCrossRef = useRef(0);
  const finishingRef = useRef(false); // Stop was pressed; keep swinging to the extreme already in flight, then hold
  const wasPlayingRef = useRef(false);

  // Rebuild static geometry (arc path, end ticks, subdivision ticks, count
  // label positions) whenever the shape of what's being drawn changes.
  // This never runs per-frame -- these props change only on user action.
  useEffect(() => {
    const amplitude = AMPLITUDE_MIN_DEG + (AMPLITUDE_MAX_DEG - AMPLITUDE_MIN_DEG) * arcWidthFraction;
    amplitudeDegRef.current = amplitude;

    const arcPath = arcPathRef.current;
    const endTickLeft = endTickLeftRef.current;
    const endTickRight = endTickRightRef.current;
    const subTicksGroup = subTicksGroupRef.current;
    const numLeft = numLeftRef.current;
    const numRight = numRightRef.current;
    if (!arcPath || !endTickLeft || !endTickRight || !subTicksGroup || !numLeft || !numRight) return;

    arcPath.setAttribute('d', arcPathD(amplitude));
    setLine(endTickLeft, armPoint(-amplitude, ARC_R), armPoint(-amplitude, ARC_R + TICK_DEPTH));
    setLine(endTickRight, armPoint(amplitude, ARC_R), armPoint(amplitude, ARC_R + TICK_DEPTH));

    const nl = armPoint(-amplitude, NUM_RADIUS);
    numLeft.setAttribute('x', String(nl.x));
    numLeft.setAttribute('y', String(nl.y));
    const nr = armPoint(amplitude, NUM_RADIUS);
    numRight.setAttribute('x', String(nr.x));
    numRight.setAttribute('y', String(nr.y));

    subTicksGroup.innerHTML = '';
    const fractions = computeBoundaryFractions(subdivision, swing);
    boundaryFractionsRef.current = fractions;

    const EPS = 1e-6;
    const entries: BoundaryTickEntry[] = [];
    fractions.forEach((f) => {
      const anglePlus = shapeAt(amplitude, f);
      const plus = makeTickLine(subTicksGroup, anglePlus);
      const mirrorFrac = 1 - f;
      const mirrorIdx = fractions.findIndex((g) => Math.abs(g - mirrorFrac) < EPS);
      if (mirrorIdx !== -1) {
        // Symmetric (always true without swing): the mirrored boundary's own
        // tick already sits at the right spot for the reverse direction.
        entries.push({ plus, minusOwn: null, minusRef: mirrorIdx });
      } else {
        // Swing: the two directions cross this boundary at genuinely
        // different physical angles, so each needs its own tick.
        const minusOwn = makeTickLine(subTicksGroup, -anglePlus);
        entries.push({ plus, minusOwn, minusRef: null });
      }
    });
    boundaryElsRef.current = entries;
    lastCrossRef.current = 0;
  }, [arcWidthFraction, subdivision, swing]);

  useEffect(() => {
    let rafId: number;

    function applyAngle(angleDeg: number) {
      const g = rodGroupRef.current;
      if (g) g.setAttribute('transform', `rotate(${angleDeg} ${PIVOT.x} ${PIVOT.y})`);
    }

    function updateBobPosition(bpm: number) {
      const bob = bobRef.current;
      if (!bob) return;
      const t = Math.min(1, Math.max(0, (bpm - BPM_MIN) / (BPM_MAX - BPM_MIN)));
      const frac = BOB_FRAC_SLOW + (BOB_FRAC_FAST - BOB_FRAC_SLOW) * t;
      bob.setAttribute('cy', String(PIVOT.y - ROD_LEN * frac));
    }

    function clearSubTicks() {
      boundaryElsRef.current.forEach((entry) => {
        entry.plus.classList.remove('pendulum__sub-tick--on');
        entry.minusOwn?.classList.remove('pendulum__sub-tick--on');
      });
    }

    function lightSubTick(idx: number, side: 1 | -1) {
      const entries = boundaryElsRef.current;
      const entry = entries[idx];
      if (!entry) return;
      if (side === 1) {
        entry.plus.classList.add('pendulum__sub-tick--on');
      } else if (entry.minusOwn) {
        entry.minusOwn.classList.add('pendulum__sub-tick--on');
      } else if (entry.minusRef !== null) {
        entries[entry.minusRef]?.plus.classList.add('pendulum__sub-tick--on');
      }
    }

    function checkSubTickCrossings(progress: number) {
      const fractions = boundaryFractionsRef.current;
      if (!fractions.length) return;
      const rawCross = fractions.reduce((n, f) => n + (progress >= f ? 1 : 0), 0);
      if (rawCross !== lastCrossRef.current) {
        lastCrossRef.current = rawCross;
        if (rawCross > 0 && rawCross <= fractions.length) {
          clearSubTicks();
          lightSubTick(rawCross - 1, mainSideRef.current);
        }
      }
    }

    function showBeatIndicators(countPosition: number | null) {
      const isRight = mainSideRef.current === 1;
      endTickLeftRef.current?.classList.toggle('pendulum__end-tick--on', !isRight);
      endTickRightRef.current?.classList.toggle('pendulum__end-tick--on', isRight);
      const label = countPosition != null ? String(countPosition) : '';
      const numLeft = numLeftRef.current;
      const numRight = numRightRef.current;
      if (numLeft) {
        numLeft.textContent = !isRight ? label : '';
        numLeft.classList.toggle('pendulum__count-num--on', !isRight && label !== '');
      }
      if (numRight) {
        numRight.textContent = isRight ? label : '';
        numRight.classList.toggle('pendulum__count-num--on', isRight && label !== '');
      }
    }

    function hideBeatIndicators() {
      endTickLeftRef.current?.classList.remove('pendulum__end-tick--on');
      endTickRightRef.current?.classList.remove('pendulum__end-tick--on');
      if (numLeftRef.current) {
        numLeftRef.current.textContent = '';
        numLeftRef.current.classList.remove('pendulum__count-num--on');
      }
      if (numRightRef.current) {
        numRightRef.current.textContent = '';
        numRightRef.current.classList.remove('pendulum__count-num--on');
      }
    }

    function restAngle(): number {
      return hasArrivedRef.current ? restSideRef.current * amplitudeDegRef.current : 0;
    }

    function frame() {
      const scheduler = getScheduler();
      const now = getAudioContext().currentTime;
      const playing = isPlayingRef.current;

      // Falling edge (Stop pressed): don't snap to rest -- keep swinging
      // toward the extreme this half-swing was already heading for, then
      // hold there. That destination is whichever side is NOT the one the
      // current swing started from.
      if (wasPlayingRef.current && !playing) {
        finishingRef.current = true;
        restSideRef.current = mainSideRef.current === 1 ? -1 : 1;
      }
      wasPlayingRef.current = playing;

      updateBobPosition(scheduler.getBpm());

      if (!playing && !finishingRef.current) {
        applyAngle(restAngle());
        rafId = requestAnimationFrame(frame);
        return;
      }

      const prev = mostRecentBeat(getScheduler, now);
      if (!prev) {
        // No beat yet this session (just pressed Play), or the scheduler
        // was just restarted mid-finish (rapid Stop-then-Play) -- either
        // way there's nothing in-flight to keep finishing.
        finishingRef.current = false;
        lastBeatTimeRef.current = null;
        applyAngle(restAngle());
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (lastBeatTimeRef.current !== prev.time) {
        const isFirstBeatThisSession = lastBeatTimeRef.current === null;
        mainSideRef.current = isFirstBeatThisSession ? restSideRef.current : mainSideRef.current === 1 ? -1 : 1;
        lastBeatTimeRef.current = prev.time;
        lastCrossRef.current = 0;
        clearSubTicks();
        showBeatIndicators(prev.countPosition);
      }

      const secondsPerBeat = 60 / scheduler.getBpm();
      const rawProgress = (now - prev.time) / secondsPerBeat;
      const progress = Math.min(1, Math.max(0, rawProgress));

      checkSubTickCrossings(progress);

      if (finishingRef.current && progress >= 1) {
        finishingRef.current = false;
        hasArrivedRef.current = true;
        mainSideRef.current = restSideRef.current;
        lastBeatTimeRef.current = null;
        clearSubTicks();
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
        <line x1={PIVOT.x - 34} y1={PIVOT.y} x2={PIVOT.x + 34} y2={PIVOT.y} className="pendulum__base" />

        <g className={showArc ? 'pendulum__arc-group' : 'pendulum__arc-group pendulum__arc-group--hidden'}>
          <path ref={arcPathRef} className="pendulum__arc" />
          <line ref={endTickLeftRef} className="pendulum__end-tick" />
          <line ref={endTickRightRef} className="pendulum__end-tick" />
          <g ref={subTicksGroupRef} />
        </g>

        <text ref={numLeftRef} textAnchor="middle" dominantBaseline="middle" className="pendulum__count-num" />
        <text ref={numRightRef} textAnchor="middle" dominantBaseline="middle" className="pendulum__count-num" />

        <g ref={rodGroupRef} transform={`rotate(0 ${PIVOT.x} ${PIVOT.y})`}>
          <line x1={PIVOT.x} y1={PIVOT.y} x2={PIVOT.x} y2={ROD_TIP_Y} className="pendulum__rod" />
          <circle ref={bobRef} cx={PIVOT.x} cy={ROD_TIP_Y} r={BOB_RADIUS} className="pendulum__bob" />
        </g>
        <circle cx={PIVOT.x} cy={PIVOT.y} r={5} className="pendulum__pivot" />
      </svg>
    </div>
  );
}

// The beat most recently on-or-before "now" -- i.e. whichever beat's click
// most recently fired.
function mostRecentBeat(getScheduler: () => MetronomeScheduler, now: number): ScheduledBeat | null {
  let prev: ScheduledBeat | null = null;
  for (const beat of getScheduler().getRecentBeats()) {
    if (beat.time <= now && (prev === null || beat.time > prev.time)) prev = beat;
  }
  return prev;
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

// Fractions of a beat (0..1) at which a subdivision boundary falls, mirroring
// the scheduler's own slice-duration math (sliceDurationSeconds in
// scheduler.ts) but expressed geometrically for tick placement. Kept as an
// independent derivation -- rather than reading it from the scheduler -- so
// the animation only ever depends on scheduler.getBpm()/getRecentBeats(),
// never on scheduling internals.
function computeBoundaryFractions(subdivision: SubdivisionValue, swing: boolean): number[] {
  if (subdivision === null || subdivision <= 1) return [];
  const effectiveSwing = swing && (subdivision === 2 || subdivision === 4);
  if (!effectiveSwing) {
    const fractions: number[] = [];
    for (let k = 1; k < subdivision; k++) fractions.push(k / subdivision);
    return fractions;
  }
  if (subdivision === 2) return [2 / 3]; // long, short (2:1)
  return [1 / 3, 1 / 2, 5 / 6]; // two long-short pairs
}
