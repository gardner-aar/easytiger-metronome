// The phone-landscape layout (MainScreen.css): two columns, the dial on the
// dominant-hand side. The same media query is repeated in index.css,
// BPMDial.css, Sheet.css, BPMKeypadSheet.css and BrowserLandscapeNotice.css -- keep them in sync.
export const PHONE_LANDSCAPE_QUERY = '(orientation: landscape) and (max-height: 500px)';

export function isPhoneLandscape(): boolean {
  return window.matchMedia(PHONE_LANDSCAPE_QUERY).matches;
}
