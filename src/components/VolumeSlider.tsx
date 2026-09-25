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
}

const STEP = 0.01;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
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

  // The pointer's position along the track, 0..1 (bottom to top when
  // vertical).
  const valueFromPointer = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>): number => {
      const el = lineRef.current ?? trackRef.current;
      if (!el) return volume;
      const rect = el.getBoundingClientRect();
      const length = vertical ? rect.height : rect.width;
      if (length <= 0) return volume;
      const fraction = vertical ? (rect.bottom - e.clientY) / length : (e.clientX - rect.left) / length;
      return Math.round(clamp01(fraction) * 100) / 100;
    },
    [volume, vertical],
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
      draggingRef.current = true;
      setDragging(true);
      onChange(valueFromPointer(e));
    },
    [onChange, valueFromPointer],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      onChange(valueFromPointer(e));
    },
    [onChange, valueFromPointer],
  );

  const endDrag = useCallback(() => {
    draggingRef.current = false;
    setDragging(false);
  }, []);

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        onChange(Math.round(clamp01(volume - STEP) * 100) / 100);
        e.preventDefault();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        onChange(Math.round(clamp01(volume + STEP) * 100) / 100);
        e.preventDefault();
      } else if (e.key === 'Home') {
        onChange(0);
        e.preventDefault();
      } else if (e.key === 'End') {
        onChange(1);
        e.preventDefault();
      }
    },
    [volume, onChange],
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
