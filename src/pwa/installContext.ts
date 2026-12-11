import { useSyncExternalStore } from 'react';

// Where the app is running, for the install help (docs/Features.md "Install
// help"): the desktop panel beside the card, the phone banner, and Settings >
// Install App all pick their wording from this. UA sniffing is best effort --
// a wrong guess only means slightly wrong instructions, and Settings > Install
// App always lists every platform's steps too.
export type InstallContext =
  | 'installed'
  | 'ios-safari'
  | 'ios-other-browser'
  | 'in-app-browser'
  | 'android'
  | 'desktop'
  | 'other';

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// iPadOS 13+ Safari reports a Mac user agent ("Request Desktop Website" is on
// by default there); a Mac has no touch points, an iPad has 5.
export function isIOS(ua = navigator.userAgent): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// Safari's major version from its "Version/26.0" token -- the reliable one,
// since Safari 26 freezes the "OS 18_6" part of an iPhone's user agent. null
// when there's no token (another browser, an app's web view).
export function safariMajorVersion(ua = navigator.userAgent): number | null {
  const m = /Version\/(\d+)/.exec(ua);
  return m ? Number(m[1]) : null;
}

// An iPad (iPadOS Safari reports a Mac, so isIOS's touch-point test).
export function isIPad(ua = navigator.userAgent): boolean {
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// Apps that open links in their own web view, which can't add to the Home
// Screen: Instagram, Facebook/Messenger, the Google app, LINE, LinkedIn,
// Snapchat, TikTok, and Android's generic WebView marker ("; wv)").
const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|GSA\/|Line\/|LinkedInApp|Snapchat|musical_ly|BytedanceWebview|; wv\)/;

const CONTEXTS: readonly InstallContext[] = [
  'installed',
  'ios-safari',
  'ios-other-browser',
  'in-app-browser',
  'android',
  'desktop',
  'other',
];

// DEV only: `?installContext=ios-safari` (or any other context) pretends to be
// there, since a desktop browser can't fake an iPhone or the installed app.
function devOverride(): InstallContext | null {
  if (!import.meta.env.DEV) return null;
  const v = new URLSearchParams(window.location.search).get('installContext');
  return CONTEXTS.includes(v as InstallContext) ? (v as InstallContext) : null;
}

export function getInstallContext(): InstallContext {
  const dev = devOverride();
  if (dev) return dev;
  if (isStandalone()) return 'installed';
  const ua = navigator.userAgent;
  if (IN_APP_BROWSER.test(ua)) return 'in-app-browser';
  if (isIOS(ua)) {
    if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return 'ios-other-browser';
    // Every iOS browser's UA ends in "Safari/..."; an app's own web view
    // (Gmail, Slack, ...) leaves it off. (The installed app does too, but
    // isStandalone() caught that above.)
    return /Safari\//.test(ua) ? 'ios-safari' : 'in-app-browser';
  }
  if (/Android/.test(ua)) return 'android';
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return 'desktop';
  return 'other';
}

// A phone or tablet's browser, where the website gets the welcome, its line
// at the bottom (MainScreen.tsx) and the post-install screen. Not desktop: there the
// card and its side panel already look like a website.
export function isPhoneBrowser(context: InstallContext): boolean {
  return (
    context === 'ios-safari' || context === 'ios-other-browser' || context === 'in-app-browser' || context === 'android'
  );
}

// Our QR codes carry ?via=<where it was shown> (shareUrl below): `desktop` (a
// computer), `website` (a phone or tablet browser), `homescreen` (the Home
// Screen version). Arriving with one is the only thing that opens the About
// card by itself (AboutCard.tsx). main.tsx calls takeArrivalVia() before React
// mounts: it keeps the value in memory and takes `via` out of the address bar
// (replaceState, so no history entry), so a reload doesn't reopen the card and
// a Home Screen icon added straight after a scan never saves it. Any other
// parameters (the DEV ?installContext=) stay.
let arrivalVia: string | null = null;

export function takeArrivalVia(): string | null {
  try {
    const url = new URL(window.location.href);
    const v = url.searchParams.get('via');
    if (v === null) return null;
    url.searchParams.delete('via');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    // Any value counts (a printed or older code may carry one we don't know);
    // kept short and plain for the log line.
    arrivalVia = v.replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'unknown';
  } catch {
    // Best effort: a missed arrival only means no card.
  }
  return arrivalVia;
}

export function getArrivalVia(): string | null {
  return arrivalVia;
}

// The production address (2026-12-10: the .com replaced
// easytiger-metronome.vercel.app). www is canonical (the user's call,
// 2026-12-10): the bare domain 308-redirects to it, keeping ?via=, so links
// go straight to www and skip the hop. DISPLAY_HOST is the shorter name
// people read and type. Shared links and QR codes from any
// production host point here, so everyone lands on the one address that
// holds their saved settings and Home Screen install (both are per-origin).
// Anywhere else (localhost, a Vercel preview or staging branch) shares its
// own address, so a test build's QR code opens that test build.
export const SITE_ORIGIN = 'https://www.easytiger-metronome.com';
export const DISPLAY_HOST = 'easytiger-metronome.com';
const PRODUCTION_HOSTS = ['easytiger-metronome.com', 'www.easytiger-metronome.com', 'easytiger-metronome.vercel.app'];

// Anything but production (localhost, dev.easytiger-metronome.com, a Vercel
// preview) is a test build, marked DEV so it isn't mistaken for the real site
// (2026-12-11): "DEV ·" in the tab title (main.tsx), a tag beside the desktop
// panel's address and on its QR tile, and an amber bottom line on phones.
export function isDevSite(): boolean {
  return !PRODUCTION_HOSTS.includes(window.location.hostname);
}

export function siteOrigin(): string {
  return PRODUCTION_HOSTS.includes(window.location.hostname) ? SITE_ORIGIN : window.location.origin;
}

// The address our QR codes carry, marked with where it was shown.
export function shareUrl(context: InstallContext, touchDevice: boolean): string {
  const via =
    context === 'desktop' || (context === 'installed' && !touchDevice)
      ? 'desktop'
      : context === 'installed'
        ? 'homescreen'
        : 'website';
  return `${siteOrigin()}/?via=${via}`;
}

// Chrome/Edge/Samsung's install prompt (not in the DOM lib's types).
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// The deferred beforeinstallprompt, captured from startup (main.tsx calls
// captureInstallPrompt before React mounts, or the event can fire and be
// missed). Chrome fires it at most once per page load, and only when the app
// is installable and not installed.
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

export function captureInstallPrompt(onInstalled: () => void): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Our own banner / desktop link replaces Chrome's mini-infobar.
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedThisSession = true;
    onInstalled();
    notify();
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

// Whether the browser's own install prompt is available right now.
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(subscribe, () => deferredPrompt !== null);
}

// True once the app was installed from this page (it keeps running in the
// browser tab, so isStandalone() stays false here).
export function useInstalledThisSession(): boolean {
  return useSyncExternalStore(subscribe, () => installedThisSession);
}

// Shows the browser's install dialog. The event can only be used once.
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferredPrompt;
  if (!e) return 'unavailable';
  deferredPrompt = null;
  notify();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome;
}
