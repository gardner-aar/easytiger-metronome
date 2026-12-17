import type { AnimationKey } from '../persistence/appState';

// The animations in rotation, in swipe order (MainScreen's swipe and A/arrow
// keys) and as listed in the Visual sheet. (Box-Dots was removed
// 2026-09-26: the Beat Counter strip covers what it showed. Shapes/Orbit was
// replaced by the Spinner 2026-09-27. Karaoke added 2026-09-28 and the Spinner
// removed the same day, Karaoke taking its place. Karaoke was shown as "Bounce"
// from 2026-09-30. Model Train added 2026-12-11. Grid replaced Bounce
// 2026-12-14, when a saved 'karaoke' loaded as 'grid'. Karaoke came back
// 2026-12-17 as a new animation from docs/animations/Karaoke-v2.html, under
// its old key, and replaced the Grid the same day; a saved 'grid' loads as
// 'karaoke'.)
export const ANIMATION_OPTIONS: readonly { key: AnimationKey; label: string }[] = [
  { key: 'pendulum', label: 'Pendulum' },
  { key: 'karaoke', label: 'Karaoke' },
  { key: 'train', label: 'Model Train' },
];

export const ANIMATION_ORDER: readonly AnimationKey[] = ANIMATION_OPTIONS.map((o) => o.key);

export function animationLabel(key: AnimationKey): string {
  return ANIMATION_OPTIONS.find((o) => o.key === key)?.label ?? 'Pendulum';
}

// (The Animation Switcher look test -- chevron, page dots or none -- was removed
// 2026-09-29: the Animation Row's picker replaced it. A saved value is ignored.)
