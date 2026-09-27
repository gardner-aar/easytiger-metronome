import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { useActivePattern } from '../audio/useActivePattern';
import { getAudioContext, resumeAudioContext } from '../audio/audioEngine';
import { setOutputDarken } from '../audio/outputBus';
import { preloadClickKits } from '../audio/sampleBank';
import { CLICK_KIT_KEYS, CLICK_KITS } from '../audio/clickKits';
import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { SoundMode } from '../audio/scheduler';
import { BPMDial, type DialDebugInfo } from '../bpm/BPMDial';
import { DialDebugPanel } from './DialDebugPanel';
import { BPMKeypadSheet } from '../bpm/BPMKeypadSheet';
import { useTapSession } from '../bpm/useTapSession';
import { useHoldToSkipMM } from '../bpm/useHoldToSkipMM';
import { adjacentMMTick, clampBpm } from '../bpm/constants';
import { COUNT_VALUES, SUBDIVISION_OPTIONS, subdivisionLabel } from '../clickConfig/options';
import { useKeyboardShortcuts } from '../keyboard/useKeyboardShortcuts';
import { ShortcutHelp } from '../keyboard/ShortcutHelp';
import { keysFor, type ShortcutId, type ShortcutScope } from '../keyboard/shortcuts';
import { ShortcutHintsContext } from '../keyboard/shortcutHints';
import { requestUpdateKey } from '../pwa/updateKey';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { animFrameLookProps } from './animFrameLook';
import { BoxDotsAnimation } from '../animation/BoxDotsAnimation';
import { OrbitAnimation } from '../animation/OrbitAnimation';
import { BeatCounter } from '../animation/BeatCounter';
import { useDownbeatFlash } from '../animation/useDownbeatFlash';
import type { DownbeatFlash } from '../animation/downbeatFlash';
import { ANIMATION_ORDER } from '../animation/animationList';
import { animFontByKey } from '../animation/animFonts';
import { MoreIcon } from '../components/icons';
import { PatternControlsRow } from '../patternControls/PatternControlsRow';
import { SettingsSheet, type SettingsEntryPage } from '../settings/SettingsSheet';
import { AppNamesModal } from '../settings/AppNamesModal';
import { applyHue, applyTheme, type HueTheme, type Theme } from '../settings/theme';
import {
  ADVANCED_DEFAULTS,
  loadPersistedState,
  savePersistedState,
  type AnimationKey,
  type PersistedAppState,
} from '../persistence/appState';
import { bpmNumberFitCqw, digitBoxEm, ensureTestFontLoaded, testFontByKey } from '../settings/testFonts';
import { nextAppHeaderName, resolveAppHeaderName } from '../settings/appHeaderNames';
import { Sheet } from '../sheet/Sheet';
import { BpmStepperRow } from './BpmStepperRow';
import { FooterRow } from './FooterRow';
import { usePendingTransition } from './usePendingTransition';
import { QueueDebugPanel } from './QueueDebugPanel';
import { useQueueLog } from './useQueueLog';
import { error as logError, isConsoleLoggingEnabled, setConsoleLoggingEnabled } from '../debug/log';
import './MainScreen.css';

const SAVE_DEBOUNCE_MS = 400;

// Below this horizontal distance (px), a pointer down/up on the Animation
// Area doesn't count as a swipe -- lets a stray tap/wobble pass through
// without switching animations.
const SWIPE_THRESHOLD_PX = 60;

// The header row's own tap-vs-swipe gestures (see onHeaderPointerUp): a
// plain tap cycles the app name, a rightward swipe (past SWIPE_THRESHOLD_PX,
// reused from the Animation Area's swipe below) is a shortcut straight to
// the App Name Candidates editor. Tried double-tap-for-the-shortcut first
// (2026-09-21) -- dropped because it forced every single tap to wait out a
// timeout to see whether a second tap was coming, before it could cycle;
// swipe doesn't share a prefix with a tap the way a first tap does with a
// double-tap, so there's nothing to disambiguate and a tap can cycle the
// instant it qualifies. How far a touch may drift and still count as "a
// tap" (rather than a swipe, or neither) is still needed either way.
const HEADER_TAP_MAX_TRAVEL_PX = 10;

// Swipe order for the Animation Area (see onAnimationPointerUp) is
// ANIMATION_ORDER (animationList.ts) -- swiping left advances, swiping right
// goes back, wrapping at either end.

// The volume keys' step -- coarser than VolumeSlider's own 1% arrow step,
// which is for fine positioning once the slider has focus.
const VOLUME_KEY_STEP = 0.05;

// How long a shortcut's toast (Click Sound, Theme) stays up.
const MODE_TOAST_MS = 1500;

// The Theme shortcut's cycle, in Settings > Theme's order and wording.
const THEME_ORDER: readonly Theme[] = ['light', 'dark', 'system'];
const THEME_LABELS: Record<Theme, string> = { light: 'Light', dark: 'Dark', system: 'System' };

// A mouse or trackpad is present (live: e.g. an iPad trackpad connecting).
function useFinePointer(): boolean {
  const query = '(hover: hover) and (pointer: fine)';
  const [fine, setFine] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setFine(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return fine;
}

// Next/previous entry in a list, wrapping at either end.
function cycle<T>(list: readonly T[], current: T, direction: 1 | -1): T {
  const i = list.indexOf(current);
  return list[(i + direction + list.length) % list.length];
}

export function MainScreen() {
  const [persisted] = useState(loadPersistedState);

  const [bpm, setBpm] = useState(persisted.bpm);
  const [animationKey, setAnimationKey] = useState<AnimationKey>(persisted.animationKey);
  const [volume, setVolume] = useState(persisted.volume);
  const [soundMode, setSoundMode] = useState<SoundMode>(persisted.soundMode);
  const [clickConfig, setClickConfig] = useState(persisted.clickConfig);
  const [drumGrooveKey, setDrumGrooveKey] = useState<DrumGrooveKey>(persisted.drumGrooveKey);
  const [theme, setTheme] = useState<Theme>(persisted.theme);
  const [hueTheme, setHueTheme] = useState<HueTheme>(persisted.hueTheme);
  const [separateAnimationHue, setSeparateAnimationHue] = useState(persisted.separateAnimationHue);
  const [animationHue, setAnimationHue] = useState<HueTheme>(persisted.animationHue);
  const [beatCounter, setBeatCounter] = useState(persisted.beatCounter);
  const [downbeatFlash, setDownbeatFlash] = useState<DownbeatFlash>(persisted.downbeatFlash);
  const [animCountFontKey, setAnimCountFontKey] = useState(persisted.animCountFontKey);
  const [tapAverageGaps, setTapAverageGaps] = useState(persisted.tapAverageGaps);
  const [tapMinTaps, setTapMinTaps] = useState(persisted.tapMinTaps);
  const [tapAlgorithm, setTapAlgorithm] = useState(persisted.tapAlgorithm);
  const [tapEmaAlpha, setTapEmaAlpha] = useState(persisted.tapEmaAlpha);
  const [tapTimeoutMs, setTapTimeoutMs] = useState(persisted.tapTimeoutMs);
  const [tapActiveSize, setTapActiveSize] = useState(persisted.tapActiveSize);
  const [dialTickSpacing, setDialTickSpacing] = useState(persisted.dialTickSpacing);
  const [noStartRadius, setNoStartRadius] = useState(persisted.noStartRadius);
  const [dialOuterStartRadius, setDialOuterStartRadius] = useState(persisted.dialOuterStartRadius);
  const [dialDoubleTapGapMs, setDialDoubleTapGapMs] = useState(persisted.dialDoubleTapGapMs);
  const [dialDoubleTapHints, setDialDoubleTapHints] = useState(persisted.dialDoubleTapHints);
  const [dialDoubleTapSnapMM, setDialDoubleTapSnapMM] = useState(persisted.dialDoubleTapSnapMM);
  const [dialSnapToastsShown, setDialSnapToastsShown] = useState(persisted.dialSnapToastsShown);
  const [dialDoubleTapHintsShown, setDialDoubleTapHintsShown] = useState(persisted.dialDoubleTapHintsShown);
  const [startStopLook, setStartStopLook] = useState(persisted.startStopLook);
  const [dialDragGain, setDialDragGain] = useState(persisted.dialDragGain);
  const [dialDebugOverlay, setDialDebugOverlay] = useState(persisted.dialDebugOverlay);
  const [queueDebugOverlay, setQueueDebugOverlay] = useState(persisted.queueDebugOverlay);
  const [volumePopup, setVolumePopup] = useState(persisted.volumePopup);
  const [pendulumArcWidth, setPendulumArcWidth] = useState(persisted.pendulumArcWidth);
  const [pendulumStopFallbackThreshold, setPendulumStopFallbackThreshold] = useState(
    persisted.pendulumStopFallbackThreshold,
  );
  const [beatBoxScale, setBeatBoxScale] = useState(persisted.beatBoxScale);
  const [animFrameLook, setAnimFrameLook] = useState(persisted.animFrameLook);
  const [clickRoleGainsDb, setClickRoleGainsDb] = useState(persisted.clickRoleGainsDb);
  const [darken, setDarken] = useState(persisted.darken);
  const [bpmFontKey, setBpmFontKey] = useState(persisted.bpmFontKey);
  const [bpmDialFontSize, setBpmDialFontSize] = useState(persisted.bpmDialFontSize);
  const [bpmNumberWeight, setBpmNumberWeight] = useState(persisted.bpmNumberWeight);
  const [bpmNumberSize, setBpmNumberSize] = useState(persisted.bpmNumberSize);
  const [bpmRowDialOffset, setBpmRowDialOffset] = useState(persisted.bpmRowDialOffset);
  const [dialBottomSpace, setDialBottomSpace] = useState(persisted.dialBottomSpace);
  const [startStopSide, setStartStopSide] = useState(persisted.startStopSide);
  const [appHeaderName, setAppHeaderName] = useState(persisted.appHeaderName);
  const [appHeaderNamesCsv, setAppHeaderNamesCsv] = useState(persisted.appHeaderNamesCsv);
  const [keyboardShortcuts, setKeyboardShortcuts] = useState(persisted.keyboardShortcuts);
  const [keyboardHints, setKeyboardHints] = useState(persisted.keyboardHints);
  const [keyboardSeen, setKeyboardSeen] = useState(persisted.keyboardSeen);
  const finePointer = useFinePointer();
  // Ephemeral, not persisted -- just the latest live reading while debugging.
  const [dialDebugInfo, setDialDebugInfo] = useState<DialDebugInfo | null>(null);

  // Console Debug Logging (Settings > Advanced) -- deliberately NOT part of
  // the persisted/debounced-save pipeline above (see src/debug/log.ts's own
  // comment): this local state exists only so the toggle pill re-renders;
  // the actual flag lives in src/debug/log.ts's own module-level cache +
  // dedicated localStorage key, read/written synchronously so every log
  // call site (including plain modules with no access to this component's
  // state) sees a toggle take effect on the very next call.
  const [consoleLoggingEnabled, setConsoleLoggingEnabledState] = useState(isConsoleLoggingEnabled);

  const [isSettingsSheetOpen, setSettingsSheetOpen] = useState(false);
  // The page the animation area's ⋯ button opens Settings to; null (every
  // other way in) reopens on whichever page was last showing.
  const [settingsInitialPage, setSettingsInitialPage] = useState<SettingsEntryPage | null>(null);
  function openSettings(page: SettingsEntryPage | null = null) {
    setSettingsInitialPage(page);
    setSettingsSheetOpen(true);
  }
  const [isKeypadOpen, setKeypadOpen] = useState(false);
  const keypadAnchorRef = useRef<HTMLElement | null>(null);
  // A digit key opens the keypad with that digit already typed.
  const [keypadInitialDigits, setKeypadInitialDigits] = useState('');
  const [isShortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  // AppNamesModal's own open state, owned here (not inside SettingsSheet) so
  // the header's swipe-right shortcut (see onHeaderPointerUp) can show just
  // the modal without also opening the whole Settings sheet underneath it --
  // the "get in, get out" quick-edit this shortcut is for. The Advanced >
  // Fonts & Header > App Name Candidates row opens the exact same modal
  // instance via onOpenAppNamesEditor below. Ephemeral, not persisted.
  const [appNamesEditorOpen, setAppNamesEditorOpen] = useState(false);

  // data-anim-hue on the animation area; unset, it follows the page's Color.
  const shownAnimationHue = separateAnimationHue ? animationHue : undefined;

  const {
    isPlaying,
    play,
    stop,
    setBpm: setEngineBpm,
    setVolume: setEngineVolume,
    setPattern,
    setClickKit,
    setClickRoleGainsDb: setEngineClickRoleGainsDb,
    setSoundMode: setEngineSoundMode,
    setGroove,
    getScheduler,
  } = useMetronomeEngine(bpm, volume);

  useEffect(() => {
    setEngineBpm(bpm);
  }, [bpm, setEngineBpm]);

  useEffect(() => {
    setEngineVolume(volume);
  }, [volume, setEngineVolume]);

  useEffect(() => {
    setEngineSoundMode(soundMode);
  }, [soundMode, setEngineSoundMode]);

  useEffect(() => {
    setPattern({ count: clickConfig.count, subdivision: clickConfig.subdivision, swing: clickConfig.swing });
    setClickKit(clickConfig.clickKit);
  }, [clickConfig, setPattern, setClickKit]);

  useEffect(() => {
    setEngineClickRoleGainsDb(clickRoleGainsDb);
  }, [clickRoleGainsDb, setEngineClickRoleGainsDb]);

  // The Filter (darken) setting softens everything the metronome plays (clicks
  // and drums) via the shared output chain -- see outputBus.ts. Not routed
  // through the scheduler: it's pure filtering downstream of the scheduled
  // sources, so it can never touch click timing.
  useEffect(() => {
    setOutputDarken(getAudioContext(), darken);
  }, [darken]);

  // Fetch + decode the sample Click-Kits once, shortly after mount, the
  // persisted kit first (see sampleBank.ts). Deliberately not awaited by
  // anything on the Play path: until a kit's buffers are ready the scheduler
  // plays the fallback synth instead (scheduleKitClick), so a slow or failed
  // load can never delay or break the click. The AudioContext already exists
  // by this point (the effects above create it via getScheduler()), and
  // decoding on a suspended context needs no gesture -- this never calls
  // resume(), which stays tied to each control's own tap handler. Deferred a
  // tick (setTimeout, not requestIdleCallback, which Safari lacks) so it
  // doesn't compete with first paint. Idempotent, so StrictMode's double
  // effect run costs nothing.
  useEffect(() => {
    const timer = setTimeout(() => {
      void preloadClickKits(getAudioContext(), persisted.clickConfig.clickKit);
    }, 0);
    return () => clearTimeout(timer);
  }, [persisted.clickConfig.clickKit]);

  useEffect(() => {
    setGroove(drumGrooveKey);
  }, [drumGrooveKey, setGroove]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    applyHue(hueTheme);
  }, [hueTheme]);

  // Font-testing tool (Settings > Advanced > BPM Font) -- see testFonts.ts.
  // Sets CSS custom properties directly rather than threading props down
  // into BpmStepperRow, since this is a temporary dev tool, not a permanent
  // part of the component's own API. --bpm-digit-min-width fixes each
  // digit's on-screen width regardless of the font's own (often
  // proportional) numeral metrics -- see BpmStepperRow.css's own comment.
  useEffect(() => {
    const font = testFontByKey(bpmFontKey);
    ensureTestFontLoaded(font);
    document.documentElement.style.setProperty('--bpm-font-family', font.cssFamily);
    document.documentElement.style.setProperty('--bpm-digit-min-width', `${digitBoxEm(font)}em`);
    document.documentElement.style.setProperty('--bpm-number-fit', `${bpmNumberFitCqw(font).toFixed(1)}cqw`);
  }, [bpmFontKey]);

  // Settings > Animation > Count Number Font (animFonts.ts) -- same
  // temporary-tool approach as the BPM font above.
  useEffect(() => {
    const font = animFontByKey(animCountFontKey);
    ensureTestFontLoaded(font);
    document.documentElement.style.setProperty('--anim-count-font', font.cssFamily);
  }, [animCountFontKey]);

  // Settings > Advanced > Fonts & Header > BPM Number Weight/Size -- same
  // direct-custom-property approach as the font above.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--bpm-number-weight', String(bpmNumberWeight));
    root.style.setProperty('--bpm-number-size', `${bpmNumberSize}px`);
  }, [bpmNumberWeight, bpmNumberSize]);

  // Settings > Advanced > BPM Dial > Space Above Dial.
  useEffect(() => {
    document.documentElement.style.setProperty('--bpm-row-dial-offset', `${bpmRowDialOffset}px`);
  }, [bpmRowDialOffset]);
  useEffect(() => {
    document.documentElement.style.setProperty('--dial-bottom-space', `${dialBottomSpace}px`);
  }, [dialBottomSpace]);

  // Settings > Advanced > BPM Dial Font Size -- the dial's own tick labels
  // (BPMDial.css) pick up --bpm-font-family above too, so both settings
  // together let the dial's numbers match the BPM display's font/size.
  useEffect(() => {
    document.documentElement.style.setProperty('--bpm-dial-font-size', `${bpmDialFontSize}px`);
  }, [bpmDialFontSize]);

  // Everything that's persisted, as one value: what the debounced save below
  // writes, and what Settings > Advanced > Backup & Restore exports.
  const persistedSnapshot: PersistedAppState = useMemo(
    () => ({
      bpm,
      animationKey,
      volume,
      soundMode,
      clickConfig,
      drumGrooveKey,
      theme,
      hueTheme,
      separateAnimationHue,
      animationHue,
      beatCounter,
      downbeatFlash,
      animCountFontKey,
      tapAverageGaps,
      tapMinTaps,
      tapAlgorithm,
      tapEmaAlpha,
      tapTimeoutMs,
      tapActiveSize,
      dialTickSpacing,
      noStartRadius,
      dialOuterStartRadius,
      dialDoubleTapGapMs,
      dialDoubleTapHints,
      dialDoubleTapSnapMM,
      dialSnapToastsShown,
      dialDoubleTapHintsShown,
      startStopLook,
      dialDragGain,
      dialDebugOverlay,
      queueDebugOverlay,
      volumePopup,
      pendulumArcWidth,
      pendulumStopFallbackThreshold,
      beatBoxScale,
      animFrameLook,
      clickRoleGainsDb,
      darken,
      bpmFontKey,
      bpmDialFontSize,
      bpmNumberWeight,
      bpmNumberSize,
      bpmRowDialOffset,
      dialBottomSpace,
      startStopSide,
      appHeaderName,
      appHeaderNamesCsv,
      keyboardShortcuts,
      keyboardHints,
      keyboardSeen,
    }),
    [
      bpm,
      animationKey,
      volume,
      soundMode,
      clickConfig,
      drumGrooveKey,
      theme,
      hueTheme,
      separateAnimationHue,
      animationHue,
      beatCounter,
      downbeatFlash,
      animCountFontKey,
      tapAverageGaps,
      tapMinTaps,
      tapAlgorithm,
      tapEmaAlpha,
      tapTimeoutMs,
      tapActiveSize,
      dialTickSpacing,
      noStartRadius,
      dialOuterStartRadius,
      dialDoubleTapGapMs,
      dialDoubleTapHints,
      dialDoubleTapSnapMM,
      dialSnapToastsShown,
      dialDoubleTapHintsShown,
      startStopLook,
      dialDragGain,
      dialDebugOverlay,
      queueDebugOverlay,
      volumePopup,
      pendulumArcWidth,
      pendulumStopFallbackThreshold,
      beatBoxScale,
      animFrameLook,
      clickRoleGainsDb,
      darken,
      bpmFontKey,
      bpmDialFontSize,
      bpmNumberWeight,
      bpmNumberSize,
      bpmRowDialOffset,
      dialBottomSpace,
      startStopSide,
      appHeaderName,
      appHeaderNamesCsv,
      keyboardShortcuts,
      keyboardHints,
      keyboardSeen,
    ],
  );

  // Debounced so rapid changes (dragging the BPM dial, dragging a slider)
  // don't hit localStorage's synchronous write on every frame.
  const isFirstSave = useRef(true);
  useEffect(() => {
    if (isFirstSave.current) {
      isFirstSave.current = false;
      return;
    }
    const timer = setTimeout(() => savePersistedState(persistedSnapshot), SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [persistedSnapshot]);

  async function handlePlayStop() {
    if (isPlaying) {
      stop();
    } else {
      // play() previously had no error handling anywhere in its call chain
      // -- any rejection (e.g. a genuinely unsupported browser, or an
      // AudioContext.resume() rejection) became a silent unhandled promise
      // rejection: no visible sign to the user beyond the button doing
      // nothing, and nothing in the console unless DevTools happened to
      // already be open. Logging it here turns that into a captured,
      // exportable Info Logs entry instead.
      try {
        await play();
      } catch (err) {
        logError('[MainScreen] play() failed', err);
      }
    }
  }

  function handleRestoreAdvancedDefaults() {
    setTapAverageGaps(ADVANCED_DEFAULTS.tapAverageGaps);
    setTapMinTaps(ADVANCED_DEFAULTS.tapMinTaps);
    setTapAlgorithm(ADVANCED_DEFAULTS.tapAlgorithm);
    setTapEmaAlpha(ADVANCED_DEFAULTS.tapEmaAlpha);
    setTapTimeoutMs(ADVANCED_DEFAULTS.tapTimeoutMs);
    setTapActiveSize(ADVANCED_DEFAULTS.tapActiveSize);
    setDialTickSpacing(ADVANCED_DEFAULTS.dialTickSpacing);
    setNoStartRadius(ADVANCED_DEFAULTS.noStartRadius);
    setDialOuterStartRadius(ADVANCED_DEFAULTS.dialOuterStartRadius);
    setDialDoubleTapGapMs(ADVANCED_DEFAULTS.dialDoubleTapGapMs);
    setDialDoubleTapHints(ADVANCED_DEFAULTS.dialDoubleTapHints);
    setDialDoubleTapSnapMM(ADVANCED_DEFAULTS.dialDoubleTapSnapMM);
    setDialSnapToastsShown(ADVANCED_DEFAULTS.dialSnapToastsShown);
    setDialDoubleTapHintsShown(ADVANCED_DEFAULTS.dialDoubleTapHintsShown);
    setStartStopLook(ADVANCED_DEFAULTS.startStopLook);
    setDialDragGain(ADVANCED_DEFAULTS.dialDragGain);
    setDialDebugOverlay(ADVANCED_DEFAULTS.dialDebugOverlay);
    setQueueDebugOverlay(ADVANCED_DEFAULTS.queueDebugOverlay);
    setVolumePopup(ADVANCED_DEFAULTS.volumePopup);
    setPendulumArcWidth(ADVANCED_DEFAULTS.pendulumArcWidth);
    setPendulumStopFallbackThreshold(ADVANCED_DEFAULTS.pendulumStopFallbackThreshold);
    setBeatBoxScale(ADVANCED_DEFAULTS.beatBoxScale);
    setAnimFrameLook(ADVANCED_DEFAULTS.animFrameLook);
    setClickRoleGainsDb({ ...ADVANCED_DEFAULTS.clickRoleGainsDb });
    setBpmFontKey(ADVANCED_DEFAULTS.bpmFontKey);
    setBpmDialFontSize(ADVANCED_DEFAULTS.bpmDialFontSize);
    setBpmNumberWeight(ADVANCED_DEFAULTS.bpmNumberWeight);
    setBpmNumberSize(ADVANCED_DEFAULTS.bpmNumberSize);
    setBpmRowDialOffset(ADVANCED_DEFAULTS.bpmRowDialOffset);
    setDialBottomSpace(ADVANCED_DEFAULTS.dialBottomSpace);
    setAppHeaderName(ADVANCED_DEFAULTS.appHeaderName);
    setAppHeaderNamesCsv(ADVANCED_DEFAULTS.appHeaderNamesCsv);
    // Not part of ADVANCED_DEFAULTS/PersistedAppState (see the state
    // declaration above) -- reset directly for consistency with every other
    // Advanced toggle this button resets.
    handleConsoleLoggingEnabledChange(false);
  }

  function handleConsoleLoggingEnabledChange(next: boolean) {
    setConsoleLoggingEnabled(next);
    setConsoleLoggingEnabledState(next);
  }

  // The header row's own gesture handling: a single tap steps to the next
  // name in the cycle (the primary name, then the App Name Candidates typed
  // in Settings > Advanced > Fonts & Header -- see appHeaderNames.ts),
  // firing the instant it qualifies -- there's no double-tap here anymore to
  // disambiguate against (see the swipe-right branch below), so unlike the
  // dropped double-tap design this never has to wait out a timeout first. A
  // rightward swipe instead opens the App Name Candidates editor directly
  // (AppNamesModal, owned by this component -- see appNamesEditorOpen above)
  // -- a shortcut for the same row in Settings, which stays in place either
  // way. Deliberately not the BPM dial's gesture machinery
  // (relativeDrag.ts), which also has to handle a hold-and-drag continuation
  // that doesn't apply here.
  const headerRef = useRef<HTMLButtonElement | null>(null);
  const headerTapStartRef = useRef<{ x: number; y: number } | null>(null);

  // A double-tap isn't a gesture here anymore, but iOS Safari's own native
  // double-tap-to-zoom detection operates on raw touches regardless of what
  // our own JS does with them -- two quick taps to cycle twice could still
  // trigger it without this guard. Same fix as the BPM dial cluster's
  // identical guard (BPMDial.tsx) for the same problem there ("iOS Safari
  // zoom on double-tap-and-hold kept appearing despite touch-action: none"):
  // a non-passive native touchstart listener that preventDefault()s (React's
  // own touchstart is passive, so this can't be done as a normal prop), plus
  // cancelling gesturestart/gesturechange. No interactive-target exemption
  // needed here, unlike the dial cluster -- the whole button is the gesture
  // surface.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const preventDefault = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', preventDefault, { passive: false });
    el.addEventListener('gesturestart', preventDefault);
    el.addEventListener('gesturechange', preventDefault);
    return () => {
      el.removeEventListener('touchstart', preventDefault);
      el.removeEventListener('gesturestart', preventDefault);
      el.removeEventListener('gesturechange', preventDefault);
    };
  }, []);

  function onHeaderPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    headerTapStartRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some pointer types (e.g. synthetic events in tests) can't be
      // captured -- the gesture still works from plain down/up coordinates.
    }
  }

  function onHeaderPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const start = headerTapStartRef.current;
    headerTapStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (dx >= SWIPE_THRESHOLD_PX && dx > Math.abs(dy)) {
      // A rightward swipe: jump straight to the editor. Leftward swipes are
      // deliberately unassigned (only one direction is a shortcut here,
      // unlike the Animation Area's swipe below, which uses both).
      setAppNamesEditorOpen(true);
      return;
    }

    if (Math.hypot(dx, dy) > HEADER_TAP_MAX_TRAVEL_PX) {
      // Drifted too far to be a clean tap, but never cleared the swipe
      // threshold either (a stray wobble) -- ignore it.
      return;
    }

    // A clean tap: cycle immediately.
    setAppHeaderName((prev) => nextAppHeaderName(prev, appHeaderNamesCsv));
  }

  function onHeaderPointerCancel() {
    headerTapStartRef.current = null;
  }

  // Swipe left/right on the Animation Area to switch animations. Deliberately
  // the simplest possible gesture handling: track only the down/up points
  // (no per-move drag-following, no crossfade) so the old animation's rAF
  // loop unmounts and the new one mounts on the same frame, with the two
  // never running -- or being drawn -- at once.
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Shared by the swipe gesture below and the animation keyboard shortcuts
  // -- same wraparound stepping either way.
  function stepAnimation(direction: 1 | -1) {
    setAnimationKey((prev) => {
      const currentIndex = ANIMATION_ORDER.indexOf(prev);
      const nextIndex = (currentIndex + direction + ANIMATION_ORDER.length) % ANIMATION_ORDER.length;
      return ANIMATION_ORDER[nextIndex];
    });
  }

  function onAnimationPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    // A press on a button inside the area (the stopped-state chevrons) is
    // that button's, not a swipe. Capturing it here sent a mouse's pointerup
    // -- and so its click -- to this div instead, so the chevrons did nothing
    // with a mouse (touch still worked).
    if ((e.target as Element).closest('button')) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some pointer types (e.g. synthetic events in tests) can't be
      // captured -- the swipe still works via plain down/up coordinates.
    }
  }

  function onAnimationPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
    stepAnimation(dx < 0 ? 1 : -1);
  }

  function onAnimationPointerCancel() {
    swipeStartRef.current = null;
  }

  // Owned here, not inside BpmStepperRow, because BPMDial also needs
  // isHolding/skipPulseId (to color the ring while a hold is repeating, and
  // flash it on each individual skip -- see BPMDial's own stepperHoldActive/
  // stepperSkipPulseId prop comments) and the two are siblings under this
  // component, not parent/child.
  const {
    startHold,
    clearHold,
    isHolding: stepperHoldActive,
    skipPulseId: stepperSkipPulseId,
  } = useHoldToSkipMM(bpm, setBpm);

  // The dial's Tap button (see useTapSession.ts): from the Minimum Taps'th
  // tap on, each tap sets the live BPM, and any other control ends the session.
  const {
    state: tapSession,
    tap,
    endSession: endTapSession,
    tapButtonRef,
  } = useTapSession({
    config: {
      algorithm: tapAlgorithm,
      averageGaps: tapAverageGaps,
      minTaps: tapMinTaps,
      emaAlpha: tapEmaAlpha,
      timeoutMs: tapTimeoutMs,
    },
    volume,
    setBpm,
  });

  // Feedback above the Click/Drums button for shortcut changes with no other
  // clear trace on screen (Click Sound, Theme).
  const [modeToast, setModeToast] = useState<{ id: number; text: string } | null>(null);
  const modeToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  function showModeToast(text: string) {
    setModeToast((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
    if (modeToastTimerRef.current !== null) clearTimeout(modeToastTimerRef.current);
    modeToastTimerRef.current = setTimeout(() => setModeToast(null), MODE_TOAST_MS);
  }
  useEffect(
    () => () => {
      if (modeToastTimerRef.current !== null) clearTimeout(modeToastTimerRef.current);
    },
    [],
  );

  function openKeypad(anchor: HTMLElement | null, initialDigits: string) {
    keypadAnchorRef.current = anchor;
    setKeypadInitialDigits(initialDigits);
    setKeypadOpen(true);
  }

  // Keyboard shortcuts (docs/keyboard-shortcuts-spec.md; bindings and scopes
  // in keyboard/shortcuts.ts). Every action goes through the same setters
  // the on-screen controls use, so queued pattern changes, Stop's reset and
  // the rest behave exactly as they do for a tap.
  const shortcutScope: ShortcutScope = isShortcutHelpOpen
    ? 'help'
    : appNamesEditorOpen
      ? 'modal'
      : isKeypadOpen
        ? 'keypad'
        : isSettingsSheetOpen
          ? 'sheet'
          : 'main';

  function handleShortcut(id: ShortcutId, e: KeyboardEvent) {
    // Like any other control, a shortcut ends a tap session -- except Tap.
    if (id !== 'tap') endTapSession();
    switch (id) {
      case 'playStop':
        // play() resumes the AudioContext synchronously inside this keydown.
        void handlePlayStop();
        break;
      case 'tap': {
        // e.timeStamp is when the key went down, on performance.now()'s
        // clock; fall back if a browser ever reports something else.
        const at = Math.abs(performance.now() - e.timeStamp) < 1000 ? e.timeStamp : undefined;
        tap(at);
        void resumeAudioContext();
        break;
      }
      case 'escape':
        // Settings handles its own Esc (back a page, then close).
        if (isShortcutHelpOpen) setShortcutHelpOpen(false);
        break;
      case 'bpmUp':
        setBpm((b) => clampBpm(b + 1));
        break;
      case 'bpmDown':
        setBpm((b) => clampBpm(b - 1));
        break;
      case 'mmNext':
        setBpm((b) => adjacentMMTick(b, 1));
        break;
      case 'mmPrev':
        setBpm((b) => adjacentMMTick(b, -1));
        break;
      case 'keypadDigit':
        openKeypad(document.querySelector<HTMLElement>('.bpm-row__value-btn'), e.key);
        break;
      case 'keypadOpen':
        openKeypad(document.querySelector<HTMLElement>('.bpm-row__value-btn'), '');
        break;
      case 'soundMode':
        setSoundMode(soundMode === 'click' ? 'drums' : 'click');
        break;
      case 'countNext':
      case 'countPrev':
        if (soundMode !== 'click') break;
        setClickConfig({
          ...clickConfig,
          count: cycle(COUNT_VALUES, clickConfig.count, id === 'countNext' ? 1 : -1),
        });
        break;
      case 'subNext':
      case 'subPrev': {
        if (soundMode !== 'click') break;
        const labels = SUBDIVISION_OPTIONS.map((o) => o.label);
        const next = cycle(
          labels,
          subdivisionLabel(clickConfig.subdivision, clickConfig.swing),
          id === 'subNext' ? 1 : -1,
        );
        const option = SUBDIVISION_OPTIONS.find((o) => o.label === next)!;
        setClickConfig({ ...clickConfig, subdivision: option.subdivision, swing: option.swing });
        break;
      }
      case 'grooveNext':
      case 'groovePrev':
        if (soundMode !== 'drums') break;
        setDrumGrooveKey(cycle(DRUM_GROOVE_ORDER, drumGrooveKey, id === 'grooveNext' ? 1 : -1));
        break;
      case 'volumeUp':
      case 'volumeDown': {
        const step = id === 'volumeUp' ? VOLUME_KEY_STEP : -VOLUME_KEY_STEP;
        setVolume((v) => Math.round(Math.min(1, Math.max(0, v + step)) * 100) / 100);
        break;
      }
      case 'kitNext':
      case 'kitPrev': {
        // Click mode only, like Count/Sub: drums don't use the Click Sound.
        if (soundMode !== 'click') break;
        const kit = cycle(CLICK_KIT_KEYS, clickConfig.clickKit, id === 'kitNext' ? 1 : -1);
        setClickConfig({ ...clickConfig, clickKit: kit });
        showModeToast(`Click Sound: ${CLICK_KITS[kit].label}`);
        break;
      }
      case 'animNext':
        stepAnimation(1);
        break;
      case 'animPrev':
        stepAnimation(-1);
        break;
      case 'themeNext':
      case 'themePrev': {
        const next = cycle(THEME_ORDER, theme, id === 'themeNext' ? 1 : -1);
        setTheme(next);
        // Always shown: Dark -> System on a dark OS changes nothing visible.
        showModeToast(`Theme: ${THEME_LABELS[next]}`);
        break;
      }
      case 'help':
        setShortcutHelpOpen((open) => !open);
        break;
      case 'settings':
        openSettings();
        break;
      case 'appUpdate':
        requestUpdateKey();
        break;
    }
  }

  useKeyboardShortcuts({ enabled: keyboardShortcuts, scope: shortcutScope, onShortcut: handleShortcut });

  // Shortcut hints (the "? Shortcuts" chip and key names in tooltips) only
  // where a keyboard is likely: a mouse/trackpad, or a real keypress seen
  // at some point (remembered, so an iPad with a keyboard keeps its hints).
  // A keypress in a text field doesn't count -- that's the on-screen keyboard.
  useEffect(() => {
    if (keyboardSeen) return;
    function onKeyDown(e: KeyboardEvent) {
      const t = e.target;
      const typing =
        t instanceof HTMLTextAreaElement ||
        (t instanceof HTMLInputElement && t.type !== 'range') ||
        (t instanceof HTMLElement && t.isContentEditable);
      if (e.isTrusted && !typing) setKeyboardSeen(true);
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [keyboardSeen]);
  const hintsActive = keyboardShortcuts && keyboardHints && (finePointer || keyboardSeen);
  const hintTitle = (label: string, ...ids: ShortcutId[]) =>
    hintsActive ? `${label} (${keysFor(...ids)})` : undefined;

  // What's currently *selected* -- in 'drums' mode the Click Config
  // Sheet's count/subdivision/swing aren't in effect, the selected
  // Groove's are (see scheduler.ts). This is the "requested" pattern, not
  // necessarily what's actually sounding yet -- see gatedPattern below.
  const liveGroove = DRUM_GROOVES[drumGrooveKey];
  const liveCount = soundMode === 'drums' ? liveGroove.count : clickConfig.count;
  const liveSubdivision = soundMode === 'drums' ? liveGroove.subdivision : clickConfig.subdivision;
  const liveSwing = soundMode === 'drums' ? liveGroove.swing : clickConfig.swing;

  // What the animations should actually render -- while playing, a queued
  // Count/Subdivision/Swing/Groove/Mode change only shows up here once the
  // audio itself catches up (see docs/spec-transitions.md and
  // useActivePattern). While stopped this just mirrors the live values
  // above immediately.
  const gatedPattern = useActivePattern(getScheduler, isPlaying, {
    count: liveCount,
    subdivision: liveSubdivision,
    swing: liveSwing,
  });

  const pendingTransition = usePendingTransition(getScheduler, isPlaying);

  // Settings > Animation > Flash Downbeat, written straight onto the frame.
  const animFrameRef = useRef<HTMLDivElement | null>(null);
  useDownbeatFlash(animFrameRef, getScheduler, isPlaying, downbeatFlash);
  const queueLog = useQueueLog(getScheduler, queueDebugOverlay);

  return (
    <ShortcutHintsContext value={hintsActive}>
    <div className="main-screen" data-hand={startStopSide}>
      {/* Left-aligned so its own left edge lines up with the frame's left
          border below (both come from this same 16px), in the BPM Font
          picker's font and the BPM display's own text color -- see
          MainScreen.css. A button, not static text: tapping it cycles
          through whichever App Name Candidates (Settings > Advanced > Fonts &
          Header) are in the candidates list, and swiping it right jumps
          straight to that editor instead -- see appHeaderNames.ts and
          onHeaderPointerUp above. */}
      <div className="main-screen__header">
      <button
        ref={headerRef}
        type="button"
        className="main-screen__header-row"
        onPointerDown={onHeaderPointerDown}
        onPointerUp={onHeaderPointerUp}
        onPointerCancel={onHeaderPointerCancel}
        aria-label="App name -- tap to cycle, swipe right to edit candidates"
      >
        {resolveAppHeaderName(appHeaderName, appHeaderNamesCsv)}
      </button>
      {/* Where a keyboard is likely (hintsActive): a way to find the
          shortcut list without knowing about `?`. */}
      {hintsActive && (
        <button
          type="button"
          className="main-screen__shortcuts-chip"
          onClick={() => setShortcutHelpOpen(true)}
          title={hintTitle('Keyboard shortcuts', 'help')}
        >
          <kbd className="main-screen__shortcuts-chip-key">?</kbd> Shortcuts
        </button>
      )}
      </div>

      <div
        className="main-screen__animation"
        onPointerDown={onAnimationPointerDown}
        onPointerUp={onAnimationPointerUp}
        onPointerCancel={onAnimationPointerCancel}
      >
        <div
          ref={animFrameRef}
          className="main-screen__animation-frame"
          data-anim-hue={shownAnimationHue}
          data-flash-style={downbeatFlash}
          {...animFrameLookProps(animFrameLook)}
        >
          {beatCounter && (
            <BeatCounter
              isPlaying={isPlaying}
              getScheduler={getScheduler}
              count={gatedPattern.count}
              subdivision={gatedPattern.subdivision}
            />
          )}
          {/* The animation gets whatever the Beat Counter leaves; each one
              re-fits itself to it (useAnimView's ResizeObserver). */}
          <div className="main-screen__animation-stage">
          {animationKey === 'boxDots' ? (
            <BoxDotsAnimation
              isPlaying={isPlaying}
              getScheduler={getScheduler}
              count={gatedPattern.count}
              subdivision={gatedPattern.subdivision}
              swing={gatedPattern.swing}
              beatBoxScale={beatBoxScale}
            />
          ) : animationKey === 'orbit' ? (
            <OrbitAnimation
              isPlaying={isPlaying}
              getScheduler={getScheduler}
              count={gatedPattern.count}
              subdivision={gatedPattern.subdivision}
              swing={gatedPattern.swing}
            />
          ) : (
            <PendulumAnimation
              isPlaying={isPlaying}
              getScheduler={getScheduler}
              arcWidthFraction={pendulumArcWidth}
              stopFallbackThreshold={pendulumStopFallbackThreshold}
            />
          )}
          </div>

          <button
            type="button"
            className="main-screen__anim-more"
            onClick={() => openSettings('animation')}
            aria-label="Animation settings"
          >
            <MoreIcon className="main-screen__anim-more-icon" />
          </button>

          {/* Inside the frame, not a separate row above the dial cluster --
              the conventional placement for carousel/swipe page dots is
              overlaid on the content they're paging through, not floating
              in a strip outside it. */}
          <div className="main-screen__dots">
            {ANIMATION_ORDER.map((key) => (
              <span
                key={key}
                className={key === animationKey ? 'main-screen__dot main-screen__dot--active' : 'main-screen__dot'}
              />
            ))}
          </div>
        </div>
        {dialDebugOverlay && <DialDebugPanel info={dialDebugInfo} />}
        {queueDebugOverlay && <QueueDebugPanel log={queueLog} bpm={bpm} />}
      </div>

      <PatternControlsRow
        soundMode={soundMode}
        onSoundModeChange={setSoundMode}
        clickConfig={clickConfig}
        onClickConfigChange={setClickConfig}
        drumGrooveKey={drumGrooveKey}
        onDrumGrooveChange={setDrumGrooveKey}
        pending={pendingTransition}
        getScheduler={getScheduler}
        modeToast={modeToast}
      />

      {/* BPMDial renders the .main-screen__dial-cluster surface itself (it owns
          the gesture handlers), with the BPM row above the ring inside it so
          a drag can start anywhere in the cluster but never over these controls. */}
      <BPMDial
        bpm={bpm}
        onChange={setBpm}
        tapSession={tapSession}
        tapActiveSize={tapActiveSize}
        onTap={tap}
        tapButtonRef={tapButtonRef}
        dialTickSpacing={dialTickSpacing}
        noStartRadius={noStartRadius}
        outerStartRadius={dialOuterStartRadius}
        doubleTapGapMs={dialDoubleTapGapMs}
        doubleTapHints={dialDoubleTapHints}
        doubleTapSnapMM={dialDoubleTapSnapMM}
        snapToastsShown={dialSnapToastsShown}
        onSnapToastsShownChange={setDialSnapToastsShown}
        doubleTapHintsShown={dialDoubleTapHintsShown}
        onDoubleTapHintsShownChange={setDialDoubleTapHintsShown}
        dragGain={dialDragGain}
        stepperHoldActive={stepperHoldActive}
        stepperSkipPulseId={stepperSkipPulseId}
        debugOverlay={dialDebugOverlay}
        onDebugInfoChange={dialDebugOverlay ? setDialDebugInfo : undefined}
        topRow={
          <BpmStepperRow
            bpm={bpm}
            onChange={setBpm}
            onOpenKeypad={(anchor) => openKeypad(anchor, '')}
            startHold={startHold}
            clearHold={clearHold}
            isPlaying={isPlaying}
            onPlayStop={handlePlayStop}
            debugOverlay={dialDebugOverlay}
            startStopSide={startStopSide}
            startStopLook={startStopLook}
          />
        }
      />

      <FooterRow
        volume={volume}
        onVolumeChange={setVolume}
        onOpenSettings={() => openSettings()}
        volumePopup={volumePopup}
        debugOverlay={dialDebugOverlay}
      />

      <Sheet isOpen={isSettingsSheetOpen} onClose={() => setSettingsSheetOpen(false)}>
        {(headerSlot) => (
          <SettingsSheet
            onClose={() => setSettingsSheetOpen(false)}
            headerSlot={headerSlot}
            isOpen={isSettingsSheetOpen}
            initialPage={settingsInitialPage}
            animationKey={animationKey}
            onAnimationKeyChange={setAnimationKey}
            beatCounter={beatCounter}
            onBeatCounterChange={setBeatCounter}
            downbeatFlash={downbeatFlash}
            onDownbeatFlashChange={setDownbeatFlash}
            animCountFontKey={animCountFontKey}
            onAnimCountFontKeyChange={setAnimCountFontKey}
            isPlaying={isPlaying}
            volume={volume}
            clickKit={clickConfig.clickKit}
            onClickKitChange={(clickKit) => setClickConfig({ ...clickConfig, clickKit })}
            darken={darken}
            onDarkenChange={setDarken}
            theme={theme}
            onThemeChange={setTheme}
            hueTheme={hueTheme}
            onHueThemeChange={setHueTheme}
            separateAnimationHue={separateAnimationHue}
            onSeparateAnimationHueChange={setSeparateAnimationHue}
            animationHue={animationHue}
            onAnimationHueChange={setAnimationHue}
            tapAverageGaps={tapAverageGaps}
            onTapAverageGapsChange={setTapAverageGaps}
            tapMinTaps={tapMinTaps}
            onTapMinTapsChange={setTapMinTaps}
            tapAlgorithm={tapAlgorithm}
            onTapAlgorithmChange={setTapAlgorithm}
            tapEmaAlpha={tapEmaAlpha}
            onTapEmaAlphaChange={setTapEmaAlpha}
            tapTimeoutMs={tapTimeoutMs}
            onTapTimeoutMsChange={setTapTimeoutMs}
            tapActiveSize={tapActiveSize}
            onTapActiveSizeChange={setTapActiveSize}
            dialTickSpacing={dialTickSpacing}
            onDialTickSpacingChange={setDialTickSpacing}
            noStartRadius={noStartRadius}
            onNoStartRadiusChange={setNoStartRadius}
            dialOuterStartRadius={dialOuterStartRadius}
            onDialOuterStartRadiusChange={setDialOuterStartRadius}
            dialDoubleTapGapMs={dialDoubleTapGapMs}
            onDialDoubleTapGapMsChange={setDialDoubleTapGapMs}
            dialDoubleTapHints={dialDoubleTapHints}
            dialDoubleTapSnapMM={dialDoubleTapSnapMM}
            onDialDoubleTapSnapMMChange={setDialDoubleTapSnapMM}
            onDialDoubleTapHintsChange={setDialDoubleTapHints}
            startStopLook={startStopLook}
            onStartStopLookChange={setStartStopLook}
            dialDragGain={dialDragGain}
            onDialDragGainChange={setDialDragGain}
            dialDebugOverlay={dialDebugOverlay}
            onDialDebugOverlayChange={setDialDebugOverlay}
            queueDebugOverlay={queueDebugOverlay}
            volumePopup={volumePopup}
            onVolumePopupChange={setVolumePopup}
            onQueueDebugOverlayChange={setQueueDebugOverlay}
            pendulumArcWidth={pendulumArcWidth}
            onPendulumArcWidthChange={setPendulumArcWidth}
            pendulumStopFallbackThreshold={pendulumStopFallbackThreshold}
            onPendulumStopFallbackThresholdChange={setPendulumStopFallbackThreshold}
            beatBoxScale={beatBoxScale}
            onBeatBoxScaleChange={setBeatBoxScale}
            animFrameLook={animFrameLook}
            onAnimFrameLookChange={setAnimFrameLook}
            persistedState={persistedSnapshot}
            clickRoleGainsDb={clickRoleGainsDb}
            onClickRoleGainDbChange={(role, db) => setClickRoleGainsDb((gains) => ({ ...gains, [role]: db }))}
            startStopSide={startStopSide}
            onStartStopSideChange={setStartStopSide}
            keyboardShortcuts={keyboardShortcuts}
            onKeyboardShortcutsChange={setKeyboardShortcuts}
            onOpenShortcutHelp={() => setShortcutHelpOpen(true)}
            keyboardHints={keyboardHints}
            onKeyboardHintsChange={setKeyboardHints}
            bpmFontKey={bpmFontKey}
            onBpmFontKeyChange={setBpmFontKey}
            bpmDialFontSize={bpmDialFontSize}
            onBpmDialFontSizeChange={setBpmDialFontSize}
            bpmNumberWeight={bpmNumberWeight}
            onBpmNumberWeightChange={setBpmNumberWeight}
            bpmNumberSize={bpmNumberSize}
            onBpmNumberSizeChange={setBpmNumberSize}
            bpmRowDialOffset={bpmRowDialOffset}
            onBpmRowDialOffsetChange={setBpmRowDialOffset}
            dialBottomSpace={dialBottomSpace}
            onDialBottomSpaceChange={setDialBottomSpace}
            appHeaderNamesCsv={appHeaderNamesCsv}
            onOpenAppNamesEditor={() => setAppNamesEditorOpen(true)}
            consoleLoggingEnabled={consoleLoggingEnabled}
            onConsoleLoggingEnabledChange={handleConsoleLoggingEnabledChange}
            onRestoreAdvancedDefaults={handleRestoreAdvancedDefaults}
            // Every one-time tip's shown-count: a new tip adds its counter
            // here (and to the list in Advanced > Debug's hint).
            onRestoreTipCounters={() => {
              setDialDoubleTapHintsShown(ADVANCED_DEFAULTS.dialDoubleTapHintsShown);
              setDialSnapToastsShown(ADVANCED_DEFAULTS.dialSnapToastsShown);
            }}
          />
        )}
      </Sheet>

      <BPMKeypadSheet
        isOpen={isKeypadOpen}
        currentBpm={bpm}
        anchorRef={keypadAnchorRef}
        initialDigits={keypadInitialDigits}
        onClose={() => setKeypadOpen(false)}
        onCommit={setBpm}
      />

      {/* Owned here (not inside SettingsSheet) so the header's swipe-right
          shortcut can open just this, without isSettingsSheetOpen -- see
          appNamesEditorOpen above. Settings' own "App Name Candidates" row
          opens the exact same modal via onOpenAppNamesEditor. */}
      <AppNamesModal
        isOpen={appNamesEditorOpen}
        csv={appHeaderNamesCsv}
        onCsvChange={setAppHeaderNamesCsv}
        onClose={() => setAppNamesEditorOpen(false)}
      />

      <ShortcutHelp isOpen={isShortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
    </div>
    </ShortcutHintsContext>
  );
}
