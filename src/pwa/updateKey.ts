// The R shortcut (keyboard/shortcuts.ts, 'appUpdate'), also a leftward swipe
// on the header (MainScreen's onHeaderPointerUp). MainScreen's
// dispatcher can't reach PwaUpdatePrompt (a sibling in App.tsx), so it
// signals it with a window event; PwaUpdatePrompt decides what R means
// right now (see its onUpdateKey).
export const UPDATE_KEY_EVENT = 'm4t:update-key';

export function requestUpdateKey(): void {
  window.dispatchEvent(new Event(UPDATE_KEY_EVENT));
}
