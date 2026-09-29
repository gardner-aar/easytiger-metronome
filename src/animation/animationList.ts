import type { AnimationKey } from '../persistence/appState';

// The animations in rotation, in swipe order (MainScreen's swipe and A/arrow
// keys) and as listed in Settings > Animation. (Box-Dots was removed
// 2026-09-26: the Beat Counter strip covers what it showed. Shapes/Orbit was
// replaced by the Spinner 2026-09-27. Karaoke added 2026-09-28 and the Spinner
// removed the same day, Karaoke taking its place.)
export const ANIMATION_OPTIONS: readonly { key: AnimationKey; label: string }[] = [
  { key: 'pendulum', label: 'Pendulum' },
  { key: 'karaoke', label: 'Karaoke' },
];

export const ANIMATION_ORDER: readonly AnimationKey[] = ANIMATION_OPTIONS.map((o) => o.key);

export function animationLabel(key: AnimationKey): string {
  return ANIMATION_OPTIONS.find((o) => o.key === key)?.label ?? 'Pendulum';
}

// Settings > Advanced > Animations > Animation Switcher (2026-09-29, a look
// test): how the animation area offers the next animation besides a swipe --
// nothing, the chevron at the right edge, or page dots along the bottom.
export type AnimSwitcher = 'none' | 'chevron' | 'dots';

export const ANIM_SWITCHER_OPTIONS: readonly { key: AnimSwitcher; label: string }[] = [
  { key: 'none', label: 'None (swipe only)' },
  { key: 'chevron', label: 'Chevron' },
  { key: 'dots', label: 'Page Dots' },
];

export const DEFAULT_ANIM_SWITCHER: AnimSwitcher = 'chevron';

export function isAnimSwitcher(v: unknown): v is AnimSwitcher {
  return ANIM_SWITCHER_OPTIONS.some((o) => o.key === v);
}
