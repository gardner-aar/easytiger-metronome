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
// How far the halo ring (see buildDots) extends past each dot/bar's own
// edge, as a fraction of its shorter dimension -- like the prototype's
// box-shadow ring around the active dot, so it's obvious which subdivision
// click just sounded even at a glance.
const HALO_PAD_RATIO = 0.32;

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

type DotEl = SVGCircleElement | SVGRectElement;

interface BoxLayout {
  rectEl: SVGRectElement;
  dots: DotEl[];
  halos: DotEl[];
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

  // Which box/dot is currently marked active, as plain indices rather than
  // element references -- shared between the geometry effect and the rAF
  // effect below (unlike everything else here, which is scoped to one
  // effect or the other) specifically so the geometry effect can force
  // these back to -1 whenever it rebuilds the SVG. Without that reset, a
  // mid-play Count/Subdivision/Swing/Stretch change could leave the rAF
  // loop comparing a fresh slice's box index against a stale index left
  // over from the previous layout -- if they happened to coincide (e.g. box
  // 0 was active before the change too), the loop would wrongly conclude
  // nothing changed and skip re-applying the active class to the new
  // (unclassed) element, leaving a beat box that should be lit looking
  // idle. Resetting to -1 guarantees the very next frame always applies
  // fresh state instead of trusting indices from a layout that no longer
  // exists.
  const activeBoxIndexRef = useRef(-1);
  const activeSubIndexRef = useRef(-1);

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

    // See the comment on activeBoxIndexRef above -- the old elements these
    // indices pointed at are gone (innerHTML just cleared them), so any
    // "already active" state must be forgotten, not carried over.
    activeBoxIndexRef.current = -1;
    activeSubIndexRef.current = -1;
    hideCountNum(countNumRef.current);

    return () => {
      layoutRef.current = null;
    };
  }, [count, subdivision, swing, beatBoxStretch]);

  useEffect(() => {
    let rafId: number;

    function clearActive(layout: Layout) {
      const boxIndex = activeBoxIndexRef.current;
      const subIndex = activeSubIndexRef.current;
      if (boxIndex >= 0) {
        layout.boxes[boxIndex]?.rectEl.classList.remove('boxdots__box--active');
        layout.boxes[boxIndex]?.dots[subIndex]?.classList.remove('boxdots__dot--active');
        layout.boxes[boxIndex]?.halos[subIndex]?.classList.remove('boxdots__dot-halo--active');
      }
      activeBoxIndexRef.current = -1;
      activeSubIndexRef.current = -1;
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
        if (activeBoxIndexRef.current !== -1) clearActive(layout);
        rafId = requestAnimationFrame(frame);
        return;
      }

      const boxCount = layout.boxes.length;
      const nextBoxIndex = slice.beatNumber % boxCount;
      const nextSubIndex = slice.subIndex;
      const prevBoxIndex = activeBoxIndexRef.current;
      const prevSubIndex = activeSubIndexRef.current;

      if (nextBoxIndex !== prevBoxIndex || nextSubIndex !== prevSubIndex) {
        if (prevBoxIndex >= 0) {
          layout.boxes[prevBoxIndex]?.dots[prevSubIndex]?.classList.remove('boxdots__dot--active');
          layout.boxes[prevBoxIndex]?.halos[prevSubIndex]?.classList.remove('boxdots__dot-halo--active');
        }
        layout.boxes[nextBoxIndex].dots[nextSubIndex]?.classList.add('boxdots__dot--active');
        layout.boxes[nextBoxIndex].halos[nextSubIndex]?.classList.add('boxdots__dot-halo--active');
        activeSubIndexRef.current = nextSubIndex;
      }

      if (nextBoxIndex !== prevBoxIndex) {
        if (prevBoxIndex >= 0) layout.boxes[prevBoxIndex]?.rectEl.classList.remove('boxdots__box--active');
        const box = layout.boxes[nextBoxIndex];
        box.rectEl.classList.add('boxdots__box--active');
        activeBoxIndexRef.current = nextBoxIndex;

        const countLive = countRef.current;
        if (countLive !== null) {
          showCountNum(countNumRef.current, box.cx, (slice.beatNumber % countLive) + 1);
        } else {
          hideCountNum(countNumRef.current);
        }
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

    const { dots, halos } = buildDots(group, subCount, swing, boxLeftX, boxW, CENTER_Y);

    boxes.push({ rectEl, dots, halos, cx });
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
): { dots: DotEl[]; halos: DotEl[] } {
  if (subCount === 0) return { dots: [], halos: [] };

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

  const dots: DotEl[] = [];
  const halos: DotEl[] = [];
  let x = boxLeftX + boxW / 2 - totalWidth / 2;

  for (const item of items) {
    const w = item.width * scale;
    const h = item.height * scale;
    const pad = Math.min(w, h) * HALO_PAD_RATIO;

    let dotEl: DotEl;
    let haloEl: DotEl;
    if (item.isBar) {
      haloEl = document.createElementNS(SVG_NS, 'rect');
      haloEl.setAttribute('x', String(x - pad));
      haloEl.setAttribute('y', String(boxCenterY - h / 2 - pad));
      haloEl.setAttribute('width', String(w + pad * 2));
      haloEl.setAttribute('height', String(h + pad * 2));
      haloEl.setAttribute('rx', String(h / 2 + pad));

      dotEl = document.createElementNS(SVG_NS, 'rect');
      dotEl.setAttribute('x', String(x));
      dotEl.setAttribute('y', String(boxCenterY - h / 2));
      dotEl.setAttribute('width', String(w));
      dotEl.setAttribute('height', String(h));
      dotEl.setAttribute('rx', String(h / 2));
    } else {
      haloEl = document.createElementNS(SVG_NS, 'circle');
      haloEl.setAttribute('cx', String(x + w / 2));
      haloEl.setAttribute('cy', String(boxCenterY));
      haloEl.setAttribute('r', String(w / 2 + pad));

      dotEl = document.createElementNS(SVG_NS, 'circle');
      dotEl.setAttribute('cx', String(x + w / 2));
      dotEl.setAttribute('cy', String(boxCenterY));
      dotEl.setAttribute('r', String(w / 2));
    }

    // Halo appended first so the dot itself renders on top of it -- only
    // the ring around the dot's own edge stays visible, matching the
    // prototype's box-shadow ring look.
    haloEl.setAttribute('class', 'boxdots__dot-halo');
    group.appendChild(haloEl);
    halos.push(haloEl);

    dotEl.setAttribute('class', 'boxdots__dot');
    group.appendChild(dotEl);
    dots.push(dotEl);

    x += w + gap * scale;
  }

  return { dots, halos };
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
