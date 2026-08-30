import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { PlayIcon, StopIcon } from '../components/icons';
import './Sheet.css';

const DRAG_DISMISS_THRESHOLD_PX = 90;
const TAP_MOVEMENT_THRESHOLD_PX = 6;

interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  // The floating BPM/Play bar is specific to the "Config Sheets" per
  // docs/Features.md (Click/Drums/Settings) — the BPM Keypad Sheet is its
  // own separate spec section and doesn't want a second BPM readout
  // floating above it while you're actively typing a new one.
  showControls?: boolean;
  bpm?: number;
  isPlaying?: boolean;
  onPlayStop?: () => void;
}

// Generic bottom sheet per docs/Features.md: slides up from the bottom,
// swipe-down or tap-backdrop to dismiss. The BPM readout and Play/Stop
// button relocate into a bar that slides up together with the panel, so
// they stay visible above it — satisfies "Start/Stop should move up if
// needed" and "BPM display should move up... above the Sheet" without
// needing to measure panel height: they're just the same sliding unit.
export function Sheet({ isOpen, onClose, children, showControls = true, bpm, isPlaying, onPlayStop }: SheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    if (panelRef.current) panelRef.current.style.transform = '';
  }, [isOpen]);

  const onHandlePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartY.current = e.clientY;
  }, []);

  const onHandlePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null || !panelRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartY.current);
    panelRef.current.style.transform = `translateY(${dy}px)`;
  }, []);

  const onHandlePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (dragStartY.current === null || !panelRef.current) return;
      const rawDy = e.clientY - dragStartY.current;
      const dy = Math.max(0, rawDy);
      dragStartY.current = null;
      // A tap on the handle/header (negligible movement either way) closes
      // the sheet directly, same as tapping the backdrop -- only an actual
      // downward drag past the threshold counts as a swipe-to-dismiss.
      if (Math.abs(rawDy) < TAP_MOVEMENT_THRESHOLD_PX || dy > DRAG_DISMISS_THRESHOLD_PX) {
        onClose();
      } else {
        panelRef.current.style.transform = '';
      }
    },
    [onClose],
  );

  return (
    <div className={isOpen ? 'sheet-overlay sheet-overlay--open' : 'sheet-overlay'} aria-hidden={!isOpen}>
      <div className="sheet-overlay__backdrop" onClick={onClose} />

      <div className="sheet-overlay__slider">
        {showControls && (
          <div className="sheet-overlay__controls">
            <span className="sheet-overlay__bpm">{bpm} BPM</span>
            <button
              type="button"
              className="sheet-overlay__play-btn"
              onClick={onPlayStop}
              aria-label={isPlaying ? 'Stop' : 'Play'}
            >
              {isPlaying ? <StopIcon /> : <PlayIcon />}
            </button>
          </div>
        )}

        <div ref={panelRef} className="sheet-overlay__panel">
          <div
            className="sheet-overlay__handle"
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
          >
            <span className="sheet-overlay__grabber" />
          </div>
          <div className="sheet-overlay__content">{children}</div>
        </div>
      </div>
    </div>
  );
}
