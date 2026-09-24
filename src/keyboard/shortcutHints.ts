import { createContext, useContext } from 'react';
import { keysFor, type ShortcutId } from './shortcuts';

// Whether to show shortcut hints -- the "? Shortcuts" chip and key names in
// button tooltips (docs/keyboard-shortcuts-spec.md, "Hints"). MainScreen
// decides: shortcuts on, Show Hints on, and a keyboard is likely (a fine
// pointer, or a real keypress has been seen).
export const ShortcutHintsContext = createContext(false);

// A control's tooltip naming its keys -- "Tap tempo (T)" -- or nothing when
// hints are off, so touch devices never get a stray `title`.
export function useShortcutTitle(label: string, ...ids: ShortcutId[]): string | undefined {
  const on = useContext(ShortcutHintsContext);
  return on ? `${label} (${keysFor(...ids)})` : undefined;
}
