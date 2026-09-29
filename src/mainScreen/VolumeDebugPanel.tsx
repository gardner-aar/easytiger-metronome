import { createPortal } from 'react-dom';
import './DialDebugPanel.css';

// Settings > Advanced > Debug > Volume Debug Overlay: the volume slider's raw
// events (pointer and touch), newest first, each with its gap from the one
// before, its y, how far along the line it was (px from the bottom / line
// length), the value it set and any double-tap decision -- for debugging on a
// real phone. A run of the same event folds into one line (xN). Drawn over
// the top of the screen; only its Copy / Reset buttons catch touches.
export interface VolumeDebugLine {
  kind: string;
  text: string;
  count: number;
}

export const VOLUME_DEBUG_MAX_LINES = 16;
// The full log Copy exports keeps this many events, oldest dropped first.
export const VOLUME_DEBUG_MAX_LOG = 2000;

// Adds an event, folding it into the newest line if it's the same kind.
export function addVolumeDebugLine(lines: VolumeDebugLine[], kind: string, text: string): VolumeDebugLine[] {
  if (lines[0]?.kind === kind) return [{ kind, text, count: lines[0].count + 1 }, ...lines.slice(1)];
  return [{ kind, text, count: 1 }, ...lines].slice(0, VOLUME_DEBUG_MAX_LINES);
}

// Copies text, falling back to a hidden textarea + execCommand where the
// Clipboard API isn't allowed.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

interface VolumeDebugPanelProps {
  lines: VolumeDebugLine[];
  // Events in the full log (what Copy exports).
  logCount: number;
  status: string | null;
  onCopy: () => void;
  onReset: () => void;
}

export function VolumeDebugPanel({ lines, logCount, status, onCopy, onReset }: VolumeDebugPanelProps) {
  return createPortal(
    <div className="dial-debug-panel volume-debug-panel">
      <div className="volume-debug-panel__bar">
        <span>volume events, newest first ({logCount} logged)</span>
        <span className="volume-debug-panel__actions">
          {status && <span>{status}</span>}
          <button type="button" className="volume-debug-panel__btn" onClick={onCopy}>
            Copy
          </button>
          <button type="button" className="volume-debug-panel__btn" onClick={onReset}>
            Reset
          </button>
        </span>
      </div>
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
