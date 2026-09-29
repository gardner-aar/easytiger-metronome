import { createPortal } from 'react-dom';
import './DialDebugPanel.css';

// Settings > Advanced > Debug > Volume Debug Overlay: the volume slider's raw
// events (pointer and touch), newest first, each with its gap from the one
// before, its y, how far along the line it was (px from the bottom / line
// length), the value it set and any double-tap decision -- for debugging on a
// real phone. A run of the same event folds into one line (xN). Drawn over
// the top of the screen, never catching touches.
export interface VolumeDebugLine {
  kind: string;
  text: string;
  count: number;
}

export const VOLUME_DEBUG_MAX_LINES = 16;

// Adds an event, folding it into the newest line if it's the same kind.
export function addVolumeDebugLine(lines: VolumeDebugLine[], kind: string, text: string): VolumeDebugLine[] {
  if (lines[0]?.kind === kind) return [{ kind, text, count: lines[0].count + 1 }, ...lines.slice(1)];
  return [{ kind, text, count: 1 }, ...lines].slice(0, VOLUME_DEBUG_MAX_LINES);
}

export function VolumeDebugPanel({ lines }: { lines: VolumeDebugLine[] }) {
  return createPortal(
    <div className="dial-debug-panel volume-debug-panel">
      <div className="dial-debug-panel__row">volume slider events (newest first)</div>
      <div className="dial-debug-panel__divider" />
      {lines.length === 0 ? (
        <div className="dial-debug-panel__row">open the volume and touch the slider</div>
      ) : (
        lines.map((line, i) => (
          <div key={i} className="dial-debug-panel__row">
            {line.text}
            {line.count > 1 ? ` (x${line.count})` : ''}
          </div>
        ))
      )}
    </div>,
    document.body,
  );
}
