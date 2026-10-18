import { useRef } from 'react';

// The second tap must land this soon after the first one's release.
const DOUBLE_TAP_MS = 450;

// An onPointerUp handler that calls `onDoubleTap` on the second of two quick
// taps. TEMPORARY, with its use: the logo's double-tap for the Debug Overlay
// (TopBar.tsx, and the logo in the overlay's own bar, DebugOverlay.tsx).
export function useDoubleTap(onDoubleTap: () => void): (e: { timeStamp: number }) => void {
  const lastTapRef = useRef(0);
  return (e) => {
    if (e.timeStamp - lastTapRef.current <= DOUBLE_TAP_MS) {
      lastTapRef.current = 0;
      onDoubleTap();
    } else {
      lastTapRef.current = e.timeStamp;
    }
  };
}
