import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, CLICK_FLASH_SEC, mostRecentBeat, mostRecentSlice, subdivisionFractions } from './animTiming';
import type { SpinnerLook, SpinnerPointer } from './spinnerLook';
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
// including a 6 o'clock one for the beat -- drawn like their partners, or
// paler (Solid Shadow Dots off).
//
// A pointer (Settings > ... > Spinner > Pointer: Triangle by default, or an
// open Arrow, a Needle, or None) marks the diameter's active end -- the one
// at 12 when Play starts. With a pointer, a dot lights only when the
// pointer's end passes it, never under the other end (so on alternate beats
// only the Shadow Dots light, if they're on); with None, both ends light
// their dots, as before. Subdivision lighting can be turned off.
//
// The click markers (Settings > ... > Spinner > Click Markers) are
// triangles pointing in at the center by default -- their tips just inside
// the circle, so the diameter looks like it flicks them as it passes -- or
// dots. With Vibrate on, a flicked marker rings for a moment: a small
// sideways wobble in the direction the line pushed it, dying away (a damped
// oscillation on the audio clock). Only the markers that light (see the
// pointer, above) are flicked.
//
// The beat marker is a little bigger than the rest: the downbeat hue on count
// 1, the marker ink on other beats. Markers change color on their click but
// never size (a grow-on-click flash was distracting at speed). Colors are the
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
// Triangle markers, pointing in: the tip TRI_TIP_IN inside the circle, the
// base outside it.
const BEAT_TRI_LEN = 22;
const BEAT_TRI_HALF_W = 11;
const SUB_TRI_LEN = 16;
const SUB_TRI_HALF_W = 8;
const TRI_TIP_IN = 5;
// How far any marker reaches outside the circle.
const MARKER_OUTER = Math.max(BEAT_DOT_R, BEAT_TRI_LEN - TRI_TIP_IN);

// Vibrate: a flicked marker's sideways offset (viewBox units) is
// VIB_AMPLITUDE x e^(-t / VIB_DECAY_SEC) x sin(2 pi VIB_HZ t), for
// VIB_SEC. Positive is clockwise -- the way the line pushed it.
const VIB_AMPLITUDE = 3;
const VIB_HZ = 16;
const VIB_DECAY_SEC = 0.06;
const VIB_SEC = 0.3;
const HUB_R = 7;
const EDGE_MARGIN = 6;

// Stop: the halves finish turning forward to where they rest -- the next
// vertical, or with a pointer, the next time the pointer is at 12 (up to a
// full turn), so Play always starts with it there -- easing out, in about a
// second per turn but at least STOP_FINISH_MIN_SEC, at most
// STOP_FINISH_MAX_SEC, and never slower than the normal motion. Stopped
// within the first STOP_BACK_FRACTION of that stretch, they ease back instead.
const STOP_FINISH_MIN_SEC = 0.15;
const STOP_FINISH_MAX_SEC = 0.5;
const STOP_BACK_FRACTION = 0.1;
const STOP_BACK_SEC = 0.25;

// The pointer at the diameter's active end, drawn pointing up (the rotor's
// own 12 o'clock), its tip just short of the beat dot.
const POINTER_GAP = 3;
const TRIANGLE_LEN = 18;
const TRIANGLE_HALF_W = 10;
const CHEVRON_LEN = 13;
const CHEVRON_HALF_W = 10;
const NEEDLE_HALF_W = 5;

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
// view's bottomClearance (off the ⋯ button), with room for the beat marker.
function spinnerGeom(view: AnimView): { cx: number; cy: number; radius: number } {
  const avail = view.h - view.bottomClearance;
  const radius = Math.min(avail, view.w) / 2 - MARKER_OUTER - EDGE_MARGIN;
  return { cx: view.w / 2, cy: avail / 2, radius: Math.max(20, radius) };
}

function turnXY(turn: number, radius: number): { x: number; y: number } {
  const a = turn * 2 * Math.PI;
  return { x: Math.sin(a) * radius, y: -Math.cos(a) * radius };
}

const f2 = (n: number) => n.toFixed(2);

// A triangle marker pointing in (+y), its tip TRI_TIP_IN inside the circle.
function trianglePoints(beat: boolean): string {
  const len = beat ? BEAT_TRI_LEN : SUB_TRI_LEN;
  const w = beat ? BEAT_TRI_HALF_W : SUB_TRI_HALF_W;
  const back = TRI_TIP_IN - len;
  return `0,${TRI_TIP_IN} ${w},${back} ${-w},${back}`;
}

function Pointer({ kind, radius }: { kind: SpinnerPointer; radius: number }) {
  const tip = -(radius - BEAT_DOT_R - POINTER_GAP);
  if (kind === 'triangle') {
    const base = tip + TRIANGLE_LEN;
    return (
      <polygon
        points={`0,${f2(tip)} ${TRIANGLE_HALF_W},${f2(base)} ${-TRIANGLE_HALF_W},${f2(base)}`}
        className="spinner__pointer spinner__pointer--fill"
      />
    );
  }
  if (kind === 'chevron') {
    const back = tip + CHEVRON_LEN;
    return (
      <polyline
        points={`${-CHEVRON_HALF_W},${f2(back)} 0,${f2(tip)} ${CHEVRON_HALF_W},${f2(back)}`}
        className="spinner__pointer spinner__pointer--line"
      />
    );
  }
  if (kind === 'needle') {
    // The active half of the diameter as a clock needle: wide at the hub,
    // tapering to the tip.
    return (
      <polygon
        points={`${-NEEDLE_HALF_W},0 0,${f2(tip)} ${NEEDLE_HALF_W},0`}
        className="spinner__pointer spinner__pointer--fill"
      />
    );
  }
  return null;
}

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
  const { pointer, subFlash, vibrate } = look;
  const live = useRef({ isPlaying, mainCount, pointer, subFlash, vibrate });
  useEffect(() => {
    live.current = { isPlaying, mainCount, pointer, subFlash, vibrate };
  });

  const rotorRef = useRef<SVGGElement | null>(null);
  const dotGroupRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;
    const progress = new BeatProgress();
    let wasPlaying = false;
    // The rotation, in full turns: where it rests (0 or 0.5 -- the tinted
    // half, and the pointer's end, on the right/top or the left/bottom; with
    // a pointer it always rests at 0), and while playing, how many beats have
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
    // Vibrate: when each marker was last flicked (a slice's time), and the
    // offset last written to it.
    const flickedAt = new WeakMap<Element, number>();
    const shownOffset = new WeakMap<Element, number>();

    function frame() {
      const now = getAudioContext().currentTime;
      const { isPlaying: playing, mainCount: nMain, pointer: ptr, subFlash: flash, vibrate: vib } = live.current;

      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[spinner] frame loop alive, playing=', playing);
      }

      let turn = restTurn;
      let litIndex = -1;
      // The click just flicked (its main index and time), lit or not.
      let flickIndex = -1;
      let flickTime = 0;
      // Whether the active (pointer) end is sweeping the right half -- where
      // the dots are -- or the left, where their shadows are.
      let activeOnRight = true;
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
          if (slice && slice.time >= beat.time && slice.subIndex < nMain) {
            flickIndex = slice.subIndex;
            flickTime = slice.time;
            if (flash && now - slice.time < CLICK_FLASH_SEC) litIndex = slice.subIndex;
          }
          activeOnRight = (Math.round(restTurn * 2) + beatsSincePlay - 1) % 2 === 0;
        }
      } else {
        if (wasPlaying && beatTime !== null) {
          // Stop pressed: finish turning to the next rest position (a
          // vertical, or with a pointer, the pointer at 12), or ease back if
          // it had barely left the last one.
          const from = restTurn + (beatsSincePlay - 1 + lastProgress) / 2;
          const unit = ptr === 'none' ? 0.5 : 1;
          const into = from / unit - Math.floor(from / unit);
          const back = into < STOP_BACK_FRACTION;
          const to = (back ? Math.floor(from / unit) : Math.ceil(from / unit)) * unit;
          // Turns left x 2 = beats left at the normal speed.
          const normalLeft = (to - from) * 2 * (60 / getScheduler().getBpm());
          const forwardSec = Math.min(
            normalLeft,
            Math.min(STOP_FINISH_MAX_SEC, Math.max(STOP_FINISH_MIN_SEC, to - from)),
          );
          settle = { from, to, start: now, dur: back ? STOP_BACK_SEC : forwardSec };
          restTurn = halfTurnMod(to);
          progress.reset();
          beatTime = null;
          beatsSincePlay = 0;
          isDown = false;
          lastProgress = 0;
        }
        // A pointer chosen (in Settings) while resting pointer-down: rest
        // pointer-up, so Play starts with it at 12.
        if (!settle && ptr !== 'none') restTurn = 0;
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
          const isShadow = i >= nMain;
          // With a pointer, only the marker the pointer's end is passing is
          // flicked (lights, vibrates) -- not the one under the other end.
          const active = ptr === 'none' || isShadow !== activeOnRight;
          const lit = active && main === litIndex;
          const down = main === 0 && beatIsDown;
          // Each marker is a <g> placed and turned to face the center; its
          // shape is the child that's colored and shaken.
          const shape = dotEls[i].firstElementChild;
          if (!shape) continue;
          const state = `${lit}-${down}`;
          if (shownDot.get(shape) !== state) {
            shownDot.set(shape, state);
            shape.classList.toggle('spinner__dot--lit', lit);
            shape.classList.toggle('spinner__dot--down', down);
          }
          if (active && main === flickIndex) flickedAt.set(shape, flickTime);
          const since = now - (flickedAt.get(shape) ?? -Infinity);
          const offset =
            vib && playing && since >= 0 && since < VIB_SEC
              ? Math.round(
                  VIB_AMPLITUDE * Math.exp(-since / VIB_DECAY_SEC) * Math.sin(2 * Math.PI * VIB_HZ * since) * 100,
                ) / 100
              : 0;
          if ((shownOffset.get(shape) ?? 0) !== offset) {
            shownOffset.set(shape, offset);
            if (offset === 0) shape.removeAttribute('transform');
            else shape.setAttribute('transform', `translate(${offset} 0)`);
          }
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
            <Pointer kind={pointer} radius={r} />
          </g>
          <g ref={dotGroupRef} key={`${subdivision}-${swing}-${look.shadowDots}-${look.marker}`}>
            {dots.map((dot, i) => {
              const { x, y } = turnXY(dot.turn, r);
              const cls = [
                'spinner__dot',
                dot.kind === 'beat' ? 'spinner__dot--beat' : 'spinner__dot--sub',
                dot.shadow && !look.shadowSolid ? 'spinner__dot--shadow' : '',
              ].join(' ');
              const beat = dot.kind === 'beat';
              return (
                // Placed on the circle and turned so its local +y points at
                // the center (and +x is clockwise, the way the line moves).
                <g key={i} transform={`translate(${f2(x)} ${f2(y)}) rotate(${f2(dot.turn * 360)})`}>
                  {look.marker === 'triangle' ? (
                    <polygon points={trianglePoints(beat)} className={cls} />
                  ) : (
                    <circle r={beat ? BEAT_DOT_R : SUB_DOT_R} className={cls} />
                  )}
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
