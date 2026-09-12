import type { QueueToastState } from './useQueueToast';
import './QueueToast.css';

interface QueueToastProps {
  toast: QueueToastState | null;
}

// Signals a queued Count/Subdivision/Swing/Groove/Mode change per
// docs/spec-transitions.md's "UI to Signal Queue" -- bright while queued
// (waiting for the next beat), muted once it's gone live, then auto-hides.
export function QueueToast({ toast }: QueueToastProps) {
  if (!toast) return null;
  return (
    <div
      className={toast.phase === 'queued' ? 'queue-toast queue-toast--queued' : 'queue-toast queue-toast--applied'}
      role="status"
    >
      {toast.label}
    </div>
  );
}
