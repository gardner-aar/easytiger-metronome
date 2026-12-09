import { useEffect, useLayoutEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, mostRecentBeat, mostRecentSlice, subdivisionFractions, takeSkipStopTransition } from './animTiming';
import { KARAOKE_LOOK, type KaraokeLook } from './karaokeLook';
import './animCommon.css';
import './KaraokeAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most -- see
// PendulumAnimation.tsx for why these loops have one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Karaoke (2026-09-28, from wireframes). Counting syllables -- a rounded box
// for the beat, then "&" (Sub 2), "le li" (Sub 3) or "e & a" (Sub 4) -- and a
// karaoke ball that bounces onto each one as its click sounds, landing on the
// box's flat top for the beat. The box holds the count number (Count 2+) or a
// heart (Count off), and squashes under the ball's landing on every beat
// click.
//
// The whole bar shows (2026-09-28; it began as the Show All Counts option
// beside a one-beat-per-line layout, removed the same day): every box numbered
// and each followed by its syllables, in centered rows. The syllables are
// evenly spaced (by the widest one this Sub has, plus Item Gap), so with Swing
// too; a beat's box + syllables never split across rows, and the row count is whatever makes the bar biggest in
// the frame (balanced: 4 beats go 2 + 2, not 3 + 1). Only the first row has
// room above it for the ball; on lower rows its hop may pass over the row
// above. With Count off it's one beat: the heart box and its syllables. With a
// Count the Beat Counter hides (MainScreen.tsx) -- same information.
// Everything after the ball in the bar is dimmed, lighting as it lands.
//
// With Swing (Sub 2 / 4 only, like the scheduler) the short syllable of each
// long-short pair is italic, and "[Swing]" is overlaid, centered, in the space
// under the last row (swingLabelY) (2026-12-09; the short syllables were in
// parentheses before, "1 (&)", "1 (e) & (a)"). Everything else lays out the
// same with Swing on or off: same items, same spacing, and the room above the
// first row fits the taller of the two modes' hops.
//
// The ball lands exactly on each click: its path is split at the same
// fractions of the beat the subdivision clicks fall on (subdivisionFractions),
// and how far through the beat it is comes from BeatProgress, so a mid-beat
// tempo change bends it rather than jumping (CLAUDE.md's animation-sync
// rules). Each hop is a parabola between two landing points, higher for a
// longer hop in time -- so with Swing the long-short feel is in the bounce.
// A hop that would take the ball left by more than Wrap-Around Distance
// (karaokeLook.ts) instead carries on right off the edge and comes in from the
// left edge onto its target: a second ball, one view-width back, slides in as
// the first slides out.
//
// Each box is drawn around its own 0,0 inside a <g> and squashed with an SVG
// transform attribute -- never CSS transform-origin, which iOS Safari gets
// wrong on SVG (see BeatCounter.tsx).
// ---------------------------------------------------------------------------

// Design units, before the layout is scaled to fit the view.
const BOX = 52;
const BOX_HALF = BOX / 2;
const BOX_RADIUS = 10;
const BOX_STROKE = 4; // KaraokeAnimation.css
// The box's outer half-size: its bottom edge, and minus its flat top.
const BOX_OUTER = BOX_HALF + BOX_STROKE / 2;
// The heart inside the box with Count off.
const HEART_HALF = 16;
// Its outline is centered on 0,0 (0.4 units high), but its weight is in the
// lobes: the filled area's center is 2.7 units high, so it looked high in the
// box. Moved down by a little less than that (2.5 was tried first).
const HEART_DROP = 2.0;
const FONT = 26;
// Rough widths (em) of the syllable glyphs in a bold system face -- only used
// for spacing, so they needn't be exact.
const GLYPH_EM: Record<string, number> = {
  '&': 0.72, l: 0.28, e: 0.58, i: 0.28, a: 0.58, h: 0.62,
};
// Rows are this far apart.
const ROW_PITCH = 2 * BOX_OUTER + 22;
// An x-height top with dominant-baseline: central, as a fraction of the font
// size (the syllables are lowercase; "&" and "l" are taller, so the ball
// lands a little above those).
const TEXT_TOP = -0.37 * FONT;
const BALL_R = 8;
// Where the ball's center sits when it's resting on the box's flat top and on
// a syllable, relative to its row's center line.
const LAND_BOX = -BOX_OUTER - BALL_R;
const LAND_TEXT = TEXT_TOP - 3 - BALL_R;
// A hop taking a whole beat (Sub off) rises this far; shorter ones by the
// square root of their share of the beat.
const HOP_MAX = 60;
// Viewbox units kept clear at the view's edges.
const EDGE_X = 10;
const EDGE_Y = 6;
const MIN_SCALE = 0.4;
const MAX_SCALE = 1.8;

// Squash: on the beat click (the ball's landing) the box's height drops by up
// to SQUASH_DEPTH, standing on its bottom edge, and it widens by SQUASH_WIDEN
// of that; then it springs back with a damped wobble of SQUASH_CYCLES, all
// within SQUASH_BEAT_SHARE of the beat (at most SQUASH_MAX_SEC), so it settles
// before the next click.
const SQUASH_DEPTH = 0.14;
const SQUASH_WIDEN = 0.5;
const SQUASH_ATTACK_SEC = 0.03;
const SQUASH_CYCLES = 1.5;
const SQUASH_MAX_SEC = 0.35;
const SQUASH_BEAT_SHARE = 0.6;
// The ball rides the box's moving top for this share of its first hop after
// landing, fading out, so it doesn't float above the squashed box as it
// takes off.
const RIDE_SHARE = 0.25;

// Stop: the ball hops home (to the first box) in this long.
const STOP_HOP_SEC = 0.35;
const STOP_HOP_H = 18;

const SYLLABLES: Record<2 | 3 | 4, string[]> = {
  2: ['&'],
  3: ['le', 'li'],
  4: ['e', '&', 'a'],
};

const f2 = (n: number) => n.toFixed(2);

// The Swing label (KaraokeAnimation.css): this many CSS px, whatever the view's scale.
const SWING_LABEL_PX = 14;
// Its height, for the fit check (font size x a line's height).
const SWING_LABEL_H_EM = 1.2;
// The least space kept between it and the frame's bottom edge (CSS px).
const SWING_LABEL_EDGE_PX = 4;

// The Swing label's center line, in view units: 2/3 of the way down the space
// between the last row's boxes and the view's bottom edge, or, if it wouldn't
// fit there (Sub 2's big boxes leave little), centered in that space. It takes
// no room, so the bar lays out the same with Swing on or off.
export function swingLabelY(layout: KaraokeLayout, viewH: number, pxPerUnit: number): number {
  const { items, scale, originY } = layout;
  const rowsBottom = originY + scale * (items[items.length - 1].rowY + BOX_OUTER);
  const space = viewH - rowsBottom;
  const half = (SWING_LABEL_PX * SWING_LABEL_H_EM) / 2 / pxPerUnit;
  const at = rowsBottom + (2 / 3) * space;
  return at + half <= viewH - SWING_LABEL_EDGE_PX / pxPerUnit ? at : rowsBottom + space / 2;
}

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

interface Item {
  // Syllable text, or null for a beat's box.
  text: string | null;
  // Swing's short syllable (italic).
  short: boolean;
  // Which beat of the bar it belongs to (0-based).
  beat: number;
  x: number;
  // Its row's center line.
  rowY: number;
  // Where the ball's center is when it lands on it.
  land: number;
}

export interface KaraokeLayout {
  // Every item in playing order: each beat's box, then its syllables.
  items: Item[];
  // Beats laid out (the Count, or 1 with Count off), and the index of each
  // one's box in items.
  beats: number;
  beatStart: number[];
  // The beat's timing: its item k's click is at fraction fr[k] of the beat;
  // fr[perBeat] = 1 (the next beat).
  fr: number[];
  // A leftward hop longer than this (line units) wraps round instead.
  wrapBeyond: number;
  // The view's width and right edge, in line units.
  viewWidth: number;
  viewRight: number;
  scale: number;
  originX: number;
  originY: number;
}

export function karaokeLayout(
  view: AnimView,
  count: CountValue,
  subdivision: SubdivisionValue,
  swing: boolean,
  look: KaraokeLook,
): KaraokeLayout {
  const syl = subdivision === null ? [] : SYLLABLES[subdivision];
  const perBeat = syl.length + 1;
  const fr = [0, ...subdivisionFractions(subdivision, swing), 1];
  const useSwing = swing && (subdivision === 2 || subdivision === 4);
  // Each long-short pair starts on an even slot, so the odd ones are short.
  const isShort = (k: number) => useSwing && k % 2 === 1;
  // The tallest a hop gets (the ball's top above its landing), for the room
  // above the first row -- in either Swing mode, so toggling Swing doesn't
  // resize or move the bar (Swing's long hop is the taller one).
  let maxSpan = 0;
  for (const f of [fr, [0, ...subdivisionFractions(subdivision, !swing), 1]]) {
    for (let k = 0; k < perBeat; k++) maxSpan = Math.max(maxSpan, f[k + 1] - f[k]);
  }
  const top = LAND_BOX - HOP_MAX * Math.sqrt(maxSpan) - BALL_R;
  const avail = view.h - view.bottomClearance;
  const availW = view.w - 2 * EDGE_X;
  const availH = avail - 2 * EDGE_Y;
  const items: Item[] = [];
  const beatStart: number[] = [];
  const beats = count ?? 1;
  // Spacing (KARAOKE_LOOK's itemGap = gap, the space between neighbouring
  // items' edges). The syllables are evenly spaced, one step apart -- the
  // widest syllable this Sub has, plus the gap -- so short ones ("le li")
  // pack tighter than long ones ("e & a"); the box sits one gap before
  // its first syllable, and the next beat's box one gap after its last.
  const gap = look.itemGap;
  const sylW = Math.max(0, ...syl.map((s) => textWidth(s)));
  const step = sylW + gap;
  const boxToSyl = BOX_OUTER + gap + sylW / 2;
  // A beat's width, from its box's left edge to its last syllable's right
  // edge; beats in a row are a gap apart.
  const unitW = 2 * BOX_OUTER + (syl.length > 0 ? gap + syl.length * sylW + (syl.length - 1) * gap : 0);
  const unitPitch = unitW + gap;
  // Rows: whichever count (with the beats spread evenly over them) makes the
  // bar biggest; on a tie, fewer rows.
  let best = { scale: -1, perRow: beats };
  for (let rows = 1; rows <= beats; rows++) {
    const perRow = Math.ceil(beats / rows);
    if (Math.ceil(beats / perRow) !== rows) continue;
    const w = perRow * unitPitch - gap;
    const h = (rows - 1) * ROW_PITCH + BOX_OUTER - top;
    const s = Math.min(availW / w, availH / h);
    if (s > best.scale + 1e-9) best = { scale: s, perRow };
  }
  const rows = Math.ceil(beats / best.perRow);
  for (let b = 0; b < beats; b++) {
    const row = Math.floor(b / best.perRow);
    const inRow = Math.min(best.perRow, beats - row * best.perRow);
    // Each row centered on x = 0.
    const rowLeft = -(inRow * unitPitch - gap) / 2 + BOX_OUTER;
    const col = b - row * best.perRow;
    const rowY = row * ROW_PITCH;
    beatStart.push(items.length);
    const boxX = rowLeft + col * unitPitch;
    items.push({ text: null, short: false, beat: b, x: boxX, rowY, land: rowY + LAND_BOX });
    syl.forEach((s, i) =>
      items.push({
        text: s,
        short: isShort(i + 1),
        beat: b,
        x: boxX + boxToSyl + i * step,
        rowY,
        land: rowY + LAND_TEXT,
      }),
    );
  }
  const widest = Math.min(best.perRow, beats) * unitPitch - gap;
  const left = -widest / 2;
  const right = widest / 2;
  const bottom = (rows - 1) * ROW_PITCH + BOX_OUTER;

  const fit = Math.min(availW / (right - left), availH / (bottom - top));
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fit));
  const originX = view.w / 2 - (scale * (left + right)) / 2;
  const originY = EDGE_Y + (availH - scale * (bottom - top)) / 2 - scale * top;
  return {
    items,
    beats,
    beatStart,
    fr,
    wrapBeyond: look.wrapThreshold / scale,
    viewWidth: view.w / scale,
    viewRight: (view.w - originX) / scale,
    scale,
    originX,
    originY,
  };
}

// Where the ball is at `progress` (0..1) through `beat`, in line units, and
// whether this hop wraps round. Pure, so the landings can be checked
// numerically: at progress fr[k] the ball is exactly on the beat's item k. A
// wrapping hop runs to its target + viewWidth, past the view's right edge;
// the caller draws it wrapped (x - viewWidth) too.
export function ballAt(layout: KaraokeLayout, beat: number, progress: number): { x: number; y: number; wrap: boolean } {
  const { items, beats, beatStart, fr, wrapBeyond, viewWidth } = layout;
  const perBeat = fr.length - 1;
  const b = ((beat % beats) + beats) % beats;
  let k = 0;
  while (k < perBeat - 1 && progress >= fr[k + 1]) k++;
  const span = fr[k + 1] - fr[k];
  const t = span > 0 ? Math.min(1, Math.max(0, (progress - fr[k]) / span)) : 1;
  const from = items[beatStart[b] + k];
  const to = k + 1 < perBeat ? items[beatStart[b] + k + 1] : items[beatStart[(b + 1) % beats]];
  const wrap = to.x < from.x && from.x - to.x > wrapBeyond;
  const toX = wrap ? to.x + viewWidth : to.x;
  const h = HOP_MAX * Math.sqrt(span);
  return {
    x: from.x + (toX - from.x) * t,
    y: from.land + (to.land - from.land) * t - 4 * h * t * (1 - t),
    wrap,
  };
}

// Squash's amount (1 = fully squashed, negative = stretched past rest)
// `since` seconds after the click, over `dur`: a quick press, then a damped
// spring back. Decays to ~0 by the end (e^-5), so cutting it off there
// doesn't show.
export function squashAmount(since: number, dur: number): number {
  if (since < 0 || since >= dur) return 0;
  const attack = Math.min(SQUASH_ATTACK_SEC, dur / 4);
  if (since < attack) return since / attack;
  const u = (since - attack) / (dur - attack);
  return Math.exp(-5 * u) * Math.cos(2 * Math.PI * SQUASH_CYCLES * u);
}

// The box's squash transform, and how far its flat top has dropped (for the
// ball to ride).
function squashShape(since: number, beatSec: number): { transform: string; topShift: number } {
  const q = squashAmount(since, Math.min(SQUASH_MAX_SEC, SQUASH_BEAT_SHARE * beatSec));
  const sy = 1 - SQUASH_DEPTH * q;
  const sx = 1 + SQUASH_DEPTH * SQUASH_WIDEN * q;
  // Scaled about its bottom edge, so it stays standing on the "floor".
  return {
    transform: `translate(0 ${BOX_OUTER}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(0 ${-BOX_OUTER})`,
    topShift: 2 * BOX_OUTER * (1 - sy),
  };
}
const REST_SHAPE = squashShape(-1, 1);

interface KaraokeAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen's useActivePattern), so the layout changes
  // when the audio does.
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

// Reads the audio clock directly every frame (CLAUDE.md's animation-sync
// rule); React renders only the layout, and the loop writes the ball, the
// squash and the items' lighting straight to the DOM.
export function KaraokeAnimation({ isPlaying, getScheduler, count, subdivision, swing }: KaraokeAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const layout = karaokeLayout(view, count, subdivision, swing, KARAOKE_LOOK);

  // What the frame loop (keyed only on getScheduler) needs, through a ref.
  const live = useRef({ isPlaying, layout, count });
  useEffect(() => {
    live.current = { isPlaying, layout, count };
  });

  const ballRef = useRef<SVGCircleElement | null>(null);
  // The wrapping hop's second ball, one view-width to the left: the one
  // coming in from the left edge while the first goes off the right.
  const ghostRef = useRef<SVGCircleElement | null>(null);
  const lineRef = useRef<SVGGElement | null>(null);
  // Per structure: each beat's squashing <g>, and every item's element in
  // playing order (for the lighting).
  const els = useRef<{ pumps: Element[]; items: Element[] }>({ pumps: [], items: [] });
  const { items, scale, originX, originY } = layout;
  const showSwingLabel = swing && (subdivision === 2 || subdivision === 4);
  const structureKey = `${count}-${subdivision}-${swing}-${items.map((it) => `${f2(it.x)},${it.rowY}`).join(';')}`;
  useLayoutEffect(() => {
    const line = lineRef.current;
    const all = (sel: string) => (line ? Array.from(line.querySelectorAll(sel)) : []);
    els.current = {
      pumps: all('.karaoke__pump'),
      items: all('.karaoke__item'),
    };
  }, [structureKey]);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;
    const progress = new BeatProgress();
    let wasPlaying = false;
    // The last playing frame's ball, for Stop to hop home from.
    let last: { x: number; y: number; wrap: boolean } | null = null;
    let countPos = 1;
    let stopHop: { fromX: number; fromY: number; start: number } | null = null;
    // Last value written per element and attribute, so a frame only touches
    // what changed.
    const shown = new WeakMap<Element, Map<string, string>>();
    const write = (el: Element | null, attr: string, value: string) => {
      if (!el) return;
      let attrs = shown.get(el);
      if (!attrs) shown.set(el, (attrs = new Map()));
      if (attrs.get(attr) === value) return;
      attrs.set(attr, value);
      el.setAttribute(attr, value);
    };
    const shownDim = new WeakMap<Element, boolean>();

    function frame() {
      const now = getAudioContext().currentTime;
      const { isPlaying: playing, layout: lay, count: cnt } = live.current;
      const home = lay.items[0];

      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[karaoke] frame loop alive, playing=', playing);
      }

      // Resting: the ball on the first box, everything lit.
      let ballX = home.x;
      let ballY = home.land;
      let wrapping = false;
      let shape = REST_SHAPE;
      // The item the ball last landed on (playing order); Infinity = all lit.
      let reachedItem = Infinity;
      let active = false;
      let beatIdx = 0;
      if (playing) {
        stopHop = null;
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          active = true;
          countPos = beat.countPosition ?? 1;
          beatIdx = cnt !== null ? countPos - 1 : 0;
          const p = progress.update(getScheduler, now, beat.time, true);
          const b = ballAt(lay, beatIdx, p);
          ballX = b.x;
          ballY = b.y;
          wrapping = b.wrap;
          last = b;
          const beatSec = Math.max(0.05, getScheduler().getNextBeatTime(now) - beat.time);
          shape = squashShape(now - beat.time, beatSec);
          // Just after landing on the box, the ball rides its squashing top.
          ballY += shape.topShift * Math.max(0, 1 - p / (lay.fr[1] * RIDE_SHARE));
          const slice = mostRecentSlice(getScheduler, now);
          const sub = slice && slice.time >= beat.time ? slice.subIndex : 0;
          reachedItem = lay.beatStart[beatIdx % lay.beats] + sub;
        }
      } else {
        if (wasPlaying && last) {
          // Stop: hop home to the first box -- mid-wrap, from whichever ball
          // is on screen (past the right edge, that's the wrapped one). Not
          // for a Stop made off screen: it's already home (animTiming.ts).
          const fromX = last.wrap && last.x > lay.viewRight ? last.x - lay.viewWidth : last.x;
          if (!takeSkipStopTransition()) stopHop = { fromX, fromY: last.y, start: now };
          progress.reset();
          last = null;
        }
        if (stopHop) {
          const t = Math.min(1, (now - stopHop.start) / STOP_HOP_SEC);
          const e = t * t * (3 - 2 * t);
          active = true;
          ballX = stopHop.fromX + (home.x - stopHop.fromX) * e;
          ballY = stopHop.fromY + (home.land - stopHop.fromY) * e - 4 * STOP_HOP_H * t * (1 - t);
          if (t >= 1) {
            stopHop = null;
            active = false;
            ballX = home.x;
            ballY = home.land;
          }
        }
        if (!active) countPos = 1;
      }
      wasPlaying = playing;

      write(ballRef.current, 'transform', `translate(${f2(ballX)} ${f2(ballY)})`);
      write(ghostRef.current, 'visibility', wrapping ? 'visible' : 'hidden');
      if (wrapping) write(ghostRef.current, 'transform', `translate(${f2(ballX - lay.viewWidth)} ${f2(ballY)})`);

      const { pumps, items: itemEls } = els.current;
      // Only the sounding beat's box squashes.
      pumps.forEach((el, i) => write(el, 'transform', i === beatIdx ? shape.transform : REST_SHAPE.transform));

      for (let i = 0; i < itemEls.length; i++) {
        // Lit as the ball lands on each; everything after it still to come.
        const dim = active && i > reachedItem;
        const el = itemEls[i];
        if (shownDim.get(el) !== dim) {
          shownDim.set(el, dim);
          el.classList.toggle('karaoke__item--dim', dim);
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="karaoke" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="karaoke__svg" preserveAspectRatio="xMidYMid meet">
        {showSwingLabel && (
          <text
            x={f2(view.w / 2)}
            y={f2(swingLabelY(layout, view.h, view.pxPerUnit))}
            textAnchor="middle"
            dominantBaseline="central"
            className="karaoke__swing-label"
            style={{ fontSize: `${(SWING_LABEL_PX / view.pxPerUnit).toFixed(2)}px` }}
          >
            [Swing]
          </text>
        )}
        <g transform={`translate(${f2(originX)} ${f2(originY)}) scale(${scale.toFixed(4)})`}>
          <g ref={lineRef} key={structureKey}>
            {items.map((item, i) =>
              item.text === null ? (
                <g key={i} className="karaoke__item" transform={`translate(${f2(item.x)} ${f2(item.rowY)})`}>
                  <g className="karaoke__pump">
                    <rect
                      x={-BOX_HALF}
                      y={-BOX_HALF}
                      width={BOX}
                      height={BOX}
                      rx={BOX_RADIUS}
                      className={
                        count !== null && item.beat === 0 ? 'karaoke__box karaoke__box--downbeat' : 'karaoke__box'
                      }
                    />
                    {count !== null ? (
                      <text
                        y={1}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className={
                          item.beat === 0 ? 'karaoke__digit karaoke__digit--downbeat' : 'karaoke__digit'
                        }
                      >
                        {item.beat + 1}
                      </text>
                    ) : (
                      <path d={HEART_D} transform={`translate(0 ${HEART_DROP})`} className="karaoke__heart" />
                    )}
                  </g>
                </g>
              ) : (
                <text
                  key={i}
                  x={f2(item.x)}
                  y={f2(item.rowY)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={
                    item.short
                      ? 'karaoke__item karaoke__syllable karaoke__syllable--short'
                      : 'karaoke__item karaoke__syllable'
                  }
                >
                  {item.text}
                </text>
              ),
            )}
          </g>
          <circle ref={ballRef} r={BALL_R} className="karaoke__ball" />
          <circle ref={ghostRef} r={BALL_R} className="karaoke__ball" visibility="hidden" />
        </g>
      </svg>
    </div>
  );
}
