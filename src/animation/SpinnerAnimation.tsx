import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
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
// The Spinner, half-circle version (2026-09-27, from a wireframe; it replaced
// a one-turn-per-beat version with Pie/Hand styles, which looked frantic at
// fast tempos). A circle is split by a diameter into a tinted half and an
// empty half, and the pair turns clockwise HALF a turn per beat: the diameter
// is vertical on every click, its two ends taking turns landing on the beat
// dot at 12 o'clock. At 144 BPM that's 1.2 turns a second, not 2.4.
//
// Subdivision clicks get dots on the right half, at the angle the end passes
// them on their click (subdivisionFractions x 180 degrees, so Swing moves
// them). Shadow Dots (Settings > Advanced > Animations > Spinner) adds each
// dot's partner 180 degrees round -- where the other end is at that moment,
// so a point reflection, not a left/right mirror (they differ with Swing) --
// including a 6 o'clock one for the beat.
//
// The beat dot is a little bigger than the rest: the downbeat hue on count 1,
// the marker ink on other beats. Dots change color on their click, never
// size (a grow-on-click flash was distracting at speed). Colors are the
// Pendulum's case: outline and diameter in its outline color, the tinted half
// its face.
//
// Everything is drawn around the hub at 0,0 inside a translated <g>; the
// rotation is an SVG transform attribute (never CSS transform-box, which iOS
// Safari gets wrong on SVG -- see BeatCounter.tsx).
// ---------------------------------------------------------------------------

// viewBox units (the view is at least 240x220, animLayout.ts).
const BEAT_DOT_R = 12;
const SUB_DOT_R = 9;
const HUB_R = 7;
const EDGE_MARGIN = 6;

// Stop: the halves finish turning to the next vertical, in at most this long
// (sooner if the beat would have ended sooner), easing out. Stopped within
// the first STOP_BACK_FRACTION of a beat they ease back to the vertical they
// just left instead.
const STOP_FINISH_MAX_SEC = 0.4;
const STOP_BACK_FRACTION = 0.1;
const STOP_BACK_SEC = 0.25;

interface Dot {
  // Fraction of a full turn clockwise from 12 o'clock.
  turn: number;
  kind: 'beat' | 'sub';
  // The shadow of the dot at the same index in the main set.
  shadow: boolean;
}

// The beat's dot at 12, then each subdivision click on the right half; with
// Shadow Dots, the same again half a turn round.
function spinnerDots(subdivision: SubdivisionValue, swing: boolean, shadowDots: boolean): Dot[] {
  const main: Dot[] = [
    { turn: 0, kind: 'beat', shadow: false },
    ...subdivisionFractions(subdivision, swing).map((f): Dot => ({ turn: f / 2, kind: 'sub', shadow: false })),
  ];
  return shadowDots ? [...main, ...main.map((d): Dot => ({ ...d, turn: d.turn + 0.5, shadow: true }))] : main;
}

// The hub and radius for one view: fixed at every tempo, centered above the
// view's bottomClearance (off the ⋯ button), with room for the beat dot.
function spinnerGeom(view: AnimView): { cx: number; cy: number; radius: number } {
  const avail = view.h - view.bottomClearance;
  const radius = Math.min(avail, view.w) / 2 - BEAT_DOT_R - EDGE_MARGIN;
  return { cx: view.w / 2, cy: avail / 2, radius: Math.max(20, radius) };
}

function turnXY(turn: number, radius: number): { x: number; y: number } {
  const a = turn * 2 * Math.PI;
  return { x: Math.sin(a) * radius, y: -Math.cos(a) * radius };
}

const f2 = (n: number) => n.toFixed(2);

// How many beats fired after `from` up to and including `to` (both beat
// times). Counted from the scheduler's recent beats rather than by the frame
// loop seeing each one: frames can skip a whole beat (a stall, a backgrounded
// tab), and a missed beat would put the tinted half on the wrong side. If
// `from` has already been pruned from that short history, estimate from the
// elapsed time instead.
function beatsBetween(getScheduler: () => MetronomeScheduler, from: number, to: number): number {
  const recent = getScheduler().getRecentBeats();
  if (recent.some((b) => b.time === from)) {
    return recent.filter((b) => b.time > from && b.time <= to).length;
  }
  return Math.max(1, Math.round(((to - from) * getScheduler().getBpm()) / 60));
}

// A whole number of half turns, as the rest position it leaves: 0 (the
// tinted half on the right) or 0.5 (on the left).
function halfTurnMod(turn: number): number {
  return (((Math.round(turn * 2) % 2) + 2) % 2) / 2;
}

interface SpinnerAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen's useActivePattern), so the dots change
  // when the audio does.
  subdivision: SubdivisionValue;
  swing: boolean;
  look: SpinnerLook;
}

// Reads the audio clock directly every frame (CLAUDE.md's animation-sync
// rule); React renders only the structure -- circle, halves, dots -- and the
// loop writes the rotation and the dots' states straight to the DOM.
export function SpinnerAnimation({ isPlaying, getScheduler, subdivision, swing, look }: SpinnerAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const { cx, cy, radius } = spinnerGeom(view);
  const dots = spinnerDots(subdivision, swing, look.shadowDots);
  // How many dots are "main" (the rest are their shadows, in the same order).
  const mainCount = look.shadowDots ? dots.length / 2 : dots.length;

  // What the frame loop (keyed only on getScheduler) needs, through a ref.
  const live = useRef({ isPlaying, mainCount });
  useEffect(() => {
    live.current = { isPlaying, mainCount };
  });

  const rotorRef = useRef<SVGGElement | null>(null);
  const dotGroupRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;
    const progress = new BeatProgress();
    let wasPlaying = false;
    // The rotation, in full turns: where it rests (0 or 0.5 -- the tinted
    // half on the right or the left), and while playing, how many beats have
    // started since Play (each adds half a turn).
    let restTurn = 0;
    let beatTime: number | null = null;
    let beatsSincePlay = 0;
    let isDown = false;
    let lastProgress = 0;
    // A Stop still settling: the rotation eases from `from` to `to` (turns).
    let settle: { from: number; to: number; start: number; dur: number } | null = null;
    // Last state written, so a frame only touches what changed.
    let shownTurn = -1;
    const shownDot = new WeakMap<Element, string>();

    function frame() {
      const now = getAudioContext().currentTime;
      const { isPlaying: playing, mainCount: nMain } = live.current;

      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[spinner] frame loop alive, playing=', playing);
      }

      let turn = restTurn;
      let litIndex = -1;
      if (playing) {
        if (settle) {
          // Play again mid-settle: start from wherever it had got to.
          restTurn = halfTurnMod(settle.to);
          settle = null;
        }
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          if (beat.time !== beatTime) {
            beatsSincePlay += beatTime === null ? 1 : beatsBetween(getScheduler, beatTime, beat.time);
            beatTime = beat.time;
            isDown = beat.countPosition === 1;
          }
          lastProgress = progress.update(getScheduler, now, beat.time, true);
          turn = restTurn + (beatsSincePlay - 1 + lastProgress) / 2;
          const slice = mostRecentSlice(getScheduler, now);
          // subIndex guards a pattern change React hasn't rendered yet (a
          // frame at most).
          if (slice && slice.time >= beat.time && now - slice.time < CLICK_FLASH_SEC && slice.subIndex < nMain) {
            litIndex = slice.subIndex;
          }
        }
      } else {
        if (wasPlaying && beatTime !== null) {
          // Stop pressed: finish turning to the next vertical, or ease back
          // if the beat had barely started.
          const from = restTurn + (beatsSincePlay - 1 + lastProgress) / 2;
          const back = lastProgress < STOP_BACK_FRACTION;
          const beatLeft = (1 - lastProgress) * (60 / getScheduler().getBpm());
          const to = restTurn + (beatsSincePlay - 1 + (back ? 0 : 1)) / 2;
          settle = { from, to, start: now, dur: back ? STOP_BACK_SEC : Math.min(STOP_FINISH_MAX_SEC, beatLeft) };
          restTurn = halfTurnMod(to);
          progress.reset();
          beatTime = null;
          beatsSincePlay = 0;
          isDown = false;
          lastProgress = 0;
        }
        if (settle) {
          const t = settle.dur <= 0 ? 1 : Math.min(1, (now - settle.start) / settle.dur);
          const eased = 1 - (1 - t) ** 3; // ease-out
          turn = settle.from + (settle.to - settle.from) * eased;
          if (t >= 1) settle = null;
        }
      }
      wasPlaying = playing;

      const deg = (((turn % 1) + 1) % 1) * 360;
      if (deg !== shownTurn) {
        shownTurn = deg;
        rotorRef.current?.setAttribute('transform', `rotate(${f2(deg)})`);
      }

      const dotEls = dotGroupRef.current?.children;
      if (dotEls) {
        // Stopped, and just after Play until the first click, the beat dot
        // shows count 1 -- what Play starts on.
        const beatIsDown = !playing || beatTime === null || isDown;
        for (let i = 0; i < dotEls.length; i++) {
          const main = i % nMain; // a shadow's partner
          const lit = main === litIndex;
          const down = main === 0 && beatIsDown;
          const state = `${lit}-${down}`;
          const el = dotEls[i];
          if (shownDot.get(el) === state) continue;
          shownDot.set(el, state);
          el.classList.toggle('spinner__dot--lit', lit);
          el.classList.toggle('spinner__dot--down', down);
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  const r = radius;
  return (
    <div className="spinner" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="spinner__svg" preserveAspectRatio="xMidYMid meet">
        <g transform={`translate(${f2(cx)} ${f2(cy)})`}>
          {/* Turns as one: the tinted half (at rest, the right half), the
              outline (a circle, so turning it changes nothing -- it's in here
              only to sit between the two) and the diameter. */}
          <g ref={rotorRef}>
            <path d={`M 0 ${f2(-r)} A ${f2(r)} ${f2(r)} 0 0 1 0 ${f2(r)} Z`} className="spinner__half" />
            <circle r={r} className="spinner__outline" />
            <line x1={0} y1={f2(-r)} x2={0} y2={f2(r)} className="spinner__diameter" />
          </g>
          <g ref={dotGroupRef} key={`${subdivision}-${swing}-${look.shadowDots}`}>
            {dots.map((dot, i) => {
              const { x, y } = turnXY(dot.turn, r);
              const cls = [
                'spinner__dot',
                dot.kind === 'beat' ? 'spinner__dot--beat' : 'spinner__dot--sub',
                dot.shadow ? 'spinner__dot--shadow' : '',
              ].join(' ');
              return <circle key={i} cx={f2(x)} cy={f2(y)} r={dot.kind === 'beat' ? BEAT_DOT_R : SUB_DOT_R} className={cls} />;
            })}
          </g>
          <circle r={HUB_R} className="spinner__hub" />
        </g>
      </svg>
    </div>
  );
}
