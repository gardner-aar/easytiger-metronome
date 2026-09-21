import type { DialDebugInfo } from '../bpm/BPMDial';
import './DialDebugPanel.css';

interface DialDebugPanelProps {
  info: DialDebugInfo | null;
}

function fmt(n: number): string {
  return n.toFixed(1);
}

// Settings > Advanced > Debug Drag Overlay: hovers over the animation area
// so the drag math (radius, angle, and the release deadzone's decision) is
// visible in real time while testing on a real device, alongside
// BPMDial's own .bpm-dial__debug-hit-area shading.
export function DialDebugPanel({ info }: DialDebugPanelProps) {
  if (!info) {
    return (
      <div className="dial-debug-panel">
        <div className="dial-debug-panel__row">no drag yet</div>
      </div>
    );
  }

  return (
    <div className="dial-debug-panel">
      <div className="dial-debug-panel__row">event: {info.event}</div>
      <div className="dial-debug-panel__row">dragging: {String(info.dragging)}</div>
      <div className="dial-debug-panel__row">
        x,y: {fmt(info.x)}, {fmt(info.y)}
      </div>
      <div className="dial-debug-panel__row">radius: {fmt(info.radius)}</div>
      <div className="dial-debug-panel__row">angle: {fmt(info.angleDeg)}°</div>
      <div className="dial-debug-panel__row">live bpm: {info.liveBpm}</div>
      <div className="dial-debug-panel__row">history: {info.historyLength}</div>
      <div className="dial-debug-panel__row">in no-start zone: {String(info.inNoStartZone)}</div>
      <div className="dial-debug-panel__row">beyond ring: {String(info.beyondRing)}</div>
      {info.mode === 'relative' && (
        <>
          <div className="dial-debug-panel__row">
            thumb: {info.thumbAngle !== undefined ? `${fmt(info.thumbAngle)}°` : '—'}
          </div>
          <div className="dial-debug-panel__row">travel: {info.travel !== undefined ? fmt(info.travel) : '—'}</div>
          {info.touch && <div className="dial-debug-panel__row">touch: {info.touch}</div>}
        </>
      )}
      {info.release && (
        <>
          <div className="dial-debug-panel__divider" />
          <div className="dial-debug-panel__row">final: {info.release.finalBpm}</div>
          <div className="dial-debug-panel__row">
            settled: {info.release.settledBpm ?? '—'} ({info.release.settledSource})
          </div>
          <div className="dial-debug-panel__row">
            diff px: {info.release.diffPx !== null ? fmt(info.release.diffPx) : '—'}
          </div>
          <div className="dial-debug-panel__row">
            committed: {info.release.committedBpm} ({info.release.source})
          </div>
        </>
      )}
    </div>
  );
}
