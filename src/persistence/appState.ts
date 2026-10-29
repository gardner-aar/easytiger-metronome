import { info } from '../debug/log';
import { MAX_BPM, MIN_BPM } from '../bpm/constants';
import { DOUBLE_TAP_HINT_MAX, SNAP_TOAST_MAX } from '../bpm/relativeDrag';
import type { ClickConfig } from '../clickConfig/types';
import { DEFAULT_CLICK_CONFIG } from '../clickConfig/types';
import {
  CLICK_KIT_KEYS,
  CLICK_ROLE_GAIN_MAX_DB,
  CLICK_ROLE_GAIN_MIN_DB,
  DEFAULT_CLICK_KIT,
  DEFAULT_CLICK_ROLE_GAINS_DB,
  type ClickKitKey,
  type ClickRoleGainsDb,
} from '../audio/clickKits';
import type { DrumGrooveKey } from '../audio/drumGrooves';
import { DARKEN_MAX, DARKEN_MIN, DEFAULT_DARKEN, nearestTrebleReduction } from '../audio/outputBus';
import type { SoundMode, CountValue } from '../audio/scheduler';
import { legacyColor, type Theme } from '../settings/theme';
import { isColorName, type ColorName, type Vividness } from '../settings/explorerPalettes';
import { DEFAULT_DOWNBEAT_FLASH, isDownbeatFlash, type DownbeatFlash } from '../animation/downbeatFlash';
import { getInstallContext } from '../pwa/installContext';
import { DEFAULT_STAY_AWAKE_MINUTES, isStayAwakeMinutes, type StayAwakeMinutes } from '../pwa/screenWakeLock';

// Swipe left/right on the Animation Area to switch between these (see
// MainScreen.tsx).
// A saved 'boxDots' (removed 2026-09-26) loads as the default.
export type AnimationKey = 'pendulum' | 'karaoke';

export interface PersistedAppState {
  bpm: number;
  animationKey: AnimationKey;
  volume: number;
  soundMode: SoundMode;
  clickConfig: ClickConfig;
  drumGrooveKey: DrumGrooveKey;
  theme: Theme;
  // Settings > Color (2026-10-04): a hue for the main area, one for the
  // animation area, and Soft or Rich for both (explorerPalettes.ts). Replaced
  // hueTheme / separateAnimationHue / animationHue, which carry over
  // (normalizeColors).
  mainColor: ColorName;
  animationColor: ColorName;
  colorVividness: Vividness;
  // Whether either Color was ever picked in Settings. Until then the two
  // Colors are the defaults for where it's open (INSTALLED_COLORS in the
  // installed app, DEFAULT_APP_STATE's on the website), applied on every
  // load, so the two look different at a glance -- even on Android and
  // desktop, where they share one storage.
  colorsChosen: boolean;
  // The Visual sheet: the Beat Counter strip across the top of the
  // animation area (BeatCounter.tsx), and the Flash Downbeat style
  // (downbeatFlash.ts). Main settings, so Restore Defaults
  // leaves them.
  beatCounter: boolean;
  // A tap on the animation area plays/stops, like a video player's
  // (2026-10-04). animTapToastsShown counts the "Started"/"Stopped" toasts
  // (ANIM_TAP_TOAST_MAX retires them). (Its on/off, animTapPlayStop, and the
  // tap zone's width, animTapZoneWidth, were locked 2026-10-06 at on and the
  // whole area; saved values are ignored.)
  animTapToastsShown: number;
  downbeatFlash: DownbeatFlash;
  // (tapEmaAlpha, Settings > Advanced > Tap Tempo > EMA Alpha, was locked
  // 2026-10-12 as TAP_EMA_ALPHA in tapTempo.ts. tapAlgorithm, tapAverageGaps
  // -- the Average algorithm, removed -- and tapMinTaps / tapTimeoutMs, now
  // constants in tapTempo.ts, went 2026-10-06; tapActiveSize 2026-09-30.
  // Saved values are ignored.)
  // (dialTickSpacing, dialDoubleTapGapMs, dialDoubleTapHints,
  // dialDoubleTapSnapMM and dialDragGain were locked 2026-10-06 -- constants
  // in dialGeometry.ts / relativeDrag.ts, the tip and the snap always on. Saved
  // values are ignored.)
  // (dialCutoutPercent was removed 2026-09-25: the cutout is fixed at 9%,
  // DIAL_CUTOUT_FRACTION in bpm/BPMDial.tsx. A saved value is ignored.)
  // (noStartRadius and dialOuterStartRadius, Settings > Advanced > BPM Dial,
  // were locked 2026-10-12 as NO_START_RADIUS / OUTER_START_RADIUS in
  // BPMDial.tsx. Saved values are ignored.)
  // Dragging is always relative and double-tap always sets the BPM (locked
  // in 2026-09-25: the old dialDragMode / dialDoubleTapSet toggles are gone;
  // a saved value for either is just ignored). See bpm/relativeDrag.ts.
  // How many "Snapped to MM" toasts have been shown (SNAP_TOAST_MAX
  // retires it), and "Double-tap snaps to MM" tips (DOUBLE_TAP_HINT_MAX).
  dialSnapToastsShown: number;
  dialDoubleTapHintsShown: number;
  // (installBannerShown, the phone browser's 3-session install banner, was
  // removed 2026-10-25 for the amber strip, itself replaced 2026-10-27 by the
  // website welcome below. A saved value is ignored.)
  // When "I've added it" was tapped on the website (or Android reported the
  // install), in ms -- from then on the website opens to the post-install
  // screen (PostInstallScreen.tsx). null until then. Only the website's own
  // storage ever has it: the installed app's storage is separate on iOS.
  installMarkedAt: number | null;
  // Whether the installed app's first-launch welcome (WelcomeCard.tsx) has
  // been seen. Saved state from before it existed counts as seen (see
  // normalizePersistedState), so only a fresh install shows it.
  welcomeShown: boolean;
  // Whether the website's welcome (BrowserWelcome.tsx) has shown by itself on
  // a first visit. Only the website's storage ever sets it. Safari can clear
  // a website's storage after 7 days of use without a visit, which shows it
  // again -- along with settings that started over too.
  browserWelcomeShown: boolean;
  // (mainLayoutLook and stepperLook -- Settings > Advanced > Main Layout and
  // Spacing -- were locked 2026-10-06 as the custom properties at the top of
  // MainScreen.css; startStopLook before them. Saved values are ignored.)
  // (The thumb/arc look tests, dialLook, were settled 2026-09-25 -- see
  // bpm/dialLook.ts.)
  // The Debug Overlay's BPM Gesture Overlay switch (fka Debug Drag Overlay).
  dialDebugOverlay: boolean;
  // (queueDebugOverlay went 2026-10-17: the Queue log is a Debug Overlay page,
  // shown while that's open. volumeDebugOverlay was removed the same day.
  // Saved values are ignored.)
  // (volumePopup was removed 2026-09-28: the footer's speaker always opens
  // the pop-up slider, VolumeButton.tsx. A saved value is ignored.)
  // (pendulumArcWidth and pendulumStopFallbackThreshold were locked
  // 2026-10-06, constants in PendulumAnimation.tsx. Saved values are ignored.)
  // (animFrameLook -- the Animation Box, its border, Light Mode Background and
  // inner shadow -- was removed 2026-09-28: the animation area never has a
  // box. A saved value is ignored.)
  // (karaokeLook, Settings > Advanced > Animations > Bounce, was locked
  // 2026-10-12 as KARAOKE_LOOK in karaokeLook.ts. A saved value is ignored.)
  // (animRowLook, the Animation Row's look test, was removed 2026-09-30 with
  // the row; the Animation Switcher before it, animSwitcher, 2026-09-29. Saved
  // values are ignored.)
  // Settings > Advanced > Audio > Darken, the Filter (-3 darkest .. 0 off) --
  // see outputBus.ts. In ADVANCED_DEFAULTS since it moved there 2026-10-04
  // (a listener setting on the main page before that). (An earlier build
  // saved this as `tone`, -1..1; that key is simply ignored now.)
  darken: number;
  // Settings > Advanced > Click Sound Levels -- see clickKits.ts.
  clickRoleGainsDb: ClickRoleGainsDb;
  // (volumeStep, Settings > Advanced > Audio > Volume Step, was locked
  // 2026-10-06 at 2%, VolumeButton.tsx. A saved value is ignored.)
  // (bpmFontKey was removed 2026-09-28: the BPM font is Open Sans, bundled --
  // see index.css. A saved value is ignored.)
  // (showHeader, the app name header's on/off, was removed 2026-09-30 with
  // the header itself. A saved value is ignored.)
  // (bpmDialFontSize, bpmNumberWeight, bpmNumberSize -- Settings > Advanced >
  // Fonts -- and bpmRowDialOffset / dialBottomSpace -- Spacing > Space
  // Above/Below Dial -- were locked 2026-10-06 in MainScreen.css. Saved values
  // are ignored.)
  // (startStopSide, Settings > Button Layout's left/right-handed, was removed
  // 2026-09-30: Play/Stop is in the dial's center. A saved value is ignored.)
  // Settings > Keyboard Shortcuts (docs/keyboard-shortcuts-spec.md). A main
  // setting, like Theme, so Restore Defaults leaves it alone.
  keyboardShortcuts: boolean;
  // Settings > Stay Awake After Stop: minutes the screen wake lock is held
  // after Stop, 0 for the phone's own Auto-Lock (src/pwa/screenWakeLock.ts).
  // A main setting, like Theme.
  stayAwakeMinutes: StayAwakeMinutes;
  // Shortcut hints (the "?" button or desktop panel, key names in tooltips)
  // show where a keyboard is likely -- keyboardSeen is set by the first real
  // keypress outside a text field. (Their Show Hints toggle, keyboardHints,
  // was removed 2026-10-11: always on. A saved value is ignored.)
  keyboardSeen: boolean;
  // (appHeaderName, the app name the header showed -- tap cycled through
  // docs/app-name-candidates.md -- was removed 2026-09-30 with the header. A
  // saved value is ignored, as are the older appHeaderNamesCsv,
  // appHeaderNameKey and enabledAppHeaderNames.)
}

// 'm4teachers.appState.v1' until 2026-10-11 (the app's old name). Changing
// the key starts every device from defaults -- done once, before any beta
// tester; don't change it again.
const STORAGE_KEY = 'easytiger.appState.v1';


export const DEFAULT_APP_STATE: PersistedAppState = {
  bpm: 120,
  animationKey: 'pendulum',
  volume: 1,
  soundMode: 'click',
  clickConfig: DEFAULT_CLICK_CONFIG,
  drumGrooveKey: 'popRock',
  theme: 'system',
  // Violet Rich is palettes.ts's DEFAULT_HUE (the bare :root in the CSS).
  mainColor: 'violet',
  animationColor: 'rose',
  colorVividness: 'rich',
  colorsChosen: false,
  beatCounter: true,
  animTapToastsShown: 0,
  downbeatFlash: DEFAULT_DOWNBEAT_FLASH,
  dialSnapToastsShown: 0,
  dialDoubleTapHintsShown: 0,
  installMarkedAt: null,
  welcomeShown: false,
  browserWelcomeShown: false,
  dialDebugOverlay: false,
  clickRoleGainsDb: DEFAULT_CLICK_ROLE_GAINS_DB,
  darken: DEFAULT_DARKEN,
  keyboardShortcuts: true,
  stayAwakeMinutes: DEFAULT_STAY_AWAKE_MINUTES,
  keyboardSeen: false,
};


// The installed app's default Colors (2026-10-28), unlike the website's
// Violet / Rose, so someone can tell which one they're looking at.
export const INSTALLED_COLORS: Pick<PersistedAppState, 'mainColor' | 'animationColor'> = {
  mainColor: 'magenta',
  animationColor: 'sky',
};

// Colors nobody picked follow where it's open (colorsChosen).
function withContextColors(state: PersistedAppState): PersistedAppState {
  if (state.colorsChosen) return state;
  const d = getInstallContext() === 'installed' ? INSTALLED_COLORS : DEFAULT_APP_STATE;
  return { ...state, mainColor: d.mainColor, animationColor: d.animationColor };
}

// Settings > Color's three values. Saved state from before 2026-10-04 has
// hueTheme (the main area's Color, one of 30), separateAnimationHue and
// animationHue instead (older still: animationHue 'match' / 'partner' and no
// separateAnimationHue); each Color maps to the nearest hue kept (legacyColor).
// The animation area keeps the main area's Color unless it had its own, so
// the screen looks as close to before as the 5 hues allow. Apricot, the old
// default, takes the new defaults.
function normalizeColors(p: Record<string, unknown>): Pick<PersistedAppState, 'mainColor' | 'animationColor' | 'colorVividness'> {
  const d = DEFAULT_APP_STATE;
  if (isColorName(p.mainColor) || isColorName(p.animationColor) || p.colorVividness !== undefined) {
    return {
      mainColor: isColorName(p.mainColor) ? p.mainColor : d.mainColor,
      animationColor: isColorName(p.animationColor) ? p.animationColor : d.animationColor,
      colorVividness: p.colorVividness === 'soft' || p.colorVividness === 'rich' ? p.colorVividness : d.colorVividness,
    };
  }
  const main = legacyColor(p.hueTheme);
  const ownAnim =
    p.separateAnimationHue === true || (p.separateAnimationHue === undefined && p.animationHue !== 'match')
      ? legacyColor(p.animationHue)
      : null;
  return {
    mainColor: main?.name ?? d.mainColor,
    animationColor: ownAnim?.name ?? (main ? main.name : d.animationColor),
    colorVividness: main?.vividness ?? ownAnim?.vividness ?? d.colorVividness,
  };
}

// Advanced settings only -- the subset Settings > Advanced > Restore
// Defaults resets, as opposed to the whole persisted app state (bpm, volume,
// theme, etc, which that button intentionally leaves untouched). Rich Colors
// is here since it moved to Advanced > Appearance (2026-10-17).
export const ADVANCED_DEFAULTS = {
  colorVividness: DEFAULT_APP_STATE.colorVividness,
  dialSnapToastsShown: DEFAULT_APP_STATE.dialSnapToastsShown,
  dialDoubleTapHintsShown: DEFAULT_APP_STATE.dialDoubleTapHintsShown,
  dialDebugOverlay: DEFAULT_APP_STATE.dialDebugOverlay,
  animTapToastsShown: DEFAULT_APP_STATE.animTapToastsShown,
  clickRoleGainsDb: DEFAULT_APP_STATE.clickRoleGainsDb,
  darken: DEFAULT_APP_STATE.darken,
} as const;

const VALID_DRUM_GROOVES: readonly DrumGrooveKey[] = [
  'popRock',
  'slowBlues',
  'shuffle',
  'jazzSwing',
  'march',
  'waltz',
];
const VALID_ANIMATION_KEYS: readonly AnimationKey[] = ['pendulum', 'karaoke'];
const VALID_THEMES: readonly Theme[] = ['light', 'dark', 'system'];
const VALID_SOUND_MODES: readonly SoundMode[] = ['click', 'drums'];
const VALID_COUNT_SUB: readonly CountValue[] = [null, 2, 3, 4];

function isValidBpm(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= MIN_BPM && v <= MAX_BPM;
}

function isValidVolume(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

// How many times Start/Stop by tapping the animation shows its toast.
export const ANIM_TAP_TOAST_MAX = 4;

function isValidSnapToastsShown(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= SNAP_TOAST_MAX;
}

function isValidHintsShown(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= DOUBLE_TAP_HINT_MAX;
}

function isValidDarken(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= DARKEN_MIN && v <= DARKEN_MAX;
}

function isValidRoleGainDb(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= CLICK_ROLE_GAIN_MIN_DB && v <= CLICK_ROLE_GAIN_MAX_DB;
}

function isValidClickRoleGainsDb(v: unknown): v is ClickRoleGainsDb {
  if (typeof v !== 'object' || v === null) return false;
  const g = v as Record<string, unknown>;
  return isValidRoleGainDb(g.accent) && isValidRoleGainDb(g.beat) && isValidRoleGainDb(g.sub);
}

// Validates the Click pattern fields (count/subdivision/swing) as a unit, but
// treats the Click-Kit separately: a missing or unrecognized `clickKit` falls
// back to the default kit while KEEPING the user's saved pattern, rather than
// discarding the whole config. That matters for two real cases:
//   - blobs saved before Click-Kits existed, which stored `soundType`
//     ('mellow' | 'normal' | 'bright') instead -- those all map to the
//     default kit (Synth 1, which is the old Normal sound); the old three
//     sine pitches no longer exist as separate options.
//   - a kit key removed from the app later (or a rollback to an older build).
// Returns the same object when nothing needed fixing so logFallbackFields'
// reference comparison doesn't report a false fallback.
function normalizeClickConfig(v: unknown): ClickConfig | null {
  if (typeof v !== 'object' || v === null) return null;
  const c = v as Record<string, unknown>;
  if (
    !VALID_COUNT_SUB.includes(c.count as CountValue) ||
    !VALID_COUNT_SUB.includes(c.subdivision as CountValue) ||
    typeof c.swing !== 'boolean'
  ) {
    return null;
  }
  if (CLICK_KIT_KEYS.includes(c.clickKit as ClickKitKey)) return v as ClickConfig;
  return {
    count: c.count as CountValue,
    subdivision: c.subdivision as CountValue,
    swing: c.swing,
    clickKit: DEFAULT_CLICK_KIT,
  };
}

// Reads and validates the persisted blob, falling back field-by-field to
// defaults for anything missing, malformed, or out of range. localStorage is
// an external boundary (stale schema from an older app version, a manual
// devtools edit, a corrupted write) and isn't trusted blindly even though
// TypeScript types make it look safe at the call site.
export function loadPersistedState(): PersistedAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return withContextColors(DEFAULT_APP_STATE);
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return withContextColors(DEFAULT_APP_STATE);
    const p = parsed as Record<string, unknown>;
    const result = normalizePersistedState(p);
    logFallbackFields(p, result);
    return withContextColors(result);
  } catch {
    return withContextColors(DEFAULT_APP_STATE);
  }
}

// The field-by-field validation itself, for any untrusted object: the
// localStorage blob above, or a pasted settings export (configExport.ts).
// Unknown keys are ignored; a missing or invalid field takes its default.
export function normalizePersistedState(p: Record<string, unknown>): PersistedAppState {
  const colors = normalizeColors(p);
  const result: PersistedAppState = {
    bpm: isValidBpm(p.bpm) ? p.bpm : DEFAULT_APP_STATE.bpm,
    // 'orbit' (Shapes) was replaced by the Spinner on 2026-09-27, and the
    // Spinner by Karaoke on 2026-09-28 (a saved spinnerLook is just ignored).
    animationKey:
      p.animationKey === 'orbit' || p.animationKey === 'spinner'
        ? 'karaoke'
        : VALID_ANIMATION_KEYS.includes(p.animationKey as AnimationKey)
          ? (p.animationKey as AnimationKey)
          : DEFAULT_APP_STATE.animationKey,
    volume: isValidVolume(p.volume) ? p.volume : DEFAULT_APP_STATE.volume,
    soundMode: VALID_SOUND_MODES.includes(p.soundMode as SoundMode)
      ? (p.soundMode as SoundMode)
      : DEFAULT_APP_STATE.soundMode,
    clickConfig: normalizeClickConfig(p.clickConfig) ?? DEFAULT_APP_STATE.clickConfig,
    drumGrooveKey: VALID_DRUM_GROOVES.includes(p.drumGrooveKey as DrumGrooveKey)
      ? (p.drumGrooveKey as DrumGrooveKey)
      : DEFAULT_APP_STATE.drumGrooveKey,
    theme: VALID_THEMES.includes(p.theme as Theme) ? (p.theme as Theme) : DEFAULT_APP_STATE.theme,
    ...colors,
    // Saved before colorsChosen existed: chosen unless they're still the
    // website's defaults.
    colorsChosen:
      typeof p.colorsChosen === 'boolean'
        ? p.colorsChosen
        : colors.mainColor !== DEFAULT_APP_STATE.mainColor ||
          colors.animationColor !== DEFAULT_APP_STATE.animationColor,
    dialSnapToastsShown: isValidSnapToastsShown(p.dialSnapToastsShown)
      ? p.dialSnapToastsShown
      : DEFAULT_APP_STATE.dialSnapToastsShown,
    dialDoubleTapHintsShown: isValidHintsShown(p.dialDoubleTapHintsShown)
      ? p.dialDoubleTapHintsShown
      : DEFAULT_APP_STATE.dialDoubleTapHintsShown,
    dialDebugOverlay: typeof p.dialDebugOverlay === 'boolean' ? p.dialDebugOverlay : DEFAULT_APP_STATE.dialDebugOverlay,
    clickRoleGainsDb: isValidClickRoleGainsDb(p.clickRoleGainsDb)
      ? p.clickRoleGainsDb
      : DEFAULT_APP_STATE.clickRoleGainsDb,
    darken: isValidDarken(p.darken) ? nearestTrebleReduction(p.darken) : DEFAULT_APP_STATE.darken,
    beatCounter: typeof p.beatCounter === 'boolean' ? p.beatCounter : DEFAULT_APP_STATE.beatCounter,
    animTapToastsShown:
      typeof p.animTapToastsShown === 'number' &&
      Number.isInteger(p.animTapToastsShown) &&
      p.animTapToastsShown >= 0 &&
      p.animTapToastsShown <= ANIM_TAP_TOAST_MAX
        ? p.animTapToastsShown
        : DEFAULT_APP_STATE.animTapToastsShown,
    installMarkedAt:
      typeof p.installMarkedAt === 'number' && Number.isFinite(p.installMarkedAt) && p.installMarkedAt > 0
        ? p.installMarkedAt
        : DEFAULT_APP_STATE.installMarkedAt,
    // Missing from saved state means it was saved before the welcome existed:
    // someone already using the app, who shouldn't get a "welcome" now. Only
    // empty storage (loadPersistedState's DEFAULT_APP_STATE) starts at false.
    welcomeShown: typeof p.welcomeShown === 'boolean' ? p.welcomeShown : true,
    // Unlike welcomeShown, missing counts as not shown: someone already using
    // the website sees it once.
    browserWelcomeShown:
      typeof p.browserWelcomeShown === 'boolean' ? p.browserWelcomeShown : DEFAULT_APP_STATE.browserWelcomeShown,
    downbeatFlash: isDownbeatFlash(p.downbeatFlash) ? p.downbeatFlash : DEFAULT_APP_STATE.downbeatFlash,
    keyboardShortcuts:
      typeof p.keyboardShortcuts === 'boolean' ? p.keyboardShortcuts : DEFAULT_APP_STATE.keyboardShortcuts,
    stayAwakeMinutes: isStayAwakeMinutes(p.stayAwakeMinutes) ? p.stayAwakeMinutes : DEFAULT_APP_STATE.stayAwakeMinutes,
    keyboardSeen: typeof p.keyboardSeen === 'boolean' ? p.keyboardSeen : DEFAULT_APP_STATE.keyboardSeen,
  };
  return result;
}

// Diffs the validated result against the raw persisted blob and logs which
// fields silently fell back to a default -- an installed PWA can carry
// localStorage across schema changes (this app has already renamed/removed
// persisted fields more than once this session alone), so this directly
// answers "why did my Advanced setting revert" instead of leaving it a
// silent mystery. Reference/value equality is enough here: every valid
// field above passes its raw value straight through unchanged, so any
// remaining difference only ever means "this one fell back."
function logFallbackFields(raw: Record<string, unknown>, result: PersistedAppState): void {
  const fellBack = (Object.keys(result) as (keyof PersistedAppState)[]).filter(
    (key) => result[key] !== raw[key],
  );
  if (fellBack.length > 0) {
    info('[appState] fields fell back to default on load', fellBack);
  }
}

// Set just before a settings restore reloads the page (configExport.ts), so
// a debounced save of the old state still pending can't overwrite the
// restored one on its way out.
let persistenceSuspended = false;
export function suspendPersistence(): void {
  persistenceSuspended = true;
}

export function savePersistedState(state: PersistedAppState): void {
  if (persistenceSuspended) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded / private-browsing restrictions -- persistence is a
    // nice-to-have, not worth crashing the app over.
  }
}
