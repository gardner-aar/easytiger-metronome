import { useEffect, type RefObject } from 'react';

// Half of iOS Safari's native range thumb: the thumb's center travels from
// this far inside the track's left edge to this far inside its right edge, so
// mapping the finger through the same inset keeps the thumb under it.
const THUMB_RADIUS_PX = 14;

const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

function valueAt(input: HTMLInputElement, clientX: number): string {
  const rect = input.getBoundingClientRect();
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const step = Number(input.step);
  const span = Math.max(1, rect.width - 2 * THUMB_RADIUS_PX);
  const frac = Math.min(1, Math.max(0, (clientX - rect.left - THUMB_RADIUS_PX) / span));
  let v = min + frac * (max - min);
  if (Number.isFinite(step) && step > 0) v = min + Math.round((v - min) / step) * step;
  v = Math.min(max, Math.max(min, v));
  return String(Number(v.toFixed(6)));
}

// iOS Safari's native <input type="range"> only drags when the touch lands
// squarely on the thumb, and inside a scrolling sheet a touch that starts
// anywhere else (or wobbles vertically first) goes to the scroller or shows
// the grey tap highlight instead -- the thumb just doesn't move. This takes
// touch input over for every range input under `ref`: a touch anywhere on the
// slider jumps the thumb to the finger and drags from there. Values go in
// through the native setter plus an `input` event (what React's onChange
// listens for), and a real `change` fires on release, as native does -- the
// Click Sound Filter slider relies on that to re-play its preview. Mouse and
// keyboard keep the native behavior, since they never fire touch events.
export function useTouchSliders(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let active: { input: HTMLInputElement; id: number; startValue: string } | null = null;

    const apply = (input: HTMLInputElement, clientX: number) => {
      const next = valueAt(input, clientX);
      if (next === input.value) return;
      setNativeValue.call(input, next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const onTouchStart = (e: TouchEvent) => {
      const input = e.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'range' || input.disabled) return;
      if (active || e.touches.length !== 1) return;
      e.preventDefault();
      const touch = e.changedTouches[0];
      active = { input, id: touch.identifier, startValue: input.value };
      apply(input, touch.clientX);
    };

    const findTouch = (list: TouchList) => {
      for (let i = 0; i < list.length; i++) if (list[i].identifier === active?.id) return list[i];
      return null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active) return;
      const touch = findTouch(e.changedTouches);
      if (!touch) return;
      e.preventDefault();
      apply(active.input, touch.clientX);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!active || !findTouch(e.changedTouches)) return;
      const { input, startValue } = active;
      active = null;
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
