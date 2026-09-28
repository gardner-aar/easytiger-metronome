import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { BackArrowIcon, ChevronRightIcon, CheckIcon, MinusIcon, PlayIcon, PlusIcon, StopIcon } from '../components/icons';
import {
  CLICK_ROLE_GAIN_MAX_DB,
  CLICK_ROLE_GAIN_MIN_DB,
  type ClickKitKey,
  type ClickRole,
  type ClickRoleGainsDb,
} from '../audio/clickKits';
import { getAudioContext, resumeAudioContext } from '../audio/audioEngine';
import { playClickPreview } from '../audio/clickPreview';
import { DARKEN_MAX, DARKEN_MIN } from '../audio/outputBus';
import { whenKitReady } from '../audio/sampleBank';
import { CLICK_KIT_OPTIONS } from '../clickConfig/options';
import { SheetHeader } from '../sheet/SheetHeader';
import { useTouchSliders } from './useTouchSliders';
import { useSettingsKeyboardNav } from '../keyboard/useSettingsKeyboardNav';
import { ANIMATION_OPTIONS, animationLabel } from '../animation/animationList';
import { DOWNBEAT_FLASH_OPTIONS, type DownbeatFlash } from '../animation/downbeatFlash';
import type { AnimationKey } from '../persistence/appState';
import { checkForUpdate } from '../pwa/checkForUpdate';
import {
  BPM_DIAL_FONT_SIZE_MAX,
  BPM_DIAL_FONT_SIZE_MIN,
  BPM_NUMBER_SIZE_MAX,
  BPM_NUMBER_SIZE_MIN,
  BPM_NUMBER_WEIGHT_MAX,
  BPM_NUMBER_WEIGHT_MIN,
  BPM_ROW_DIAL_OFFSET_MAX,
  BPM_ROW_DIAL_OFFSET_MIN,
  DIAL_BOTTOM_SPACE_MAX,
  DIAL_BOTTOM_SPACE_MIN,
  DIAL_OUTER_START_RADIUS_MAX,
  DIAL_OUTER_START_RADIUS_MIN,
  NO_START_RADIUS_MAX,
  NO_START_RADIUS_MIN,
  TAP_ACTIVE_SIZE_RANGE,
  TAP_AVERAGE_GAPS_RANGE,
  TAP_EMA_ALPHA_RANGE,
  TAP_MIN_TAPS_RANGE,
  TAP_TIMEOUT_MS_RANGE,
  type StartStopSide,
} from '../persistence/appState';
import {
  DEFAULT_PLAY_LOOK,
  PLAY_LOOK_RANGES,
  playButtonLookProps,
  playButtonPressHandlers,
  playDropStyle,
  type PlayButtonLook,
} from '../mainScreen/playButtonLook';
import {
  DEFAULT_FRAME_LOOK,
  FRAME_BORDER_OPTIONS,
  HEADER_LINE_OPTIONS,
  LIGHT_BG_OPTIONS,
  FRAME_LOOK_RANGES,
  lightAngleLabel,
  type AnimFrameLook,
} from '../mainScreen/animFrameLook';
import type { PersistedAppState } from '../persistence/appState';
import { BackupRestore } from './BackupRestore';
import type { TapAlgorithm } from '../bpm/tapTempo';
import { HUE_GROUPS, type HueTheme, type Theme } from './theme';
import { ALL_PALETTES, paletteLabel } from './explorerPalettes';
import {
  DIAL_DRAG_GAIN_MAX,
  DIAL_DRAG_GAIN_MIN,
  DIAL_DRAG_GAIN_STEP,
  DOUBLE_TAP_GAP_MAX_MS,
  DOUBLE_TAP_GAP_MIN_MS,
} from '../bpm/relativeDrag';
import { TEST_FONT_OPTIONS, testFontByKey } from './testFonts';
import { clearLogBuffer, error as logError, formatLogBufferForExport } from '../debug/log';
import { useLogBuffer } from '../mainScreen/useLogBuffer';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import { SPINNER_MARKER_OPTIONS, SPINNER_POINTER_OPTIONS, type SpinnerLook } from '../animation/spinnerLook';
import {
  KARAOKE_PUMP_OPTIONS,
  KARAOKE_SWING_SPACING_OPTIONS,
  KARAOKE_WRAP_OPTIONS,
  type KaraokeLook,
} from '../animation/karaokeLook';
import './SettingsSheet.css';


const SPACING_MIN = 0;
const SPACING_MAX = 1;
const SPACING_STEP = 0.01;


const NO_START_RADIUS_STEP = 1;
const OUTER_START_RADIUS_STEP = 2;

const CLICK_ROLE_GAIN_STEP_DB = 0.5;
const DARKEN_STEP = 0.25;

// Rows of Settings > Advanced > Audio, in playing order.
const CLICK_ROLE_ROWS: readonly { role: ClickRole; label: string }[] = [
  { role: 'accent', label: 'Accent (count 1)' },
  { role: 'beat', label: 'Beat' },
  { role: 'sub', label: 'Subdivision' },
];

// 'Off' at exactly 0 so the neutral position is unmistakable; otherwise the
// (negative) amount.
function formatDarken(darken: number): string {
  return darken === 0 ? 'Off' : darken.toFixed(2);
}

function formatGainDb(db: number): string {
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

const BPM_DIAL_FONT_SIZE_STEP = 1;

function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

// How long the "Checked" confirmation stays up before the button reverts to
// its resting label -- a teacher glancing away for a phone call shouldn't
// come back to a stale "Checked just now" days later.
const UPDATE_CHECK_STATUS_DURATION_MS = 3000;

// Same idea as above, for the "Restored to defaults" confirmation.
const RESTORE_STATUS_DURATION_MS = 2000;

type UpdateCheckStatus = 'idle' | 'checking' | 'checked' | 'error';

const THEME_OPTIONS: readonly { key: Theme; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

// Left first, right second -- matches physical left-to-right reading order
// (and the pills' own screen position), not the setting's default value.
const START_STOP_SIDE_OPTIONS: readonly { key: StartStopSide; label: string }[] = [
  { key: 'left', label: 'Left-handed' },
  { key: 'right', label: 'Right-handed' },
];

// Which area Settings > Color's swatches set (the animation area's only with
// Separate Animation Area Color on).
type ColorArea = 'main' | 'anim';

// The pages Settings can be opened straight to (the animation area's ⋯ button
// opens 'animation'); otherwise it reopens on whichever page was last showing.
export type SettingsEntryPage = 'animation';

type SettingsPage =
  | 'root'
  | 'animation'
  | 'theme'
  | 'color'
  | 'advanced'
  // Settings > Advanced's drill-down groups, then the pages under them.
  | 'advDial'
  | 'advTap'
  | 'advStartStop'
  | 'advAnimations'
  | 'advAudio'
  | 'advFonts'
  | 'advDebug'
  | 'advBackup'
  | 'bpmFont'
  | 'clickSound'
  | 'buttonLayout'
  | 'keyboard'
  | 'infoLogs'
  | 'restoreDefaults';

// Settings > Advanced's drill-down groups, in display order.
const ADVANCED_GROUPS: readonly { page: SettingsPage; label: string }[] = [
  { page: 'advDial', label: 'BPM Dial' },
  { page: 'advTap', label: 'Tap Tempo' },
  { page: 'advStartStop', label: 'Start/Stop Button' },
  { page: 'advAnimations', label: 'Animations' },
  { page: 'advAudio', label: 'Audio' },
  { page: 'advFonts', label: 'Fonts & Header' },
  { page: 'advDebug', label: 'Debug' },
  { page: 'advBackup', label: 'Backup & Restore' },
];

interface SettingsSheetProps {
  onClose: () => void;
  // Sheet.tsx's header slot -- a real DOM node outside the sheet's own
  // scrollable content, that SettingsPageShell portals its header markup
  // into. See Sheet.tsx's own comment for why the header can't just live
  // in-flow (or sticky) inside the scrollable area.
  headerSlot: HTMLDivElement | null;
  // Whether the Sheet is actually open right now -- used only to cancel a
  // running Click Sound preview (see clickPreview.ts) the instant the sheet
  // is dismissed by any route that doesn't pass through this component's own
  // Back/Done handlers, e.g. Sheet.tsx's swipe-down-to-dismiss or backdrop
  // tap, both of which call onClose directly.
  isOpen: boolean;
  // Set when Settings was opened to a specific page (see SettingsEntryPage).
  initialPage?: SettingsEntryPage | null;
  // Settings > Animation: which animation shows, the Beat Counter strip, and
  // the Flash Downbeat style (useDownbeatFlash.ts).
  animationKey: AnimationKey;
  onAnimationKeyChange: (key: AnimationKey) => void;
  beatCounter: boolean;
  onBeatCounterChange: (on: boolean) => void;
  downbeatFlash: DownbeatFlash;
  onDownbeatFlashChange: (style: DownbeatFlash) => void;
  // Gates the Click Sound picker's audio preview -- per its own page's
  // comment, a preview only ever plays while the metronome itself is
  // stopped.
  isPlaying: boolean;
  volume: number;
  clickKit: ClickKitKey;
  onClickKitChange: (clickKit: ClickKitKey) => void;
  // Settings > Click Sound > Filter (-3 darkest .. 0 off): softens everything
  // the metronome plays -- see outputBus.ts.
  darken: number;
  onDarkenChange: (darken: number) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  hueTheme: HueTheme;
  onHueThemeChange: (hue: HueTheme) => void;
  // Settings > Color > Separate Animation Area Color, and the animation area's
  // own Color while it's on.
  separateAnimationHue: boolean;
  onSeparateAnimationHueChange: (separate: boolean) => void;
  animationHue: HueTheme;
  onAnimationHueChange: (hue: HueTheme) => void;
  // Settings > Advanced > Tap Tempo's session tuning (see tapTempo.ts).
  tapAlgorithm: TapAlgorithm;
  onTapAlgorithmChange: (algorithm: TapAlgorithm) => void;
  tapAverageGaps: number;
  onTapAverageGapsChange: (n: number) => void;
  tapEmaAlpha: number;
  onTapEmaAlphaChange: (alpha: number) => void;
  tapMinTaps: number;
  onTapMinTapsChange: (n: number) => void;
  tapTimeoutMs: number;
  onTapTimeoutMsChange: (ms: number) => void;
  tapActiveSize: number;
  onTapActiveSizeChange: (size: number) => void;
  dialTickSpacing: number;
  onDialTickSpacingChange: (spacing: number) => void;
  noStartRadius: number;
  onNoStartRadiusChange: (radius: number) => void;
  dialOuterStartRadius: number;
  onDialOuterStartRadiusChange: (radius: number) => void;
  // Relative drag + double-tap-to-set test modes -- see bpm/relativeDrag.ts.
  dialDoubleTapGapMs: number;
  onDialDoubleTapGapMsChange: (gapMs: number) => void;
  dialDoubleTapHints: boolean;
  onDialDoubleTapHintsChange: (enabled: boolean) => void;
  dialDoubleTapSnapMM: boolean;
  onDialDoubleTapSnapMMChange: (enabled: boolean) => void;
  startStopLook: PlayButtonLook;
  onStartStopLookChange: (look: PlayButtonLook) => void;
  dialDragGain: number;
  onDialDragGainChange: (gain: number) => void;
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (enabled: boolean) => void;
  queueDebugOverlay: boolean;
  volumePopup: boolean;
  onVolumePopupChange: (on: boolean) => void;
  onQueueDebugOverlayChange: (enabled: boolean) => void;
  pendulumArcWidth: number;
  onPendulumArcWidthChange: (width: number) => void;
  pendulumStopFallbackThreshold: number;
  onPendulumStopFallbackThresholdChange: (threshold: number) => void;
  animFrameLook: AnimFrameLook;
  spinnerLook: SpinnerLook;
  onSpinnerLookChange: (look: SpinnerLook) => void;
  karaokeLook: KaraokeLook;
  onKaraokeLookChange: (look: KaraokeLook) => void;
  onAnimFrameLookChange: (look: AnimFrameLook) => void;
  // Everything persisted, for Advanced > Backup & Restore's export.
  persistedState: PersistedAppState;
  // Per-role level offsets for the sample Click Sounds (clickKits.ts) --
  // also applied to the Click Sound picker's preview below.
  clickRoleGainsDb: ClickRoleGainsDb;
  onClickRoleGainDbChange: (role: ClickRole, db: number) => void;
  startStopSide: StartStopSide;
  onStartStopSideChange: (side: StartStopSide) => void;
  // Settings > Keyboard Shortcuts (docs/keyboard-shortcuts-spec.md).
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
  keyboardHints: boolean;
  onKeyboardHintsChange: (on: boolean) => void;
  bpmFontKey: string;
  onBpmFontKeyChange: (key: string) => void;
  bpmDialFontSize: number;
  onBpmDialFontSizeChange: (size: number) => void;
  bpmNumberWeight: number;
  onBpmNumberWeightChange: (weight: number) => void;
  bpmNumberSize: number;
  onBpmNumberSizeChange: (size: number) => void;
  bpmRowDialOffset: number;
  onBpmRowDialOffsetChange: (offset: number) => void;
  dialBottomSpace: number;
  onDialBottomSpaceChange: (space: number) => void;
  // Settings > Advanced > Debug > "Console Debug Logging" (src/debug/log.ts) --
  // gates live console output for debug/info-level logs; info/error entries
  // are captured into the log buffer regardless of this flag (see Debug
  // Logs page below).
  consoleLoggingEnabled: boolean;
  onConsoleLoggingEnabledChange: (enabled: boolean) => void;
  onRestoreAdvancedDefaults: () => void;
  // Brings the one-time tips back (their shown-counts to 0) without touching
  // any other setting -- Advanced > Debug > Restore Tip Counters.
  onRestoreTipCounters: () => void;
}

function themeLabel(theme: Theme): string {
  return THEME_OPTIONS.find((o) => o.key === theme)?.label ?? 'System';
}

// Settings > Color's row value, in on-screen order (animation area first).
function colorLabel(hue: HueTheme, separateAnimationHue: boolean, animationHue: HueTheme): string {
  if (!separateAnimationHue || animationHue === hue) return paletteLabel(hue);
  return `${paletteLabel(animationHue)} · ${paletteLabel(hue)}`;
}

function clickKitLabel(clickKit: ClickKitKey): string {
  return CLICK_KIT_OPTIONS.find((o) => o.key === clickKit)?.label ?? 'Synth 1';
}

const TAP_ALGORITHM_OPTIONS: { key: TapAlgorithm; label: string }[] = [
  { key: 'average', label: 'Average' },
  { key: 'ema', label: 'EMA (Exponential Moving Average)' },
];

function startStopSideLabel(side: StartStopSide): string {
  return START_STOP_SIDE_OPTIONS.find((o) => o.key === side)?.label ?? 'Right-handed';
}

// Settings > Advanced > Start/Stop Button: a live copy of the button (and
// the -/+ rocker beside it, for comparing weight) pinned at the top of the
// page, since the real one is hidden while Settings is open. Tapping it only
// flips its own icon -- it never starts the metronome.
function StartStopPreview({ look, side }: { look: PlayButtonLook; side: StartStopSide }) {
  const [showStop, setShowStop] = useState(false);
  const button = playButtonLookProps(look);
  return (
    <div
      className={side === 'left' ? 'settings-play-preview settings-play-preview--left' : 'settings-play-preview'}
      style={playDropStyle(look)}
    >
      <div className="bpm-row__stepper" aria-hidden="true">
        <span className="bpm-row__step-btn">
          <MinusIcon className="bpm-row__step-icon" />
        </span>
        <span className="bpm-row__step-btn">
          <PlusIcon className="bpm-row__step-icon" />
        </span>
      </div>
      <button
        type="button"
        className={button.className}
        style={button.style}
        {...playButtonPressHandlers}
        onClick={() => setShowStop((v) => !v)}
        aria-label="Preview: tap to switch between Play and Stop"
      >
        {showStop ? <StopIcon /> : <PlayIcon />}
      </button>
    </div>
  );
}

interface LookSliderProps {
  label: string;
  value: number;
  display: string;
  range: { min: number; max: number; step: number };
  scale?: [string, string];
  disabled?: boolean;
  onChange: (value: number) => void;
}

function LookSlider({ label, value, display, range, scale, disabled = false, onChange }: LookSliderProps) {
  return (
    <div className={disabled ? 'settings-slider-row settings-row--disabled' : 'settings-slider-row'}>
      <div className="settings-slider-row__header">
        <span>{label}</span>
        <span className="settings-slider-row__value">{display}</span>
      </div>
      {scale && (
        <div className="settings-slider-row__scale">
          <span>{scale[0]}</span>
          <span>{scale[1]}</span>
        </div>
      )}
      <input
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="settings-slider"
        aria-label={label}
        disabled={disabled}
      />
    </div>
  );
}

// A Settings list of looks to pick one from (a check on the chosen one).
function KaraokePicker<K extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <ul className="settings-list">
      {options.map(({ key, label }) => (
        <li key={key}>
          <button type="button" className="settings-row" onClick={() => onChange(key)}>
            <span>{label}</span>
            {value === key && <CheckIcon className="settings-row__check" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function LookToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="settings-toggle-row">
      <span className="settings-toggle-row__label">{label}</span>
      <button
        type="button"
        className={on ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'}
        onClick={() => onChange(!on)}
        aria-pressed={on}
        aria-label={`Toggle ${label}`}
      >
        <span className="settings-toggle-knob" />
      </button>
    </div>
  );
}

const offOr = (v: number, text: string) => (v === 0 ? 'Off' : text);

export function SettingsSheet({
  onClose,
  headerSlot,
  isOpen,
  initialPage,
  animationKey,
  onAnimationKeyChange,
  beatCounter,
  onBeatCounterChange,
  downbeatFlash,
  onDownbeatFlashChange,
  isPlaying,
  volume,
  clickKit,
  onClickKitChange,
  darken,
  onDarkenChange,
  theme,
  onThemeChange,
  hueTheme,
  onHueThemeChange,
  separateAnimationHue,
  onSeparateAnimationHueChange,
  animationHue,
  onAnimationHueChange,
  tapAlgorithm,
  onTapAlgorithmChange,
  tapAverageGaps,
  onTapAverageGapsChange,
  tapEmaAlpha,
  onTapEmaAlphaChange,
  tapMinTaps,
  onTapMinTapsChange,
  tapTimeoutMs,
  onTapTimeoutMsChange,
  tapActiveSize,
  onTapActiveSizeChange,
  dialTickSpacing,
  onDialTickSpacingChange,
  noStartRadius,
  onNoStartRadiusChange,
  dialOuterStartRadius,
  onDialOuterStartRadiusChange,
  dialDoubleTapGapMs,
  onDialDoubleTapGapMsChange,
  dialDoubleTapHints,
  onDialDoubleTapHintsChange,
  dialDoubleTapSnapMM,
  onDialDoubleTapSnapMMChange,
  startStopLook,
  onStartStopLookChange,
  dialDragGain,
  onDialDragGainChange,
  dialDebugOverlay,
  onDialDebugOverlayChange,
  queueDebugOverlay,
  volumePopup,
  onVolumePopupChange,
  onQueueDebugOverlayChange,
  pendulumArcWidth,
  onPendulumArcWidthChange,
  pendulumStopFallbackThreshold,
  onPendulumStopFallbackThresholdChange,
  animFrameLook,
  spinnerLook,
  onSpinnerLookChange,
  karaokeLook,
  onKaraokeLookChange,
  onAnimFrameLookChange,
  persistedState,
  clickRoleGainsDb,
  onClickRoleGainDbChange,
  startStopSide,
  onStartStopSideChange,
  keyboardShortcuts,
  onKeyboardShortcutsChange,
  onOpenShortcutHelp,
  keyboardHints,
  onKeyboardHintsChange,
  bpmFontKey,
  onBpmFontKeyChange,
  bpmDialFontSize,
  onBpmDialFontSizeChange,
  bpmNumberWeight,
  onBpmNumberWeightChange,
  bpmNumberSize,
  onBpmNumberSizeChange,
  bpmRowDialOffset,
  onBpmRowDialOffsetChange,
  dialBottomSpace,
  onDialBottomSpaceChange,
  consoleLoggingEnabled,
  onConsoleLoggingEnabledChange,
  onRestoreAdvancedDefaults,
  onRestoreTipCounters,
}: SettingsSheetProps) {
  const [page, setPage] = useState<SettingsPage>('root');
  useSettingsKeyboardNav({ isOpen, page, headerSlot, onClose });
  useEffect(() => {
    if (isOpen && initialPage) setPage(initialPage);
  }, [isOpen, initialPage]);
  const [colorArea, setColorArea] = useState<ColorArea>('main');
  const [updateCheckStatus, setUpdateCheckStatus] = useState<UpdateCheckStatus>('idle');
  const updateCheckTitle = useShortcutTitle('Check for updates', 'appUpdate');
  const [restoredJustNow, setRestoredJustNow] = useState(false);
  const [tipsRestoredJustNow, setTipsRestoredJustNow] = useState(false);

  // The Click Sound picker's in-flight audio preview, if any -- see
  // clickPreview.ts. Held as a ref, not state: starting/canceling it is a
  // side effect triggered by a click handler, never something that should
  // itself cause a re-render.
  const previewCancelRef = useRef<(() => void) | null>(null);
  function stopClickPreview() {
    previewCancelRef.current?.();
    previewCancelRef.current = null;
  }

  // Guards against a race unique to this preview (unlike Tap Tempo's single
  // click, this schedules a whole 8-beat timeline up front -- see
  // clickPreview.ts): if the AudioContext isn't running yet, this function
  // has to await resumeAudioContext() before it's safe to compute that
  // timeline (scheduling it against a still-frozen currentTime would leave
  // several of the 8 beats already in the past by the time the context
  // actually starts rendering, and Web Audio plays a past-scheduled node
  // immediately rather than dropping it -- a garbled burst of overlapping
  // clicks, not just a late one). That await creates a window where a
  // second, newer sound selection can land before the first's resume()
  // resolves; without this guard, whichever request's resume() happens to
  // resolve LAST would win and audibly override the user's actual latest
  // choice. Incrementing/checking this ref ensures only the most recently
  // requested preview ever actually plays.
  const previewRequestIdRef = useRef(0);

  // Covers every way the Click Sound page can go away mid-preview: Back
  // (page changes, this effect's cleanup fires before the next one runs),
  // Done (isOpen flips false, see the effect below), and Sheet.tsx's own
  // swipe-down/backdrop dismissal (also just isOpen flipping false, since
  // that route calls onClose directly without this component ever knowing
  // which page was showing).
  useEffect(() => {
    return () => stopClickPreview();
  }, [page]);

  useEffect(() => {
    if (!isOpen) {
      stopClickPreview();
    }
  }, [isOpen]);

  // Selecting a sound always applies it immediately (already-live behavior:
  // while the metronome is running in Click mode, MainScreen's own effect
  // pushes clickKit straight to the scheduler with no queueing -- see
  // scheduler.ts's setClickKit). The audio preview on top of that is
  // deliberately gated to "stopped only": while playing in Click mode the
  // real click already just changed sound, so a preview would be redundant;
  // while playing in Drums mode, clickKit has no live effect at all, and
  // previewing it under a still-sounding groove would be confusing rather
  // than helpful.
  async function handleClickKitSelect(kit: ClickKitKey) {
    onClickKitChange(kit);
    if (isPlaying) return;
    await startClickPreview(kit);
  }

  // Plays the fixed preview pattern (see clickPreview.ts) in `kit`, replacing
  // any preview already running. Shared by picking a sound and by releasing
  // the Filter slider. Callers gate it on !isPlaying.
  async function startClickPreview(kit: ClickKitKey) {
    stopClickPreview();
    const requestId = ++previewRequestIdRef.current;
    try {
      // This row is already a real onClick (not onPointerDown), so this is
      // directly gesture-tied the same way the Play/Tap fixes needed to be
      // -- no event-type issue here, just a missing attempt.
      await resumeAudioContext();
    } catch (err) {
      logError('[SettingsSheet] click preview resume failed', err);
      return;
    }
    if (previewRequestIdRef.current !== requestId) return; // superseded by a newer selection while awaiting
    // A sample kit's buffers are normally long since decoded (MainScreen
    // preloads them at startup), so this resolves immediately; it only ever
    // waits if the user got here before that finished, or if a startup load
    // failed and this is the retry. If it still can't load, the preview just
    // plays the fallback synth (scheduleKitClick) rather than going silent.
    // Its own staleness check, since this is a second await window.
    await whenKitReady(getAudioContext(), kit);
    if (previewRequestIdRef.current !== requestId) return;
    previewCancelRef.current = playClickPreview(getAudioContext(), kit, volume, clickRoleGainsDb).cancel;
  }

  // Releasing the Filter slider re-plays the preview so the change can be
  // judged by ear -- on the native `change` event (fires once on release, or
  // per keyboard adjustment), not React's onChange, which fires continuously
  // while dragging and would restart the preview dozens of times. While the
  // metronome is playing there's no preview: the change is already audible in
  // the real click, live. The listener reads the latest handler through a ref
  // so it never closes over stale props.
  const previewOnFilterReleaseRef = useRef<() => void>(() => {});
  useEffect(() => {
    previewOnFilterReleaseRef.current = () => {
      if (!isPlaying) void startClickPreview(clickKit);
    };
  });
  const filterSliderRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const slider = filterSliderRef.current;
    if (!slider) return;
    const onRelease = () => previewOnFilterReleaseRef.current();
    slider.addEventListener('change', onRelease);
    return () => slider.removeEventListener('change', onRelease);
  }, [page]);

  useEffect(() => {
    if (updateCheckStatus !== 'checked' && updateCheckStatus !== 'error') return;
    const timer = setTimeout(() => setUpdateCheckStatus('idle'), UPDATE_CHECK_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [updateCheckStatus]);

  useEffect(() => {
    if (!restoredJustNow) return;
    const timer = setTimeout(() => setRestoredJustNow(false), RESTORE_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [restoredJustNow]);

  async function handleCheckForUpdate() {
    setUpdateCheckStatus('checking');
    try {
      await checkForUpdate();
      setUpdateCheckStatus('checked');
    } catch {
      setUpdateCheckStatus('error');
    }
  }

  useEffect(() => {
    if (!tipsRestoredJustNow) return;
    const timer = setTimeout(() => setTipsRestoredJustNow(false), RESTORE_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [tipsRestoredJustNow]);

  function handleRestoreTipCounters() {
    onRestoreTipCounters();
    setTipsRestoredJustNow(true);
  }

  function handleRestoreDefaults() {
    onRestoreAdvancedDefaults();
    setRestoredJustNow(true);
  }

  // Only polls while the Info Logs page is actually open -- same
  // enabled-gated pattern as useQueueLog.ts's Queue Debug Overlay. Named
  // "Info Logs" (not "Debug Logs") because it only ever shows info/error
  // entries -- debug-level tracing is console-only, never captured here
  // (see src/debug/log.ts).
  const logEntries = useLogBuffer(page === 'infoLogs');

  // The BPM number's real rendered size, shown beside BPM Number Size: the
  // fit cap (.bpm-row__value) can hold it below the slider's value on a
  // narrow phone, which would otherwise look like the slider doing nothing.
  // Read after a tick, since MainScreen's effects (which set the custom
  // properties) run after this one.
  const [bpmNumberRenderedPx, setBpmNumberRenderedPx] = useState<number | null>(null);
  useEffect(() => {
    if (page !== 'advFonts') return;
    const timer = setTimeout(() => {
      const el = document.querySelector('.bpm-row__value');
      setBpmNumberRenderedPx(el ? parseFloat(getComputedStyle(el).fontSize) : null);
    }, 0);
    return () => clearTimeout(timer);
  }, [page, bpmNumberSize, bpmFontKey]);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (copyStatus === 'idle') return;
    const timer = setTimeout(() => setCopyStatus('idle'), RESTORE_STATUS_DURATION_MS);
    return () => clearTimeout(timer);
  }, [copyStatus]);

  async function handleCopyLogs() {
    try {
      await navigator.clipboard.writeText(formatLogBufferForExport());
      setCopyStatus('copied');
    } catch {
      // Clipboard API can fail (permissions, insecure context) -- the
      // read-only textarea itself is still manually selectable/copyable,
      // so this isn't a dead end, just a worse one.
      setCopyStatus('error');
    }
  }

  if (page === 'animation') {
    return (
      <SettingsPageShell title="Animation" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {ANIMATION_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onAnimationKeyChange(key)}>
                <span>{label}</span>
                {animationKey === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
        <p className="settings-hint">You can also swipe the animation area left or right.</p>
        <LookToggle label="Beat Counter" on={beatCounter} onChange={onBeatCounterChange} />
        <p className="settings-hint">
          Beat numbers and subdivision dots across the top of the animation, lighting up as the bar plays. Hidden when
          Count and Sub are both off.
        </p>
        <h3 className="settings-section-title">Flash Downbeat</h3>
        <ul className="settings-list">
          {DOWNBEAT_FLASH_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onDownbeatFlashChange(key)}>
                <span>{label}</span>
                {downbeatFlash === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
        <p className="settings-hint">
          A quick flash of the animation area on beat 1. Needs a Count. Inner Glow and Drawing suit the look without a
          box (Settings &gt; Advanced &gt; Animations); the others outline one.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'theme') {
    return (
      <SettingsPageShell title="Theme" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {THEME_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onThemeChange(key)}>
                <span>{label}</span>
                {theme === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'color') {
    const areas: { key: ColorArea; label: string; value: HueTheme }[] = [
      ...(separateAnimationHue ? [{ key: 'anim' as const, label: 'Animation area', value: animationHue }] : []),
      { key: 'main', label: 'Main area', value: hueTheme },
    ];
    // With the toggle off only Main area shows, whichever was selected.
    const area = separateAnimationHue ? colorArea : 'main';
    const selected = area === 'anim' ? animationHue : hueTheme;
    const onPick = area === 'anim' ? onAnimationHueChange : onHueThemeChange;
    return (
      <SettingsPageShell title="Color" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <LookToggle
          label="Separate Animation Area Color"
          on={separateAnimationHue}
          onChange={onSeparateAnimationHueChange}
        />
        <p className="settings-hint">
          {separateAnimationHue
            ? 'Pick an area, then its Color below.'
            : 'One Color for the whole screen, animation area included.'}
        </p>
        <div className="settings-color-areas" role={separateAnimationHue ? 'tablist' : undefined} data-kbd-grid>
          {areas.map(({ key, label, value }) => (
            <button
              key={key}
              type="button"
              role={separateAnimationHue ? 'tab' : undefined}
              aria-selected={separateAnimationHue ? area === key : undefined}
              className={
                area === key ? 'settings-color-area settings-color-area--selected' : 'settings-color-area'
              }
              onClick={() => setColorArea(key)}
            >
              <span
                className="settings-row__swatch"
                style={{ background: ALL_PALETTES[value].highlight }}
                aria-hidden="true"
              />
              <span>
                {label}: <span className="settings-color-area__name">{paletteLabel(value)}</span>
              </span>
            </button>
          ))}
        </div>
        {HUE_GROUPS.map(({ label, options }) => (
          <div key={label} className="settings-swatches">
            <h3 className="settings-swatches__title">{label}</h3>
            <div className="settings-swatches__grid" data-kbd-grid>
              {options.map(({ key, label: name, swatch }) => (
                <button
                  key={key}
                  type="button"
                  className={
                    selected === key ? 'settings-swatch settings-swatch--selected' : 'settings-swatch'
                  }
                  style={{ '--swatch': swatch } as CSSProperties}
                  title={name}
                  aria-label={name}
                  aria-pressed={selected === key}
                  onClick={() => onPick(key)}
                />
              ))}
            </div>
          </div>
        ))}
      </SettingsPageShell>
    );
  }

  if (page === 'bpmFont') {
    return (
      <SettingsPageShell title="BPM Font" advanced onBack={() => setPage('advFonts')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {TEST_FONT_OPTIONS.map(({ key, label, cssFamily }) => (
            <li key={key}>
              <button
                type="button"
                className="settings-row"
                style={{ fontFamily: cssFamily }}
                onClick={() => onBpmFontKeyChange(key)}
              >
                <span>{label}</span>
                {bpmFontKey === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'clickSound') {
    return (
      <SettingsPageShell title="Click Sound" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {CLICK_KIT_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => handleClickKitSelect(key)}>
                <span>{label}</span>
                {clickKit === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>

        {/* Its own section: the Filter applies to everything the metronome
            plays (clicks and drum grooves), not just the selected Click Sound.
            Releasing the slider re-plays the preview so it can be judged by ear. */}
        <h3 className="settings-section-title">Filter</h3>
        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Darken</span>
            <span className="settings-slider-row__value">{formatDarken(darken)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Darker</span>
            <span>Off</span>
          </div>
          <input
            ref={filterSliderRef}
            type="range"
            min={DARKEN_MIN}
            max={DARKEN_MAX}
            step={DARKEN_STEP}
            value={darken}
            onChange={(e) => onDarkenChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Filter: darken the high end"
          />
        </div>
        <p className="settings-hint">
          The sounds are bright and clear by default. If that's a little harsh on your speaker, room or headphones,
          this softens the high end of everything the metronome plays, clicks and drums.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'buttonLayout') {
    return (
      <SettingsPageShell title="Button Layout" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {START_STOP_SIDE_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onStartStopSideChange(key)}>
                <span>{label}</span>
                {startStopSide === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'keyboard') {
    return (
      <SettingsPageShell title="Keyboard Shortcuts" onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          For a computer or a tablet with a keyboard: Space plays and stops, the arrow keys change the tempo, and
          typing a number sets it. Press ? on the main screen to see them all.
        </p>
        <LookToggle label="Keyboard Shortcuts" on={keyboardShortcuts} onChange={onKeyboardShortcutsChange} />
        <LookToggle label="Show Hints" on={keyboardHints} onChange={onKeyboardHintsChange} />
        <p className="settings-hint">
          Hints are the &ldquo;? Shortcuts&rdquo; button at the top of the main screen and the key names shown when you
          hover over a button. They only appear when a mouse, trackpad or keyboard has been used.
        </p>
        <ul className="settings-list">
          <li>
            <button type="button" className="settings-row" onClick={onOpenShortcutHelp}>
              <span>View Shortcuts</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </button>
          </li>
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'infoLogs') {
    return (
      <SettingsPageShell title="Info Logs" advanced onBack={() => setPage('advDebug')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-info-logs__hint">
          Captures meaningful app events automatically, even with Console Debug Logging off. Copy and paste into an
          email or message when reporting a problem.
        </p>
        <textarea
          readOnly
          className="settings-info-logs__textarea"
          value={logEntries.length > 0 ? formatLogBufferForExport() : 'No log entries captured yet.'}
          aria-label="Captured info log entries"
        />
        <div className="settings-info-logs__actions">
          <button type="button" className="settings-restore__btn" onClick={handleCopyLogs}>
            Copy to Clipboard
          </button>
          <button type="button" className="settings-restore__btn" onClick={clearLogBuffer}>
            Clear Logs
          </button>
        </div>
        {copyStatus === 'copied' && <span className="settings-restore__status">Copied to clipboard</span>}
        {copyStatus === 'error' && (
          <span className="settings-restore__status">Couldn't copy -- select the text above manually</span>
        )}
      </SettingsPageShell>
    );
  }

  // Settings > Advanced is just a menu of groups; each group is its own
  // drill-down page below. Order here is the order shown.
  if (page === 'advanced') {
    return (
      <SettingsPageShell title="Advanced" advanced onBack={() => setPage('root')} onDone={onClose} headerSlot={headerSlot}>
        <ul className="settings-list">
          {ADVANCED_GROUPS.map(({ page: groupPage, label }) => (
            <li key={groupPage}>
              <button type="button" className="settings-row" onClick={() => setPage(groupPage)}>
                <span>{label}</span>
                <ChevronRightIcon className="settings-row__chevron" />
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'advDial') {
    return (
      <SettingsPageShell title="BPM Dial" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <h3 className="settings-section-title">Look</h3>
        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Dial Tick Spacing</span>
            <span className="settings-slider-row__value">{dialTickSpacing.toFixed(2)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Even BPM</span>
            <span>Even MM</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={dialTickSpacing}
            onChange={(e) => onDialTickSpacingChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Dial tick spacing"
          />
        </div>

        <h3 className="settings-section-title">Position</h3>
        <LookSlider
          label="Space Above Dial"
          value={bpmRowDialOffset}
          display={bpmRowDialOffset === 0 ? 'Default' : `${bpmRowDialOffset > 0 ? '+' : ''}${bpmRowDialOffset}px`}
          range={{ min: BPM_ROW_DIAL_OFFSET_MIN, max: BPM_ROW_DIAL_OFFSET_MAX, step: 1 }}
          scale={['Tighter', 'Looser']}
          onChange={onBpmRowDialOffsetChange}
        />
        <p className="settings-hint">
          Moves the dial up or down under the BPM row: the gap between the -/+ pill and the top of the ring.
        </p>

        <LookSlider
          label="Space Below Dial"
          value={dialBottomSpace}
          display={dialBottomSpace === 0 ? 'Default' : `${dialBottomSpace > 0 ? '+' : ''}${dialBottomSpace}px`}
          range={{ min: DIAL_BOTTOM_SPACE_MIN, max: DIAL_BOTTOM_SPACE_MAX, step: 2 }}
          scale={['Lower (nearer the bottom)', 'Higher']}
          onChange={onDialBottomSpaceChange}
        />
        <p className="settings-hint">
          Moves the whole dial and BPM row toward the bottom of the screen or away from it; the animation area grows or
          shrinks to match. The volume and gear buttons stay in the corners on top of it. Portrait only.
        </p>

        <h3 className="settings-section-title">Drag &amp; Double-Tap</h3>
        <p className="settings-hint">
          Touching the dial never changes the BPM by itself: dragging anywhere on it turns the thumb by as much as
          your finger turns (times Drag Gain), and a double-tap jumps to the spot you tapped -- hold the second tap
          and drag to keep steering from there.
        </p>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Drag Gain</span>
            <span className="settings-slider-row__value">{dialDragGain.toFixed(1)}x</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Finer</span>
            <span>Faster</span>
          </div>
          <input
            type="range"
            min={DIAL_DRAG_GAIN_MIN}
            max={DIAL_DRAG_GAIN_MAX}
            step={DIAL_DRAG_GAIN_STEP}
            value={dialDragGain}
            onChange={(e) => onDialDragGainChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Drag gain"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Double-Tap Window</span>
            <span className="settings-slider-row__value">{dialDoubleTapGapMs}ms</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Fast reflex</span>
            <span>Slow & deliberate</span>
          </div>
          <input
            type="range"
            min={DOUBLE_TAP_GAP_MIN_MS}
            max={DOUBLE_TAP_GAP_MAX_MS}
            step={25}
            value={dialDoubleTapGapMs}
            onChange={(e) => onDialDoubleTapGapMsChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Double-tap window, in milliseconds"
          />
        </div>
        <p className="settings-hint">
          How long the second tap has to land within, after the first. Longer also keeps the ripple below visibly
          open longer (it uses the same window), trading fast double-tap reflexes for a slower, more deliberate
          "tap, wait, tap again" feel.
        </p>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Double-Tap Toast & Ripple</span>
          <button
            type="button"
            className={
              dialDoubleTapHints ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onDialDoubleTapHintsChange(!dialDoubleTapHints)}
            aria-pressed={dialDoubleTapHints}
            aria-label="Toggle the double-tap toast and ripple cue"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>
        <p className="settings-hint">
          After a single tap, a hole opens where you touched while a double-tap is still
          possible; if it closes with no second tap, the hole shrinks shut and fades out, and a "Double-tap sets
          BPM" toast shows on the first few single taps (a successful double-tap ends them and cancels the ripple
          instead -- so does any other tap or drag). Debug &gt; Restore Tip Counters brings the toast back.
        </p>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Double-Tap Snaps to M.M.</span>
          <button
            type="button"
            className={
              dialDoubleTapSnapMM ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onDialDoubleTapSnapMMChange(!dialDoubleTapSnapMM)}
            aria-pressed={dialDoubleTapSnapMM}
            aria-label="Toggle double-tap snapping to the nearest M.M. value"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>
        <p className="settings-hint">
          A double-tap lands on the M.M. tick nearest where you touched instead of the exact
          BPM under your finger, with a "Double-tap MM snap On" toast above where you tapped on the first 5 snaps
          (Debug &gt; Restore Tip Counters brings it back). Dragging on from there is unaffected.
        </p>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>No-Start Radius</span>
            <span className="settings-slider-row__value">{noStartRadius}px</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Off</span>
            <span>Larger</span>
          </div>
          <input
            type="range"
            min={NO_START_RADIUS_MIN}
            max={NO_START_RADIUS_MAX}
            step={NO_START_RADIUS_STEP}
            value={noStartRadius}
            onChange={(e) => onNoStartRadiusChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="No-start radius"
          />
        </div>
        <p className="settings-hint">
          A double-tap whose second tap lands inside this circle (around Tap) doesn't set the BPM, so a near-miss on
          Tap can't change the tempo. A plain touch or drag starts anywhere.
        </p>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Outer Start Radius</span>
            <span className="settings-slider-row__value">{dialOuterStartRadius}px</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Ring only</span>
            <span>Wider</span>
          </div>
          <input
            type="range"
            min={DIAL_OUTER_START_RADIUS_MIN}
            max={DIAL_OUTER_START_RADIUS_MAX}
            step={OUTER_START_RADIUS_STEP}
            value={dialOuterStartRadius}
            onChange={(e) => onDialOuterStartRadiusChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Outer start radius"
          />
        </div>
        <p className="settings-hint">
          How far from the dial's center a touch can start steering it (the yellow dotted circle in Debug Drag Overlay).
          Play/Stop, the -/+ rocker, the BPM number and Tap always win over a drag that starts under them.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'advTap') {
    return (
      <SettingsPageShell title="Tap Tempo" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          Once you've tapped enough, every tap sets the BPM from the gaps between your taps. A session ends when you
          stop tapping or press anything else.
        </p>
        <h3 className="settings-section-title">Algorithm</h3>
        <ul className="settings-list">
          {TAP_ALGORITHM_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onTapAlgorithmChange(key)}>
                <span>{label}</span>
                {tapAlgorithm === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
        {tapAlgorithm === 'average' ? (
          <>
            <LookSlider
              label="Average Of"
              value={tapAverageGaps}
              display={tapAverageGaps === 1 ? 'last gap' : `last ${tapAverageGaps} gaps`}
              range={TAP_AVERAGE_GAPS_RANGE}
              onChange={onTapAverageGapsChange}
            />
            <p className="settings-hint">
              The BPM follows the average of the last few gaps. More gaps is steadier; fewer follows a change of tempo
              sooner.
            </p>
          </>
        ) : (
          <>
            <LookSlider
              label="EMA Alpha"
              value={tapEmaAlpha}
              display={tapEmaAlpha.toFixed(2)}
              range={TAP_EMA_ALPHA_RANGE}
              onChange={onTapEmaAlphaChange}
            />
            <p className="settings-hint">
              An exponential moving average of every gap in the session: each new gap counts for this much, older ones
              fade out. Low is steadier; high follows each new tap more.
            </p>
          </>
        )}
        <LookSlider
          label="Minimum Taps"
          value={tapMinTaps}
          display={`${tapMinTaps} taps`}
          range={TAP_MIN_TAPS_RANGE}
          onChange={onTapMinTapsChange}
        />
        <p className="settings-hint">Taps before the BPM starts changing.</p>
        <LookSlider
          label="Timeout"
          value={tapTimeoutMs}
          display={`${tapTimeoutMs} ms`}
          range={TAP_TIMEOUT_MS_RANGE}
          onChange={onTapTimeoutMsChange}
        />
        <p className="settings-hint">
          How long without a tap ends the session.{' '}
          {tapTimeoutMs > 1500
            ? 'Every tempo down to 40 BPM can be tapped.'
            : `Tempos under ${Math.ceil(60000 / tapTimeoutMs)} BPM can't be tapped: the session ends between taps.`}
        </p>
        <LookSlider
          label="Active Tap Size"
          value={tapActiveSize}
          display={`${tapActiveSize}px`}
          range={TAP_ACTIVE_SIZE_RANGE}
          onChange={onTapActiveSizeChange}
        />
        <p className="settings-hint">The Tap button grows to this size while a session is active.</p>
      </SettingsPageShell>
    );
  }

  if (page === 'advStartStop') {
    const set = <K extends keyof PlayButtonLook>(key: K, value: PlayButtonLook[K]) =>
      onStartStopLookChange({ ...startStopLook, [key]: value });
    const R = PLAY_LOOK_RANGES;
    return (
      <SettingsPageShell title="Start/Stop Button" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <StartStopPreview look={startStopLook} side={startStopSide} />

        <LookSlider
          label="Button Size"
          value={startStopLook.size}
          display={`${startStopLook.size}px`}
          range={R.size}
          scale={['Smaller', 'Larger']}
          onChange={(v) => set('size', v)}
        />

        <LookToggle label="Strong Fill" on={startStopLook.strongFill} onChange={(v) => set('strongFill', v)} />
        <p className="settings-hint">
          Fills the button with the strong accent shade (darker in Light, brighter in Dark) so it clearly outranks
          -/+ and Tap.
        </p>

        <LookSlider
          label="Drop Below Row"
          value={startStopLook.drop}
          display={offOr(startStopLook.drop, `${startStopLook.drop}px`)}
          range={R.drop}
          scale={['In line', 'Lower']}
          onChange={(v) => set('drop', v)}
        />
        <p className="settings-hint">
          Sets Start/Stop lower than the BPM number and -/+. They rise to meet it (up to 14px, which puts the -/+ the
          same distance below Click/Count/Sub as Start/Stop is now) and the button drops the rest. The dial stays put.
        </p>

        <h3 className="settings-section-title">Ring</h3>
        <LookToggle label="Ring" on={startStopLook.ring} onChange={(v) => set('ring', v)} />
        <LookSlider
          label="Ring Thickness"
          value={startStopLook.ringWidth}
          display={`${startStopLook.ringWidth}px`}
          range={R.ringWidth}
          disabled={!startStopLook.ring}
          onChange={(v) => set('ringWidth', v)}
        />
        <LookSlider
          label="Ring Gap"
          value={startStopLook.ringGap}
          display={`${startStopLook.ringGap}px`}
          range={R.ringGap}
          disabled={!startStopLook.ring}
          onChange={(v) => set('ringGap', v)}
        />

        <h3 className="settings-section-title">Press</h3>
        <LookSlider
          label="Press Squish"
          value={startStopLook.pressSquish}
          display={offOr(startStopLook.pressSquish, `${startStopLook.pressSquish}%`)}
          range={R.pressSquish}
          scale={['Off', 'Squishier']}
          onChange={(v) => set('pressSquish', v)}
        />
        <p className="settings-hint">How much the button shrinks under your finger, on top of its small sink. Try it on the preview.</p>

        <div className="settings-restore">
          <button type="button" className="settings-restore__btn" onClick={() => onStartStopLookChange(DEFAULT_PLAY_LOOK)}>
            Reset Start/Stop Look
          </button>
        </div>
      </SettingsPageShell>
    );
  }

  if (page === 'advAnimations') {
    const setFrame = <K extends keyof AnimFrameLook>(key: K, value: AnimFrameLook[K]) =>
      onAnimFrameLookChange({ ...animFrameLook, [key]: value });
    const FR = FRAME_LOOK_RANGES;
    const shadowOff = animFrameLook.shadowDepth === 0;
    return (
      <SettingsPageShell title="Animations" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <LookToggle label="Animation Box" on={animFrameLook.box} onChange={(on) => setFrame('box', on)} />
        <p className="settings-hint">
          {animFrameLook.box
            ? 'On: the animation sits in its own bordered panel.'
            : "Off: the animation draws straight on the page's background. Turn it on for the frame's look settings."}
        </p>

        <h3 className="settings-section-title">Header Line</h3>
        <ul className="settings-list">
          {HEADER_LINE_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => setFrame('headerLine', key)}>
                <span>{label}</span>
                {animFrameLook.headerLine === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
        <p className="settings-hint">A thin line under the app name, in a shade of the Main area's Color.</p>

        {animFrameLook.box && (
          <>
          <h3 className="settings-section-title">Frame Border</h3>
          <ul className="settings-list">
            {FRAME_BORDER_OPTIONS.map(({ key, label }) => (
              <li key={key}>
                <button type="button" className="settings-row" onClick={() => setFrame('border', key)}>
                  <span>{label}</span>
                  {animFrameLook.border === key && <CheckIcon className="settings-row__check" />}
                </button>
              </li>
            ))}
          </ul>
          <p className="settings-hint">Grey and None aside, these are shades of the animation area's own Color.</p>

          <h3 className="settings-section-title">Light Mode Background</h3>
          <ul className="settings-list">
            {LIGHT_BG_OPTIONS.map(({ key, label }) => (
              <li key={key}>
                <button type="button" className="settings-row" onClick={() => setFrame('lightBg', key)}>
                  <span>{label}</span>
                  {animFrameLook.lightBg === key && <CheckIcon className="settings-row__check" />}
                </button>
              </li>
            ))}
          </ul>
          <p className="settings-hint">
            {LIGHT_BG_OPTIONS.find((o) => o.key === animFrameLook.lightBg)?.hint} The animation area in Light mode only; Dark
            always has a slight tint of the Color.
          </p>
          <LookSlider
            label="Grey Border Shade"
            value={animFrameLook.greyLevel}
            display={`${animFrameLook.greyLevel}%`}
            range={FR.greyLevel}
            scale={['Black', 'Very light grey']}
            disabled={animFrameLook.border !== 'grey'}
            onChange={(v) => setFrame('greyLevel', v)}
          />
          <LookSlider
            label="Corner Radius"
            value={animFrameLook.radius}
            display={`${animFrameLook.radius}px`}
            range={FR.radius}
            scale={['Square', 'Rounder']}
            onChange={(v) => setFrame('radius', v)}
          />

          <h3 className="settings-section-title">Frame Inner Shadow</h3>
          <LookSlider
            label="Shadow Depth"
            value={animFrameLook.shadowDepth}
            display={offOr(animFrameLook.shadowDepth, `${animFrameLook.shadowDepth}px`)}
            range={FR.shadowDepth}
            scale={['Off', 'Deeper']}
            onChange={(v) => setFrame('shadowDepth', v)}
          />
          <LookSlider
            label="Shadow Blur"
            value={animFrameLook.shadowBlur}
            display={`${animFrameLook.shadowBlur}px`}
            range={FR.shadowBlur}
            scale={['Sharp', 'Soft']}
            disabled={shadowOff}
            onChange={(v) => setFrame('shadowBlur', v)}
          />
          <LookSlider
            label="Shadow Strength"
            value={animFrameLook.shadowStrength}
            display={`${animFrameLook.shadowStrength}%`}
            range={FR.shadowStrength}
            scale={['Faint', 'Dark']}
            disabled={shadowOff}
            onChange={(v) => setFrame('shadowStrength', v)}
          />
          <LookSlider
            label="Light From"
            value={animFrameLook.lightAngle}
            display={lightAngleLabel(animFrameLook.lightAngle)}
            range={FR.lightAngle}
            scale={['Top', 'Clockwise']}
            disabled={shadowOff}
            onChange={(v) => setFrame('lightAngle', v)}
          />
          <p className="settings-hint">
            The shadow lies along the rim on the side the light comes from, so the panel looks set a little below the
            screen.
          </p>
          </>
        )}
        <div className="settings-restore">
          <button type="button" className="settings-restore__btn" onClick={() => onAnimFrameLookChange(DEFAULT_FRAME_LOOK)}>
            Reset Frame Look
          </button>
        </div>

        <h3 className="settings-section-title">Spinner Click Markers</h3>
        <ul className="settings-list">
          {SPINNER_MARKER_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                className="settings-row"
                onClick={() => onSpinnerLookChange({ ...spinnerLook, marker: key })}
              >
                <span>{label}</span>
                {spinnerLook.marker === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
        <LookToggle
          label="Vibrate"
          on={spinnerLook.vibrate}
          onChange={(on) => onSpinnerLookChange({ ...spinnerLook, vibrate: on })}
        />
        <p className="settings-hint">
          A marker shivers for a moment when the line flicks it, as if it made the sound.
        </p>

        <h3 className="settings-section-title">Spinner</h3>
        <LookToggle
          label="Light Subdivision Markers"
          on={spinnerLook.subFlash}
          onChange={(on) => onSpinnerLookChange({ ...spinnerLook, subFlash: on })}
        />
        <p className="settings-hint">A subdivision marker changes color as its click sounds.</p>
        <LookToggle
          label="Shadow Markers"
          on={spinnerLook.shadowDots}
          onChange={(on) => onSpinnerLookChange({ ...spinnerLook, shadowDots: on })}
        />
        <p className="settings-hint">
          Markers on the left half too (and at 6 o&rsquo;clock), where the line&rsquo;s other end is on each click.
        </p>
        {spinnerLook.shadowDots && (
          <>
            <LookToggle
              label="Solid Shadow Markers"
              on={spinnerLook.shadowSolid}
              onChange={(on) => onSpinnerLookChange({ ...spinnerLook, shadowSolid: on })}
            />
            <p className="settings-hint">On: the same as the right side&rsquo;s markers. Off: paler.</p>
          </>
        )}

        <h3 className="settings-section-title">Spinner Pointer</h3>
        <ul className="settings-list">
          {SPINNER_POINTER_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                className="settings-row"
                onClick={() => onSpinnerLookChange({ ...spinnerLook, pointer: key })}
              >
                <span>{label}</span>
                {spinnerLook.pointer === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
        <p className="settings-hint">
          Marks the line&rsquo;s active end, the one at the top when you press Play. With a pointer, only the markers it
          passes light up (and vibrate); with None, both ends do.
        </p>

        <h3 className="settings-section-title">Karaoke Beat Wrap</h3>
        <KaraokePicker
          options={KARAOKE_WRAP_OPTIONS}
          value={karaokeLook.wrap}
          onChange={(wrap) => onKaraokeLookChange({ ...karaokeLook, wrap })}
        />
        <p className="settings-hint">
          After the last syllable: the ball hops back to the heart, or the line scrolls left under the ball and the next
          beat slides in.
        </p>

        <h3 className="settings-section-title">Karaoke Swing Spacing</h3>
        <KaraokePicker
          options={KARAOKE_SWING_SPACING_OPTIONS}
          value={karaokeLook.swingSpacing}
          onChange={(swingSpacing) => onKaraokeLookChange({ ...karaokeLook, swingSpacing })}
        />
        <p className="settings-hint">
          With Swing on: syllables evenly spaced, or a long one given twice a short one&rsquo;s room.
        </p>

        <h3 className="settings-section-title">Karaoke Heart Pump</h3>
        <KaraokePicker
          options={KARAOKE_PUMP_OPTIONS}
          value={karaokeLook.pump}
          onChange={(pump) => onKaraokeLookChange({ ...karaokeLook, pump })}
        />

        <h3 className="settings-section-title">Karaoke</h3>
        <LookToggle
          label="Ball with Sub Off"
          on={karaokeLook.ballWithSubOff}
          onChange={(on) => onKaraokeLookChange({ ...karaokeLook, ballWithSubOff: on })}
        />
        <p className="settings-hint">With Sub off, the ball bounces on the heart every beat. Off: just the heart.</p>
        <LookToggle
          label="Light Syllables"
          on={karaokeLook.lightSyllables}
          onChange={(on) => onKaraokeLookChange({ ...karaokeLook, lightSyllables: on })}
        />
        <p className="settings-hint">Syllables still to come are dimmed, lighting up as the ball lands on each.</p>

        <h3 className="settings-section-title">Pendulum</h3>
        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Swing Width</span>
            <span className="settings-slider-row__value">{formatPercent(pendulumArcWidth)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Narrow</span>
            <span>Wide</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={pendulumArcWidth}
            onChange={(e) => onPendulumArcWidthChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Pendulum swing width"
          />
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Stop Fall-Back Threshold</span>
            <span className="settings-slider-row__value">{formatPercent(pendulumStopFallbackThreshold)}</span>
          </div>
          <div className="settings-slider-row__scale">
            <span>Always Finish Swing</span>
            <span>Always Fall Back</span>
          </div>
          <input
            type="range"
            min={SPACING_MIN}
            max={SPACING_MAX}
            step={SPACING_STEP}
            value={pendulumStopFallbackThreshold}
            onChange={(e) => onPendulumStopFallbackThresholdChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="Pendulum stop fall-back threshold"
          />
        </div>

      </SettingsPageShell>
    );
  }

  if (page === 'advBackup') {
    return (
      <SettingsPageShell title="Backup & Restore" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <BackupRestore current={persistedState} />
      </SettingsPageShell>
    );
  }

  if (page === 'advAudio') {
    return (
      <SettingsPageShell title="Audio" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <LookToggle label="Volume Pop-Up" on={volumePopup} onChange={onVolumePopupChange} />
        <p className="settings-hint">
          On: the speaker is a button that opens a vertical volume slider above it; tap anywhere else to close it.
          Off: the original always-visible slider.
        </p>
        {/* Tuning tool for balancing the sample Click Sounds by ear (see
            clickKits.ts). Applies live while the metronome is playing, and to
            the Click Sound picker's preview. Synth sounds are unaffected. */}
        {CLICK_ROLE_ROWS.map(({ role, label }) => (
          <div className="settings-slider-row" key={role}>
            <div className="settings-slider-row__header">
              <span>Click Level: {label}</span>
              <span className="settings-slider-row__value">{formatGainDb(clickRoleGainsDb[role])}</span>
            </div>
            <input
              type="range"
              min={CLICK_ROLE_GAIN_MIN_DB}
              max={CLICK_ROLE_GAIN_MAX_DB}
              step={CLICK_ROLE_GAIN_STEP_DB}
              value={clickRoleGainsDb[role]}
              onChange={(e) => onClickRoleGainDbChange(role, Number(e.target.value))}
              className="settings-slider"
              aria-label={`Click level, ${label}, sample Click Sounds`}
            />
          </div>
        ))}
      </SettingsPageShell>
    );
  }

  if (page === 'advFonts') {
    return (
      <SettingsPageShell title="Fonts & Header" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        {/* Font-testing tool -- see testFonts.ts's own comment on why this
            row (and the whole picker) is meant to go away once a final
            font is chosen. */}
        <ul className="settings-list">
          <li>
            <button type="button" className="settings-row" onClick={() => setPage('bpmFont')}>
              <span>BPM Font</span>
              <span className="settings-row__trailing">
                <span className="settings-row__value">{testFontByKey(bpmFontKey).label}</span>
                <ChevronRightIcon className="settings-row__chevron" />
              </span>
            </button>
          </li>
        </ul>

        <LookSlider
          label="BPM Number Weight"
          value={bpmNumberWeight}
          display={String(bpmNumberWeight)}
          range={{ min: BPM_NUMBER_WEIGHT_MIN, max: BPM_NUMBER_WEIGHT_MAX, step: 100 }}
          scale={['Light', 'Extra Bold']}
          onChange={onBpmNumberWeightChange}
        />
        <LookSlider
          label="BPM Number Size"
          value={bpmNumberSize}
          display={
            bpmNumberRenderedPx !== null && bpmNumberRenderedPx < bpmNumberSize - 0.5
              ? `${bpmNumberSize}px (fits ${Math.round(bpmNumberRenderedPx)})`
              : `${bpmNumberSize}px`
          }
          range={{ min: BPM_NUMBER_SIZE_MIN, max: BPM_NUMBER_SIZE_MAX, step: 2 }}
          scale={['Smaller', 'Larger']}
          onChange={onBpmNumberSizeChange}
        />
        <p className="settings-hint">
          The size you'd like. It's still capped so 3 digits fit on one line in the selected font; when the cap is
          holding it smaller, the size you actually get shows in brackets.
        </p>

        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>BPM Dial Font Size</span>
            <span className="settings-slider-row__value">{bpmDialFontSize}px</span>
          </div>
          <input
            type="range"
            min={BPM_DIAL_FONT_SIZE_MIN}
            max={BPM_DIAL_FONT_SIZE_MAX}
            step={BPM_DIAL_FONT_SIZE_STEP}
            value={bpmDialFontSize}
            onChange={(e) => onBpmDialFontSizeChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="BPM dial tick label font size"
          />
        </div>

        <p className="settings-hint">
          Tapping the app name at the top of the main screen cycles through the app name candidates. The list comes
          with each update.
        </p>
      </SettingsPageShell>
    );
  }

  if (page === 'advDebug') {
    return (
      <SettingsPageShell title="Debug" advanced onBack={() => setPage('advanced')} onDone={onClose} headerSlot={headerSlot}>
        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Debug Drag Overlay</span>
          <button
            type="button"
            className={
              dialDebugOverlay ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onDialDebugOverlayChange(!dialDebugOverlay)}
            aria-pressed={dialDebugOverlay}
            aria-label="Toggle dial debug drag overlay"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Queue Debug Overlay</span>
          <button
            type="button"
            className={
              queueDebugOverlay ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onQueueDebugOverlayChange(!queueDebugOverlay)}
            aria-pressed={queueDebugOverlay}
            aria-label="Toggle transition queue debug overlay"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <div className="settings-toggle-row">
          <span className="settings-toggle-row__label">Console Debug Logging</span>
          <button
            type="button"
            className={
              consoleLoggingEnabled ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'
            }
            onClick={() => onConsoleLoggingEnabledChange(!consoleLoggingEnabled)}
            aria-pressed={consoleLoggingEnabled}
            aria-label="Toggle console debug logging"
          >
            <span className="settings-toggle-knob" />
          </button>
        </div>

        <div className="settings-restore">
          <button type="button" className="settings-restore__btn" onClick={handleRestoreTipCounters}>
            Restore Tip Counters
          </button>
          {tipsRestoredJustNow && <span className="settings-restore__status">Tips will show again</span>}
        </div>
        <p className="settings-hint">
          Shows the one-time tips again -- "Double-tap sets BPM" and "Double-tap MM snap On" -- without changing any
          other setting.
        </p>

        <ul className="settings-list">
          <li>
            <button type="button" className="settings-row" onClick={() => setPage('infoLogs')}>
              <span>Info Logs</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </button>
          </li>
          {/* One page down from here (not a button on this page) so it can't
              be hit by accident while poking at the debug toggles above. */}
          <li>
            <button type="button" className="settings-row" onClick={() => setPage('restoreDefaults')}>
              <span>Restore Defaults</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </button>
          </li>
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'restoreDefaults') {
    return (
      <SettingsPageShell title="Restore Defaults" advanced onBack={() => setPage('advDebug')} onDone={onClose} headerSlot={headerSlot}>
        <p className="settings-hint">
          Resets every Advanced setting to its default: dial and tap tuning, animations, click levels, fonts, app
          name candidates and the debug switches. Your BPM, volume, Click Sound, Button Layout, Keyboard Shortcuts, Theme and Color
          aren't changed.
        </p>
        <div className="settings-restore">
          <button type="button" className="settings-restore__btn" onClick={handleRestoreDefaults}>
            Restore Defaults
          </button>
          {restoredJustNow && <span className="settings-restore__status">Restored to defaults</span>}
        </div>
      </SettingsPageShell>
    );
  }

  return (
    <SettingsPageShell title="Settings" onDone={onClose} headerSlot={headerSlot}>
      <ul className="settings-list">
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('clickSound')}>
            <span>Click Sound</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{clickKitLabel(clickKit)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('buttonLayout')}>
            <span>Button Layout</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{startStopSideLabel(startStopSide)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('animation')}>
            <span>Animation</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{animationLabel(animationKey)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('theme')}>
            <span>Theme</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{themeLabel(theme)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('color')}>
            <span>Color</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{colorLabel(hueTheme, separateAnimationHue, animationHue)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('keyboard')}>
            <span>Keyboard Shortcuts</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{keyboardShortcuts ? 'On' : 'Off'}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('advanced')}>
            <span>Advanced</span>
            <ChevronRightIcon className="settings-row__chevron" />
          </button>
        </li>
      </ul>

      <div className="settings-update">
        <button
          type="button"
          className="settings-update__btn"
          onClick={handleCheckForUpdate}
          disabled={updateCheckStatus === 'checking'}
          title={updateCheckTitle}
        >
          {updateCheckStatus === 'checking' ? 'Checking…' : 'Check for Updates'}
        </button>
        {updateCheckStatus === 'checked' && (
          <span className="settings-update__status">Checked -- new version will appear above if found</span>
        )}
        {updateCheckStatus === 'error' && <span className="settings-update__status">Couldn't check -- try again</span>}
      </div>

      <p className="settings-version">Build {__BUILD_SHA__}</p>
    </SettingsPageShell>
  );
}

interface SettingsPageShellProps {
  title: string;
  // Settings > Advanced and the pages under it (SheetHeader's advanced look).
  advanced?: boolean;
  // Omitted on the root page -- nothing to go back to there, so the header
  // just leaves that grid cell empty (see .sheet-header's own
  // fixed-width columns in Sheet.css) rather than rendering a
  // disabled/dead button.
  onBack?: () => void;
  // Always present -- "Done" (a checkmark, not a Save button: every
  // setting here already applies and persists in real time, see
  // MainScreen.tsx's own debounced-save effect) closes the whole sheet
  // from any page, not just back to the previous one.
  onDone: () => void;
  // Sheet.tsx's header slot DOM node -- see SettingsSheetProps' own comment.
  // Portaled into rather than rendered in-flow here so the header sits
  // outside the sheet's scrollable area entirely, immune to both normal
  // scroll and iOS Safari's rubber-band overscroll bounce.
  headerSlot: HTMLDivElement | null;
  children: ReactNode;
}

function SettingsPageShell({ title, advanced, onBack, onDone, headerSlot, children }: SettingsPageShellProps) {
  const pageRef = useRef<HTMLDivElement | null>(null);
  useTouchSliders(pageRef);
  return (
    <div className="settings-page" ref={pageRef}>
      <SheetHeader
        headerSlot={headerSlot}
        title={title}
        advanced={advanced}
        eyebrow={advanced && title !== 'Advanced' ? 'Advanced' : undefined}
        left={
          onBack && (
            <button type="button" className="sheet-header__btn" onClick={onBack} aria-label="Back">
              <BackArrowIcon className="sheet-header__icon" />
            </button>
          )
        }
        right={
          <button type="button" className="sheet-header__btn" onClick={onDone} aria-label="Done">
            <CheckIcon className="sheet-header__icon" />
          </button>
        }
      />
      {children}
    </div>
  );
}
