import { useEffect } from 'react';
import { lastInputWasKeyboard } from './inputModality';

// For a modal that takes focus when it opens: on close, hand focus back to
// whatever had it before (e.g. the Settings row that opened it), for a
// keyboard user. Sheet.tsx does the same for sheets.
export function useRestoreFocus(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement;
    return () => {
      if (before instanceof HTMLElement && before !== document.body && before.isConnected && lastInputWasKeyboard()) {
        before.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);
}
