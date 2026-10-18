import type { QueueLogEntry } from '../../audio/scheduler';
import { QueueDebugPanel } from '../../mainScreen/QueueDebugPanel';
import { LookToggle } from '../../settings/settingsParts';

interface QueuePageProps {
  queueLog: readonly QueueLogEntry[];
  bpm: number;
  // BPM Gesture Overlay (fka Debug Drag Overlay): drawn on the dial, so it
  // stays on after the Debug Overlay is closed.
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (on: boolean) => void;
}

export function QueuePage({ queueLog, bpm, dialDebugOverlay, onDialDebugOverlayChange }: QueuePageProps) {
  return (
    <>
      <QueueDebugPanel log={queueLog} bpm={bpm} />
      <LookToggle label="BPM Gesture Overlay" on={dialDebugOverlay} onChange={onDialDebugOverlayChange} />
      <p className="settings-hint">
        Draws the dial&rsquo;s touch zones and each touch&rsquo;s travel and classification. Stays on with this overlay
        closed.
      </p>
    </>
  );
}
