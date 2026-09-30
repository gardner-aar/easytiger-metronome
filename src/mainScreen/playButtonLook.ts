import type { PointerEvent as ReactPointerEvent } from 'react';

// The Play/Stop button's press. (Its size is Settings > Advanced > Main
// Layout > Play Size since 2026-09-30, mainLayoutLook.ts; the old
// startStopLook -- Button Size and Drop Below Row -- is ignored when loaded.
// Settled after on-device testing: a flat button, no shadow or glow, the icon
// at half the diameter, the accent fill, a 3px ring with a 3px gap and a 2%
// press squish -- all in DialButtons.css.)

// The pressed look keys off data-pressed, set straight from the pointer
// events, rather than :active alone: iOS Safari applies :active to a touch
// late or not at all, so a held button didn't squish right away. A data
// attribute rather than a class so a re-render (the tap itself toggles
// isPlaying) can't wipe it.
function setPressed(e: ReactPointerEvent<HTMLElement>, pressed: boolean) {
  if (pressed) e.currentTarget.dataset.pressed = '';
  else delete e.currentTarget.dataset.pressed;
}

export const playButtonPressHandlers = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button === 0) setPressed(e, true);
  },
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => setPressed(e, false),
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => setPressed(e, false),
  onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => setPressed(e, false),
};
