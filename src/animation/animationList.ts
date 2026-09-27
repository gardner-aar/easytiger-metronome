import type { AnimationKey } from '../persistence/appState';

// The animations in rotation, in swipe order (MainScreen's swipe and A/arrow
// keys) and as listed in Settings > Animation. (Box-Dots was removed
// 2026-09-26: the Beat Counter strip covers what it showed.)
export const ANIMATION_OPTIONS: readonly { key: AnimationKey; label: string }[] = [
  { key: 'pendulum', label: 'Pendulum' },
  { key: 'orbit', label: 'Shapes' },
];

export const ANIMATION_ORDER: readonly AnimationKey[] = ANIMATION_OPTIONS.map((o) => o.key);

export function animationLabel(key: AnimationKey): string {
  return ANIMATION_OPTIONS.find((o) => o.key === key)?.label ?? 'Pendulum';
}
