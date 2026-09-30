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
  // Phone landscape only (portrait always opens below): keep the panel below
  // the trigger when it fits there, and open above only when it doesn't. For
  // the Animation Row, which sits low enough that short lists fit below.
  openDown?: boolean;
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
  openDown = false,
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
  // the panel opens ABOVE it (horizontal placement unchanged). If it's
  // taller than the room above, it starts near the top of the screen and
  // extends down over the trigger instead -- then the trigger itself can't
  // be tapped to close it, but a row or any tap outside still does. Placed
  // before paint, so it never shows in the wrong place. A rotation while
  // open just closes it.
  const panelRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const root = rootRef.current;
    if (!isOpen || !panel || !root || !isPhoneLandscape()) return;
    const margin = 8;
    window.addEventListener('resize', close);
    const cleanup = () => window.removeEventListener('resize', close);
    if (openDown && panel.getBoundingClientRect().bottom <= window.innerHeight - margin) return cleanup;
    panel.classList.add('inline-picker__panel--above');
    const top = root.getBoundingClientRect().top;
    const h = panel.getBoundingClientRect().height;
    const gap = parseFloat(getComputedStyle(panel).marginBottom) || 0;
    if (h > top - gap - margin) {
      // Relative to the picker (the panel's containing block).
      panel.style.top = `${margin - top}px`;
      panel.style.bottom = 'auto';
      panel.style.marginBottom = '0';
      panel.style.maxHeight = `${window.innerHeight - 2 * margin}px`;
    }
    return cleanup;
  }, [isOpen, close, openDown]);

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
