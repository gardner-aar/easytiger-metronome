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
// Karaoke (2026-09-28, from a wireframe). One beat as a line of counting
// syllables -- a heart for the beat, then "And" (Sub 2), "Le Li" (Sub 3) or
// "E And Ah" (Sub 4) -- and a karaoke ball that bounces onto each one as its
// click sounds. The heart holds the count number (Count 2+) or is empty
// (Count off), and pumps gently on every beat click.
//
// With Swing (Sub 2 / 4 only, like the scheduler) the long syllables get an
// underscore -- the heart a line under it, trailing right like a shadow --
// and the short ones an asterisk: "1__ E* And_ Ah*".
//
// The ball lands exactly on each click: its path is split at the same
// fractions of the beat the subdivision clicks fall on (subdivisionFractions),
// and how far through the beat it is comes from BeatProgress, so a mid-beat
// tempo change bends it rather than jumping (CLAUDE.md's animation-sync
// rules). Each hop is a parabola between two landing points, higher for a
// longer hop in time -- so with Swing the long-short feel is in the bounce.
//
// Trial options (Settings > Advanced > Animations > Karaoke, karaokeLook.ts):
// Hop Back (the line stays; the ball hops back to the heart, whose number
// changes) or Scrolling Line (the line slides left under the ball, the next
// beat coming in from the right); Even or By Timing syllable spacing with
// Swing; Soft Pulse or Lub-Dub pump; the ball with Sub off (bouncing on the
// heart) or not; and syllable lighting.
//
// The heart is drawn around its own 0,0 inside a translated <g> and pumped
// with an SVG scale() attribute -- never CSS transform-origin, which iOS
// Safari gets wrong on SVG (see BeatCounter.tsx).
// ---------------------------------------------------------------------------

// Design units, before the line is scaled to fit the view (fitScale).
const HEART_W = 56;
const HEART_HALF = HEART_W / 2;
// The heart path's extents (heartPath), as multiples of HEART_HALF.
const HEART_TOP = -0.95 * HEART_HALF;
const HEART_BOTTOM = 0.9 * HEART_HALF;
const FONT = 26;
// Rough widths (em) of the syllable glyphs in a bold system face -- only used
// to space the line, so they needn't be exact.
const GLYPH_EM: Record<string, number> = {
  A: 0.72, E: 0.62, L: 0.58, n: 0.62, d: 0.62, h: 0.62, e: 0.58, i: 0.28, _: 0.55, '*': 0.45,
};
// Space between neighbouring items' estimated edges.
const ITEM_GAP = 10;
// A cap's top with dominant-baseline: central, as a fraction of the font size.
const CAP_TOP = -0.37 * FONT;
const BALL_R = 8;
// Where the ball's center sits when it's resting on the heart (just touching
// its lobes) and on a syllable.
const LAND_HEART = HEART_TOP - BALL_R + 1;
const LAND_TEXT = CAP_TOP - 3 - BALL_R;
// A hop taking a whole beat (Sub off) rises this far; shorter ones by the
// square root of their share of the beat.
const HOP_MAX = 60;
// Swing's long mark under the heart.
const SHADOW_Y = HEART_BOTTOM + 5;
const SHADOW_X1 = -4;
const SHADOW_X2 = HEART_HALF + 14;
const BLOCK_TOP = LAND_HEART - HOP_MAX - BALL_R;
const BLOCK_BOTTOM = SHADOW_Y + 4;
// Viewbox units kept clear at the view's edges.
const EDGE_X = 10;
const EDGE_Y = 6;
const MIN_SCALE = 0.5;
const MAX_SCALE = 1.8;

// The heart's pump: a scale bump, fast in, easing out, never longer than
// PUMP_BEAT_SHARE of the beat so it settles before the next click.
const PUMP_MAX_SEC = 0.35;
const PUMP_BEAT_SHARE = 0.6;
const PUMP_ATTACK_SEC = 0.035;
const PUMP_SOFT = 0.08;
const PUMP_LUB = 0.09;
const PUMP_DUB = 0.05;

// Stop: the ball hops home (to the heart) in this long.
const STOP_HOP_SEC = 0.35;
const STOP_HOP_H = 18;

const SYLLABLES: Record<2 | 3 | 4, string[]> = {
  2: ['And'],
  3: ['Le', 'Li'],
  4: ['E', 'And', 'Ah'],
};

const f2 = (n: number) => n.toFixed(2);

function textWidth(s: string): number {
  let em = 0;
  for (const c of s) em += GLYPH_EM[c] ?? 0.6;
  return em * FONT;
}

// A heart centered on 0,0, HEART_W wide.
function heartPath(): string {
  const s = HEART_HALF;
  const p = (x: number, y: number) => `${f2(x * s)} ${f2(y * s)}`;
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
const HEART_D = heartPath();

interface Slot {
  // Syllable text, or null for the heart.
  text: string | null;
  // Swing's mark: '_' long, '*' short, '' without Swing.
  mark: string;
  x: number;
  land: number;
}

export interface KaraokeLayout {
  slots: Slot[];
  // The beat's timing: slot k's click is at fraction fr[k] of the beat;
  // fr[slots.length] = 1 (the next beat).
  fr: number[];
  // One beat's width -- where the next beat's heart would be.
  unit: number;
  scroll: boolean;
  scale: number;
  originX: number;
  originY: number;
  // Beat groups drawn, relative to the current one (Scrolling Line draws the
  // neighbours too).
  kMin: number;
  kMax: number;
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
  const mark = (k: number) => (useSwing ? (k % 2 === 0 ? '_' : '*') : '');
  const labels = syl.map((s, i) => s + mark(i + 1));
  const widths = [HEART_W, ...labels.map(textWidth), HEART_W];
  // Where each slot sits along the beat: by its timing, or evenly.
  const sp = useSwing && look.swingSpacing === 'even' ? [...Array(n + 1).keys()].map((k) => k / n) : fr;
  let unit = 0;
  for (let k = 0; k < n; k++) {
    const need = (widths[k] + widths[k + 1]) / 2 + ITEM_GAP;
    unit = Math.max(unit, need / (sp[k + 1] - sp[k]));
  }
  const slots: Slot[] = [{ text: null, mark: mark(0), x: 0, land: LAND_HEART }];
  syl.forEach((s, i) => slots.push({ text: s, mark: mark(i + 1), x: unit * sp[i + 1], land: LAND_TEXT }));

  const left = -HEART_HALF;
  const right = slots[n - 1].x + widths[n - 1] / 2;
  const avail = view.h - view.bottomClearance;
  const fit = Math.min((view.w - 2 * EDGE_X) / (right - left), (avail - 2 * EDGE_Y) / (BLOCK_BOTTOM - BLOCK_TOP));
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fit));
  const originX = view.w / 2 - (scale * (left + right)) / 2;
  const originY = EDGE_Y + (avail - 2 * EDGE_Y - scale * (BLOCK_BOTTOM - BLOCK_TOP)) / 2 - scale * BLOCK_TOP;

  const scroll = look.wrap === 'scroll';
  let kMin = 0;
  let kMax = 0;
  if (scroll) {
    // Every beat that can be in view while the line moves one unit left.
    const xMin = -originX / scale;
    const xMax = (view.w - originX) / scale + unit;
    kMin = Math.floor((xMin - right) / unit);
    kMax = Math.ceil((xMax - left) / unit);
  }
  return { slots, fr, unit, scroll, scale, originX, originY, kMin, kMax };
}

// Where the ball is at `progress` (0..1) through the beat, in the current
// beat's own coordinates, and how far the line has scrolled. Pure, so the
// landings can be checked numerically: at progress fr[k] the ball is exactly
// on slot k.
export function ballAt(layout: KaraokeLayout, progress: number): { x: number; y: number; scrolled: number } {
  const { slots, fr, unit, scroll } = layout;
  const n = slots.length;
  let k = 0;
  while (k < n - 1 && progress >= fr[k + 1]) k++;
  const span = fr[k + 1] - fr[k];
  const t = span > 0 ? Math.min(1, Math.max(0, (progress - fr[k]) / span)) : 1;
  const from = slots[k];
  // The last hop lands on the next beat's heart: one unit on (Scrolling
  // Line), or back at this one (Hop Back).
  const toX = k + 1 < n ? slots[k + 1].x : scroll ? unit : 0;
  const toLand = k + 1 < n ? slots[k + 1].land : LAND_HEART;
  const h = HOP_MAX * Math.sqrt(span);
  return {
    x: from.x + (toX - from.x) * t,
    y: from.land + (toLand - from.land) * t - 4 * h * t * (1 - t),
    scrolled: scroll ? unit * progress : 0,
  };
}

// The heart's scale bump `since` seconds after its click.
function pumpScale(kind: KaraokePump, since: number, beatSec: number): number {
  if (since < 0) return 1;
  const dur = Math.min(PUMP_MAX_SEC, PUMP_BEAT_SHARE * beatSec);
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

interface BeatEls {
  k: number;
  pump: Element | null;
  digit: Element | null;
  syllables: Element[];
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
// ball, the scroll, the pump, the digits and the syllables' lighting straight
// to the DOM.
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

  const lineRef = useRef<SVGGElement | null>(null);
  const ballRef = useRef<SVGCircleElement | null>(null);
  const beatEls = useRef<BeatEls[]>([]);
  const structureKey = `${count}-${subdivision}-${swing}-${look.wrap}-${layout.kMin}-${layout.kMax}`;
  useLayoutEffect(() => {
    const line = lineRef.current;
    beatEls.current = line
      ? Array.from(line.querySelectorAll('.karaoke__beat')).map((g) => ({
          k: Number(g.getAttribute('data-k')),
          pump: g.querySelector('.karaoke__pump'),
          digit: g.querySelector('.karaoke__digit'),
          syllables: Array.from(g.querySelectorAll('.karaoke__syllable')),
        }))
      : [];
  }, [structureKey]);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;
    const progress = new BeatProgress();
    let wasPlaying = false;
    // The last playing frame's ball and scroll, for Stop to hop home from.
    let last: { x: number; y: number; scrolled: number } | null = null;
    let countPos = 1;
    let stopHop: { fromX: number; fromY: number; toX: number; scrollFrom: number; scrollTo: number; start: number } | null =
      null;
    // Last value written per element/attribute, so a frame only touches what
    // changed.
    const shown = new WeakMap<Element, string>();
    const write = (el: Element | null, attr: string, value: string) => {
      if (!el) return;
      const key = `${attr}=${value}`;
      if (shown.get(el) === key) return;
      shown.set(el, key);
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

      // Resting: the ball on the heart, the line home, everything lit.
      let ballX = 0;
      let ballY = LAND_HEART;
      let scrolled = 0;
      let scale = 1;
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
          scrolled = b.scrolled;
          last = b;
          countPos = beat.countPosition ?? 1;
          const slice = mostRecentSlice(getScheduler, now);
          reached = slice && slice.time >= beat.time ? slice.subIndex : 0;
          const beatSec = Math.max(0.05, getScheduler().getNextBeatTime(now) - beat.time);
          scale = pumpScale(pumpKind, now - beat.time, beatSec);
        }
      } else {
        if (wasPlaying && last) {
          // Stop: hop home -- back to this heart (Hop Back), or on to the
          // next one, the line finishing its scroll (Scrolling Line).
          const home = lay.scroll ? lay.unit : 0;
          stopHop = {
            fromX: last.x,
            fromY: last.y,
            toX: home,
            scrollFrom: last.scrolled,
            scrollTo: home,
            start: now,
          };
          progress.reset();
          last = null;
        }
        if (stopHop) {
          const t = Math.min(1, (now - stopHop.start) / STOP_HOP_SEC);
          const e = t * t * (3 - 2 * t);
          active = true;
          ballX = stopHop.fromX + (stopHop.toX - stopHop.fromX) * e;
          ballY = stopHop.fromY + (LAND_HEART - stopHop.fromY) * e - 4 * STOP_HOP_H * t * (1 - t);
          scrolled = stopHop.scrollFrom + (stopHop.scrollTo - stopHop.scrollFrom) * e;
          if (t >= 1) {
            stopHop = null;
            active = false;
            ballX = 0;
            ballY = LAND_HEART;
            scrolled = 0;
          }
        }
        if (!active) countPos = 1;
      }
      wasPlaying = playing;

      write(lineRef.current, 'transform', `translate(${f2(-scrolled)} 0)`);
      write(ballRef.current, 'transform', `translate(${f2(ballX - scrolled)} ${f2(ballY)})`);

      for (const beat of beatEls.current) {
        if (beat.k === 0) write(beat.pump, 'transform', `scale(${scale.toFixed(3)})`);
        if (beat.digit && cnt !== null) {
          const pos = (((countPos - 1 + beat.k) % cnt) + cnt) % cnt + 1;
          const label = String(pos);
          if (shownText.get(beat.digit) !== label) {
            shownText.set(beat.digit, label);
            beat.digit.textContent = label;
            beat.digit.classList.toggle('karaoke__digit--downbeat', pos === 1);
          }
        }
        for (let j = 0; j < beat.syllables.length; j++) {
          // Past beats are lit, later ones still to come; this beat's light as
          // the ball lands on them.
          const dim = light && active && (beat.k > 0 || (beat.k === 0 && j + 1 > reached));
          const cls = dim ? 'dim' : 'lit';
          const el = beat.syllables[j];
          if (shownClass.get(el) !== cls) {
            shownClass.set(el, cls);
            el.classList.toggle('karaoke__syllable--dim', dim);
          }
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  const { slots, unit, scale, originX, originY, kMin, kMax } = layout;
  const beats: number[] = [];
  for (let k = kMin; k <= kMax; k++) beats.push(k);
  return (
    <div className="karaoke" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="karaoke__svg" preserveAspectRatio="xMidYMid meet">
        <g transform={`translate(${f2(originX)} ${f2(originY)}) scale(${scale.toFixed(4)})`}>
          <g ref={lineRef} key={structureKey}>
            {beats.map((k) => (
              <g key={k} className="karaoke__beat" data-k={k} transform={`translate(${f2(k * unit)} 0)`}>
                {slots[0].mark === '_' && (
                  <line x1={SHADOW_X1} y1={SHADOW_Y} x2={SHADOW_X2} y2={SHADOW_Y} className="karaoke__shadow" />
                )}
                <g className="karaoke__pump">
                  <path d={HEART_D} className="karaoke__heart" />
                  {count !== null && (
                    <text y={-3} textAnchor="middle" dominantBaseline="central" className="karaoke__digit">
                      {/* Written by the frame loop. */}1
                    </text>
                  )}
                </g>
                {slots.slice(1).map((slot, i) => (
                  <text
                    key={i}
                    x={f2(slot.x)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="karaoke__syllable"
                  >
                    {slot.text}
                    {slot.mark && <tspan className="karaoke__mark">{slot.mark}</tspan>}
                  </text>
                ))}
              </g>
            ))}
          </g>
          {showBall && <circle ref={ballRef} r={BALL_R} className="karaoke__ball" />}
        </g>
      </svg>
    </div>
  );
}
