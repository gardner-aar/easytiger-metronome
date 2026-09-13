import { useEffect, useRef, useState } from 'react';
import './QueuedBadge.css';

interface QueuedBadgeProps {
  // True while this specific control is the scheduler's current pending
  // target (see usePendingTransition.ts). The badge only ever plays once
  // per *rising* edge (false -> true) -- it's a one-shot "got it, queued"
  // acknowledgment of the tap, not a persistent indicator of the whole wait,
  // which is what the control's own `pending-pulse` styling is for.
  active: boolean;
}

// Renders nothing until `active` first flips true, then floats a small
// "Queued" label up and fades it out in place over the CSS animation's own
// duration (see QueuedBadge.css) -- pure CSS timing, no JS timers to manage.
// Must be rendered inside a `position: relative` ancestor (the row/button it
// decorates) since the badge itself is absolutely positioned.
export function QueuedBadge({ active }: QueuedBadgeProps) {
  const [instanceKey, setInstanceKey] = useState(0);
  const [visible, setVisible] = useState(false);
  const wasActiveRef = useRef(false);

  useEffect(() => {
    if (active && !wasActiveRef.current) {
      setInstanceKey((k) => k + 1);
      setVisible(true);
    }
    wasActiveRef.current = active;
  }, [active]);

  if (!visible) return null;
  return (
    <span key={instanceKey} className="queued-badge" aria-hidden="true" onAnimationEnd={() => setVisible(false)}>
      Queued
    </span>
  );
}
