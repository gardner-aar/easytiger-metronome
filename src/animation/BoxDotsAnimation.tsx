import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { beatProgress, mostRecentBeat, mostRecentSlice } from './animTiming';
import './animCommon.css';
import './BoxDotsAnimation.css';

// See PendulumAnimation.tsx's own comment on this constant/pattern -- same
// stale-closure risk applies here (`useEffect(..., [getScheduler])`).
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Geometry. The viewBox follows the frame's shape (animLayout.ts), so the
// row's width and the boxes' height limit come from the view.
// ---------------------------------------------------------------------------
const PADDING_X = 8;
const GAP_X = 8;

// A box's height as a multiple of its width. Taller than wide (was 0.9), so
// a Count=4 row fills more of the Animation Area's height instead of sitting
// in a thin strip across its middle.
const BOX_ASPECT = 1.5;
const BOX_RX = 8;

// The count number sits in a band of this height directly above the boxes;
// the band plus the boxes are centered together in the viewBox (see
// buildLayout), so large boxes never push the number off the top.
const NUM_BAND_H = 40;
// Minimum space kept above the band and below the boxes.
const MARGIN_Y = 6;
// The band + boxes center in the space above the page dots (the view's
// dotsClearance); the Count=Off box, which has no band, still centers in the
// whole view, and maxBoxH keeps it clear of the dots too.

// The reference (1x) box size: the largest Count=4 box that fits the view --
// four across the row with padding/gaps, or as tall as the space above the
// dots allows, whichever is smaller. This is the Beat Box Scale slider's
// baseline (Count=4, 0 steps away -- see computeBoxScale) -- every other
// Count scales up from here, never down, so Count=4 is always the smallest a
// box gets. On a wide frame (iPhone SE) the height limit binds first, so
// every Count ends up the same, full-height size.
function boxMetrics(view: AnimView) {
  const availableW = view.w - PADDING_X * 2;
  // Ceiling on how tall a scaled box is allowed to get, regardless of how
  // large Beat Box Scale and the step count push the raw multiplier.
  const maxBoxH = view.h - NUM_BAND_H - view.dotsClearance - MARGIN_Y;
  const boxWRef = Math.min((availableW - GAP_X * 3) / 4, maxBoxH / BOX_ASPECT);
  return { availableW, maxBoxH, boxWRef, boxHRef: boxWRef * BOX_ASPECT };
}

const DOT_FILL_RATIO = 0.5;
const DOT_GAP_RATIO = 0.35;
const SWING_BAR_HEIGHT_RATIO = 0.62;
const SWING_SHORT_WIDTH_RATIO = 0.62;
const SWING_GAP_RATIO = 0.18;
// Never let the dot/bar row actually touch the box edges -- kept well under
// 1 so the halo ring (see HALO_PAD_RATIO) has clear space to breathe in
// too, rather than crowding right up against the box border.
const DOT_ROW_MAX_FRACTION = 0.76;
// How far the halo ring (see buildDots) extends past each dot/bar's own
// edge, as a fraction of its shorter dimension -- like the prototype's
// box-shadow ring around the active dot, so it's obvious which subdivision
// click just sounded even at a glance. Debugging with an exaggerated 0.7
// ring confirmed the halo renders/transitions fine on every device tested,
// so the earlier bump to 0.4 was really about the fade being too fast to
// perceive (since fixed in BoxDotsAnimation.css), not size -- with the
// fade genuinely visible now (0.3s fade-out), adjacent dots' halos linger
// and overlap a little at 0.4, so this is back down ~20% to 0.32.
const HALO_PAD_RATIO = 0.32;

// Sub=Off's dash shape (see buildDashItem) -- a thin, sharp-edged hyphen
// rather than a wide pill, so it reads as clearly distinct from the round
// subdivision dots. Fixed (not proportional to box size) to match
// .boxdots__box's own border stroke-width (--anim-stroke-outline unlit /
// --anim-stroke-lit active, animCommon.css) staying fixed regardless of Beat Box Scale -- this
// is meant to look like "just a little thicker than the border", which
// only holds if neither one scales with the box.
const DASH_HEIGHT = 5;
// Fraction of the box's own width the hyphen spans, centered in the box.
const DASH_WIDTH_FRACTION = 0.75;

// The in-beat progress bar: a thin bar along the bottom inside the lit box,
// growing left to right over the beat (from the audio clock), so time passing
// inside a beat shows between the dots' discrete clicks. Inset clear of the
// box's outline.
const PROGRESS_BAR_H = 4;
const PROGRESS_INSET = 7;

const SVG_NS = 'http://www.w3.org/2000/svg';

interface BoxDotsAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  // Advanced setting (Settings > Advanced > Beat Box Scale), 0.0-2.0. Steps
  // away from the Count=4 baseline (Count=3 is 1 step, Count=2 is 2,
  // Count=Off is 3 -- see computeBoxScale) each add this much to the
  // box/dot size multiplier. 0 means no scaling at all: every Count draws
  // at the same baseline size. Subdivision never affects box size, only
  // what's drawn inside it.
  beatBoxScale: number;
}

type DotEl = SVGCircleElement | SVGRectElement;

interface BoxLayout {
  rectEl: SVGRectElement;
  dots: DotEl[];
  halos: DotEl[];
  cx: number;
  leftX: number;
  // Its count number above it (Count 2+; null for Count=Off): dim at rest,
  // bright while this box is the current beat.
  numEl: SVGTextElement | null;
}

interface Layout {
  boxes: BoxLayout[];
  // Shared by every box in the row (all boxes in one layout are always the
  // same size).
  boxTopY: number;
  boxW: number;
  boxH: number;
  progressEl: SVGRectElement;
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule. Two effects, mirroring
// PendulumAnimation.tsx's split: a "geometry" effect that rebuilds the SVG
// boxes/dots imperatively whenever the shape of what's drawn changes (count,
// subdivision, swing, beatBoxScale), and a separate rAF effect that only ever
// toggles active/inactive classes on already-built elements based on the
// scheduler's most recently fired slice -- never on its not-yet-fired
// lookahead queue.
export function BoxDotsAnimation({ isPlaying, getScheduler, count, subdivision, swing, beatBoxScale }: BoxDotsAnimationProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const groupRef = useRef<SVGGElement | null>(null);
  const layoutRef = useRef<Layout | null>(null);

  // Which box/dot is currently marked active, as plain indices rather than
  // element references -- shared between the geometry effect and the rAF
  // effect below (unlike everything else here, which is scoped to one
  // effect or the other) specifically so the geometry effect can force
  // these back to -1 whenever it rebuilds the SVG. Without that reset, a
  // mid-play Count/Subdivision/Swing/Scale change could leave the rAF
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
  // Count=Off + Sub=Off is a special case: with exactly one box and one
  // "dot" (the dash), nextBoxIndex/nextSubIndex below are always 0 -- every
  // single beat looks identical to the index-comparison logic that drives
  // everything else here, so nothing would ever re-flash after the very
  // first beat despite the metronome actually clicking away the whole
  // time. This tracks the last beatNumber that case actually re-flashed
  // for, so frame() can detect "a new beat happened" directly from the
  // slice itself rather than from indices that never change in this case.
  const pulseBeatNumberRef = useRef(-1);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Rebuild the boxes/dots whenever their shape changes. Never runs per
  // frame -- these props change only on user action, the view on resize.
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    group.innerHTML = '';
    const layout = buildLayout(group, view, count, subdivision, swing, beatBoxScale);
    layoutRef.current = layout;

    // See the comment on activeBoxIndexRef above -- the old elements these
    // indices pointed at are gone (innerHTML just cleared them), so any
    // "already active" state must be forgotten, not carried over.
    activeBoxIndexRef.current = -1;
    activeSubIndexRef.current = -1;
    pulseBeatNumberRef.current = -1;

    return () => {
      layoutRef.current = null;
    };
  }, [view, count, subdivision, swing, beatBoxScale]);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;

    function clearActive(layout: Layout) {
      const boxIndex = activeBoxIndexRef.current;
      const subIndex = activeSubIndexRef.current;
      if (boxIndex >= 0) {
        const box = layout.boxes[boxIndex];
        box?.rectEl.classList.remove('boxdots__box--active');
        box?.dots[subIndex]?.classList.remove('boxdots__dot--active');
        box?.halos[subIndex]?.classList.remove('boxdots__dot-halo--active');
        box?.dots.forEach((d) => d.classList.remove('boxdots__dot--played'));
      }
      activeBoxIndexRef.current = -1;
      activeSubIndexRef.current = -1;
      pulseBeatNumberRef.current = -1;
      setCurrentNum(layout, -1);
      updateProgress(layout, -1, 0);
    }

    // Grow the progress bar in the lit box (-1: hide it).
    function updateProgress(layout: Layout, boxIndex: number, now: number) {
      const bar = layout.progressEl;
      const box = layout.boxes[boxIndex];
      const beat = box ? mostRecentBeat(getScheduler, now) : null;
      if (!box || !beat) {
        bar.setAttribute('width', '0');
        return;
      }
      const frac = beatProgress(now, beat.time, getScheduler().getBpm());
      bar.setAttribute('x', String(box.leftX + PROGRESS_INSET));
      bar.setAttribute('width', String((layout.boxW - PROGRESS_INSET * 2) * frac));
      bar.classList.toggle('boxdots__progress--downbeat', box.rectEl.classList.contains('boxdots__box--downbeat'));
    }

    function frame() {
      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[boxDots] frame loop alive, playing=', isPlayingRef.current);
      }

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
      const box0 = layout.boxes[0];

      // Count=Off + Sub=Off: exactly one box, one dash -- see
      // pulseBeatNumberRef above for why the normal index-comparison logic
      // below can't detect a new beat in this case. Re-flash by removing
      // then re-adding the active classes, forcing a reflow in between
      // (reading a computed style) so the browser actually commits the
      // "off" appearance as a rendered frame first -- without that, adding
      // a class the element already has right back after removing it can
      // get coalesced into a no-op, since nothing was ever painted in
      // between.
      if (boxCount === 1 && box0.dots.length <= 1) {
        if (pulseBeatNumberRef.current !== slice.beatNumber) {
          pulseBeatNumberRef.current = slice.beatNumber;
          const dot = box0.dots[0];
          const halo = box0.halos[0];

          box0.rectEl.classList.remove('boxdots__box--active');
          dot?.classList.remove('boxdots__dot--active');
          halo?.classList.remove('boxdots__dot-halo--active');
          void getComputedStyle(box0.rectEl).opacity; // force the reflow described above

          box0.rectEl.classList.add('boxdots__box--active');
          dot?.classList.add('boxdots__dot--active');
          halo?.classList.add('boxdots__dot-halo--active');

          activeBoxIndexRef.current = 0;
          activeSubIndexRef.current = 0;
        }
        updateProgress(layout, 0, now);
        rafId = requestAnimationFrame(frame);
        return;
      }

      const nextBoxIndex = slice.beatNumber % boxCount;
      const nextSubIndex = slice.subIndex;
      const prevBoxIndex = activeBoxIndexRef.current;
      const prevSubIndex = activeSubIndexRef.current;

      if (nextBoxIndex !== prevBoxIndex || nextSubIndex !== prevSubIndex) {
        if (prevBoxIndex >= 0) {
          layout.boxes[prevBoxIndex]?.dots[prevSubIndex]?.classList.remove('boxdots__dot--active');
          layout.boxes[prevBoxIndex]?.halos[prevSubIndex]?.classList.remove('boxdots__dot-halo--active');
        }
        const nextBox = layout.boxes[nextBoxIndex];
        nextBox.dots[nextSubIndex]?.classList.add('boxdots__dot--active');
        nextBox.halos[nextSubIndex]?.classList.add('boxdots__dot-halo--active');
        // The beat's dots already played stay lit ("1-e" of "1-e-and-a"),
        // the upcoming ones don't; the one sounding now also has its halo.
        nextBox.dots.forEach((d, k) => d.classList.toggle('boxdots__dot--played', k < nextSubIndex));
        activeSubIndexRef.current = nextSubIndex;
      }

      if (nextBoxIndex !== prevBoxIndex) {
        if (prevBoxIndex >= 0) {
          const prevBox = layout.boxes[prevBoxIndex];
          prevBox?.rectEl.classList.remove('boxdots__box--active');
          prevBox?.dots.forEach((d) => d.classList.remove('boxdots__dot--played'));
        }
        layout.boxes[nextBoxIndex].rectEl.classList.add('boxdots__box--active');
        activeBoxIndexRef.current = nextBoxIndex;
        setCurrentNum(layout, nextBoxIndex);
      }

      updateProgress(layout, nextBoxIndex, now);
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="boxdots" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="boxdots__svg" preserveAspectRatio="xMidYMid meet">
        <g ref={groupRef} />
      </svg>
    </div>
  );
}

// Brighten box `index`'s count number and dim the rest (-1: all dim).
function setCurrentNum(layout: Layout, index: number): void {
  layout.boxes.forEach((box, i) => box.numEl?.classList.toggle('anim-count-num--on', i === index));
}

// Steps away from the Beat Box Scale baseline (Count=4) -- Count=3 is the
// first step up, Count=2 the second, Count=Off (a single box) the third and
// final level. Larger step count means a larger box, never smaller. Driven
// by Count, not Subdivision -- Count is what determines how many boxes have
// to fit in the row, so it's the natural thing to also drive their size;
// Subdivision only ever affects what's drawn *inside* a box (buildDots),
// never the box itself.
function countSteps(count: CountValue): number {
  switch (count) {
    case 4:
      return 0;
    case 3:
      return 1;
    case 2:
      return 2;
    default:
      return 3; // null (Off)
  }
}

// The uniform size multiplier applied to both the box and its internal
// dots/dash for the current Count, clamped so it can never grow a box (or a
// row of them) outside the viewBox. beatBoxScale of 0 always yields exactly
// 1 regardless of steps -- i.e. scaling is fully off. The clamp is
// deliberately applied to the *scale itself*, not just the resulting width,
// so a clamped box still keeps the same width:height ratio as an unclamped
// one rather than getting squashed.
function computeBoxScale(view: AnimView, count: CountValue, beatBoxScale: number, boxCount: number): number {
  const steps = countSteps(count);
  const desiredScale = 1 + steps * beatBoxScale;

  const { availableW, maxBoxH, boxWRef, boxHRef } = boxMetrics(view);
  const maxWidthScale = (availableW - GAP_X * (boxCount - 1)) / (boxWRef * boxCount);
  const maxHeightScale = maxBoxH / boxHRef;

  return Math.min(desiredScale, maxWidthScale, maxHeightScale);
}

function buildLayout(
  group: SVGGElement,
  view: AnimView,
  count: CountValue,
  subdivision: SubdivisionValue,
  swing: boolean,
  beatBoxScale: number,
): Layout {
  const boxCount = count ?? 1;
  const subCount = subdivision ?? 0;

  const scale = computeBoxScale(view, count, beatBoxScale, boxCount);
  const { boxWRef, boxHRef } = boxMetrics(view);
  const boxW = boxWRef * scale;
  const boxH = boxHRef * scale;
  // Center the number band + boxes as one group, above the page dots (the
  // view's dotsClearance). Count=Off has no number, so its box centers on its
  // own in the whole view.
  const boxTopY =
    count === null
      ? (view.h - boxH) / 2
      : MARGIN_Y + (view.h - MARGIN_Y - view.dotsClearance - NUM_BAND_H - boxH) / 2 + NUM_BAND_H;
  const boxCenterY = boxTopY + boxH / 2;

  const totalRowW = boxW * boxCount + GAP_X * (boxCount - 1);
  const rowLeftX = view.w / 2 - totalRowW / 2;

  // Layered back to front: box faces, the progress bar, the dots, the numbers.
  const rectGroup = document.createElementNS(SVG_NS, 'g');
  const progressEl = document.createElementNS(SVG_NS, 'rect');
  const dotGroup = document.createElementNS(SVG_NS, 'g');
  const numGroup = document.createElementNS(SVG_NS, 'g');
  progressEl.setAttribute('class', 'boxdots__progress');
  progressEl.setAttribute('y', String(boxTopY + boxH - PROGRESS_INSET - PROGRESS_BAR_H));
  progressEl.setAttribute('height', String(PROGRESS_BAR_H));
  progressEl.setAttribute('rx', String(PROGRESS_BAR_H / 2));
  progressEl.setAttribute('width', '0');
  group.append(rectGroup, progressEl, dotGroup, numGroup);

  const boxes: BoxLayout[] = [];

  for (let i = 0; i < boxCount; i++) {
    const boxLeftX = rowLeftX + i * (boxW + GAP_X);
    const cx = boxLeftX + boxW / 2;

    // With a Count, box 0 is count position 1 -- the accented downbeat,
    // drawn in the downbeat hue (--anim-downbeat). With Count=Off every beat
    // is the same, so nothing is marked.
    const isDownbeat = count !== null && i === 0;

    const rectEl = document.createElementNS(SVG_NS, 'rect');
    rectEl.setAttribute('class', isDownbeat ? 'boxdots__box boxdots__box--downbeat' : 'boxdots__box');
    rectEl.setAttribute('x', String(boxLeftX));
    rectEl.setAttribute('y', String(boxTopY));
    rectEl.setAttribute('width', String(boxW));
    rectEl.setAttribute('height', String(boxH));
    rectEl.setAttribute('rx', String(BOX_RX));
    rectGroup.appendChild(rectEl);

    const { dots, halos } = buildDots(dotGroup, subCount, swing, boxLeftX, boxW, boxCenterY, boxH);
    if (isDownbeat) {
      dots.forEach((d) => d.classList.add('boxdots__dot--downbeat'));
      halos.forEach((h) => h.classList.add('boxdots__dot-halo--downbeat'));
    }

    // Every box shows its count number, dim until it's the current beat, so
    // the whole bar can be counted along out loud.
    let numEl: SVGTextElement | null = null;
    if (count !== null) {
      numEl = document.createElementNS(SVG_NS, 'text');
      numEl.setAttribute('x', String(cx));
      numEl.setAttribute('y', String(boxTopY - NUM_BAND_H / 2));
      numEl.setAttribute('text-anchor', 'middle');
      numEl.setAttribute('dominant-baseline', 'middle');
      numEl.setAttribute('class', isDownbeat ? 'anim-count-num anim-count-num--idle anim-count-num--downbeat' : 'anim-count-num anim-count-num--idle');
      numEl.textContent = String(i + 1);
      numGroup.appendChild(numEl);
    }

    boxes.push({ rectEl, dots, halos, cx, leftX: boxLeftX, numEl });
  }

  return { boxes, boxTopY, boxW, boxH, progressEl };
}

function buildDots(
  group: SVGGElement,
  subCount: number,
  swingOn: boolean,
  boxLeftX: number,
  boxW: number,
  boxCenterY: number,
  boxH: number,
): { dots: DotEl[]; halos: DotEl[] } {
  if (subCount === 0) {
    return buildDashItem(group, boxLeftX, boxW, boxCenterY, boxH);
  }

  const dotSize = Math.min(boxW, boxH) * DOT_FILL_RATIO;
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

// Sub=Off's single centered "-" mark, in place of subdivision dots -- still
// lights up (with its own halo, exactly like a dot) on every beat, so
// there's something visible to watch even with no subdivisions selected,
// but a plain, sharp-edged hyphen reads as clearly distinct from the round
// dots/swing bars used for actual subdivisions rather than looking like "a
// subdivision of 1".
function buildDashItem(
  group: SVGGElement,
  boxLeftX: number,
  boxW: number,
  boxCenterY: number,
  boxH: number,
): { dots: DotEl[]; halos: DotEl[] } {
  const h = DASH_HEIGHT;
  const w = boxW * DASH_WIDTH_FRACTION;
  const cx = boxLeftX + boxW / 2;
  // The halo's size is based on the box (like a round dot's) rather than
  // the hyphen's own thin height -- otherwise, now that the hyphen is
  // fixed-thin instead of scaling with the box, its halo would shrink to
  // almost nothing right along with it.
  const pad = Math.min(boxW, boxH) * DOT_FILL_RATIO * HALO_PAD_RATIO;

  const haloEl = document.createElementNS(SVG_NS, 'rect');
  haloEl.setAttribute('x', String(cx - w / 2 - pad));
  haloEl.setAttribute('y', String(boxCenterY - h / 2 - pad));
  haloEl.setAttribute('width', String(w + pad * 2));
  haloEl.setAttribute('height', String(h + pad * 2));
  haloEl.setAttribute('rx', String((h + pad * 2) / 2));
  haloEl.setAttribute('class', 'boxdots__dot-halo');
  group.appendChild(haloEl);

  const dashEl = document.createElementNS(SVG_NS, 'rect');
  dashEl.setAttribute('x', String(cx - w / 2));
  dashEl.setAttribute('y', String(boxCenterY - h / 2));
  dashEl.setAttribute('width', String(w));
  dashEl.setAttribute('height', String(h));
  // No rx -- sharp square ends, unlike the rounded dots/bars, so it reads
  // as an actual hyphen character rather than a pill/capsule shape.
  dashEl.setAttribute('class', 'boxdots__dot');
  group.appendChild(dashEl);

  return { dots: [dashEl], halos: [haloEl] };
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
