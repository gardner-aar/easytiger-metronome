// Manually triggers a service-worker update check (Settings > Check for
// Updates), independent of PwaUpdatePrompt's own visibilitychange-driven
// check. Only *downloads and installs* a new worker into the waiting state
// -- same as that automatic check -- surfacing the existing Reload banner
// via the registration's normal 'updatefound' flow. It can't itself
// activate/reload the page, consistent with the "never swap the app out
// from under you" rule in PwaUpdatePrompt.tsx.
export async function checkForUpdate(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  await registration?.update();
}
