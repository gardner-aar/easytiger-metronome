import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { lastInputWasKeyboard, tabbables } from '../keyboard/inputModality';
import './Sheet.css';

const DRAG_DISMISS_THRESHOLD_PX = 90;
const TAP_MOVEMENT_THRESHOLD_PX = 6;

interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  // Either plain content (BPMKeypadSheet -- no fixed header, just its own
  // in-flow layout), or a render function that receives the header slot DOM
  // node below so a caller with its own header (SettingsSheet's
  // SettingsPageShell) can React-portal into it. That slot is a sibling of
  // .sheet-overlay__content, NOT inside it -- see this file's own header
  // comment for why it can't just be a sticky child of the scrollable area.
  children: ReactNode | ((headerSlot: HTMLDivElement | null) => ReactNode);
  // Extra class on the panel, e.g. to override its max-height
  // (BPMKeypadSheet grows taller than Settings to line up with the BPM row).
  panelClassName?: string;
  // 'light': a much lighter backdrop (the Visual and Sound sheets), so the
  // change being made stays easy to see behind the sheet. It still catches
  // taps outside to close.
  backdrop?: 'light';
  // A palette key (paletteKey()) to run the sheet in another Color than the
  // page, via data-anim-hue: the Visual sheet takes the animation area's,
  // matching the Visual pill that opens it. Unset follows the page.
  animHue?: string;
}

// Generic bottom sheet per docs/Features.md: slides up from the bottom,
// swipe-down or tap-backdrop to dismiss. Used to float a floating BPM/Play
// bar above the panel too (removed once Click/Drums config moved onto the
// main screen and Settings grew its own header/Done button instead -- see
// SettingsSheet.tsx's SettingsPageShell) -- if a future sheet needs that
// back, it's in git history at the commit removing it.
export function Sheet({ isOpen, onClose, children, panelClassName, backdrop, animHue }: SheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragStartY = useRef<number | null>(null);
  // Exposed to children-as-a-function so a caller (SettingsPageShell) can
  // portal its own header markup here -- a real DOM sibling of
  // .sheet-overlay__content, not a child of it. A sticky child inside that
  // scrollable element looked right in the browser and even survived a
  // normal scroll, but on a real iOS Safari device, pulling past the top
  // (the native rubber-band overscroll bounce) dragged the sticky header
  // down with it before snapping back -- because it's still part of the
  // same scrolling layer being bounced, sticky or not. A native-style fixed
  // header bar has to live outside the scrolling content entirely, the way
  // .sheet-overlay__handle already does, to stay put through that bounce.
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (panelRef.current) panelRef.current.style.transform = '';
  }, [isOpen]);

  // Keyboard behavior of a modal dialog (docs/keyboard-shortcuts-spec.md,
  // "Settings keyboard navigation"). The sheet stays mounted when closed
  // (just slid off-screen), so it's `inert` then (see the JSX) -- otherwise
  // Tab could land on its hidden buttons, and a button focused inside it
  // would keep focus after closing. While open, Tab and Shift+Tab wrap
  // within the panel. On close, focus goes back to where it was before
  // opening, for a keyboard user; otherwise it's just dropped. Which element
  // gets focus on open is up to the sheet's content (SettingsSheet).
  const focusBeforeOpenRef = useRef<Element | null>(null);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!isOpen) {
      const before = focusBeforeOpenRef.current;
      focusBeforeOpenRef.current = null;
      if (panel.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      if (before instanceof HTMLElement && before !== document.body && before.isConnected && lastInputWasKeyboard()) {
        before.focus({ preventScroll: true });
      }
      return;
    }
    focusBeforeOpenRef.current = document.activeElement;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Tab' || !panel) return;
      const els = tabbables(panel);
      if (els.length === 0) return;
      const i = els.indexOf(document.activeElement as HTMLElement);
      if (i === -1) {
        // Focus isn't in the sheet yet (e.g. opened with a tap): start there.
        // A modal on top of the sheet (the shortcut list)
        // manages its own focus.
        if (document.activeElement !== document.body && !panel.contains(document.activeElement)) {
          const inOverlay = (document.activeElement as Element | null)?.closest('[aria-modal="true"]');
          if (inOverlay) return;
        }
        e.preventDefault();
        els[e.shiftKey ? els.length - 1 : 0].focus();
      } else if (!e.shiftKey && i === els.length - 1) {
        e.preventDefault();
        els[0].focus();
      } else if (e.shiftKey && i === 0) {
        e.preventDefault();
        els[els.length - 1].focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const onHandlePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartY.current = e.clientY;
  }, []);

  const onHandlePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null || !panelRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartY.current);
    panelRef.current.style.transform = `translateY(${dy}px)`;
  }, []);

  const onHandlePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (dragStartY.current === null || !panelRef.current) return;
      const rawDy = e.clientY - dragStartY.current;
      const dy = Math.max(0, rawDy);
      dragStartY.current = null;
      // A tap on the handle/header (negligible movement either way) closes
      // the sheet directly, same as tapping the backdrop -- only an actual
      // downward drag past the threshold counts as a swipe-to-dismiss.
      if (Math.abs(rawDy) < TAP_MOVEMENT_THRESHOLD_PX || dy > DRAG_DISMISS_THRESHOLD_PX) {
        onClose();
      } else {
        panelRef.current.style.transform = '';
      }
    },
    [onClose],
  );

  return (
    <div className={isOpen ? 'sheet-overlay sheet-overlay--open' : 'sheet-overlay'} aria-hidden={!isOpen} inert={!isOpen}>
      {/* onPointerDown, not onClick: a real touch fires pointerdown/up
          immediately, in sync with the actual gesture, but the browser's
          compatibility "click" event is synthesized separately afterward and
          re-hit-tests the DOM at whatever point it actually fires -- if a tap
          elsewhere just opened this sheet so the backdrop now covers that
          same screen location (e.g. MainScreen's header double-tap, which
          opens Settings right under the finger), that delayed click can land
          on the backdrop instead of its original target and close the sheet
          it just opened. Found 2026-09-21 via a real-device report: the App
          Name Candidates editor (a modal, since removed) "flashed and closed
          instantly" after its double-tap shortcut -- its own backdrop had the
          identical bug for the same reason. onPointerDown sidesteps
          it entirely: it's the real event, not a synthesized one. */}
      <div
        className={backdrop === 'light' ? 'sheet-overlay__backdrop sheet-overlay__backdrop--light' : 'sheet-overlay__backdrop'}
        onPointerDown={onClose}
      />

      <div className="sheet-overlay__slider">
        <div
          ref={panelRef}
          className={panelClassName ? `sheet-overlay__panel ${panelClassName}` : 'sheet-overlay__panel'}
          data-anim-hue={animHue}
        >
          <div
            className="sheet-overlay__handle"
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
          >
            <span className="sheet-overlay__grabber" />
          </div>
          <div ref={setHeaderSlot} className="sheet-overlay__header-slot" />
          <div className="sheet-overlay__content">
            {typeof children === 'function' ? children(headerSlot) : children}
          </div>
        </div>
      </div>
    </div>
  );
}
