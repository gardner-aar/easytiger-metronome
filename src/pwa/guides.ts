import { isIOS, type InstallContext } from './installContext';

// The Add to Home Screen guides (2026-11-04): one per kind of device, all
// listed in Settings > Add to Home Screen (Guides) on every version -- a
// teacher may look one up to help a student with a different phone. This
// device's guide is listed first and marked. InstallGuide.tsx shows one.
export type Guide = 'ios-safari' | 'ios-other-browser' | 'android' | 'in-app-browser' | 'desktop';

export const GUIDES: readonly { guide: Guide; title: string; detail: string }[] = [
  { guide: 'ios-safari', title: 'iPhone or iPad', detail: 'Safari' },
  { guide: 'ios-other-browser', title: 'iPhone or iPad', detail: 'Chrome, Firefox, Edge or another browser' },
  { guide: 'android', title: 'Android phone or tablet', detail: 'Chrome or another browser' },
  { guide: 'in-app-browser', title: 'Opened inside another app', detail: 'Instagram, Facebook, Gmail and others' },
  { guide: 'desktop', title: 'Computer', detail: 'Chrome, Edge or Safari' },
];

// This device's guide, or null where there's no telling ('other'). The Home
// Screen version gets its platform's usual one (Safari on an iPhone), for
// helping someone with the same phone.
export function guideFor(context: InstallContext): Guide | null {
  if (context === 'other') return null;
  if (context !== 'installed') return context;
  if (isIOS()) return 'ios-safari';
  if (/Android/.test(navigator.userAgent)) return 'android';
  return 'desktop';
}
