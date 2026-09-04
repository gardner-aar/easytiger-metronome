import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledSlice, SubdivisionValue } from '../audio/scheduler';
import './BoxDotsAnimation.css';

// ---------------------------------------------------------------------------
// Geometry. Same viewBox as PendulumAnimation.tsx/the former
// FallingNotesAnimation.tsx (240x220) so the Animation Area doesn't visibly
// resize/jump when swiping between animations.
// ---------------------------------------------------------------------------
const VIEW_W = 240;
const VIEW_H = 220;
const CENTER_X = VIEW_W / 2;
const CENTER_Y = VIEW_H / 2;

const PADDING_X = 18;
const GAP_X = 10;

// The reference box width is derived from Count=4 filling the row -- this is
// the target size in BOTH stretch modes (see computeBoxWidth below): with
// stretch on, every count fills the row and count 4 already equals this
// width; with stretch off, every count uses this same constant width. Box
// height never changes with count or stretch, only width does.
const AVAILABLE_W = VIEW_W - PADDING_X * 2;
const BOX_W_REF = (AVAILABLE_W - GAP_X * 3) / 4;
const BOX_H = BOX_W_REF * 0.9;
const BOX_TOP_Y = CENTER_Y - BOX_H / 2;
const BOX_RX = 8;

const DOT_FILL_RATIO = 0.5;
const DOT_GAP_RATIO = 0.35;
const SWING_BAR_HEIGHT_RATIO = 0.62;
const SWING_SHORT_WIDTH_RATIO = 0.62;
const SWING_GAP_RATIO = 0.18;
// Never let the dot/bar row actually touch the box edges.
const DOT_ROW_MAX_FRACTION = 0.88;

const NUM_GAP_Y = 26;

const SVG_NS = 'http://www.w3.org/2000/svg';

interface BoxDotsAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  // Advanced setting (Settings > Advanced > Beat Box Stretch). On: box width
  // scales to always fill the row left-to-right for the current Count. Off:
  // box width stays constant (the Count=4 fill width) regardless of Count,
  // so the row shrinks with fewer boxes instead of growing per box.
  beatBoxStretch: boolean;
}

interface BoxLayout {
  rectEl: SVGRectElement;
  dots: (SVGCircleElement | SVGRectElement)[];
  cx: number;
}

interface Layout {
  boxes: BoxLayout[];
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule. Two effects, mirroring
// PendulumAnimation.tsx's split: a "geometry" effect that rebuilds the SVG
// boxes/dots imperatively whenever the shape of what's drawn changes (count,
// subdivision, swing, stretch), and a separate rAF effect that only ever
// toggles active/inactive classes on already-built elements based on the
// scheduler's most recently fired slice -- never on its not-yet-fired
// lookahead queue.
export function BoxDotsAnimation({ isPlaying, getScheduler, count, subdivision, swing, beatBoxStretch }: BoxDotsAnimationProps) {
  const groupRef = useRef<SVGGElement | null>(null);
  const countNumRef = useRef<SVGTextElement | null>(null);
  const layoutRef = useRef<Layout | null>(null);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const countRef = useRef(count);
  useEffect(() => {
    countRef.current = count;
  }, [count]);

  // Rebuild the boxes/dots whenever their shape changes. Never runs per
  // frame -- these props change only on user action.
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    group.innerHTML = '';
    const layout = buildLayout(group, count, subdivision, swing, beatBoxStretch);
    layoutRef.current = layout;

    hideCountNum(countNumRef.current);

    return () => {
      layoutRef.current = null;
    };
  }, [count, subdivision, swing, beatBoxStretch]);

  useEffect(() => {
    let rafId: number;

    let activeBoxIndex = -1;
    let activeDotEl: SVGCircleElement | SVGRectElement | null = null;

    function clearActive() {
      const layout = layoutRef.current;
      if (layout && activeBoxIndex >= 0) {
        layout.boxes[activeBoxIndex]?.rectEl.classList.remove('boxdots__box--active');
      }
      activeBoxIndex = -1;
      activeDotEl?.classList.remove('boxdots__dot--active');
      activeDotEl = null;
      hideCountNum(countNumRef.current);
    }

    function frame() {
      const layout = layoutRef.current;
      if (!layout || layout.boxes.length === 0) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const playing = isPlayingRef.current;
      const now = getAudioContext().currentTime;
      const slice = playing ? mostRecentSlice(getScheduler, now) : null;

      if (!slice) {
        if (activeBoxIndex !== -1) clearActive();
        rafId = requestAnimationFrame(frame);
        return;
      }

      const boxCount = layout.boxes.length;
      const nextBoxIndex = slice.beatNumber % boxCount;

      if (nextBoxIndex !== activeBoxIndex) {
        if (activeBoxIndex >= 0) layout.boxes[activeBoxIndex]?.rectEl.classList.remove('boxdots__box--active');
        const box = layout.boxes[nextBoxIndex];
        box.rectEl.classList.add('boxdots__box--active');
        activeBoxIndex = nextBoxIndex;

        const countLive = countRef.current;
        if (countLive !== null) {
          showCountNum(countNumRef.current, box.cx, (slice.beatNumber % countLive) + 1);
        } else {
          hideCountNum(countNumRef.current);
        }
      }

      const nextDotEl = layout.boxes[nextBoxIndex].dots[slice.subIndex] ?? null;
      if (nextDotEl !== activeDotEl) {
        activeDotEl?.classList.remove('boxdots__dot--active');
        nextDotEl?.classList.add('boxdots__dot--active');
        activeDotEl = nextDotEl;
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="boxdots">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="boxdots__svg" preserveAspectRatio="xMidYMid meet">
        <text ref={countNumRef} y={0} textAnchor="middle" dominantBaseline="middle" className="boxdots__count-num" />
        <g ref={groupRef} />
      </svg>
    </div>
  );
}

// The slice most recently on-or-before "now" -- i.e. whichever click most
// recently fired. Only ever looks at already-fired slices (time <= now),
// mirroring PendulumAnimation.tsx/FallingNotesAnimation.tsx's mostRecentBeat
// helper -- never the scheduler's not-yet-fired lookahead queue.
function mostRecentSlice(getScheduler: () => MetronomeScheduler, now: number): ScheduledSlice | null {
  let prev: ScheduledSlice | null = null;
  for (const slice of getScheduler().getRecentSlices()) {
    if (slice.time <= now && (prev === null || slice.time > prev.time)) prev = slice;
  }
  return prev;
}

function showCountNum(el: SVGTextElement | null, cx: number, countPosition: number): void {
  if (!el) return;
  el.setAttribute('x', String(cx));
  el.setAttribute('y', String(BOX_TOP_Y - NUM_GAP_Y));
  el.textContent = String(countPosition);
  el.classList.add('boxdots__count-num--on');
}

function hideCountNum(el: SVGTextElement | null): void {
  if (!el) return;
  el.textContent = '';
  el.classList.remove('boxdots__count-num--on');
}

// Width of a single box for the given box count -- stretch on: always fills
// the row (Count 4 already equals BOX_W_REF, so this is continuous with the
// off case at that count); stretch off: constant BOX_W_REF regardless of
// count.
function computeBoxWidth(boxCount: number, stretch: boolean): number {
  if (!stretch) return BOX_W_REF;
  return (AVAILABLE_W - GAP_X * (boxCount - 1)) / boxCount;
}

function buildLayout(
  group: SVGGElement,
  count: CountValue,
  subdivision: SubdivisionValue,
  swing: boolean,
  stretch: boolean,
): Layout {
  const boxCount = count ?? 1;
  const subCount = subdivision ?? 0;

  const boxW = computeBoxWidth(boxCount, stretch);
  const totalRowW = boxW * boxCount + GAP_X * (boxCount - 1);
  const rowLeftX = CENTER_X - totalRowW / 2;

  const boxes: BoxLayout[] = [];

  for (let i = 0; i < boxCount; i++) {
    const boxLeftX = rowLeftX + i * (boxW + GAP_X);
    const cx = boxLeftX + boxW / 2;

    const rectEl = document.createElementNS(SVG_NS, 'rect');
    rectEl.setAttribute('class', 'boxdots__box');
    rectEl.setAttribute('x', String(boxLeftX));
    rectEl.setAttribute('y', String(BOX_TOP_Y));
    rectEl.setAttribute('width', String(boxW));
    rectEl.setAttribute('height', String(BOX_H));
    rectEl.setAttribute('rx', String(BOX_RX));
    group.appendChild(rectEl);

    const dots = buildDots(group, subCount, swing, boxLeftX, boxW, CENTER_Y);

    boxes.push({ rectEl, dots, cx });
  }

  return { boxes };
}

function buildDots(
  group: SVGGElement,
  subCount: number,
  swingOn: boolean,
  boxLeftX: number,
  boxW: number,
  boxCenterY: number,
): (SVGCircleElement | SVGRectElement)[] {
  if (subCount === 0) return [];

  const dotSize = BOX_H * DOT_FILL_RATIO;
  const useSwingShape = swingOn && (subCount === 2 || subCount === 4);
  const size = (2 * dotSize) / subCount;

  const items: { width: number; height: number; isBar: boolean }[] = useSwingShape
    ? buildSwingItems(subCount, size)
    : new Array(subCount).fill(null).map(() => ({ width: size, height: size, isBar: false }));

  const gap = (useSwingShape ? SWING_GAP_RATIO : DOT_GAP_RATIO) * size;
  let totalWidth = items.reduce((sum, item) => sum + item.width, 0) + gap * (items.length - 1);

  const maxWidth = boxW * DOT_ROW_MAX_FRACTION;
  const scale = totalWidth > maxWidth ? maxWidth / totalWidth : 1;
  totalWidth *= scale;

  const dots: (SVGCircleElement | SVGRectElement)[] = [];
  let x = boxLeftX + boxW / 2 - totalWidth / 2;

  for (const item of items) {
    const w = item.width * scale;
    const h = item.height * scale;

    let el: SVGCircleElement | SVGRectElement;
    if (item.isBar) {
      el = document.createElementNS(SVG_NS, 'rect');
      el.setAttribute('x', String(x));
      el.setAttribute('y', String(boxCenterY - h / 2));
      el.setAttribute('width', String(w));
      el.setAttribute('height', String(h));
      el.setAttribute('rx', String(h / 2));
    } else {
      el = document.createElementNS(SVG_NS, 'circle');
      el.setAttribute('cx', String(x + w / 2));
      el.setAttribute('cy', String(boxCenterY));
      el.setAttribute('r', String(w / 2));
    }
    el.setAttribute('class', 'boxdots__dot');
    group.appendChild(el);
    dots.push(el);

    x += w + gap * scale;
  }

  return dots;
}

// Long-short (2:1 ratio) bar pairs representing swing's timing -- one pair
// per swung beat-pair-of-slices, matching the scheduler's own subIndex%2===0
// "isLong" derivation in scheduler.ts's sliceDurationSeconds.
function buildSwingItems(subCount: number, size: number): { width: number; height: number; isBar: boolean }[] {
  const barHeight = size * SWING_BAR_HEIGHT_RATIO;
  const shortWidth = size * SWING_SHORT_WIDTH_RATIO;
  const longWidth = shortWidth * 2;
  const items: { width: number; height: number; isBar: boolean }[] = [];
  for (let p = 0; p < subCount / 2; p++) {
    items.push({ width: longWidth, height: barHeight, isBar: true });
    items.push({ width: shortWidth, height: barHeight, isBar: true });
  }
  return items;
}
