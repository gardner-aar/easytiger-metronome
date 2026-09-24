import { useEffect, useRef } from 'react';
import { lastInputWasKeyboard, tabbables } from './inputModality';

// Keyboard navigation inside the Settings sheet (docs/keyboard-shortcuts-spec.md,
// "Settings keyboard navigation"), the usual pattern for a settings list:
//
//   ↑ / ↓        (or vim's k / j) previous / next control, by on-screen position -- so it also
//                moves by row within the Color swatch grid
//   ← / →        (or vim's h / l) within a grid ([data-kbd-grid]): previous / next item.
//                Elsewhere: ← goes back a page, → opens a row with a chevron
//   Home / End   first / last control
//   Esc          back a page; on the top page, close
//   Enter/Space  activate the focused control (native button behavior)
//
// A focused slider keeps ← / → (and Home / End) to change its value; ↑ / ↓
// still move on. h / l step a slider the same way ← / → do natively. Back and close go through the header's own Back and Done
// buttons, so they do exactly what tapping them does. Focus only moves on
// its own (opening, changing page) for a keyboard user -- a tap never
// focuses anything.
//
// These are Settings' own keys, not shortcuts: like the BPM Keypad's, they
// work even with Keyboard Shortcuts turned off.

interface Options<Page extends string> {
  isOpen: boolean;
  page: Page;
  headerSlot: HTMLDivElement | null;
  onClose: () => void;
}

function center(r: DOMRect) {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// The nearest control in a direction. Along an axis, anything more than
// 4px further counts; the score keeps the axis dominant so the next row
// wins over something off to the side, and among a grid row's items the
// one in the same column wins.
function nearest(from: HTMLElement, els: HTMLElement[], axis: 'x' | 'y', dir: 1 | -1): HTMLElement | null {
  const a = center(from.getBoundingClientRect());
  const fromRect = from.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of els) {
    if (el === from) continue;
    const b = center(el.getBoundingClientRect());
    const along = dir * (axis === 'y' ? b.y - a.y : b.x - a.x);
    const across = Math.abs(axis === 'y' ? b.x - a.x : b.y - a.y);
    if (along <= 4) continue;
    // Sideways moves stay on the same line of the grid.
    if (axis === 'x' && across > fromRect.height / 2) continue;
    const score = along * 10 + across;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

function focusEl(el: HTMLElement | undefined | null) {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest' });
}

// vim's h / j / k / l as arrows. Unshifted only; by physical key when the
// layout isn't Latin, like the shortcuts' letters (shortcuts.ts).
const VIM_ARROWS: Record<string, string> = { h: 'ArrowLeft', j: 'ArrowDown', k: 'ArrowUp', l: 'ArrowRight' };

function vimArrow(e: KeyboardEvent): string | null {
  if (e.shiftKey) return null;
  const k = e.key.toLowerCase();
  if (/^[a-z]$/.test(k)) return VIM_ARROWS[k] ?? null;
  const m = /^Key([HJKL])$/.exec(e.code);
  return m ? VIM_ARROWS[m[1].toLowerCase()] : null;
}

// What ← / → do natively on a range input, for h / l: step it and fire the
// same input + change events, so React's onChange and anything listening
// for the release (the Filter slider's preview) see a normal edit.
function stepSlider(el: HTMLInputElement, dir: 1 | -1) {
  if (dir === 1) el.stepUp();
  else el.stepDown();
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function isTextEntry(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return el.type !== 'range' && el.type !== 'checkbox';
  return el instanceof HTMLElement && el.isContentEditable;
}

export function useSettingsKeyboardNav<Page extends string>({ isOpen, page, headerSlot, onClose }: Options<Page>) {
  const latest = useRef({ onClose });
  useEffect(() => {
    latest.current = { onClose };
  });

  // Pages drilled into since opening, each with the index of the control
  // last focused there, so going back lands on the row you came from.
  const stackRef = useRef<{ page: Page; index: number }[]>([]);
  const wasOpenRef = useRef(false);

  const panel = () => headerSlot?.closest<HTMLElement>('.sheet-overlay__panel') ?? null;
  const content = () => panel()?.querySelector<HTMLElement>('.sheet-overlay__content') ?? null;

  // Opening and page changes: keep the stack, and place focus for a
  // keyboard user. Runs after the new page's DOM is in.
  useEffect(() => {
    const opening = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!isOpen) return;
    const stack = stackRef.current;
    let index = 0;
    if (opening) {
      stackRef.current = [{ page, index: 0 }];
    } else if (stack.length >= 2 && stack[stack.length - 2].page === page) {
      stack.pop();
      index = stack[stack.length - 1].index;
    } else if (stack[stack.length - 1]?.page !== page) {
      stack.push({ page, index: 0 });
    }
    if (!lastInputWasKeyboard()) return;
    const root = content();
    if (root) focusEl(tabbables(root)[index] ?? tabbables(root)[0]);
  }, [isOpen, page]);

  useEffect(() => {
    if (!isOpen) return;
    const root = content();
    const sheet = panel();
    if (!root || !sheet) return;

    // Remember which control on the current page was activated -- for a row
    // that opens a page, that's the one to come back to. Recorded on click
    // (Enter, Space, → and taps all end in one), not on focusin: Chrome holds
    // back focus events while its window isn't focused.
    function onClick(e: MouseEvent) {
      const top = stackRef.current[stackRef.current.length - 1];
      const els = tabbables(root!);
      const i = els.findIndex((el) => el.contains(e.target as Node));
      if (top && i >= 0) top.index = i;
    }

    function back(orClose: boolean) {
      const backBtn = headerSlot?.querySelector<HTMLButtonElement>('[aria-label="Back"]');
      if (backBtn) backBtn.click();
      else if (orClose) latest.current.onClose();
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      // Only keys aimed at this sheet or at the main screen behind it -- not
      // at a modal opened on top of it (AppNamesModal, the shortcut list),
      // which is portaled outside .main-screen. The main screen counts
      // because opening Settings with a mouse leaves focus on the Gear button
      // (only a keyboard open moves it into the sheet), and then Esc and the
      // arrows did nothing.
      if (!target || (target !== document.body && !sheet!.contains(target) && !target.closest('.main-screen'))) return;
      if (isTextEntry(target)) return;
      const els = tabbables(root!);
      const current = els.includes(target as HTMLElement) ? (target as HTMLElement) : null;
      const isSlider = target instanceof HTMLInputElement && target.type === 'range';
      const grid = current?.closest('[data-kbd-grid]');
      const vim = vimArrow(e);
      const key = vim ?? e.key;

      switch (key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          const dir = key === 'ArrowDown' ? 1 : -1;
          focusEl(current ? nearest(current, els, 'y', dir) : dir === 1 ? els[0] : els[els.length - 1]);
          break;
        }
        case 'Home':
        case 'End':
          if (isSlider) return;
          focusEl(e.key === 'Home' ? els[0] : els[els.length - 1]);
          break;
        case 'ArrowRight':
        case 'ArrowLeft': {
          const dir = key === 'ArrowRight' ? 1 : -1;
          if (isSlider) {
            // Real arrows: the slider's own native handling.
            if (!vim) return;
            stepSlider(target as HTMLInputElement, dir);
          } else if (grid && current) {
            focusEl(nearest(current, els, 'x', dir));
          } else if (dir === 1) {
            if (current?.querySelector('.settings-row__chevron')) current.click();
          } else {
            back(false);
          }
          break;
        }
        case 'Escape':
          back(true);
          break;
        default:
          return;
      }
      e.preventDefault();
    }

    root.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      root.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKeyDown);
    };
    // headerSlot is stable once the sheet has mounted.
  }, [isOpen, headerSlot]);
}
