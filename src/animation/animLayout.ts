import { useLayoutEffect, useRef, useState } from 'react';

// Layout shared by the animations (Pendulum, Karaoke).
//
// Each one draws into a viewBox shaped like its frame, not a fixed 240x220
// letterboxed with `meet`: the frame's aspect runs from ~0.94 (big phones) to
// ~2.1 (iPhone SE, desktop card, phone landscape), and a fixed box left the
// SE's drawing ~180px wide in a ~340px frame. The design box (BASE_W x BASE_H)
// always fits inside the view; the extra room goes to whichever side is
// longer, and each animation decides what to do with it. Geometry rebuilds
// only when the size changes, never per frame.

export const BASE_W = 240;
export const BASE_H = 220;
// Clamp the aspect so an odd frame (a very short desktop card, a debug panel
// squeezing it) can't stretch a layout into something silly.
const MIN_ASPECT = 0.6;
const MAX_ASPECT = 2.6;

// This many CSS px at the bottom of the view are kept clear of shapes and
// boxes. It kept a wide shape's bottom corner off the ⋯ button in the
// frame's bottom-right corner, then off the quick controls and page dots,
// all since replaced by the Animation Row below the area (2026-09-29); kept
// as a margin for now. Converted to viewBox units per frame
// (bottomClearance): ~34 units on the SE, fewer on taller frames, where the
// view scales up.
const BOTTOM_CLEARANCE_PX = 26;

export interface AnimView {
  w: number;
  h: number;
  // Bottom strip (viewBox units) to keep clear (see BOTTOM_CLEARANCE_PX).
  bottomClearance: number;
  // CSS px per viewBox unit (the SVG's `meet` scale), for drawing something a
  // fixed px size in view units (Bounce's Swing label).
  pxPerUnit: number;
}

export const DEFAULT_VIEW: AnimView = { w: BASE_W, h: BASE_H, bottomClearance: 34, pxPerUnit: 1 };

export function viewForFrame(frameW: number, frameH: number): AnimView {
  if (frameW <= 0 || frameH <= 0) return DEFAULT_VIEW;
  const aspect = Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, frameW / frameH));
  const wide = aspect >= BASE_W / BASE_H;
  // Rounded to a whole unit, so sub-pixel resize noise doesn't rebuild.
  const w = wide ? Math.round(BASE_H * aspect) : BASE_W;
  const h = wide ? BASE_H : Math.round(BASE_W / aspect);
  const unitsPerPx = h / frameH;
  // Rounded, so sub-pixel resize noise doesn't rebuild.
  const pxPerUnit = Math.round(Math.min(frameW / w, frameH / h) * 1000) / 1000;
  return { w, h, bottomClearance: Math.round(BOTTOM_CLEARANCE_PX * unitsPerPx), pxPerUnit };
}

// Measures the element the returned ref is attached to (the animation's
// wrapper, which fills the frame) and returns the view for it. A React state
// value, so the geometry effects that depend on it re-run on resize; the rAF
// loops are keyed only on getScheduler (CLAUDE.md's stale-closure note), so
// anything they need from the view has to reach them through a ref.
export function useAnimView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [view, setView] = useState<AnimView>(DEFAULT_VIEW);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = viewForFrame(el.clientWidth, el.clientHeight);
      setView((prev) => (prev.w === next.w &&
        prev.h === next.h &&
        prev.bottomClearance === next.bottomClearance &&
        prev.pxPerUnit === next.pxPerUnit
          ? prev
          : next));
    };
    update(); // before first paint, so there's no 240x220 flash
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, view] as const;
}
