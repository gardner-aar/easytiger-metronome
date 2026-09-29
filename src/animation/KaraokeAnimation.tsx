import { useEffect, useLayoutEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, mostRecentBeat, mostRecentSlice, subdivisionFractions } from './animTiming';
import type { KaraokeLook, KaraokePump } from './karaokeLook';
import './animCommon.css';
import './KaraokeAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most -- see
// PendulumAnimation.tsx for why these loops have one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Karaoke (2026-09-28, from a wireframe; v2 the same day). One beat as a line
// of counting syllables -- a rounded box for the beat, then "&" (Sub 2),
// "le li" (Sub 3) or "e & ah" (Sub 4) -- and a karaoke ball that bounces onto
// each one as its click sounds. The box holds the count number (Count 2+) or
// a heart (Count off), and pumps gently on every beat click. The ball lands on
// the box's flat top.
//
// With Swing (Sub 2 / 4 only, like the scheduler) the short syllable of each
// long-short pair is italic, in parentheses: "1 (&)", "1 (e) & (ah)".
//
// The ball lands exactly on each click: its path is split at the same
// fractions of the beat the subdivision clicks fall on (subdivisionFractions),
// and how far through the beat it is comes from BeatProgress, so a mid-beat
// tempo change bends it rather than jumping (CLAUDE.md's animation-sync
// rules). Each hop is a parabola between two landing points, higher for a
// longer hop in time -- so with Swing the long-short feel is in the bounce.
//
// Trial options (Settings > Advanced > Animations > Karaoke, karaokeLook.ts):
// Hop Back (after the last syllable the ball hops back left to the box) or
// Wrap Around (it keeps going right, off the edge, and comes back in from the
// left edge onto the box, as if the screen wrapped); Even or By Timing
// syllable spacing with Swing; Soft Pulse, Lub-Dub or Squash pump (Squash:
// the box flattens under the landing ball and springs back); the ball with Sub
// off (bouncing on the box) or not; and syllable lighting. (A Scrolling Line
// wrap, the line sliding left under the ball, was tried first and removed the
// same day: too hard to follow while playing.)
//
// The box is drawn around its own 0,0 inside a <g> and pumped with an SVG
// scale() attribute -- never CSS transform-origin, which iOS Safari gets
// wrong on SVG (see BeatCounter.tsx).
// ---------------------------------------------------------------------------

// Design units, before the line is scaled to fit the view (fitScale).
const BOX = 52;
const BOX_HALF = BOX / 2;
const BOX_RADIUS = 10;
const BOX_STROKE = 4; // KaraokeAnimation.css
// The heart inside the box with Count off.
const HEART_HALF = 16;
const FONT = 26;
// Rough widths (em) of the syllable glyphs in a bold system face -- only used
// to space the line, so they needn't be exact.
const GLYPH_EM: Record<string, number> = {
  '&': 0.72, l: 0.28, e: 0.58, i: 0.28, a: 0.58, h: 0.62, '(': 0.33, ')': 0.33,
};
// Space between neighbouring items' estimated edges.
const ITEM_GAP = 12;
// An x-height top with dominant-baseline: central, as a fraction of the font
// size (the syllables are lowercase now; "&" and "l" are taller, so the ball
// lands a little above those).
const TEXT_TOP = -0.37 * FONT;
const BALL_R = 8;
// Where the ball's center sits when it's resting on the box's flat top and on
// a syllable.
const LAND_BOX = -BOX_HALF - BOX_STROKE / 2 - BALL_R;
const LAND_TEXT = TEXT_TOP - 3 - BALL_R;
// A hop taking a whole beat (Sub off) rises this far; shorter ones by the
// square root of their share of the beat.
const HOP_MAX = 60;
const BLOCK_TOP = LAND_BOX - HOP_MAX - BALL_R;
const BLOCK_BOTTOM = BOX_HALF + BOX_STROKE / 2;
// Viewbox units kept clear at the view's edges.
const EDGE_X = 10;
const EDGE_Y = 6;
const MIN_SCALE = 0.5;
const MAX_SCALE = 1.8;

// The box's pump: a scale bump, fast in, easing out, never longer than
// PUMP_BEAT_SHARE of the beat so it settles before the next click.
const PUMP_MAX_SEC = 0.35;
const PUMP_BEAT_SHARE = 0.6;
const PUMP_ATTACK_SEC = 0.035;
const PUMP_SOFT = 0.08;
const PUMP_LUB = 0.09;
const PUMP_DUB = 0.05;
// Squash: the box's height drops by up to this share, standing on its bottom
// edge, and widens by half as much; it springs back with a damped wobble of
// SQUASH_CYCLES cycles (squashAmount).
const SQUASH_DEPTH = 0.14;
const SQUASH_WIDEN = 0.5;
const SQUASH_ATTACK_SEC = 0.03;
const SQUASH_CYCLES = 1.5;
// The box's outer half-height: its bottom edge, and minus its flat top.
const BOX_OUTER = BOX_HALF + BOX_STROKE / 2;
// The ball rides the box's top for this share of its first hop after
// landing, fading out, so it doesn't float above a squashed (or hover inside
// a swelled) box as it takes off.
const RIDE_SHARE = 0.25;

// Stop: the ball hops home (to the box) in this long.
const STOP_HOP_SEC = 0.35;
const STOP_HOP_H = 18;

const SYLLABLES: Record<2 | 3 | 4, string[]> = {
  2: ['&'],
  3: ['le', 'li'],
  4: ['e', '&', 'ah'],
};

const f2 = (n: number) => n.toFixed(2);

function textWidth(s: string): number {
  let em = 0;
  for (const c of s) em += GLYPH_EM[c] ?? 0.6;
  return em * FONT;
}

// A heart centered on 0,0, 2 * half wide.
function heartPath(half: number): string {
  const p = (x: number, y: number) => `${f2(x * half)} ${f2(y * half)}`;
  return [
    `M ${p(0, 0.9)}`,
    `C ${p(-0.35, 0.6)}, ${p(-1, 0.2)}, ${p(-1, -0.35)}`,
    `C ${p(-1, -0.75)}, ${p(-0.7, -0.95)}, ${p(-0.45, -0.95)}`,
    `C ${p(-0.2, -0.95)}, ${p(-0.05, -0.8)}, ${p(0, -0.6)}`,
    `C ${p(0.05, -0.8)}, ${p(0.2, -0.95)}, ${p(0.45, -0.95)}`,
    `C ${p(0.7, -0.95)}, ${p(1, -0.75)}, ${p(1, -0.35)}`,
    `C ${p(1, 0.2)}, ${p(0.35, 0.6)}, ${p(0, 0.9)} Z`,
  ].join(' ');
}
const HEART_D = heartPath(HEART_HALF);

interface Slot {
  // Syllable text, or null for the box.
  text: string | null;
  // Swing's short syllable (italic, in parentheses).
  short: boolean;
  x: number;
  land: number;
}

export interface KaraokeLayout {
  slots: Slot[];
  // The beat's timing: slot k's click is at fraction fr[k] of the beat;
  // fr[slots.length] = 1 (the next beat).
  fr: number[];
  // Wrap Around: the view's width in line units -- the ball's last hop goes
  // this far past the box, drawn wrapped back by it. 0 for Hop Back.
  wrapWidth: number;
  // The view's right edge in line units.
  viewRight: number;
  scale: number;
  originX: number;
  originY: number;
}

export function karaokeLayout(
  view: AnimView,
  subdivision: SubdivisionValue,
  swing: boolean,
  look: KaraokeLook,
): KaraokeLayout {
  const syl = subdivision === null ? [] : SYLLABLES[subdivision];
  const n = syl.length + 1;
  const fr = [0, ...subdivisionFractions(subdivision, swing), 1];
  const useSwing = swing && (subdivision === 2 || subdivision === 4);
  // Each long-short pair starts on an even slot, so the odd ones are short.
  const isShort = (k: number) => useSwing && k % 2 === 1;
  const label = (s: string, k: number) => (isShort(k) ? `(${s})` : s);
  const widths = [BOX, ...syl.map((s, i) => textWidth(label(s, i + 1))), BOX];
  // Where each slot sits along the beat: by its timing, or evenly.
  const sp = useSwing && look.swingSpacing === 'even' ? [...Array(n + 1).keys()].map((k) => k / n) : fr;
  let unit = 0;
  for (let k = 0; k < n; k++) {
    const need = (widths[k] + widths[k + 1]) / 2 + ITEM_GAP;
    unit = Math.max(unit, need / (sp[k + 1] - sp[k]));
  }
  const slots: Slot[] = [{ text: null, short: false, x: 0, land: LAND_BOX }];
  syl.forEach((s, i) => slots.push({ text: label(s, i + 1), short: isShort(i + 1), x: unit * sp[i + 1], land: LAND_TEXT }));

  const left = -BOX_HALF - BOX_STROKE / 2;
  const right = slots[n - 1].x + widths[n - 1] / 2;
  const avail = view.h - view.bottomClearance;
  const fit = Math.min((view.w - 2 * EDGE_X) / (right - left), (avail - 2 * EDGE_Y) / (BLOCK_BOTTOM - BLOCK_TOP));
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fit));
  const originX = view.w / 2 - (scale * (left + right)) / 2;
  const originY = EDGE_Y + (avail - 2 * EDGE_Y - scale * (BLOCK_BOTTOM - BLOCK_TOP)) / 2 - scale * BLOCK_TOP;
  const wrapWidth = look.wrap === 'wrap' ? view.w / scale : 0;
  const viewRight = (view.w - originX) / scale;
  return { slots, fr, wrapWidth, viewRight, scale, originX, originY };
}

// Where the ball is at `progress` (0..1) through the beat, in line units. Pure,
// so the landings can be checked numerically: at progress fr[k] the ball is
// exactly on slot k. With Wrap Around the last hop runs to x = wrapWidth (the
// box, one view-width on), so x can be past the view's right edge -- the
// caller draws it wrapped (x - wrapWidth) too.
export function ballAt(layout: KaraokeLayout, progress: number): { x: number; y: number } {
  const { slots, fr, wrapWidth } = layout;
  const n = slots.length;
  let k = 0;
  while (k < n - 1 && progress >= fr[k + 1]) k++;
  const span = fr[k + 1] - fr[k];
  const t = span > 0 ? Math.min(1, Math.max(0, (progress - fr[k]) / span)) : 1;
  const from = slots[k];
  const toX = k + 1 < n ? slots[k + 1].x : wrapWidth;
  const toLand = k + 1 < n ? slots[k + 1].land : LAND_BOX;
  const h = HOP_MAX * Math.sqrt(span);
  return {
    x: from.x + (toX - from.x) * t,
    y: from.land + (toLand - from.land) * t - 4 * h * t * (1 - t),
  };
}

// The box's shape `since` seconds after its click: its SVG transform, and
// how far its flat top has moved (down positive), for the ball to ride.
function pumpShape(kind: KaraokePump, since: number, beatSec: number): { transform: string; topShift: number } {
  const dur = Math.min(PUMP_MAX_SEC, PUMP_BEAT_SHARE * beatSec);
  if (kind === 'squash') {
    const q = squashAmount(since, dur);
    const sy = 1 - SQUASH_DEPTH * q;
    const sx = 1 + SQUASH_DEPTH * SQUASH_WIDEN * q;
    // Scaled about its bottom edge, so it stays standing on the "floor".
    return {
      transform: `translate(0 ${BOX_OUTER}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(0 ${-BOX_OUTER})`,
      topShift: 2 * BOX_OUTER * (1 - sy),
    };
  }
  const s = pumpScale(kind, since, dur);
  return { transform: `scale(${s.toFixed(3)})`, topShift: -BOX_OUTER * (s - 1) };
}

// A scale bump (1 = none) for Soft Pulse and Lub-Dub, lasting `dur`.
function pumpScale(kind: KaraokePump, since: number, dur: number): number {
  if (since < 0) return 1;
  const bump = (t: number, amount: number, d: number) => {
    if (t < 0 || t >= d) return 0;
    const attack = Math.min(PUMP_ATTACK_SEC, d / 3);
    if (t < attack) return (amount * t) / attack;
    const u = (t - attack) / (d - attack);
    return amount * (1 - u * u * (3 - 2 * u)); // smoothstep down
  };
  if (kind === 'lubdub') {
    return 1 + bump(since, PUMP_LUB, dur * 0.45) + bump(since - dur * 0.5, PUMP_DUB, dur * 0.45);
  }
  return 1 + bump(since, PUMP_SOFT, dur);
}

// Squash's amount (1 = fully squashed, negative = stretched past rest) over
// `dur`: a quick press, then a damped spring back through SQUASH_CYCLES
// wobbles. Decays to ~0 by the end (e^-5), so cutting it off there doesn't
// show.
export function squashAmount(since: number, dur: number): number {
  if (since < 0 || since >= dur) return 0;
  const attack = Math.min(SQUASH_ATTACK_SEC, dur / 4);
  if (since < attack) return since / attack;
  const u = (since - attack) / (dur - attack);
  return Math.exp(-5 * u) * Math.cos(2 * Math.PI * SQUASH_CYCLES * u);
}

interface KaraokeAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen's useActivePattern), so the line changes
  // when the audio does.
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  look: KaraokeLook;
}

// Reads the audio clock directly every frame (CLAUDE.md's animation-sync
// rule); React renders only the line's structure, and the loop writes the
// ball, the pump, the digit and the syllables' lighting straight to the DOM.
export function KaraokeAnimation({ isPlaying, getScheduler, count, subdivision, swing, look }: KaraokeAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const layout = karaokeLayout(view, subdivision, swing, look);
  const showBall = subdivision !== null || look.ballWithSubOff;

  // What the frame loop (keyed only on getScheduler) needs, through a ref.
  const { pump, lightSyllables } = look;
  const live = useRef({ isPlaying, layout, count, pump, lightSyllables });
  useEffect(() => {
    live.current = { isPlaying, layout, count, pump, lightSyllables };
  });

  const pumpRef = useRef<SVGGElement | null>(null);
  const digitRef = useRef<SVGTextElement | null>(null);
  const boxRef = useRef<SVGRectElement | null>(null);
  const ballRef = useRef<SVGCircleElement | null>(null);
  // Wrap Around's second ball, one view-width to the left: the one coming in
  // from the left edge while the first goes off the right.
  const ghostRef = useRef<SVGCircleElement | null>(null);
  const lineRef = useRef<SVGGElement | null>(null);
  const syllableEls = useRef<Element[]>([]);
  const structureKey = `${count}-${subdivision}-${swing}`;
  useLayoutEffect(() => {
    syllableEls.current = lineRef.current ? Array.from(lineRef.current.querySelectorAll('.karaoke__syllable')) : [];
  }, [structureKey]);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;
    const progress = new BeatProgress();
    let wasPlaying = false;
    // The last playing frame's ball, for Stop to hop home from.
    let last: { x: number; y: number } | null = null;
    let countPos = 1;
    let stopHop: { fromX: number; fromY: number; start: number } | null = null;
    // Last value written per element/attribute, so a frame only touches what
    // changed.
    const shown = new WeakMap<Element, Map<string, string>>();
    const write = (el: Element | null, attr: string, value: string) => {
      if (!el) return;
      let attrs = shown.get(el);
      if (!attrs) shown.set(el, (attrs = new Map()));
      if (attrs.get(attr) === value) return;
      attrs.set(attr, value);
      el.setAttribute(attr, value);
    };
    const shownText = new WeakMap<Element, string>();
    const shownClass = new WeakMap<Element, string>();

    function frame() {
      const now = getAudioContext().currentTime;
      const { isPlaying: playing, layout: lay, count: cnt, pump: pumpKind, lightSyllables: light } = live.current;

      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[karaoke] frame loop alive, playing=', playing);
      }

      // Resting: the ball on the box, everything lit.
      let ballX = 0;
      let ballY = LAND_BOX;
      let shape = { transform: 'scale(1.000)', topShift: 0 };
      // Syllables reached this beat (1-based slot index); Infinity = all lit.
      let reached = Infinity;
      let active = false;
      if (playing) {
        stopHop = null;
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          active = true;
          const p = progress.update(getScheduler, now, beat.time, true);
          const b = ballAt(lay, p);
          ballX = b.x;
          ballY = b.y;
          last = b;
          const beatSec = Math.max(0.05, getScheduler().getNextBeatTime(now) - beat.time);
          shape = pumpShape(pumpKind, now - beat.time, beatSec);
          // Just after landing on the box, the ball rides its moving top.
          const ride = Math.max(0, 1 - p / (lay.fr[1] * RIDE_SHARE));
          ballY += shape.topShift * ride;
          countPos = beat.countPosition ?? 1;
          const slice = mostRecentSlice(getScheduler, now);
          reached = slice && slice.time >= beat.time ? slice.subIndex : 0;
        }
      } else {
        if (wasPlaying && last) {
          // Stop: hop home to the box. Mid-wrap, from whichever ball is on
          // screen -- past the right edge that's the wrapped one.
          const fromX = lay.wrapWidth > 0 && last.x > lay.viewRight ? last.x - lay.wrapWidth : last.x;
          stopHop = { fromX, fromY: last.y, start: now };
          progress.reset();
          last = null;
        }
        if (stopHop) {
          const t = Math.min(1, (now - stopHop.start) / STOP_HOP_SEC);
          const e = t * t * (3 - 2 * t);
          active = true;
          ballX = stopHop.fromX * (1 - e);
          ballY = stopHop.fromY + (LAND_BOX - stopHop.fromY) * e - 4 * STOP_HOP_H * t * (1 - t);
          if (t >= 1) {
            stopHop = null;
            active = false;
            ballX = 0;
            ballY = LAND_BOX;
          }
        }
        if (!active) countPos = 1;
      }
      wasPlaying = playing;

      write(ballRef.current, 'transform', `translate(${f2(ballX)} ${f2(ballY)})`);
      // The wrapped copy only exists on the way off the right edge (it's out
      // of view to the left otherwise, but hidden to be sure).
      const wrapping = lay.wrapWidth > 0 && ballX > lay.slots[lay.slots.length - 1].x;
      write(ghostRef.current, 'visibility', wrapping ? 'visible' : 'hidden');
      if (wrapping) write(ghostRef.current, 'transform', `translate(${f2(ballX - lay.wrapWidth)} ${f2(ballY)})`);
      write(pumpRef.current, 'transform', shape.transform);

      const digit = digitRef.current;
      if (digit && cnt !== null) {
        const pos = (((countPos - 1) % cnt) + cnt) % cnt + 1;
        const text = String(pos);
        if (shownText.get(digit) !== text) {
          shownText.set(digit, text);
          digit.textContent = text;
          digit.classList.toggle('karaoke__digit--downbeat', pos === 1);
          // The box's border in the "1"'s ink too (Count 2+ only: with Count
          // off there's no digit, and the box remounts without the class).
          boxRef.current?.classList.toggle('karaoke__box--downbeat', pos === 1);
        }
      }
      const syllables = syllableEls.current;
      for (let j = 0; j < syllables.length; j++) {
        // Lit as the ball lands on each.
        const dim = light && active && j + 1 > reached;
        const cls = dim ? 'dim' : 'lit';
        const el = syllables[j];
        if (shownClass.get(el) !== cls) {
          shownClass.set(el, cls);
          el.classList.toggle('karaoke__syllable--dim', dim);
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  const { slots, scale, originX, originY } = layout;
  return (
    <div className="karaoke" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="karaoke__svg" preserveAspectRatio="xMidYMid meet">
        <g transform={`translate(${f2(originX)} ${f2(originY)}) scale(${scale.toFixed(4)})`}>
          <g ref={lineRef} key={structureKey}>
            <g ref={pumpRef}>
              <rect
                ref={boxRef}
                x={-BOX_HALF}
                y={-BOX_HALF}
                width={BOX}
                height={BOX}
                rx={BOX_RADIUS}
                className="karaoke__box"
              />
              {count !== null ? (
                <text ref={digitRef} y={1} textAnchor="middle" dominantBaseline="central" className="karaoke__digit">
                  {/* Written by the frame loop. */}1
                </text>
              ) : (
                <path d={HEART_D} className="karaoke__heart" />
              )}
            </g>
            {slots.slice(1).map((slot, i) => (
              <text
                key={i}
                x={f2(slot.x)}
                textAnchor="middle"
                dominantBaseline="central"
                className={slot.short ? 'karaoke__syllable karaoke__syllable--short' : 'karaoke__syllable'}
              >
                {slot.text}
              </text>
            ))}
          </g>
          {showBall && <circle ref={ballRef} r={BALL_R} className="karaoke__ball" />}
          {showBall && layout.wrapWidth > 0 && (
            <circle ref={ghostRef} r={BALL_R} className="karaoke__ball" visibility="hidden" />
          )}
        </g>
      </svg>
    </div>
  );
}
