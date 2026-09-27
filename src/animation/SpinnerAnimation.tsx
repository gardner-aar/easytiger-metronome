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
// Settings > Advanced > Animations > Spinner (spinnerLook.ts): a pale circle
// through the dots; Size by Tempo (the whole spinner smaller at faster tempos,
// snapped to the nearest MM value like the Pendulum's bob); Beat Hierarchy
// (weaker clicks on shorter spokes).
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

function dotXY(dot: Dot, radius: number): { x: number; y: number } {
  const a = dot.turn * 2 * Math.PI;
  return { x: Math.sin(a) * radius * dot.reach, y: -Math.cos(a) * radius * dot.reach };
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
// loop writes the hand's rotation, the size glide and the lit dot straight to
// the DOM.
export function SpinnerAnimation({ isPlaying, getScheduler, subdivision, swing, bpm, look }: SpinnerAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const { cx, cy, radius } = spinnerGeom(view);
  const dots = spinnerDots(subdivision, swing, look.hierarchy);
  const reaches = look.hierarchy ? [...new Set(dots.map((d) => d.reach))] : [1];

  // What the frame loop (keyed only on getScheduler) needs, through a ref. A
  // new `dots` array (every render) makes the loop re-place the dots at the
  // current Size by Tempo scale.
  const live = useRef({ isPlaying, radius, dots, targetScale: sizeScale(bpm, look.sizeByTempo, radius) });
  useEffect(() => {
    live.current = { isPlaying, radius, dots, targetScale: sizeScale(bpm, look.sizeByTempo, radius) };
  });

  const scaledRef = useRef<SVGGElement | null>(null);
  const handRef = useRef<SVGGElement | null>(null);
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

      // The hand, as a fraction of a turn, and which dot (if any) just clicked.
      let turn = 0;
      let litIndex = -1;
      let downbeat = false;
      if (playing) {
        settle = null; // Play again mid-settle: the new beat takes over
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          turn = progress.update(getScheduler, now, beat.time, true);
          lastProgress = turn;
          const slice = mostRecentSlice(getScheduler, now);
          // subIndex guards a pattern change React hasn't rendered yet (a
          // frame at most).
          if (slice && slice.time >= beat.time && now - slice.time < CLICK_FLASH_SEC && slice.subIndex < ds.length) {
            litIndex = slice.subIndex;
            downbeat = beat.countPosition === 1;
          }
        } else {
          lastProgress = 0;
        }
      } else {
        if (wasPlaying && lastProgress > 0) {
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
          progress.reset();
          lastProgress = 0;
        }
        if (settle) {
          const t = settle.dur <= 0 ? 1 : Math.min(1, (now - settle.start) / settle.dur);
          const eased = 1 - (1 - t) ** 3; // ease-out
          turn = settle.fromTurn + (settle.toTurn - settle.fromTurn) * eased;
          if (t >= 1) settle = null;
        }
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
        for (let i = 0; i < dotEls.length; i++) {
          const lit = i === litIndex;
          const state = lit ? (downbeat && i === 0 ? 'down' : 'lit') : 'idle';
          const circle = dotEls[i].firstElementChild;
          if (!circle || shownDot.get(circle) === state) continue;
          shownDot.set(circle, state);
          circle.classList.toggle('spinner__dot--lit', lit);
          if (lit) circle.setAttribute('transform', `scale(${state === 'down' ? DOWNBEAT_LIT_SCALE : LIT_SCALE})`);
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
            <g ref={handRef}>
              <line x1={0} y1={0} x2={0} y2={-handLength} className="spinner__hand" vectorEffect="non-scaling-stroke" />
            </g>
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
