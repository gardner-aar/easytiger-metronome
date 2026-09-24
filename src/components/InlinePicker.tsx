import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import './InlinePicker.css';

interface InlinePickerProps {
  // Trigger button content (label + any icon) -- caller controls the whole
  // button face, this component only wires up the open/close plumbing.
  triggerContent: ReactNode;
  triggerClassName?: string;
  // Tooltip on the trigger (shortcut hints).
  triggerTitle?: string;
  panelClassName?: string;
  children: ReactNode;
  // Closes automatically on any select -- callers that pass a SelectList
  // typically want the panel to dismiss the instant a row is tapped, so
  // that's wrapped in here rather than left to every caller to remember.
  closeOnSelect?: boolean;
}

// A button that opens a small panel anchored directly below itself --
// independent of any other InlinePicker on the screen (no shared open-state
// registry): opening one has no effect on any other that's already open.
// Dismisses on an outside pointerdown, Escape, or (if closeOnSelect) a click
// inside the panel itself.
export function InlinePicker({
  triggerContent,
  triggerClassName,
  triggerTitle,
  panelClassName,
  children,
  closeOnSelect = true,
}: InlinePickerProps) {
  const [isOpen, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!isOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, close]);

  return (
    <div className="inline-picker" ref={rootRef}>
      <button
        type="button"
        className={triggerClassName ? `inline-picker__trigger ${triggerClassName}` : 'inline-picker__trigger'}
        onClick={() => setOpen((v) => !v)}
        title={triggerTitle}
        aria-expanded={isOpen}
      >
        {triggerContent}
      </button>
      {isOpen && (
        <div
          className={panelClassName ? `inline-picker__panel ${panelClassName}` : 'inline-picker__panel'}
          // Bubble phase, not capture: capture would fire this ancestor's
          // close() BEFORE the clicked row's own onClick, and on a real
          // (trusted) click that unmounts the panel mid-dispatch -- the
          // browser then drops the rest of the dispatch to the now-detached
          // row, so its own onClick (the actual selection) never runs even
          // though the panel still closes. Bubble fires only after the
          // row's own handler has already run, so the selection is always
          // applied before this closes anything.
          onClick={closeOnSelect ? close : undefined}
        >
          {children}
        </div>
      )}
    </div>
  );
}
