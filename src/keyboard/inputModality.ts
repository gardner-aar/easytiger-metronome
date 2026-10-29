// Whether the most recent user input was the keyboard (vs. a pointer), so
// focus is only moved around programmatically for keyboard users -- a touch
// or mouse user gets no focus jumps (docs/keyboard-shortcuts-spec.md,
// "Settings keyboard navigation"). Tracked from the first import; capture
// phase so it's updated before any other handler reads it.

let keyboard = false;

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (keyboard = true), true);
  window.addEventListener('pointerdown', () => (keyboard = false), true);
}

export function lastInputWasKeyboard(): boolean {
  return keyboard;
}

// Everything reachable with Tab inside `root`, in DOM order, skipping
// anything hidden or disabled.
const TABBABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export function tabbables(root: ParentNode): HTMLElement[] {
  // An inert subtree (the Sound sheet's hidden mode) is laid out but can't
  // take focus.
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) => el.getClientRects().length > 0 && !el.closest('[inert]'),
  );
}
