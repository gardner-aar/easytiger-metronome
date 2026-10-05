import { info } from '../debug/log';
import { MAX_BPM, MIN_BPM } from '../bpm/constants';
import {
  DOUBLE_TAP_HINT_MAX,
  SNAP_TOAST_MAX,
  DOUBLE_TAP_GAP_MAX_MS,
  DOUBLE_TAP_GAP_MIN_MS,
  DIAL_DRAG_GAIN_MAX,
  DIAL_DRAG_GAIN_MIN,
} from '../bpm/relativeDrag';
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
import { DARKEN_MAX, DARKEN_MIN, DEFAULT_DARKEN } from '../audio/outputBus';
import type { SoundMode, CountValue } from '../audio/scheduler';
import { legacyColor, type Theme } from '../settings/theme';
import { isColorName, type ColorName, type Vividness } from '../settings/explorerPalettes';
import type { TapAlgorithm } from '../bpm/tapTempo';
import { DEFAULT_MAIN_LAYOUT_LOOK, normalizeMainLayoutLook, type MainLayoutLook } from '../mainScreen/mainLayoutLook';
import { DEFAULT_STEPPER_LOOK, normalizeStepperLook, type StepperLook } from '../mainScreen/stepperLook';
import { DEFAULT_DOWNBEAT_FLASH, isDownbeatFlash, type DownbeatFlash } from '../animation/downbeatFlash';
import { DEFAULT_KARAOKE_LOOK, normalizeKaraokeLook, type KaraokeLook } from '../animation/karaokeLook';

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
  // The Visual sheet: the Beat Counter strip across the top of the
  // animation area (BeatCounter.tsx), and the Flash Downbeat style
  // (downbeatFlash.ts). Main settings, so Restore Defaults
  // leaves them.
  beatCounter: boolean;
  // Settings > Controls > Tap Animation to Start/Stop (2026-10-04): a tap in
  // the middle of the animation area plays/stops, like a video player's.
  // A main setting, so not in ADVANCED_DEFAULTS. animTapZoneWidth (Settings >
  // Advanced > Animations) is the tap zone's width, % of the area, centered;
  // animTapToastsShown counts the "Started"/"Stopped" toasts
  // (ANIM_TAP_TOAST_MAX retires them).
  animTapPlayStop: boolean;
  animTapZoneWidth: number;
  animTapToastsShown: number;
  downbeatFlash: DownbeatFlash;
  // Settings > Advanced > Tap Tempo (see tapTempo.ts / useTapSession.ts):
  // which estimate sets the BPM (plain average of the last tapAverageGaps
  // gaps, or an EMA with tapEmaAlpha -- both kept for beta testers to
  // compare; EMA is the default since 2026-10-01); taps before the BPM is
  // set; and the silence timeout (ms).
  // (tapActiveSize, the grown Tap circle's diameter, became mainLayoutLook's
  // Active Tap Width/Height/Corner 2026-09-30; a saved value is ignored.)
  tapAlgorithm: TapAlgorithm;
  tapAverageGaps: number;
  tapEmaAlpha: number;
  tapMinTaps: number;
  tapTimeoutMs: number;
  dialTickSpacing: number;
  // (dialCutoutPercent was removed 2026-09-25: the cutout is fixed at 9%,
  // DIAL_CUTOUT_FRACTION in bpm/BPMDial.tsx. A saved value is ignored.)
  noStartRadius: number;
  // The outer edge of where a touch can START a dial gesture (the yellow
  // dotted circle in Debug Drag Overlay), in the dial's 320-unit viewBox
  // (center 160,160; the ring's own edge is ~133). See BPMDial.tsx.
  dialOuterStartRadius: number;
  // Dragging is always relative and double-tap always sets the BPM (locked
  // in 2026-09-25: the old dialDragMode / dialDoubleTapSet toggles are gone;
  // a saved value for either is just ignored). See bpm/relativeDrag.ts.
  // How long the second tap has to land within, after the first one's
  // pointerup -- see relativeDrag.ts's DOUBLE_TAP_GAP_MIN_MS/MAX_MS. Also when
  // the Double-Tap Tip's toast shows (after it closes). Longer = more forgiving/
  // deliberate, at the cost of a leftover single tap being more likely to be
  // mistaken for the second half of an old double-tap.
  dialDoubleTapGapMs: number;
  // Settings > Advanced > BPM Dial > Double-Tap Tip: a "Double-tap sets BPM"
  // toast after the first few single taps on the dial (it had a ripple where
  // the finger tapped too, until 2026-09-28). dialDoubleTapHintsShown counts
  // the toasts shown so far (DOUBLE_TAP_HINT_MAX retires it).
  dialDoubleTapHints: boolean;
  // Settings > Advanced > BPM Dial > Double-Tap Snaps to M.M.: a double-tap
  // lands on the nearest M.M. tick (by position on the ring), not the raw BPM.
  dialDoubleTapSnapMM: boolean;
  // How many snap toasts have been shown (SNAP_TOAST_MAX retires it).
  dialSnapToastsShown: number;
  dialDoubleTapHintsShown: number;
  dialDragGain: number;
  // Settings > Advanced > Main Layout (mainLayoutLook.ts, 2026-09-30): the
  // pills' and the dial buttons' sizes and spacing, Play Size included.
  // (startStopLook -- Start/Stop Button Size and Drop Below Row -- is
  // ignored when loaded.)
  mainLayoutLook: MainLayoutLook;
  // Settings > Advanced > Start/Stop & -/+ Buttons: the -/+ glyphs
  // (stepperLook.ts).
  stepperLook: StepperLook;
  // (The thumb/arc look tests, dialLook, were settled 2026-09-25 -- see
  // bpm/dialLook.ts.)
  dialDebugOverlay: boolean;
  queueDebugOverlay: boolean;
  // Settings > Advanced > Debug > Volume Debug Overlay (VolumeDebugPanel.tsx).
  volumeDebugOverlay: boolean;
  // (volumePopup was removed 2026-09-28: the footer's speaker always opens
  // the pop-up slider, VolumeButton.tsx. A saved value is ignored.)
  pendulumArcWidth: number;
  pendulumStopFallbackThreshold: number;
  // (animFrameLook -- the Animation Box, its border, Light Mode Background and
  // inner shadow -- was removed 2026-09-28: the animation area never has a
  // box. A saved value is ignored.)
  // Settings > Advanced > Animations > Karaoke (karaokeLook.ts).
  karaokeLook: KaraokeLook;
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
  // Settings > Advanced > Audio > Volume Step: the volume slider's step, in
  // whole percent (drags land on it; each arrow key moves by it).
  volumeStep: number;
  // (bpmFontKey was removed 2026-09-28: the BPM font is Open Sans, bundled --
  // see index.css. A saved value is ignored.)
  // Settings > Advanced > Fonts & Header > BPM Dial Font Size -- px size of
  // the dial's tick labels.
  bpmDialFontSize: number;
  // (showHeader, the app name header's on/off, was removed 2026-09-30 with
  // the header itself. A saved value is ignored.)
  // Settings > Advanced > Fonts & Header -- the BPM number's weight and preferred size
  // (px; still capped so 3 digits fit, see .bpm-row__value).
  bpmNumberWeight: number;
  bpmNumberSize: number;
  // Settings > Advanced > BPM Dial > Space Above Dial -- px added to
  // the BPM row's bottom margin (BpmSoundRow.css, --bpm-row-dial-offset),
  // i.e. how far the dial sits below the -/+ pill. Tuning tool.
  bpmRowDialOffset: number;
  // Settings > Advanced > BPM Dial > Space Below Dial (px added below the
  // dial cluster; negative moves the dial down toward the footer).
  dialBottomSpace: number;
  // (startStopSide, Settings > Button Layout's left/right-handed, was removed
  // 2026-09-30: Play/Stop is in the dial's center. A saved value is ignored.)
  // Settings > Keyboard Shortcuts (docs/keyboard-shortcuts-spec.md). A main
  // setting, like Theme, so Restore Defaults leaves it alone.
  keyboardShortcuts: boolean;
  // Settings > Keyboard Shortcuts > Show Hints: the "? Shortcuts" chip and
  // key names in tooltips. Only shown where a keyboard is likely --
  // keyboardSeen is set by the first real keypress outside a text field.
  keyboardHints: boolean;
  keyboardSeen: boolean;
  // (appHeaderName, the app name the header showed -- tap cycled through
  // docs/app-name-candidates.md -- was removed 2026-09-30 with the header. A
  // saved value is ignored, as are the older appHeaderNamesCsv,
  // appHeaderNameKey and enabledAppHeaderNames.)
}

const STORAGE_KEY = 'm4teachers.appState.v1';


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
  beatCounter: true,
  animTapPlayStop: true,
  animTapZoneWidth: 60,
  animTapToastsShown: 0,
  downbeatFlash: DEFAULT_DOWNBEAT_FLASH,
  tapAlgorithm: 'ema',
  tapAverageGaps: 4,
  tapEmaAlpha: 0.2,
  tapMinTaps: 4,
  // Just longer than a 40 BPM gap (1500ms), so every tempo in range can be
  // tapped.
  tapTimeoutMs: 1600,
  // 0.66 puts 112 at the top of the dial (2026-09-25).
  dialTickSpacing: 0.66,
  // A double-tap's second tap can't set the BPM within this radius of
  // center (a likely near-miss on Play/Stop, in the center since 2026-09-30);
  // a plain touch or drag starts anywhere -- see BPMDial.tsx's onPointerDown.
  // Just past the default 92px Play button's ring (46 + 6) and well short of
  // the MM tick labels (~90). Was 70 when Tap (48px) sat in the center.
  noStartRadius: 58,
  // From on-device testing (2026-09-21): a touch anywhere near the dial can
  // steer it. The original, shipped size was 140 (just past the ring's edge,
  // TRACK_RADIUS 128 + 12), which is also the slider's minimum.
  dialOuterStartRadius: 178,
  // Direct is the original, already-shipped behavior; relative and
  // double-tap-to-set are opt-in test modes.
  // 450 from product direction (2026-09-21) -- more forgiving than the
  // original fixed 300ms while still short enough to read as one gesture;
  // see the field's own comment above.
  dialDoubleTapGapMs: 450,
  dialDoubleTapHints: true,
  dialDoubleTapSnapMM: true,
  dialSnapToastsShown: 0,
  dialDoubleTapHintsShown: 0,
  dialDragGain: 1,
  mainLayoutLook: DEFAULT_MAIN_LAYOUT_LOOK,
  stepperLook: DEFAULT_STEPPER_LOOK,
  dialDebugOverlay: false,
  // On-screen readout of the Count/Subdivision/Groove/Mode transition
  // queue's request/apply timing (see scheduler.ts's QueueLogEntry) --
  // dev-only aid, same rationale as dialDebugOverlay.
  queueDebugOverlay: false,
  volumeDebugOverlay: false,
  // Swing Width: 0..1, mapped to 10-60 degrees in PendulumAnimation.tsx.
  // 0.7 = 45 degrees, about a real mechanical metronome's swing.
  pendulumArcWidth: 0.7,
  // Fraction of the swing's travel distance: pressing Stop before this much
  // of the current half-swing has elapsed falls back to the near side
  // instead of continuing on to the far one (see PendulumAnimation.tsx) --
  // 0.25 per product direction ("about 1/4 of the travel distance").
  pendulumStopFallbackThreshold: 0.25,
  karaokeLook: DEFAULT_KARAOKE_LOOK,
  clickRoleGainsDb: DEFAULT_CLICK_ROLE_GAINS_DB,
  // 1% felt too fine for the slider's size and how it's used (2026-09-28).
  volumeStep: 2,
  darken: DEFAULT_DARKEN,
  // The dial's tick labels' font-size -- 18px per product direction (up
  // from the slider's original 13px, BPMDial.css's own hardcoded fallback).
  bpmDialFontSize: 18,
  bpmNumberWeight: 800,
  bpmNumberSize: 58,
  bpmRowDialOffset: 12,
  dialBottomSpace: -8,
  keyboardShortcuts: true,
  keyboardHints: true,
  keyboardSeen: false,
};

export const NO_START_RADIUS_MIN = 0;
export const NO_START_RADIUS_MAX = 100;

export const DIAL_OUTER_START_RADIUS_MIN = 140;
export const DIAL_OUTER_START_RADIUS_MAX = 220;

export const BPM_DIAL_FONT_SIZE_MIN = 8;
export const BPM_DIAL_FONT_SIZE_MAX = 24;

// The bundled Open Sans (index.css) is a variable font covering this whole
// weight range.
export const BPM_NUMBER_WEIGHT_MIN = 300;
export const BPM_NUMBER_WEIGHT_MAX = 800;
export const BPM_NUMBER_SIZE_MIN = 40;
export const BPM_NUMBER_SIZE_MAX = 80;
export const BPM_ROW_DIAL_OFFSET_MIN = -10;
export const BPM_ROW_DIAL_OFFSET_MAX = 20;
export const DIAL_BOTTOM_SPACE_MIN = -60;
export const DIAL_BOTTOM_SPACE_MAX = 20;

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
// theme, etc, which that button intentionally leaves untouched).
export const ADVANCED_DEFAULTS = {
  tapAlgorithm: DEFAULT_APP_STATE.tapAlgorithm,
  tapAverageGaps: DEFAULT_APP_STATE.tapAverageGaps,
  tapEmaAlpha: DEFAULT_APP_STATE.tapEmaAlpha,
  tapMinTaps: DEFAULT_APP_STATE.tapMinTaps,
  tapTimeoutMs: DEFAULT_APP_STATE.tapTimeoutMs,
  dialTickSpacing: DEFAULT_APP_STATE.dialTickSpacing,
  noStartRadius: DEFAULT_APP_STATE.noStartRadius,
  dialOuterStartRadius: DEFAULT_APP_STATE.dialOuterStartRadius,
  dialDoubleTapGapMs: DEFAULT_APP_STATE.dialDoubleTapGapMs,
  dialDoubleTapHints: DEFAULT_APP_STATE.dialDoubleTapHints,
  dialDoubleTapSnapMM: DEFAULT_APP_STATE.dialDoubleTapSnapMM,
  dialSnapToastsShown: DEFAULT_APP_STATE.dialSnapToastsShown,
  dialDoubleTapHintsShown: DEFAULT_APP_STATE.dialDoubleTapHintsShown,
  dialDragGain: DEFAULT_APP_STATE.dialDragGain,
  mainLayoutLook: DEFAULT_APP_STATE.mainLayoutLook,
  stepperLook: DEFAULT_APP_STATE.stepperLook,
  dialDebugOverlay: DEFAULT_APP_STATE.dialDebugOverlay,
  queueDebugOverlay: DEFAULT_APP_STATE.queueDebugOverlay,
  volumeDebugOverlay: DEFAULT_APP_STATE.volumeDebugOverlay,
  pendulumArcWidth: DEFAULT_APP_STATE.pendulumArcWidth,
  pendulumStopFallbackThreshold: DEFAULT_APP_STATE.pendulumStopFallbackThreshold,
  animTapZoneWidth: DEFAULT_APP_STATE.animTapZoneWidth,
  animTapToastsShown: DEFAULT_APP_STATE.animTapToastsShown,
  karaokeLook: DEFAULT_APP_STATE.karaokeLook,
  clickRoleGainsDb: DEFAULT_APP_STATE.clickRoleGainsDb,
  volumeStep: DEFAULT_APP_STATE.volumeStep,
  darken: DEFAULT_APP_STATE.darken,
  bpmDialFontSize: DEFAULT_APP_STATE.bpmDialFontSize,
  bpmNumberWeight: DEFAULT_APP_STATE.bpmNumberWeight,
  bpmNumberSize: DEFAULT_APP_STATE.bpmNumberSize,
  bpmRowDialOffset: DEFAULT_APP_STATE.bpmRowDialOffset,
  dialBottomSpace: DEFAULT_APP_STATE.dialBottomSpace,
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

export const TAP_AVERAGE_GAPS_RANGE = { min: 1, max: 8, step: 1 };
export const TAP_MIN_TAPS_RANGE = { min: 2, max: 8, step: 1 };
export const TAP_EMA_ALPHA_RANGE = { min: 0.05, max: 0.9, step: 0.05 };
// Below 1500ms, tempos slower than 60000 / ms BPM can't be tapped.
export const TAP_TIMEOUT_MS_RANGE = { min: 1000, max: 2000, step: 50 };
export const VOLUME_STEP_RANGE = { min: 1, max: 25, step: 1 };

function inRange(v: unknown, r: { min: number; max: number }): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= r.min && v <= r.max;
}

function isValidSpacing(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

function isValidNoStartRadius(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= NO_START_RADIUS_MIN && v <= NO_START_RADIUS_MAX;
}

function isValidDialDragGain(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= DIAL_DRAG_GAIN_MIN && v <= DIAL_DRAG_GAIN_MAX;
}

function isValidDoubleTapGapMs(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= DOUBLE_TAP_GAP_MIN_MS && v <= DOUBLE_TAP_GAP_MAX_MS;
}

function isValidOuterStartRadius(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isFinite(v) &&
    v >= DIAL_OUTER_START_RADIUS_MIN &&
    v <= DIAL_OUTER_START_RADIUS_MAX
  );
}

// Settings > Advanced > Animations > Tap Area Width (% of the animation
// area, centered), and how many times Start/Stop by tap shows its toast.
export const ANIM_TAP_ZONE_WIDTH_RANGE = { min: 20, max: 100, step: 5 };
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

function isValidBpmNumberWeight(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= BPM_NUMBER_WEIGHT_MIN && v <= BPM_NUMBER_WEIGHT_MAX;
}

function isValidBpmNumberSize(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= BPM_NUMBER_SIZE_MIN && v <= BPM_NUMBER_SIZE_MAX;
}

function isValidDialBottomSpace(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= DIAL_BOTTOM_SPACE_MIN && v <= DIAL_BOTTOM_SPACE_MAX;
}

function isValidBpmRowDialOffset(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= BPM_ROW_DIAL_OFFSET_MIN && v <= BPM_ROW_DIAL_OFFSET_MAX;
}

function isValidBpmDialFontSize(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= BPM_DIAL_FONT_SIZE_MIN && v <= BPM_DIAL_FONT_SIZE_MAX;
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
    if (!raw) return DEFAULT_APP_STATE;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_APP_STATE;
    const p = parsed as Record<string, unknown>;
    const result = normalizePersistedState(p);
    logFallbackFields(p, result);
    return result;
  } catch {
    return DEFAULT_APP_STATE;
  }
}

// The field-by-field validation itself, for any untrusted object: the
// localStorage blob above, or a pasted settings export (configExport.ts).
// Unknown keys are ignored; a missing or invalid field takes its default.
export function normalizePersistedState(p: Record<string, unknown>): PersistedAppState {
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
    ...normalizeColors(p),
    tapAverageGaps:
      inRange(p.tapAverageGaps, TAP_AVERAGE_GAPS_RANGE) && Number.isInteger(p.tapAverageGaps)
        ? p.tapAverageGaps
        : DEFAULT_APP_STATE.tapAverageGaps,
    tapMinTaps:
      inRange(p.tapMinTaps, TAP_MIN_TAPS_RANGE) && Number.isInteger(p.tapMinTaps)
        ? p.tapMinTaps
        : DEFAULT_APP_STATE.tapMinTaps,
    tapEmaAlpha: inRange(p.tapEmaAlpha, TAP_EMA_ALPHA_RANGE) ? p.tapEmaAlpha : DEFAULT_APP_STATE.tapEmaAlpha,
    tapAlgorithm: p.tapAlgorithm === 'average' || p.tapAlgorithm === 'ema' ? p.tapAlgorithm : DEFAULT_APP_STATE.tapAlgorithm,
    tapTimeoutMs: inRange(p.tapTimeoutMs, TAP_TIMEOUT_MS_RANGE) ? p.tapTimeoutMs : DEFAULT_APP_STATE.tapTimeoutMs,
    dialTickSpacing: isValidSpacing(p.dialTickSpacing) ? p.dialTickSpacing : DEFAULT_APP_STATE.dialTickSpacing,
    noStartRadius: isValidNoStartRadius(p.noStartRadius) ? p.noStartRadius : DEFAULT_APP_STATE.noStartRadius,
    dialOuterStartRadius: isValidOuterStartRadius(p.dialOuterStartRadius)
      ? p.dialOuterStartRadius
      : DEFAULT_APP_STATE.dialOuterStartRadius,
    dialDoubleTapGapMs: isValidDoubleTapGapMs(p.dialDoubleTapGapMs)
      ? p.dialDoubleTapGapMs
      : DEFAULT_APP_STATE.dialDoubleTapGapMs,
    dialDoubleTapHints:
      typeof p.dialDoubleTapHints === 'boolean' ? p.dialDoubleTapHints : DEFAULT_APP_STATE.dialDoubleTapHints,
    dialDoubleTapSnapMM:
      typeof p.dialDoubleTapSnapMM === 'boolean' ? p.dialDoubleTapSnapMM : DEFAULT_APP_STATE.dialDoubleTapSnapMM,
    dialSnapToastsShown: isValidSnapToastsShown(p.dialSnapToastsShown)
      ? p.dialSnapToastsShown
      : DEFAULT_APP_STATE.dialSnapToastsShown,
    dialDoubleTapHintsShown: isValidHintsShown(p.dialDoubleTapHintsShown)
      ? p.dialDoubleTapHintsShown
      : DEFAULT_APP_STATE.dialDoubleTapHintsShown,
    dialDragGain: isValidDialDragGain(p.dialDragGain) ? p.dialDragGain : DEFAULT_APP_STATE.dialDragGain,
    mainLayoutLook: normalizeMainLayoutLook(p.mainLayoutLook),
    stepperLook: normalizeStepperLook(p.stepperLook),
    dialDebugOverlay: typeof p.dialDebugOverlay === 'boolean' ? p.dialDebugOverlay : DEFAULT_APP_STATE.dialDebugOverlay,
    queueDebugOverlay:
      typeof p.queueDebugOverlay === 'boolean' ? p.queueDebugOverlay : DEFAULT_APP_STATE.queueDebugOverlay,
    volumeDebugOverlay:
      typeof p.volumeDebugOverlay === 'boolean' ? p.volumeDebugOverlay : DEFAULT_APP_STATE.volumeDebugOverlay,
    pendulumArcWidth: isValidSpacing(p.pendulumArcWidth) ? p.pendulumArcWidth : DEFAULT_APP_STATE.pendulumArcWidth,
    pendulumStopFallbackThreshold: isValidSpacing(p.pendulumStopFallbackThreshold)
      ? p.pendulumStopFallbackThreshold
      : DEFAULT_APP_STATE.pendulumStopFallbackThreshold,
    karaokeLook: normalizeKaraokeLook(p.karaokeLook),
    clickRoleGainsDb: isValidClickRoleGainsDb(p.clickRoleGainsDb)
      ? p.clickRoleGainsDb
      : DEFAULT_APP_STATE.clickRoleGainsDb,
    darken: isValidDarken(p.darken) ? p.darken : DEFAULT_APP_STATE.darken,
    volumeStep:
      inRange(p.volumeStep, VOLUME_STEP_RANGE) && Number.isInteger(p.volumeStep)
        ? p.volumeStep
        : DEFAULT_APP_STATE.volumeStep,
    bpmDialFontSize: isValidBpmDialFontSize(p.bpmDialFontSize)
      ? p.bpmDialFontSize
      : DEFAULT_APP_STATE.bpmDialFontSize,
    bpmNumberWeight: isValidBpmNumberWeight(p.bpmNumberWeight) ? p.bpmNumberWeight : DEFAULT_APP_STATE.bpmNumberWeight,
    bpmNumberSize: isValidBpmNumberSize(p.bpmNumberSize) ? p.bpmNumberSize : DEFAULT_APP_STATE.bpmNumberSize,
    bpmRowDialOffset: isValidBpmRowDialOffset(p.bpmRowDialOffset)
      ? p.bpmRowDialOffset
      : DEFAULT_APP_STATE.bpmRowDialOffset,
    dialBottomSpace: isValidDialBottomSpace(p.dialBottomSpace) ? p.dialBottomSpace : DEFAULT_APP_STATE.dialBottomSpace,
    beatCounter: typeof p.beatCounter === 'boolean' ? p.beatCounter : DEFAULT_APP_STATE.beatCounter,
    animTapPlayStop: typeof p.animTapPlayStop === 'boolean' ? p.animTapPlayStop : DEFAULT_APP_STATE.animTapPlayStop,
    animTapZoneWidth: inRange(p.animTapZoneWidth, ANIM_TAP_ZONE_WIDTH_RANGE)
      ? p.animTapZoneWidth
      : DEFAULT_APP_STATE.animTapZoneWidth,
    animTapToastsShown:
      typeof p.animTapToastsShown === 'number' &&
      Number.isInteger(p.animTapToastsShown) &&
      p.animTapToastsShown >= 0 &&
      p.animTapToastsShown <= ANIM_TAP_TOAST_MAX
        ? p.animTapToastsShown
        : DEFAULT_APP_STATE.animTapToastsShown,
    downbeatFlash: isDownbeatFlash(p.downbeatFlash) ? p.downbeatFlash : DEFAULT_APP_STATE.downbeatFlash,
    keyboardShortcuts:
      typeof p.keyboardShortcuts === 'boolean' ? p.keyboardShortcuts : DEFAULT_APP_STATE.keyboardShortcuts,
    keyboardHints: typeof p.keyboardHints === 'boolean' ? p.keyboardHints : DEFAULT_APP_STATE.keyboardHints,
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
