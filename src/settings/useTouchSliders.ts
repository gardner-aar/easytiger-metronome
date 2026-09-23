import { useEffect, type RefObject } from 'react';

// Half of iOS Safari's native range thumb: the thumb's center travels from
// this far inside the track's left edge to this far inside its right edge.
const THUMB_RADIUS_PX = 14;
// The invisible grab area around the thumb: this far either side of its
// center, and this far above/below the input's own box. Bigger than the
// ~28px drawn thumb, which is easy to miss with a finger.
const GRAB_HALF_WIDTH_PX = 24;
const GRAB_EXTRA_HEIGHT_PX = 16;

const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

interface Drag {
  input: HTMLInputElement;
  id: number;
  startX: number;
  startValue: string;
}

function rangeOf(input: HTMLInputElement) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const step = Number(input.step);
  return { min, max, step: Number.isFinite(step) && step > 0 ? step : 0 };
}

function thumbCenterX(input: HTMLInputElement, rect: DOMRect): number {
  const { min, max } = rangeOf(input);
  const frac = max > min ? (Number(input.value) - min) / (max - min) : 0;
  return rect.left + THUMB_RADIUS_PX + frac * (rect.width - 2 * THUMB_RADIUS_PX);
}

// The range input a touch belongs to: the input itself, or the one in the
// same .settings-slider-row (so the grab area can reach past the input's own
// thin box).
function sliderFor(target: EventTarget | null): HTMLInputElement | null {
  if (!(target instanceof Element)) return null;
  if (target instanceof HTMLInputElement && target.type === 'range') return target;
  return target.closest('.settings-slider-row')?.querySelector<HTMLInputElement>('input[type="range"]') ?? null;
}

// iOS Safari's native <input type="range"> only drags when the touch lands
// squarely on its small thumb; a near miss inside the scrolling sheet goes to
// the scroller and the thumb doesn't move. This widens the thumb's grab area
// for every range input under `ref`, without changing how it looks: a touch
// within the area above grabs the thumb and moves it by the finger's travel
// (no jump to the touch point). Any other touch is left entirely to the
// native slider. Values go in through the native setter plus an `input` event
// (what React's onChange listens for), and a real `change` fires on release,
// as native does -- the Click Sound Filter slider relies on that to re-play
// its preview. Mouse and keyboard never fire touch events, so stay native.
export function useTouchSliders(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let drag: Drag | null = null;

    const findTouch = (list: TouchList) => {
      for (let i = 0; i < list.length; i++) if (list[i].identifier === drag?.id) return list[i];
      return null;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (drag || e.touches.length !== 1) return;
      const input = sliderFor(e.target);
      if (!input || input.disabled) return;
      const touch = e.changedTouches[0];
      const rect = input.getBoundingClientRect();
      const nearThumb =
        Math.abs(touch.clientX - thumbCenterX(input, rect)) <= GRAB_HALF_WIDTH_PX &&
        touch.clientY >= rect.top - GRAB_EXTRA_HEIGHT_PX &&
        touch.clientY <= rect.bottom + GRAB_EXTRA_HEIGHT_PX;
      if (!nearThumb) return;
      e.preventDefault();
      drag = { input, id: touch.identifier, startX: touch.clientX, startValue: input.value };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!drag) return;
      const touch = findTouch(e.changedTouches);
      if (!touch) return;
      e.preventDefault();
      const { input, startX, startValue } = drag;
      const { min, max, step } = rangeOf(input);
      const span = Math.max(1, input.getBoundingClientRect().width - 2 * THUMB_RADIUS_PX);
      let v = Number(startValue) + ((touch.clientX - startX) / span) * (max - min);
      if (step) v = min + Math.round((v - min) / step) * step;
      const next = String(Number(Math.min(max, Math.max(min, v)).toFixed(6)));
      if (next === input.value) return;
      setNativeValue.call(input, next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!drag || !findTouch(e.changedTouches)) return;
      const { input, startValue } = drag;
      drag = null;
      if (input.value !== startValue) input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    root.addEventListener('touchstart', onTouchStart, { passive: false });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd);
    root.addEventListener('touchcancel', onTouchEnd);
    return () => {
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [ref]);
}
