import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { isPhoneLandscape } from '../mainScreen/layout';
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

  // Phone landscape (MainScreen.css): there's no room below the trigger, so
  // the panel opens BESIDE it, toward the dominant-hand side (data-hand, the
  // Start/Stop side) -- away from the other hand, the one reaching over to
  // tap the Click/Count/Sub row. Bottom-aligned with the trigger, then
  // shifted to stay on screen; the full screen height if it needs it (it
  // scrolls past that). Measured and placed before paint, so it never shows
  // in the wrong place. A rotation while open just closes it.
  const panelRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const trigger = rootRef.current?.querySelector('.inline-picker__trigger');
    if (!isOpen || !panel || !trigger || !isPhoneLandscape()) return;
    const margin = 8;
    const t = trigger.getBoundingClientRect();
    const toLeft = rootRef.current?.closest<HTMLElement>('[data-hand]')?.dataset.hand === 'left';
    panel.classList.add('inline-picker__panel--side');
    panel.style.maxHeight = `${window.innerHeight - 2 * margin}px`;
    if (toLeft) panel.style.right = `${window.innerWidth - t.left + margin}px`;
    else panel.style.left = `${t.right + margin}px`;
    const h = panel.getBoundingClientRect().height;
    const top = Math.min(Math.max(t.bottom - h, margin), window.innerHeight - margin - h);
    panel.style.top = `${Math.max(top, margin)}px`;
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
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
          ref={panelRef}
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
