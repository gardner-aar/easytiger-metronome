import { useCallback, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import './VolumeSlider.css';

interface VolumeSliderProps {
  volume: number;
  onChange: (volume: number) => void;
  debugOverlay?: boolean;
  // Tooltip (shortcut hints).
  title?: string;
  // 'vertical' (the footer's pop-up volume, FooterRow.tsx): up is louder,
  // the bottom is mute.
  orientation?: 'horizontal' | 'vertical';
  // A ref to the focusable slider element, so its owner can focus it.
  sliderRef?: (el: HTMLDivElement | null) => void;
  // The value's step, 0..1 (Settings > Advanced > Audio > Volume Step):
  // drags land on it, and each arrow key moves by it.
  step?: number;
  // A double-tap on the slider (FooterRow.tsx: mute / un-mute). Gets the
  // volume from before the first tap, since that tap already moved it.
  onDoubleTap?: (volumeBefore: number) => void;
}

// Within this many px of either end of the line, a drag reads exactly 0 or
// 100%. On an iPhone the point reported for a finger stops a little short of
// where the fingertip seems to be, so without this the bottom read 1-3% until
// the finger rolled off the glass on release (2026-09-28).
const END_SNAP_PX = 6;

// A double-tap: the second press lands within DOUBLE_TAP_MS of the first
// one's release and within DOUBLE_TAP_SLOP_PX of it, and the first was a tap
// (released within TAP_MAX_MS, having moved no more than DOUBLE_TAP_SLOP_PX).
const DOUBLE_TAP_MS = 400;
const TAP_MAX_MS = 300;
const DOUBLE_TAP_SLOP_PX = 24;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

// Rounds to the step, then to whole percent (so 0.1 + 0.2 lands on 0.3).
function snap(v: number, step: number): number {
  return Math.round(clamp01(Math.round(v / step) * step) * 100) / 100;
}

// Custom pointer-driven slider, not a native <input type=range> -- CSS
// tricks to enlarge the native control's touch target (a taller box around
// a thin drawn line, confirmed via getBoundingClientRect to actually BE
// 28px tall) still left it "difficult to tap and drag consistently" in
// practice, most likely because a styled range's real hit-testing is
// governed by browser/engine-specific internals that don't necessarily
// agree with what CSS says the element's own box is. This sidesteps that
// entirely with the same explicit setPointerCapture drag pattern
// BPMDial.tsx already uses for its own dial -- the actual interactive area
// is exactly this component's own DOM box, guaranteed, regardless of how
// any particular engine would have hit-tested a native range.
export function VolumeSlider({
  volume,
  onChange,
  debugOverlay = false,
  title,
  orientation = 'horizontal',
  sliderRef,
  step = 0.01,
  onDoubleTap,
}: VolumeSliderProps) {
  const vertical = orientation === 'vertical';
  const trackRef = useRef<HTMLDivElement | null>(null);
  // The drawn line. The value comes from where the pointer is along THIS,
  // not along the outer box: the box can be bigger than the line (the
  // vertical one is padded so the thumb, which overhangs the line's ends,
  // is inside it -- otherwise a thumb sitting at 100% was half outside the
  // touchable area and hard to grab).
  const lineRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  // The last press, for spotting a double-tap: where and when it went down,
  // the volume before it, whether it moved, and when it was released (0 while
  // still down, or if it wasn't a tap).
  const tapRef = useRef<{ x: number; y: number; downAt: number; upAt: number; volumeBefore: number; moved: boolean } | null>(
    null,
  );
  // True from a double-tap's second press until its release: it neither
  // drags nor sets the volume.
  const doubleTapPressRef = useRef(false);

  // The pointer's position along the track, 0..1 (bottom to top when
  // vertical).
  const valueFromPointer = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>): number => {
      const el = lineRef.current ?? trackRef.current;
      if (!el) return volume;
      const rect = el.getBoundingClientRect();
      const length = vertical ? rect.height : rect.width;
      if (length <= 0) return volume;
      const along = vertical ? rect.bottom - e.clientY : e.clientX - rect.left;
      if (along <= END_SNAP_PX) return 0;
      if (along >= length - END_SNAP_PX) return 1;
      return snap(along / length, step);
    },
    [volume, vertical, step],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      try {
        // Keeps the drag tracked even if the finger slides off this
        // element before releasing -- same reasoning as BPMDial's own
        // stepper/ring handlers.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the drag below still starts either way.
      }
      const now = performance.now();
      const prev = tapRef.current;
      if (
        onDoubleTap &&
        prev &&
        prev.upAt > 0 &&
        now - prev.upAt <= DOUBLE_TAP_MS &&
        Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= DOUBLE_TAP_SLOP_PX
      ) {
        tapRef.current = null;
        doubleTapPressRef.current = true;
        onDoubleTap(prev.volumeBefore);
        return;
      }
      tapRef.current = { x: e.clientX, y: e.clientY, downAt: now, upAt: 0, volumeBefore: volume, moved: false };
      draggingRef.current = true;
      setDragging(true);
      onChange(valueFromPointer(e));
    },
    [onChange, valueFromPointer, onDoubleTap, volume],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      const tap = tapRef.current;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > DOUBLE_TAP_SLOP_PX) tap.moved = true;
      onChange(valueFromPointer(e));
    },
    [onChange, valueFromPointer],
  );

  const endDrag = useCallback(() => {
    if (doubleTapPressRef.current) {
      doubleTapPressRef.current = false;
      return;
    }
    const tap = tapRef.current;
    if (tap) {
      const now = performance.now();
      // Only a quick, still press can be a double-tap's first half.
      if (!tap.moved && now - tap.downAt <= TAP_MAX_MS) tap.upAt = now;
      else tapRef.current = null;
    }
    draggingRef.current = false;
    setDragging(false);
  }, []);

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        onChange(snap(volume - step, step));
        e.preventDefault();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        onChange(snap(volume + step, step));
        e.preventDefault();
      } else if (e.key === 'Home') {
        onChange(0);
        e.preventDefault();
      } else if (e.key === 'End') {
        onChange(1);
        e.preventDefault();
      }
    },
    [volume, onChange, step],
  );

  const percent = volume * 100;

  return (
    <div
      ref={(el) => {
        trackRef.current = el;
        sliderRef?.(el);
      }}
      className={[
        'volume-slider',
        vertical && 'volume-slider--vertical',
        debugOverlay && 'debug-hit-target',
      ]
        .filter(Boolean)
        .join(' ')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      tabIndex={0}
      role="slider"
      title={title}
      aria-label="App volume"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      aria-orientation={orientation}
    >
      <div className="volume-slider__track" ref={lineRef}>
        <div className="volume-slider__fill" style={vertical ? { height: `${percent}%` } : { width: `${percent}%` }} />
      </div>
      <div
        className={dragging ? 'volume-slider__thumb volume-slider__thumb--active' : 'volume-slider__thumb'}
        // Vertical: placed along the drawn line, which is inset from the box
        // by the box's padding (VolumeSlider.css --vs-pad).
        style={vertical ? ({ '--vs-p': volume } as CSSProperties) : { left: `${percent}%` }}
      />
    </div>
  );
}
