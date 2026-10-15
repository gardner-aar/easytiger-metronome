import { info } from '../debug/log';

// PwaUpdatePrompt listens for this and shows its Reload banner again.
export const SHOW_UPDATE_BANNER_EVENT = 'm4t:show-update-banner';

export type UpdateCheckResult = 'found' | 'latest' | 'unavailable';

// Manually triggers a service-worker update check (Settings > Check for
// Updates), independent of PwaUpdatePrompt's own visibilitychange-driven
// check. Only *downloads and installs* a new worker into the waiting state
// -- same as that automatic check -- surfacing the existing Reload banner
// via the registration's normal 'updatefound' flow. It can't itself
// activate/reload the page, consistent with the "never swap the app out
// from under you" rule in PwaUpdatePrompt.tsx.
//
// A version that's already waiting (its banner was dismissed) isn't "new" to
// update(): the server's worker is byte-identical to it, so no updatefound
// fires and the banner would never come back. So show the banner again here,
// like the R key does.
export async function checkForUpdate(): Promise<UpdateCheckResult> {
  if (!('serviceWorker' in navigator)) return 'unavailable';
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return 'unavailable';
  if (!registration.waiting) await registration.update();
  if (registration.waiting) {
    info('[PWA] update check: a new version is already waiting -- showing the banner again');
    window.dispatchEvent(new Event(SHOW_UPDATE_BANNER_EVENT));
    return 'found';
  }
  // A new worker is downloading/installing: the banner follows via onNeedRefresh.
  if (registration.installing) return 'found';
  info('[PWA] update check: on the latest version');
  return 'latest';
}
