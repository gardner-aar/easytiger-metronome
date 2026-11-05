import { info } from '../debug/log';

// PwaUpdatePrompt listens for these: apply the waiting version exactly like
// the banner's Reload (Settings > Check for Update's Update Now); hide the
// banner (Update Later); and whether that page is showing
// (CustomEvent<boolean>), when the banner stays out of its way.
export const APPLY_UPDATE_EVENT = 'm4t:apply-update';
export const DISMISS_UPDATE_EVENT = 'm4t:dismiss-update';
export const UPDATE_PAGE_EVENT = 'm4t:update-page';
// The Debug Overlay's Tips page: show the new-version banner with no update
// waiting (PwaUpdatePrompt.tsx), to check its look on a device.
export const PREVIEW_UPDATE_BANNER_EVENT = 'm4t:preview-update-banner';
// How long the preview's Update Now shows Updating… before it goes away.
export const PREVIEW_UPDATING_MS = 2500;

// How long Settings > Check for Update waits for a found version to finish
// downloading before calling it a failed check.
const DOWNLOAD_MAX_WAIT_MS = 60_000;

export type UpdateCheckResult = 'found' | 'latest' | 'unavailable';

// Settings > Check for Update (UpdatePage.tsx), independent of
// PwaUpdatePrompt's own visibilitychange-driven check. Like that check it only
// *downloads and installs* a new worker into the waiting state; it can't
// activate it or reload (the "never swap the app out from under you" rule in
// PwaUpdatePrompt.tsx) -- that's Update Now. A found version counts only once
// it has finished downloading, so Update Now always has something to apply.
// A version already waiting (its banner dismissed) is found straight away:
// update() wouldn't report it, the server's worker being byte-identical to it.
// Rejects when the check or the download fails (offline, for one).
export async function checkForUpdate(): Promise<UpdateCheckResult> {
  if (!('serviceWorker' in navigator)) return 'unavailable';
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return 'unavailable';
  if (!registration.waiting) await registration.update();
  const installing = registration.installing;
  if (!registration.waiting && installing) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('download timed out')), DOWNLOAD_MAX_WAIT_MS);
      function onState() {
        if (installing!.state === 'installed' || installing!.state === 'activated') done(resolve);
        else if (installing!.state === 'redundant') done(() => reject(new Error('download failed')));
      }
      function done(then: () => void) {
        clearTimeout(timer);
        installing!.removeEventListener('statechange', onState);
        then();
      }
      installing.addEventListener('statechange', onState);
      onState();
    });
  }
  if (registration.waiting) {
    info('[PWA] update check (Settings): a new version is waiting');
    return 'found';
  }
  info('[PWA] update check (Settings): on the latest version');
  return 'latest';
}
