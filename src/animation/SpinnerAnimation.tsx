import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { MM_TICKS, nearestMMIndex } from '../bpm/constants';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, CLICK_FLASH_SEC, mostRecentBeat, mostRecentSlice, subdivisionFractions } from './animTiming';
import type { SpinnerLook } from './spinnerLook';
import './animCommon.css';
import './SpinnerAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most -- see
// PendulumAnimation.tsx for why these loops have one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// The Spinner (2026-09-27, replacing Shapes/Orbit): a hand turns once per beat
// around a hub, clockwise from 12 o'clock. A spoke runs out to a dot for each
// click of the beat -- the beat itself at 12, then one per subdivision click
// at the angle where it sounds (subdivisionFractions, so Swing moves them) --
// so the hand crosses each dot exactly on its click: the beat's straight-line
// timing, wrapped around a circle. Lines and colors follow the Pendulum (the
// hand is its arm's ink, the spokes its case outline).
//
// Two styles (Settings > Advanced > Animations > Spinner > Style, on trial):
// - Pie (default): no hand. A translucent pie fills clockwise from 12 on one
//   beat and is erased clockwise from 12 on the next, alternating, so the only
//   thing that moves is its edge -- calmer than a line whipping round at 2.4
//   turns a second (144 BPM), and never a whole-circle blink on the click
//   (which at 240 BPM would be 4 flashes a second, over the 3-a-second
//   guideline for flashing content).
// - Hand: a hand like a clock's.
//
// The top dot is the beat: the downbeat hue and full size on count 1, the
// dark marker ink and a step smaller on the other beats.
//
// Also in Settings (spinnerLook.ts): a pale circle through the dots; Size by
// Tempo (the whole spinner smaller at faster tempos, snapped to the nearest
// MM value like the Pendulum's bob); Beat Hierarchy (weaker clicks on shorter
// spokes).
//
// Everything is drawn around the hub at 0,0 inside a translated <g>; the
// scale and rotation are SVG transform attributes (never CSS transform-box,
// which iOS Safari gets wrong on SVG -- see BeatCounter.tsx).
// ---------------------------------------------------------------------------

// viewBox units (the view is at least 240x220, animLayout.ts).
const BEAT_DOT_R = 12;
const SUB_DOT_R = 10;
const HUB_R = 8;
// A dot grows by this much while its click is "just clicked"
// (CLICK_FLASH_SEC); the beat dot a little more on count position 1.
const LIT_SCALE = 1.35;
const DOWNBEAT_LIT_SCALE = 1.5;
// The top dot on beats other than count 1: a step smaller than the downbeat.
const BEAT_SCALE = 0.85;
const EDGE_MARGIN = 4;
// The hand, as a fraction of the beat spoke: short enough to pass under the
// beat dot rather than cover it.
const HAND_FRACTION = 0.8;

// Beat Hierarchy: spoke length by how strong the click is.
const MID_FRACTION = 0.8; // "&": Sub 2's second click, Sub 4's third
const LOW_FRACTION = 0.65; // Sub 4's "e"/"a", Sub 3's triplet clicks

// Size by Tempo: the spinner's scale at MAX_BPM (1 at MIN_BPM), linear in the
// MM tick index in between -- compressed, since matching the hand tip's speed
// exactly would need 6x between 40 and 240.
const MIN_SIZE_SCALE = 0.55;
// ...but never below this radius (viewBox units): the dots keep their size
// while the spokes shrink, and on a short frame (the iPhone SE's is ~110px
// tall) 55% put Sub 4's dots on top of the hub and each other. At 40 a
// Beat Hierarchy "e" (65%) still clears the hub and its neighbors.
const MIN_SCALED_RADIUS = 40;
// The size glides to a new tempo's (a keypad entry can change it a lot at
// once): an exponential approach with this time constant, ~95% there in
// 0.25s -- like the Pendulum bob's CSS glide.
const SIZE_GLIDE_TAU_SEC = 0.08;

// Stop: the hand finishes its turn forward to 12 o'clock, in at most this long
// (sooner if the beat would have ended sooner), easing out. Stopped within
// the first STOP_BACK_FRACTION of a turn it eases back to 12 instead, so a
// Stop right after a click doesn't whirl it all the way round.
const STOP_FINISH_MAX_SEC = 0.4;
const STOP_BACK_FRACTION = 0.1;
const STOP_BACK_SEC = 0.25;
// Pie style's Stop: the pie freezes and fades out over this long.
const PIE_FADE_SEC = 0.3;

interface Dot {
  // Fraction of a turn (0 = 12 o'clock) and of the full radius.
  turn: number;
  reach: number;
  kind: 'beat' | 'sub';
}

// The dots for one beat's pattern: the beat, then each subdivision click.
function spinnerDots(subdivision: SubdivisionValue, swing: boolean, hierarchy: boolean): Dot[] {
  const fractions = subdivisionFractions(subdivision, swing);
  const n = fractions.length + 1;
  return [
    { turn: 0, reach: 1, kind: 'beat' },
    ...fractions.map((turn, i): Dot => {
      const k = i + 1; // the click's position in the beat, 1-based after the beat
      const mid = (n === 2 && k === 1) || (n === 4 && k === 2);
      return { turn, reach: !hierarchy ? 1 : mid ? MID_FRACTION : LOW_FRACTION, kind: 'sub' };
    }),
  ];
}

// The hub and full radius for one view. Centered above the view's
// bottomClearance (off the ⋯ button), with room for a lit beat dot.
function spinnerGeom(view: AnimView): { cx: number; cy: number; radius: number } {
  const avail = view.h - view.bottomClearance;
  const radius = Math.min(avail, view.w) / 2 - BEAT_DOT_R * DOWNBEAT_LIT_SCALE - EDGE_MARGIN;
  return { cx: view.w / 2, cy: avail / 2, radius: Math.max(20, radius) };
}

function sizeScale(bpm: number, sizeByTempo: boolean, radius: number): number {
  if (!sizeByTempo) return 1;
  const scale = 1 - (1 - MIN_SIZE_SCALE) * (nearestMMIndex(bpm) / (MM_TICKS.length - 1));
  return Math.max(scale, Math.min(1, MIN_SCALED_RADIUS / radius));
}

function turnXY(turn: number, radius: number): { x: number; y: number } {
  const a = turn * 2 * Math.PI;
  return { x: Math.sin(a) * radius, y: -Math.cos(a) * radius };
}

function dotXY(dot: Dot, radius: number): { x: number; y: number } {
  return turnXY(dot.turn, radius * dot.reach);
}

const f2 = (n: number) => n.toFixed(2);

// The pie slice from turn `from` to turn `to` (0..1, clockwise from 12) as
// an SVG path; empty or a full circle at the ends.
function sectorPath(from: number, to: number, radius: number): string {
  const span = to - from;
  if (span <= 0.0005) return '';
  if (span >= 0.9995) {
    return `M 0 ${f2(-radius)} A ${f2(radius)} ${f2(radius)} 0 1 1 0 ${f2(radius)} A ${f2(radius)} ${f2(radius)} 0 1 1 0 ${f2(-radius)} Z`;
  }
  const a = turnXY(from, radius);
  const b = turnXY(to, radius);
  const large = span > 0.5 ? 1 : 0;
  return `M 0 0 L ${f2(a.x)} ${f2(a.y)} A ${f2(radius)} ${f2(radius)} 0 ${large} 1 ${f2(b.x)} ${f2(b.y)} Z`;
}

interface SpinnerAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen's useActivePattern), so the dots change
  // when the audio does.
  subdivision: SubdivisionValue;
  swing: boolean;
  // For Size by Tempo only. A prop, not read per frame: it only changes with
  // the tempo.
  bpm: number;
  look: SpinnerLook;
}

// Reads the audio clock directly every frame (CLAUDE.md's animation-sync
// rule); React renders only the structure -- spokes, dots, circle -- and the
// loop writes the hand's rotation or the pie, the size glide and the dots'
// states straight to the DOM.
export function SpinnerAnimation({ isPlaying, getScheduler, subdivision, swing, bpm, look }: SpinnerAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const { cx, cy, radius } = spinnerGeom(view);
  const dots = spinnerDots(subdivision, swing, look.hierarchy);
  const reaches = look.hierarchy ? [...new Set(dots.map((d) => d.reach))] : [1];

  // What the frame loop (keyed only on getScheduler) needs, through a ref. A
  // new `dots` array (every render) makes the loop re-place the dots at the
  // current Size by Tempo scale.
  const pie = look.style === 'pie';
  const live = useRef({ isPlaying, radius, dots, pie, targetScale: sizeScale(bpm, look.sizeByTempo, radius) });
  useEffect(() => {
    live.current = { isPlaying, radius, dots, pie, targetScale: sizeScale(bpm, look.sizeByTempo, radius) };
  });

  const scaledRef = useRef<SVGGElement | null>(null);
  const handRef = useRef<SVGGElement | null>(null);
  const pieGroupRef = useRef<SVGGElement | null>(null);
  const pieRef = useRef<SVGPathElement | null>(null);
  const pieEdgeRef = useRef<SVGLineElement | null>(null);
  const dotGroupRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;
    const progress = new BeatProgress();
    let scale = live.current.targetScale;
    let lastNow: number | null = null;
    let wasPlaying = false;
    // How far through its turn the hand was last frame while playing.
    let lastProgress = 0;
    // A Stop still settling: the hand eases from `fromTurn` to `toTurn`.
    let settle: { fromTurn: number; toTurn: number; start: number; dur: number } | null = null;
    // Pie style: beats since Play (odd ones fill, even ones erase), whether
    // the current beat and the one before it were count 1 (an erase keeps the
    // filling beat's color), and a Stop's fade.
    let beatTime: number | null = null;
    let beatIndex = 0;
    let isDown = false;
    let prevDown = false;
    let pieFadeStart: number | null = null;
    // Last state written, so a frame only touches what changed.
    let shownScale = -1;
    let shownRadius = -1;
    let shownDots: Dot[] | null = null;
    let shownDeg = -1;
    const shownDot = new WeakMap<Element, string>();

    function frame() {
      const now = getAudioContext().currentTime;
      const dt = lastNow === null ? 0 : Math.max(0, now - lastNow);
      lastNow = now;
      const { isPlaying: playing, radius: r, dots: ds, targetScale } = live.current;

      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[spinner] frame loop alive, playing=', playing);
      }

      // Size: glide toward the tempo's size.
      scale += (targetScale - scale) * (1 - Math.exp(-dt / SIZE_GLIDE_TAU_SEC));
      if (Math.abs(targetScale - scale) < 0.001) scale = targetScale;

      // The turn so far (the hand's angle, or the pie's edge), and which dot
      // (if any) just clicked.
      const pieStyle = live.current.pie;
      let turn = 0;
      let litIndex = -1;
      if (playing) {
        settle = null; // Play again mid-settle: the new beat takes over
        pieFadeStart = null;
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          if (beat.time !== beatTime) {
            beatTime = beat.time;
            beatIndex++;
            prevDown = isDown;
            isDown = beat.countPosition === 1;
          }
          turn = progress.update(getScheduler, now, beat.time, true);
          lastProgress = turn;
          const slice = mostRecentSlice(getScheduler, now);
          // subIndex guards a pattern change React hasn't rendered yet (a
          // frame at most).
          if (slice && slice.time >= beat.time && now - slice.time < CLICK_FLASH_SEC && slice.subIndex < ds.length) {
            litIndex = slice.subIndex;
          }
        } else {
          lastProgress = 0;
        }
      } else {
        if (wasPlaying && lastProgress > 0) {
          if (pieStyle) {
            // Stop pressed: the pie stays where it is and fades out.
            pieFadeStart = now;
          } else {
            // Stop pressed: finish the turn forward, or ease back if it had
            // barely started.
            const back = lastProgress < STOP_BACK_FRACTION;
            const beatLeft = (1 - lastProgress) * (60 / getScheduler().getBpm());
            settle = {
              fromTurn: lastProgress,
              toTurn: back ? 0 : 1,
              start: now,
              dur: back ? STOP_BACK_SEC : Math.min(STOP_FINISH_MAX_SEC, beatLeft),
            };
          }
          progress.reset();
        }
        if (settle) {
          const t = settle.dur <= 0 ? 1 : Math.min(1, (now - settle.start) / settle.dur);
          const eased = 1 - (1 - t) ** 3; // ease-out
          turn = settle.fromTurn + (settle.toTurn - settle.fromTurn) * eased;
          if (t >= 1) settle = null;
        }
      }

      if (!pieStyle && !playing) {
        beatTime = null;
        beatIndex = 0;
        isDown = false;
        prevDown = false;
      }

      // Pie style: the slice, its edge, and a Stop's fade.
      if (pieStyle) {
        let d = '';
        let opacity = 1;
        let fading = false;
        if (playing && beatTime !== null) {
          d = beatIndex % 2 === 1 ? sectorPath(0, turn, r) : sectorPath(turn, 1, r);
        } else if (pieFadeStart !== null) {
          const t = Math.min(1, (now - pieFadeStart) / PIE_FADE_SEC);
          fading = true;
          opacity = 1 - t;
          if (t >= 1) {
            pieFadeStart = null;
            fading = false;
          }
        }
        if (!playing && !fading) {
          beatTime = null;
          beatIndex = 0;
          isDown = false;
          prevDown = false;
        }
        const pieEl = pieRef.current;
        // While fading, the frozen slice keeps its last path.
        if (pieEl && !fading) {
          if (pieEl.getAttribute('d') !== d) pieEl.setAttribute('d', d);
          // Filling, the slice is this beat's; erasing, what's left is the
          // previous (filling) beat's.
          const down = beatIndex % 2 === 1 ? isDown : prevDown;
          pieEl.classList.toggle('spinner__pie--down', down);
        }
        const edge = pieEdgeRef.current;
        if (edge) {
          const showEdge = playing && beatTime !== null;
          const { x, y } = turnXY(turn, r);
          edge.setAttribute('x2', f2(showEdge ? x : 0));
          edge.setAttribute('y2', f2(showEdge ? y : 0));
          edge.classList.toggle('spinner__pie-edge--down', isDown);
        }
        const group = pieGroupRef.current;
        if (group) group.setAttribute('opacity', opacity.toFixed(3));
      }
      wasPlaying = playing;

      const dotEls = dotGroupRef.current?.children;
      if (scale !== shownScale || r !== shownRadius || ds !== shownDots) {
        shownScale = scale;
        shownRadius = r;
        shownDots = ds;
        scaledRef.current?.setAttribute('transform', `scale(${scale})`);
        // The dots aren't scaled themselves (their size stays put), only
        // moved to where their spokes end.
        if (dotEls) {
          for (let i = 0; i < dotEls.length && i < ds.length; i++) {
            const { x, y } = dotXY(ds[i], r * scale);
            dotEls[i].setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
          }
        }
      }
      const deg = (turn % 1) * 360;
      if (deg !== shownDeg) {
        shownDeg = deg;
        handRef.current?.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
      }
      if (dotEls) {
        // The top dot is count 1's (downbeat hue, full size) or another
        // beat's (marker ink, a step smaller). Stopped, and just after Play
        // until the first click, it shows count 1 -- what Play starts on.
        const topIsDown = !playing || beatTime === null || isDown;
        for (let i = 0; i < dotEls.length; i++) {
          const lit = i === litIndex;
          const down = i === 0 && topIsDown;
          const base = i === 0 && !down ? BEAT_SCALE : 1;
          const scaleBy = base * (lit ? (down ? DOWNBEAT_LIT_SCALE : LIT_SCALE) : 1);
          const state = `${lit}-${down}-${scaleBy}`;
          const circle = dotEls[i].firstElementChild;
          if (!circle || shownDot.get(circle) === state) continue;
          shownDot.set(circle, state);
          circle.classList.toggle('spinner__dot--lit', lit);
          circle.classList.toggle('spinner__dot--down', down);
          if (scaleBy !== 1) circle.setAttribute('transform', `scale(${scaleBy})`);
          else circle.removeAttribute('transform');
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  const handLength = radius * HAND_FRACTION;
  return (
    <div className="spinner" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="spinner__svg" preserveAspectRatio="xMidYMid meet">
        <g transform={`translate(${cx} ${cy})`}>
          <g ref={scaledRef}>
            {pie && (
              <g ref={pieGroupRef}>
                <path ref={pieRef} className="spinner__pie" />
                <line
                  ref={pieEdgeRef}
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={0}
                  className="spinner__pie-edge"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )}
            {look.circle &&
              reaches.map((reach) => (
                <circle key={reach} r={radius * reach} className="spinner__circle" vectorEffect="non-scaling-stroke" />
              ))}
            {dots.map((dot, i) => {
              const { x, y } = dotXY(dot, radius);
              return (
                <line key={i} x1={0} y1={0} x2={x} y2={y} className="spinner__spoke" vectorEffect="non-scaling-stroke" />
              );
            })}
            {!pie && (
              <g ref={handRef}>
                <line x1={0} y1={0} x2={0} y2={-handLength} className="spinner__hand" vectorEffect="non-scaling-stroke" />
              </g>
            )}
          </g>
          <g ref={dotGroupRef} key={`${subdivision}-${swing}-${look.hierarchy}-${radius}`}>
            {dots.map((dot, i) => {
              const { x, y } = dotXY(dot, radius);
              return (
                <g key={i} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
                  <circle
                    r={dot.kind === 'beat' ? BEAT_DOT_R : SUB_DOT_R}
                    className={dot.kind === 'beat' ? 'spinner__dot spinner__dot--beat' : 'spinner__dot spinner__dot--sub'}
                  />
                </g>
              );
            })}
          </g>
          <circle r={HUB_R} className="spinner__hub" />
        </g>
      </svg>
    </div>
  );
}
