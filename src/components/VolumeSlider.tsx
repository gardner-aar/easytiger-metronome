import { useCallback, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import './VolumeSlider.css';

interface VolumeSliderProps {
  volume: number;
  onChange: (volume: number) => void;
  debugOverlay?: boolean;
  // Tooltip (shortcut hints).
  title?: string;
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
export function VolumeSlider({ volume, onChange, debugOverlay = false, title }: VolumeSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  const valueFromClientX = useCallback((clientX: number): number => {
    const el = trackRef.current;
    if (!el) return volume;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return volume;
    const fraction = (clientX - rect.left) / rect.width;
    return Math.round(clamp01(fraction) * 100) / 100;
  }, [volume]);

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
      onChange(valueFromClientX(e.clientX));
    },
    [onChange, valueFromClientX],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      onChange(valueFromClientX(e.clientX));
    },
    [onChange, valueFromClientX],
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
      ref={trackRef}
      className={debugOverlay ? 'volume-slider debug-hit-target' : 'volume-slider'}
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
    >
      <div className="volume-slider__track">
        <div className="volume-slider__fill" style={{ width: `${percent}%` }} />
      </div>
      <div
        className={dragging ? 'volume-slider__thumb volume-slider__thumb--active' : 'volume-slider__thumb'}
        style={{ left: `${percent}%` }}
      />
    </div>
  );
}
