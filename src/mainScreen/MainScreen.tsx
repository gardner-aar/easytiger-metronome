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
import { KaraokeAnimation } from '../animation/KaraokeAnimation';
import { BeatCounter } from '../animation/BeatCounter';
import { useDownbeatFlash } from '../animation/useDownbeatFlash';
import { DOWNBEAT_FLASH_OPTIONS, DOWNBEAT_FLASH_ORDER, type DownbeatFlash } from '../animation/downbeatFlash';
import { ANIMATION_ORDER } from '../animation/animationList';
import { AnimQuickControls } from './AnimQuickControls';
import { useTimedToast } from './useTimedToast';
import { PatternControlsRow } from '../patternControls/PatternControlsRow';
import { SettingsSheet, type SettingsEntryPage } from '../settings/SettingsSheet';
import { applyHue, applyTheme, type HueTheme, type Theme } from '../settings/theme';
import {
  ADVANCED_DEFAULTS,
  loadPersistedState,
  savePersistedState,
  type AnimationKey,
  type PersistedAppState,
} from '../persistence/appState';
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

// The volume keys' step -- coarser than VolumeSlider's own arrow step (Volume Step, default 2%),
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
  const [downbeatFlashColor, setDownbeatFlashColor] = useState(persisted.downbeatFlashColor);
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
  const [stepperLook, setStepperLook] = useState(persisted.stepperLook);
  const [dialDragGain, setDialDragGain] = useState(persisted.dialDragGain);
  const [dialDebugOverlay, setDialDebugOverlay] = useState(persisted.dialDebugOverlay);
  const [queueDebugOverlay, setQueueDebugOverlay] = useState(persisted.queueDebugOverlay);
  const [volumeDebugOverlay, setVolumeDebugOverlay] = useState(persisted.volumeDebugOverlay);
  const [pendulumArcWidth, setPendulumArcWidth] = useState(persisted.pendulumArcWidth);
  const [pendulumStopFallbackThreshold, setPendulumStopFallbackThreshold] = useState(
    persisted.pendulumStopFallbackThreshold,
  );
  const [karaokeLook, setKaraokeLook] = useState(persisted.karaokeLook);
  const [animSwitcher, setAnimSwitcher] = useState(persisted.animSwitcher);
  const [clickRoleGainsDb, setClickRoleGainsDb] = useState(persisted.clickRoleGainsDb);
  const [darken, setDarken] = useState(persisted.darken);
  const [volumeStep, setVolumeStep] = useState(persisted.volumeStep);
  const [bpmDialFontSize, setBpmDialFontSize] = useState(persisted.bpmDialFontSize);
  const [showHeader, setShowHeader] = useState(persisted.showHeader);
  const [bpmNumberWeight, setBpmNumberWeight] = useState(persisted.bpmNumberWeight);
  const [bpmNumberSize, setBpmNumberSize] = useState(persisted.bpmNumberSize);
  const [bpmRowDialOffset, setBpmRowDialOffset] = useState(persisted.bpmRowDialOffset);
  const [dialBottomSpace, setDialBottomSpace] = useState(persisted.dialBottomSpace);
  const [startStopSide, setStartStopSide] = useState(persisted.startStopSide);
  // Resolved once on load so a name dropped from the deployed candidates
  // list is replaced (and re-saved) with the list's first name.
  const [appHeaderName, setAppHeaderName] = useState(() => resolveAppHeaderName(persisted.appHeaderName));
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
  // The page to open Settings to; null reopens on whichever page was last
  // showing. (Its only caller with a page, the animation area's ⋯ button, was
  // replaced 2026-09-29 by the quick controls -- kept for the next one.)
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

  // Settings > Advanced > Fonts & Header > BPM Number Weight/Size. Custom
  // properties on :root rather than props threaded down into BpmStepperRow
  // (the font itself is in index.css).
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

  // Settings > Advanced > Fonts & Header > BPM Dial Font Size -- the dial's
  // tick labels (BPMDial.css), in the BPM number's font.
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
      downbeatFlashColor,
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
      stepperLook,
      dialDragGain,
      dialDebugOverlay,
      queueDebugOverlay,
      volumeDebugOverlay,
      pendulumArcWidth,
      pendulumStopFallbackThreshold,
      karaokeLook,
      animSwitcher,
      clickRoleGainsDb,
      darken,
      volumeStep,
      bpmDialFontSize,
      showHeader,
      bpmNumberWeight,
      bpmNumberSize,
      bpmRowDialOffset,
      dialBottomSpace,
      startStopSide,
      appHeaderName,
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
      downbeatFlashColor,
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
      stepperLook,
      dialDragGain,
      dialDebugOverlay,
      queueDebugOverlay,
      volumeDebugOverlay,
      pendulumArcWidth,
      pendulumStopFallbackThreshold,
      karaokeLook,
      animSwitcher,
      clickRoleGainsDb,
      darken,
      volumeStep,
      bpmDialFontSize,
      showHeader,
      bpmNumberWeight,
      bpmNumberSize,
      bpmRowDialOffset,
      dialBottomSpace,
      startStopSide,
      appHeaderName,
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
    setStepperLook(ADVANCED_DEFAULTS.stepperLook);
    setDialDragGain(ADVANCED_DEFAULTS.dialDragGain);
    setDialDebugOverlay(ADVANCED_DEFAULTS.dialDebugOverlay);
    setQueueDebugOverlay(ADVANCED_DEFAULTS.queueDebugOverlay);
    setVolumeDebugOverlay(ADVANCED_DEFAULTS.volumeDebugOverlay);
    setPendulumArcWidth(ADVANCED_DEFAULTS.pendulumArcWidth);
    setPendulumStopFallbackThreshold(ADVANCED_DEFAULTS.pendulumStopFallbackThreshold);
    setKaraokeLook(ADVANCED_DEFAULTS.karaokeLook);
    setAnimSwitcher(ADVANCED_DEFAULTS.animSwitcher);
    setClickRoleGainsDb({ ...ADVANCED_DEFAULTS.clickRoleGainsDb });
    setVolumeStep(ADVANCED_DEFAULTS.volumeStep);
    setBpmDialFontSize(ADVANCED_DEFAULTS.bpmDialFontSize);
    setShowHeader(ADVANCED_DEFAULTS.showHeader);
    setBpmNumberWeight(ADVANCED_DEFAULTS.bpmNumberWeight);
    setBpmNumberSize(ADVANCED_DEFAULTS.bpmNumberSize);
    setBpmRowDialOffset(ADVANCED_DEFAULTS.bpmRowDialOffset);
    setDialBottomSpace(ADVANCED_DEFAULTS.dialBottomSpace);
    setAppHeaderName(ADVANCED_DEFAULTS.appHeaderName);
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
  // name in the cycle (docs/app-name-candidates.md -- see appHeaderNames.ts),
  // firing the instant it qualifies -- there's no double-tap here to
  // disambiguate against, so this never has to wait out a timeout first. A
  // leftward swipe checks for updates; a rightward one does nothing.
  // Deliberately not the BPM dial's gesture machinery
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
    // showHeader: the button is unmounted while the header is off.
  }, [showHeader]);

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

    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      // A leftward swipe: check for updates -- exactly the R key (with its
      // toast), so it also reloads when the new-version banner is showing.
      // A rightward swipe is ignored (it used to open the name editor).
      if (dx < 0) requestUpdateKey();
      return;
    }

    if (Math.hypot(dx, dy) > HEADER_TAP_MAX_TRAVEL_PX) {
      // Drifted too far to be a clean tap, but never cleared the swipe
      // threshold either (a stray wobble) -- ignore it.
      return;
    }

    // A clean tap: cycle immediately.
    setAppHeaderName(nextAppHeaderName);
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

  // Flash Downbeat's F/Shift+F keys and the animation area's ⚡ button.
  // Nothing flashes while stopped (or with Count off), so say which.
  function stepDownbeatFlash(direction: 1 | -1) {
    const next = cycle(DOWNBEAT_FLASH_ORDER, downbeatFlash, direction);
    setDownbeatFlash(next);
    showAnimToast(`Flash Downbeat: ${DOWNBEAT_FLASH_OPTIONS.find((o) => o.key === next)!.label}`);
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
  const [modeToast, showModeToast] = useTimedToast(MODE_TOAST_MS);
  // The same, for the animation area's own settings (Beat Counter, Flash
  // Downbeat -- from its buttons or their keys): drawn in the area's top
  // third, beside the buttons that change them.
  const [animToast, showAnimToast] = useTimedToast(MODE_TOAST_MS);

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
      case 'beatCounter': {
        const next = !beatCounter;
        setBeatCounter(next);
        // Also hidden with Count and Sub both off, so say which it is.
        showAnimToast(`Beat Counter: ${next ? 'On' : 'Off'}`);
        break;
      }
      case 'flashNext':
      case 'flashPrev':
        stepDownbeatFlash(id === 'flashNext' ? 1 : -1);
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

  // Karaoke shows the whole bar itself, so the Beat Counter strip is hidden
  // there (and its quick toggle shown as unavailable) whatever the setting.
  const karaokeShowsCount = animationKey === 'karaoke' && gatedPattern.count !== null;

  const pendingTransition = usePendingTransition(getScheduler, isPlaying);

  // Settings > Animation > Flash Downbeat, written straight onto the root, so
  // the animation frame and the header line both see it.
  const screenRef = useRef<HTMLDivElement | null>(null);
  useDownbeatFlash(screenRef, getScheduler, isPlaying, downbeatFlash);
  const queueLog = useQueueLog(getScheduler, queueDebugOverlay);

  // Flash Downbeat > Header Line's bar. An element rather than a
  // pseudo-element so it can carry the animation's Color, like the frame's
  // flashes (MainScreen.css). Hangs under the header line, or from the top of
  // the animation area when the header is off.
  const flashLine = downbeatFlash === 'line' && (
    <span
      className={showHeader ? 'main-screen__flash-line' : 'main-screen__flash-line main-screen__flash-line--top'}
      data-anim-hue={shownAnimationHue}
    />
  );
  // Where a keyboard is likely (hintsActive): a way to find the shortcut list
  // without knowing about `?`. A chip at the header's right end, or with the
  // header off, a round "?" in the animation frame's top-left corner, styled
  // like the Count/Flash buttons opposite (it fits the 48px the Beat Counter
  // keeps clear on each side; a chip beside Count/Flash covered a long bar).
  const openShortcutHelp = () => setShortcutHelpOpen(true);
  const shortcutsChip = hintsActive && (
    <button
      type="button"
      className="main-screen__shortcuts-chip"
      onClick={openShortcutHelp}
      title={hintTitle('Keyboard shortcuts', 'help')}
    >
      <kbd className="main-screen__shortcuts-chip-key">?</kbd> Shortcuts
    </button>
  );

  return (
    <ShortcutHintsContext value={hintsActive}>
    <div ref={screenRef} className="main-screen" data-hand={startStopSide} data-flash-style={downbeatFlash}
      data-flash-color={downbeatFlashColor}
    >
      {/* Left-aligned so its own left edge lines up with the frame's left
          border below (both come from this same 16px), in the BPM Font
          number's font and the BPM display's own text color -- see
          MainScreen.css. A button, not static text: tapping it cycles
          through the names in docs/app-name-candidates.md -- see
          appHeaderNames.ts and onHeaderPointerUp above. Settings > Advanced >
          Fonts & Header > Header turns the whole row off; the flash line and
          the chip then move into the animation area. */}
      {showHeader && (
      <div className="main-screen__header">
      <button
        ref={headerRef}
        type="button"
        className="main-screen__header-row"
        onPointerDown={onHeaderPointerDown}
        onPointerUp={onHeaderPointerUp}
        onPointerCancel={onHeaderPointerCancel}
        aria-label="App name -- tap to cycle, swipe left to check for updates"
      >
        {resolveAppHeaderName(appHeaderName)}
      </button>
      {flashLine}
      {shortcutsChip}
      </div>
      )}

      <div
        className="main-screen__animation"
        onPointerDown={onAnimationPointerDown}
        onPointerUp={onAnimationPointerUp}
        onPointerCancel={onAnimationPointerCancel}
      >
        <div className="main-screen__animation-frame" data-anim-hue={shownAnimationHue}>
          {/* Not with Count and Sub both off: it would be a single dot. The
              gated pattern, so it goes and comes back when the audio does. */}
          {beatCounter &&
            (gatedPattern.count !== null || gatedPattern.subdivision !== null) &&
            !karaokeShowsCount && (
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
          {animationKey === 'karaoke' ? (
            <KaraokeAnimation
              isPlaying={isPlaying}
              getScheduler={getScheduler}
              count={gatedPattern.count}
              subdivision={gatedPattern.subdivision}
              swing={gatedPattern.swing}
              look={karaokeLook}
            />
          ) : (
            <PendulumAnimation
              isPlaying={isPlaying}
              getScheduler={getScheduler}
              arcWidthFraction={pendulumArcWidth}
              bpm={bpm}
              stopFallbackThreshold={pendulumStopFallbackThreshold}
            />
          )}
          </div>

          {animToast && (
            <div key={animToast.id} className="main-screen__anim-toast" role="status">
              {animToast.text}
            </div>
          )}
          <AnimQuickControls
            beatCounter={beatCounter}
            beatCounterAvailable={!karaokeShowsCount}
            onBeatCounterToggle={() => setBeatCounter(!beatCounter)}
            onBeatCounterUnavailable={() => showAnimToast('Karaoke already shows the count')}
            flashOn={downbeatFlash !== 'off'}
            onFlashNext={() => stepDownbeatFlash(1)}
            switcher={animSwitcher}
            animationKey={animationKey}
            onNextAnimation={() => stepAnimation(1)}
            onSelectAnimation={setAnimationKey}
          />
          {hintsActive && !showHeader && (
            <div className="anim-quick anim-quick--corner anim-quick--left">
              <button
                type="button"
                className="anim-quick__btn anim-quick__btn--help"
                data-state="action"
                onClick={openShortcutHelp}
                title={hintTitle('Keyboard shortcuts', 'help')}
                aria-label="Keyboard shortcuts"
              >
                ?
              </button>
            </div>
          )}
        </div>
        {!showHeader && flashLine}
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
            stepperLook={stepperLook}
          />
        }
      />

      <FooterRow
        volume={volume}
        onVolumeChange={setVolume}
        onOpenSettings={() => openSettings()}
        volumeStep={volumeStep / 100}
        debugOverlay={dialDebugOverlay}
        volumeDebug={volumeDebugOverlay}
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
            downbeatFlashColor={downbeatFlashColor}
            onDownbeatFlashColorChange={setDownbeatFlashColor}
            isPlaying={isPlaying}
            volume={volume}
            clickKit={clickConfig.clickKit}
            onClickKitChange={(clickKit) => setClickConfig({ ...clickConfig, clickKit })}
            darken={darken}
            onDarkenChange={setDarken}
            volumeStep={volumeStep}
            onVolumeStepChange={setVolumeStep}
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
            stepperLook={stepperLook}
            onStepperLookChange={setStepperLook}
            dialDragGain={dialDragGain}
            onDialDragGainChange={setDialDragGain}
            dialDebugOverlay={dialDebugOverlay}
            onDialDebugOverlayChange={setDialDebugOverlay}
            queueDebugOverlay={queueDebugOverlay}
            onQueueDebugOverlayChange={setQueueDebugOverlay}
            volumeDebugOverlay={volumeDebugOverlay}
            onVolumeDebugOverlayChange={setVolumeDebugOverlay}
            pendulumArcWidth={pendulumArcWidth}
            onPendulumArcWidthChange={setPendulumArcWidth}
            pendulumStopFallbackThreshold={pendulumStopFallbackThreshold}
            onPendulumStopFallbackThresholdChange={setPendulumStopFallbackThreshold}
            karaokeLook={karaokeLook}
            animSwitcher={animSwitcher}
            onAnimSwitcherChange={setAnimSwitcher}
            onKaraokeLookChange={setKaraokeLook}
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
            bpmDialFontSize={bpmDialFontSize}
            onBpmDialFontSizeChange={setBpmDialFontSize}
            showHeader={showHeader}
            onShowHeaderChange={setShowHeader}
            bpmNumberWeight={bpmNumberWeight}
            onBpmNumberWeightChange={setBpmNumberWeight}
            bpmNumberSize={bpmNumberSize}
            onBpmNumberSizeChange={setBpmNumberSize}
            bpmRowDialOffset={bpmRowDialOffset}
            onBpmRowDialOffsetChange={setBpmRowDialOffset}
            dialBottomSpace={dialBottomSpace}
            onDialBottomSpaceChange={setDialBottomSpace}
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

      <ShortcutHelp isOpen={isShortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
    </div>
    </ShortcutHintsContext>
  );
}
