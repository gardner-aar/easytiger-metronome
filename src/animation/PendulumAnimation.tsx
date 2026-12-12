import { useEffect, useId, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler } from '../audio/scheduler';
import { MM_TICKS } from '../bpm/constants';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, mostRecentBeat, takeSkipStopTransition } from './animTiming';
import './animCommon.css';
import './PendulumAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most --
// see this file's `useEffect(() => {...}, [getScheduler])` comment below
// for why this loop specifically needs one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Geometry: a classic pyramid metronome, front view (2026-12-11, replacing the
// small Taktell-style case), ported from docs/animations/Pendulum metronome.html
// with that prototype's default slider values locked in (its sliders aren't
// carried over). A tapered body with a rounded top, a face plate with the MM
// scale, an arm on a pivot bar with a counterweight below it, and a sliding
// weight that shows the tempo: 40 BPM at the top of its travel, 240 at the
// bottom, 112 in the middle.
//
// Drawn in the prototype's own object space (origin at the body's center, y
// down), then scaled into the view by one transform (pendulumGeom).
// ---------------------------------------------------------------------------
const BODY_W = 340; // base width
const BODY_TOP_W = BODY_W * 0.4;
const BODY_H = 630;
const TOP_ROUND = 64;
const BOT_ROUND = 18;
const FEET = 6;
const PLATE_INSET = 22;
const PLATE_TOP = -BODY_H / 2 + PLATE_INSET;
const PLATE_BOTTOM = -BODY_H / 2 + BODY_H * 0.64;
const PLATE_SAG = 18; // the plate's pointed bottom
const PIVOT_Y = -BODY_H / 2 + BODY_H * 0.7;
const ARM_TOP_Y = -BODY_H / 2 + PLATE_INSET + 14;
const UPPER_ARM = PIVOT_Y - ARM_TOP_Y;
const LOWER_ARM = BODY_H * 0.22; // pivot to the counterweight's center
const ARM_HALF = 9;
const HUB_R = 6;
const CW_R = 32; // counterweight radius
const WEIGHT_HALF_W = 32;
const WEIGHT_HALF_H = 25.5;
const WEIGHT_FLARE = 0.2; // wider at the top
const WEIGHT_SLIT_W = 5;
const WEIGHT_SCREW_R = 5;
// The sliding weight's center, as a distance up the arm from the pivot.
const SLIDE_TOP = UPPER_ARM - WEIGHT_HALF_H - 10;
const SLIDE_BOTTOM = Math.min(PIVOT_Y - PLATE_BOTTOM + WEIGHT_HALF_H + 18, SLIDE_TOP - 30);
const TICK_LEN = 16;
const TICK_GAP = 26; // from the arm's center line
// The drawing's extent, with a small margin: the arm swings past the body's
// top corners (wide enough for the weight at 40 BPM at full swing), the count
// numbers sit beyond its ends, and the feet hang below it.
const DRAWING_W = 530;
const DRAWING_TOP = -BODY_H / 2;
const DRAWING_BOTTOM = BODY_H / 2 + FEET;
const DRAWING_MARGIN = 6;

// Half the body's width at a height.
function halfWidth(y: number): number {
  return (BODY_TOP_W + (BODY_W - BODY_TOP_W) * (y + BODY_H / 2) / BODY_H) / 2;
}

// The arm's swing amplitude each way: 33, as the old Pendulum's (the
// prototype's 22.5 for a day, 2026-12-11, looked too narrow).
const AMPLITUDE_DEG = 33;

// The count number (2026-12-11): shown beside the arm's end on the side the
// arm has just reached as its click sounds, so it moves from side to side
// with the swing (and which side a number lands on depends on the Count and
// where the arm started). Big and quiet, except the downbeat "1", which is in
// the downbeat color and pops up a little as it sounds, easing back over
// COUNT_PULSE_SEC. Placed upright at NUM_ANGLE from vertical, NUM_R from the
// pivot: just outside the arm's swing, clear of the weight.
const NUM_ANGLE_DEG = 50;
const NUM_R = 290;
const NUM_X = NUM_R * Math.sin((NUM_ANGLE_DEG * Math.PI) / 180);
const NUM_Y = PIVOT_Y - NUM_R * Math.cos((NUM_ANGLE_DEG * Math.PI) / 180);
const COUNT_PULSE_SCALE = 1.35;
const COUNT_PULSE_SEC = 0.3;

// Fraction of the current half-swing's travel: pressing Stop before this much
// has elapsed falls back to the near side instead of continuing on to the far
// one (see the 'fallback' mode in the frame loop). Locked 2026-10-06 (was
// Settings > Advanced > Animations > Stop Fall-Back Threshold).
const STOP_FALLBACK_THRESHOLD = 0.33;

// Where on its travel (0 top .. 1 bottom) the weight sits for a BPM: two
// Hermite segments meeting at 112 in the middle, so the scale is spread out at
// slow tempos and packed at fast ones, like a real metronome's.
function slideFraction(bpm: number): number {
  const b = Math.min(240, Math.max(40, bpm));
  const s1 = 0.5 / 72;
  const s2 = 0.5 / 128;
  const m = (2 * s1 * s2) / (s1 + s2);
  const herm = (t: number, p0: number, p1: number, m0: number, m1: number, h: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * h * m1;
  };
  return b <= 112 ? herm((b - 40) / 72, 0, 0.5, s1, m, 72) : herm((b - 112) / 128, 0.5, 1, m, s2, 128);
}

function weightDistance(bpm: number): number {
  return SLIDE_TOP + (SLIDE_BOTTOM - SLIDE_TOP) * slideFraction(bpm);
}

type Pt = readonly [number, number];

// A closed polygon path with each corner rounded to its own radius (canvas
// arcTo's geometry, as the prototype drew it).
function roundedPolyPath(pts: readonly Pt[], radii: readonly number[]): string {
  const n = pts.length;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const o = pts[(i + n - 1) % n];
    const q = pts[(i + 1) % n];
    const lo = Math.hypot(o[0] - p[0], o[1] - p[1]);
    const lq = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const r = Math.min(radii[i], 0.48 * Math.min(lo, lq));
    const cmd = i === 0 ? 'M' : 'L';
    if (r <= 0) {
      parts.push(`${cmd}${p[0]} ${p[1]}`);
      continue;
    }
    const u1 = [(o[0] - p[0]) / lo, (o[1] - p[1]) / lo];
    const u2 = [(q[0] - p[0]) / lq, (q[1] - p[1]) / lq];
    const theta = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    const d = r / Math.tan(theta / 2);
    const cross = (p[0] - o[0]) * (q[1] - p[1]) - (p[1] - o[1]) * (q[0] - p[0]);
    const t1 = [p[0] + u1[0] * d, p[1] + u1[1] * d];
    const t2 = [p[0] + u2[0] * d, p[1] + u2[1] * d];
    parts.push(`${cmd}${t1[0]} ${t1[1]}A${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${t2[0]} ${t2[1]}`);
  }
  return parts.join('') + 'Z';
}

// The static drawing's paths, built once.
const BODY_PATH = roundedPolyPath(
  [[-BODY_TOP_W / 2, -BODY_H / 2], [BODY_TOP_W / 2, -BODY_H / 2], [BODY_W / 2, BODY_H / 2], [-BODY_W / 2, BODY_H / 2]],
  [TOP_ROUND, TOP_ROUND, BOT_ROUND, BOT_ROUND],
);
const PLATE_PATH = roundedPolyPath(
  [
    [-(halfWidth(PLATE_TOP) - PLATE_INSET), PLATE_TOP],
    [halfWidth(PLATE_TOP) - PLATE_INSET, PLATE_TOP],
    [halfWidth(PLATE_BOTTOM) - PLATE_INSET, PLATE_BOTTOM],
    [0, PLATE_BOTTOM + PLATE_SAG],
    [-(halfWidth(PLATE_BOTTOM) - PLATE_INSET), PLATE_BOTTOM],
  ],
  [TOP_ROUND * 0.55, TOP_ROUND * 0.55, 4, 0, 4],
);
// The darker recess the counterweight swings in, below the pivot.
const RECESS_PATH = (() => {
  const y0 = PIVOT_Y + 16;
  const y1 = BODY_H / 2 - 16;
  const inset = 18;
  return roundedPolyPath(
    [
      [-(halfWidth(y0) - inset), y0],
      [halfWidth(y0) - inset, y0],
      [halfWidth(y1) - inset, y1],
      [-(halfWidth(y1) - inset), y1],
    ],
    [10, 10, 16, 16],
  );
})();
// The MM scale: every MM value, alternating sides like a printed scale, at
// the height the weight's center sits for it with the arm upright.
const TICKS = MM_TICKS.flatMap((bpm, i) => {
  const side = i % 2 === 0 ? -1 : 1;
  const y = PIVOT_Y - weightDistance(bpm);
  const len = Math.min(TICK_LEN, halfWidth(y) - PLATE_INSET - 8 - TICK_GAP);
  return len < 3 ? [] : [{ x1: side * TICK_GAP, x2: side * (TICK_GAP + len), y }];
});
const PIVOT_BAR_W = (halfWidth(PIVOT_Y) - PLATE_INSET) * 2 * 0.8;
const WEIGHT_PATH =
  `M${-WEIGHT_HALF_W * (1 + WEIGHT_FLARE)} ${-WEIGHT_HALF_H}L${WEIGHT_HALF_W * (1 + WEIGHT_FLARE)} ${-WEIGHT_HALF_H}` +
  `L${WEIGHT_HALF_W * (1 - WEIGHT_FLARE)} ${WEIGHT_HALF_H}L${-WEIGHT_HALF_W * (1 - WEIGHT_FLARE)} ${WEIGHT_HALF_H}Z`;

// Where the drawing sits in one view. Rebuilt only on resize; the frame loop
// reads it through a ref.
interface PendulumGeom {
  x: number;
  y: number;
  scale: number;
}

// Fills the view's height: unlike the other animations it ignores
// bottomClearance (animLayout.ts), a margin kept from buttons that are gone,
// so the metronome is as tall as the area allows (2026-12-11).
function pendulumGeom(view: AnimView): PendulumGeom {
  const avail = view.h;
  const h = DRAWING_BOTTOM - DRAWING_TOP + 2 * DRAWING_MARGIN;
  const scale = Math.min(view.w / DRAWING_W, avail / h);
  return { x: view.w / 2, y: avail / 2 - ((DRAWING_TOP + DRAWING_BOTTOM) / 2) * scale, scale };
}

// 'fallback' mode's own timing (seconds), fixed regardless of bpm -- it
// never has far to travel (bounded by STOP_FALLBACK_THRESHOLD), so there's no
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
  // Positions the sliding weight on the arm (weightDistance). A prop, not read per frame:
  // it only changes when the tempo does.
  bpm: number;
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule -- the arm's rotation is written
// straight to the SVG DOM via a ref, bypassing render entirely, and so are the
// count numbers. Subdivisions aren't shown (for now).
export function PendulumAnimation({
  isPlaying,
  getScheduler,
  bpm,
}: PendulumAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const geom = pendulumGeom(view);
  // The gradients' ids, unique to this instance (and safe inside url(#...)).
  const gradId = `pendulum${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const armGroupRef = useRef<SVGGElement | null>(null);
  // The two count-number slots, left and right; each a <g> scaled about the
  // number's center holding its <text>.
  const numLeftRef = useRef<SVGGElement | null>(null);
  const numRightRef = useRef<SVGGElement | null>(null);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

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
      // In the drawing's own object space, so the view's size doesn't matter.
      armGroupRef.current?.setAttribute('transform', `rotate(${angleDeg} 0 ${PIVOT_Y})`);
    }

    function restAngle(): number {
      return restSideRef.current * AMPLITUDE_DEG;
    }

    // One frame of the arm. Returns early once the arm is placed.
    function step(now: number) {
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
        // A Stop made off screen (animTiming.ts): settle at once on the side
        // the swing was nearer, with no finish or fall-back on return.
        if (takeSkipStopTransition()) {
          stopModeRef.current = 'none';
          restSideRef.current = progress < 0.5 ? mainSideRef.current : mainSideRef.current === 1 ? -1 : 1;
          lastBeatTimeRef.current = null;
          applyAngle(restAngle());
          return;
        }
        if (progress < STOP_FALLBACK_THRESHOLD) {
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
        const fallbackAngle = mainSideRef.current * shapeAt(AMPLITUDE_DEG, fallbackProgress);
        applyAngle(fallbackAngle);
        if (elapsed >= FALLBACK_PAUSE_SEC + FALLBACK_EASE_SEC) {
          stopModeRef.current = 'none';
          restSideRef.current = mainSideRef.current; // fell back to the side it started from -- unchanged
          lastBeatTimeRef.current = null;
        }
        return;
      }

      if (stopModeRef.current === 'continue' && progress >= 1) {
        stopModeRef.current = 'none';
        mainSideRef.current = mainSideRef.current === 1 ? -1 : 1;
        restSideRef.current = mainSideRef.current;
        lastBeatTimeRef.current = null;
        applyAngle(restAngle());
        return;
      }

      const angle = mainSideRef.current * shapeAt(AMPLITUDE_DEG, progress);
      applyAngle(angle);
    }

    // What each count slot last showed ('' = hidden), so a frame only writes
    // what changed.
    const slotShown = ['', ''];

    // The count number: the most recent beat's position in the bar, beside
    // the arm on the side it was at when that click sounded -- mainSideRef,
    // once step() has seen this beat. Hidden while stopped and with Count off.
    function showCount(now: number) {
      let side = 0;
      let label = '';
      let downbeat = false;
      let scale = 1;
      if (isPlayingRef.current) {
        const beat = mostRecentBeat(getScheduler, now);
        if (beat && beat.countPosition !== null && lastBeatTimeRef.current === beat.time) {
          side = mainSideRef.current;
          label = String(beat.countPosition);
          downbeat = beat.countPosition === 1;
          const t = (now - beat.time) / COUNT_PULSE_SEC;
          if (downbeat && t < 1) scale = 1 + (COUNT_PULSE_SCALE - 1) * (1 - t) * (1 - t);
        }
      }
      const slots = [numLeftRef.current, numRightRef.current];
      for (let i = 0; i < 2; i++) {
        const g = slots[i];
        if (!g) continue;
        const on = side === (i === 0 ? -1 : 1);
        const state = on ? `${label}${downbeat ? 'd' : ''}` : '';
        if (state !== slotShown[i]) {
          slotShown[i] = state;
          const text = g.firstElementChild;
          if (text) text.textContent = on ? label : '';
          g.classList.toggle('pendulum__count--downbeat', on && downbeat);
        }
        // An SVG transform attribute about the number's own 0,0, never a CSS
        // scale (iOS Safari scales SVG text about the wrong origin).
        if (on && scale !== 1) g.setAttribute('transform', `scale(${scale.toFixed(3)})`);
        else g.removeAttribute('transform');
      }
    }

    function frame() {
      const now = getAudioContext().currentTime;
      step(now);
      showCount(now);
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  const grad = (name: string) => `url(#${gradId}-${name})`;
  return (
    <div className="pendulum" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="pendulum__svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* The metal's lighting: across the arm and weight, and a lit
              upper-left on the round counterweight. */}
          <linearGradient id={`${gradId}-metal`}>
            <stop offset="0" className="pendulum__stop-lo" />
            <stop offset="0.3" className="pendulum__stop-mid" />
            <stop offset="0.5" className="pendulum__stop-hi" />
            <stop offset="0.75" className="pendulum__stop-mid" />
            <stop offset="1" className="pendulum__stop-lo" />
          </linearGradient>
          <radialGradient id={`${gradId}-ball`} fx="0.35" fy="0.35" r="0.5">
            <stop offset="0" className="pendulum__stop-hi" />
            <stop offset="1" className="pendulum__stop-lo" />
          </radialGradient>
        </defs>
        <g transform={`translate(${geom.x} ${geom.y}) scale(${geom.scale})`}>
          {[-1, 1].map((s) => (
            <rect
              key={s}
              x={s * (BODY_W / 2 - 30) - 20}
              y={BODY_H / 2 - 8}
              width={40}
              height={FEET + 8}
              rx={FEET}
              className="pendulum__foot"
            />
          ))}
          <path d={BODY_PATH} className="pendulum__body" />
          <path d={RECESS_PATH} className="pendulum__recess" />
          <path d={PLATE_PATH} className="pendulum__plate" />
          {TICKS.map((t) => (
            <line key={t.y} x1={t.x1} y1={t.y} x2={t.x2} y2={t.y} className="pendulum__tick" />
          ))}
          {/* The count numbers (showCount), under the arm. */}
          {[-1, 1].map((side) => (
            <g key={side} transform={`translate(${side * NUM_X} ${NUM_Y})`}>
              <g ref={side === -1 ? numLeftRef : numRightRef} className="pendulum__count">
                <text textAnchor="middle" dominantBaseline="central" />
              </g>
            </g>
          ))}
          {/* The rotation is written only by the frame loop, which runs before
              the first paint. Drawn upright; rotating about the pivot swings the
              upper arm one way and the counterweight the other. */}
          <g ref={armGroupRef}>
            <rect
              x={-ARM_HALF}
              y={PIVOT_Y - UPPER_ARM}
              width={ARM_HALF * 2}
              height={UPPER_ARM + LOWER_ARM}
              fill={grad('metal')}
              className="pendulum__metal"
            />
            <circle cx={0} cy={PIVOT_Y + LOWER_ARM} r={CW_R} fill={grad('ball')} className="pendulum__metal" />
            {/* Drawn at the pivot and moved up the arm by a CSS translate, so a
                tempo change glides it there (PendulumAnimation.css) instead of
                jumping. A plain translate doesn't depend on transform-origin,
                which iOS Safari gets wrong on SVG (src/animation/CLAUDE.md). */}
            <g className="pendulum__weight" style={{ transform: `translateY(${-weightDistance(bpm)}px)` }}>
              <g transform={`translate(0 ${PIVOT_Y})`}>
                <path d={WEIGHT_PATH} fill={grad('metal')} className="pendulum__metal pendulum__metal--weight" />
                <rect
                  x={-WEIGHT_SLIT_W / 2}
                  y={-WEIGHT_HALF_H * 0.55}
                  width={WEIGHT_SLIT_W}
                  height={WEIGHT_HALF_H * 1.1}
                  className="pendulum__slit"
                />
                {[-1, 1].map((s) => (
                  <g key={s}>
                    <circle
                      cx={s * WEIGHT_HALF_W * 0.6}
                      cy={-WEIGHT_HALF_H * 0.15}
                      r={WEIGHT_SCREW_R}
                      className="pendulum__screw"
                    />
                    <circle
                      cx={s * WEIGHT_HALF_W * 0.6 - WEIGHT_SCREW_R * 0.2}
                      cy={-WEIGHT_HALF_H * 0.15 - WEIGHT_SCREW_R * 0.2}
                      r={WEIGHT_SCREW_R * 0.55}
                      className="pendulum__screw-hi"
                    />
                  </g>
                ))}
              </g>
            </g>
          </g>
          {/* The pivot bar is drawn after the arm, so the arm passes behind
              it; the hub pin sits in front. */}
          <rect x={-PIVOT_BAR_W / 2} y={PIVOT_Y - 10} width={PIVOT_BAR_W} height={20} rx={5} className="pendulum__bar" />
          <circle cx={0} cy={PIVOT_Y} r={HUB_R} className="pendulum__screw" />
          <circle cx={-HUB_R * 0.2} cy={PIVOT_Y - HUB_R * 0.2} r={HUB_R * 0.55} className="pendulum__screw-hi" />
        </g>
      </svg>
    </div>
  );
}

// A true pendulum's harmonic motion (the prototype's): +amplitude at progress
// 0 -> -amplitude at progress 1, slowing into each end, where the beat lands.
// (A linear sweep until 2026-12-11.)
function shapeAt(amplitudeDeg: number, progress: number): number {
  return amplitudeDeg * Math.cos(Math.PI * progress);
}
