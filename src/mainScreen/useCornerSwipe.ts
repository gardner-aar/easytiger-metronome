import { useRef, type MouseEvent, type PointerEvent } from 'react';

// How much of the animation area's width and height, from its bottom-left
// corner, counts as "the corner".
const CORNER_SHARE = 1 / 3;
// Some slack below the area's bottom edge, for a finger that ends just past it.
const BELOW_SLACK_PX = 24;

// The gear's hidden gesture (2026-10-27; the logo's double-tap until then):
// press the gear and drag down-left, letting go in the bottom-left corner of
// the animation area, to call `onSwipe`. The gear's own click is swallowed
// after one. Spread the handlers on the button, with touch-action: none on it
// so a drag isn't taken for a scroll (which would cancel the pointer).
export function useCornerSwipe(onSwipe: () => void, onClick: () => void) {
  const pointerRef = useRef<number | null>(null);
  const swallowClickRef = useRef(false);

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      pointerRef.current = e.pointerId;
      swallowClickRef.current = false;
      // A mouse needs this to see the pointerup off the button; touch has it
      // implicitly.
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      if (pointerRef.current !== e.pointerId) return;
      pointerRef.current = null;
      const area = e.currentTarget.closest('.main-screen')?.querySelector('.main-screen__animation');
      if (!area) return;
      const r = area.getBoundingClientRect();
      const inCorner =
        e.clientX <= r.left + r.width * CORNER_SHARE &&
        e.clientY >= r.bottom - r.height * CORNER_SHARE &&
        e.clientY <= r.bottom + BELOW_SLACK_PX;
      if (inCorner) {
        swallowClickRef.current = true;
        onSwipe();
      }
    },
    onPointerCancel() {
      pointerRef.current = null;
    },
    onClick(e: MouseEvent<HTMLElement>) {
      if (swallowClickRef.current) {
        swallowClickRef.current = false;
        e.preventDefault();
        return;
      }
      onClick();
    },
  };
}
