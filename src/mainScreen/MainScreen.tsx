import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { useActivePattern } from '../audio/useActivePattern';
import { getAudioContext } from '../audio/audioEngine';
import { playTapClick } from '../audio/clickSound';
import { setOutputDarken } from '../audio/outputBus';
import { preloadClickKits } from '../audio/sampleBank';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { SoundMode } from '../audio/scheduler';
import { BPMDial, type DialDebugInfo } from '../bpm/BPMDial';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/icons';
import { DialDebugPanel } from './DialDebugPanel';
import { BPMKeypadSheet } from '../bpm/BPMKeypadSheet';
import { useTapTempo } from '../bpm/useTapTempo';
import { useHoldToSkipMM } from '../bpm/useHoldToSkipMM';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { BoxDotsAnimation } from '../animation/BoxDotsAnimation';
import { OrbitAnimation } from '../animation/OrbitAnimation';
import { PatternControlsRow } from '../patternControls/PatternControlsRow';
import { SettingsSheet } from '../settings/SettingsSheet';
import { AppNamesModal } from '../settings/AppNamesModal';
import { applyHue, applyTheme, resolveAnimationHue, type AnimationHue, type HueTheme, type Theme } from '../settings/theme';
import { ADVANCED_DEFAULTS, loadPersistedState, savePersistedState, type AnimationKey } from '../persistence/appState';
import { bpmNumberFitCqw, digitBoxEm, ensureTestFontLoaded, testFontByKey } from '../settings/testFonts';
import { nextAppHeaderName, resolveAppHeaderName } from '../settings/appHeaderNames';
import { Sheet } from '../sheet/Sheet';
import { ColorExplorerStrip } from '../colorExplorer/ColorExplorerStrip';
import { ColorExplorerSheet } from '../colorExplorer/ColorExplorerSheet';
import { useColorExplorer } from '../colorExplorer/useColorExplorer';
import { BpmStepperRow } from './BpmStepperRow';
import { FooterRow } from './FooterRow';
import { usePendingTransition } from './usePendingTransition';
import { QueueDebugPanel } from './QueueDebugPanel';
import { useQueueLog } from './useQueueLog';
import { error as logError, info, isConsoleLoggingEnabled, setConsoleLoggingEnabled } from '../debug/log';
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

// Swipe order for the Animation Area (see onAnimationPointerUp) -- swiping
// left advances, swiping right goes back, wrapping at either end.
const ANIMATION_ORDER: AnimationKey[] = ['pendulum', 'boxDots', 'orbit'];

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
  const [animationHue, setAnimationHue] = useState<AnimationHue>(persisted.animationHue);
  const [tapTempoAlpha, setTapTempoAlpha] = useState(persisted.tapTempoAlpha);
  const [dialTickSpacing, setDialTickSpacing] = useState(persisted.dialTickSpacing);
  const [dialCutoutPercent, setDialCutoutPercent] = useState(persisted.dialCutoutPercent);
  const [noStartRadius, setNoStartRadius] = useState(persisted.noStartRadius);
  const [dialOuterStartRadius, setDialOuterStartRadius] = useState(persisted.dialOuterStartRadius);
  const [dialDragMode, setDialDragMode] = useState(persisted.dialDragMode);
  const [dialDoubleTapSet, setDialDoubleTapSet] = useState(persisted.dialDoubleTapSet);
  const [dialDoubleTapGapMs, setDialDoubleTapGapMs] = useState(persisted.dialDoubleTapGapMs);
  const [dialDoubleTapHints, setDialDoubleTapHints] = useState(persisted.dialDoubleTapHints);
  const [dialDoubleTapHintsShown, setDialDoubleTapHintsShown] = useState(persisted.dialDoubleTapHintsShown);
  const [startStopLook, setStartStopLook] = useState(persisted.startStopLook);
  const [dialDragGain, setDialDragGain] = useState(persisted.dialDragGain);
  const [dialDebugOverlay, setDialDebugOverlay] = useState(persisted.dialDebugOverlay);
  const [queueDebugOverlay, setQueueDebugOverlay] = useState(persisted.queueDebugOverlay);
  const [pendulumArcWidth, setPendulumArcWidth] = useState(persisted.pendulumArcWidth);
  const [pendulumStopFallbackThreshold, setPendulumStopFallbackThreshold] = useState(
    persisted.pendulumStopFallbackThreshold,
  );
  const [beatBoxScale, setBeatBoxScale] = useState(persisted.beatBoxScale);
  const [clickRoleGainsDb, setClickRoleGainsDb] = useState(persisted.clickRoleGainsDb);
  const [darken, setDarken] = useState(persisted.darken);
  const [bpmFontKey, setBpmFontKey] = useState(persisted.bpmFontKey);
  const [bpmDialFontSize, setBpmDialFontSize] = useState(persisted.bpmDialFontSize);
  const [bpmNumberStrongColor, setBpmNumberStrongColor] = useState(persisted.bpmNumberStrongColor);
  const [bpmNumberWeight, setBpmNumberWeight] = useState(persisted.bpmNumberWeight);
  const [bpmNumberSize, setBpmNumberSize] = useState(persisted.bpmNumberSize);
  const [bpmRowDialOffset, setBpmRowDialOffset] = useState(persisted.bpmRowDialOffset);
  const [startStopSide, setStartStopSide] = useState(persisted.startStopSide);
  const [appHeaderName, setAppHeaderName] = useState(persisted.appHeaderName);
  const [appHeaderNamesCsv, setAppHeaderNamesCsv] = useState(persisted.appHeaderNamesCsv);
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
  const [isKeypadOpen, setKeypadOpen] = useState(false);
  const keypadAnchorRef = useRef<HTMLElement | null>(null);
  // AppNamesModal's own open state, owned here (not inside SettingsSheet) so
  // the header's swipe-right shortcut (see onHeaderPointerUp) can show just
  // the modal without also opening the whole Settings sheet underneath it --
  // the "get in, get out" quick-edit this shortcut is for. The Advanced >
  // Fonts & Header > App Name Candidates row opens the exact same modal
  // instance via onOpenAppNamesEditor below. Ephemeral, not persisted.
  const [appNamesEditorOpen, setAppNamesEditorOpen] = useState(false);

  // Color Explorer (temporary beta feature, src/colorExplorer/, docs/color-explorer.md).
  // While it's open the explorer's combination is shown as a PREVIEW over the
  // saved Color settings; nothing is written to them unless "Use this".
  const explorer = useColorExplorer();
  const [isExplorerSheetOpen, setExplorerSheetOpen] = useState(false);
  const savedAnimationHue = resolveAnimationHue(animationHue, hueTheme);
  const shownHue = explorer.current?.main ?? hueTheme;
  const shownAnimationHue = explorer.current ? explorer.current.anim : savedAnimationHue;
  const shownTheme = explorer.active ? explorer.themePick : theme;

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
    applyTheme(shownTheme);
  }, [shownTheme]);

  useEffect(() => {
    applyHue(shownHue);
  }, [shownHue]);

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

  // Settings > Advanced > Fonts & Header > BPM Number Color/Weight/Size --
  // same direct-custom-property approach as the font above.
  useEffect(() => {
    const root = document.documentElement;
    if (bpmNumberStrongColor) root.dataset.bpmNumberColor = 'strong';
    else delete root.dataset.bpmNumberColor;
    root.style.setProperty('--bpm-number-weight', String(bpmNumberWeight));
    root.style.setProperty('--bpm-number-size', `${bpmNumberSize}px`);
  }, [bpmNumberStrongColor, bpmNumberWeight, bpmNumberSize]);

  // Settings > Advanced > BPM Dial & Tap > Space Above Dial.
  useEffect(() => {
    document.documentElement.style.setProperty('--bpm-row-dial-offset', `${bpmRowDialOffset}px`);
  }, [bpmRowDialOffset]);

  // Settings > Advanced > BPM Dial Font Size -- the dial's own tick labels
  // (BPMDial.css) pick up --bpm-font-family above too, so both settings
  // together let the dial's numbers match the BPM display's font/size.
  useEffect(() => {
    document.documentElement.style.setProperty('--bpm-dial-font-size', `${bpmDialFontSize}px`);
  }, [bpmDialFontSize]);

  // Debounced so rapid changes (dragging the BPM dial, dragging a slider)
  // don't hit localStorage's synchronous write on every frame.
  const isFirstSave = useRef(true);
  useEffect(() => {
    if (isFirstSave.current) {
      isFirstSave.current = false;
      return;
    }
    const timer = setTimeout(() => {
      savePersistedState({
        bpm,
        animationKey,
        volume,
        soundMode,
        clickConfig,
        drumGrooveKey,
        theme,
        hueTheme,
        animationHue,
        tapTempoAlpha,
        dialTickSpacing,
        dialCutoutPercent,
        noStartRadius,
        dialOuterStartRadius,
        dialDragMode,
        dialDoubleTapSet,
        dialDoubleTapGapMs,
        dialDoubleTapHints,
        dialDoubleTapHintsShown,
        startStopLook,
        dialDragGain,
        dialDebugOverlay,
        queueDebugOverlay,
        pendulumArcWidth,
        pendulumStopFallbackThreshold,
        beatBoxScale,
        clickRoleGainsDb,
        darken,
        bpmFontKey,
        bpmDialFontSize,
        bpmNumberStrongColor,
        bpmNumberWeight,
        bpmNumberSize,
        bpmRowDialOffset,
        startStopSide,
        appHeaderName,
        appHeaderNamesCsv,
      });
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [
    bpm,
    animationKey,
    volume,
    soundMode,
    clickConfig,
    drumGrooveKey,
    theme,
    hueTheme,
    animationHue,
    tapTempoAlpha,
    dialTickSpacing,
    dialCutoutPercent,
    noStartRadius,
    dialOuterStartRadius,
    dialDragMode,
    dialDoubleTapSet,
    dialDoubleTapGapMs,
    dialDoubleTapHints,
    dialDoubleTapHintsShown,
    startStopLook,
    dialDragGain,
    dialDebugOverlay,
    queueDebugOverlay,
    pendulumArcWidth,
    pendulumStopFallbackThreshold,
    beatBoxScale,
    clickRoleGainsDb,
    darken,
    bpmFontKey,
    bpmDialFontSize,
    bpmNumberStrongColor,
    bpmNumberWeight,
    bpmNumberSize,
    bpmRowDialOffset,
    startStopSide,
    appHeaderName,
    appHeaderNamesCsv,
  ]);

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
    setTapTempoAlpha(ADVANCED_DEFAULTS.tapTempoAlpha);
    setDialTickSpacing(ADVANCED_DEFAULTS.dialTickSpacing);
    setDialCutoutPercent(ADVANCED_DEFAULTS.dialCutoutPercent);
    setNoStartRadius(ADVANCED_DEFAULTS.noStartRadius);
    setDialOuterStartRadius(ADVANCED_DEFAULTS.dialOuterStartRadius);
    setDialDragMode(ADVANCED_DEFAULTS.dialDragMode);
    setDialDoubleTapSet(ADVANCED_DEFAULTS.dialDoubleTapSet);
    setDialDoubleTapGapMs(ADVANCED_DEFAULTS.dialDoubleTapGapMs);
    setDialDoubleTapHints(ADVANCED_DEFAULTS.dialDoubleTapHints);
    setDialDoubleTapHintsShown(ADVANCED_DEFAULTS.dialDoubleTapHintsShown);
    setStartStopLook(ADVANCED_DEFAULTS.startStopLook);
    setDialDragGain(ADVANCED_DEFAULTS.dialDragGain);
    setDialDebugOverlay(ADVANCED_DEFAULTS.dialDebugOverlay);
    setQueueDebugOverlay(ADVANCED_DEFAULTS.queueDebugOverlay);
    setPendulumArcWidth(ADVANCED_DEFAULTS.pendulumArcWidth);
    setPendulumStopFallbackThreshold(ADVANCED_DEFAULTS.pendulumStopFallbackThreshold);
    setBeatBoxScale(ADVANCED_DEFAULTS.beatBoxScale);
    setAnimationHue(ADVANCED_DEFAULTS.animationHue);
    setClickRoleGainsDb({ ...ADVANCED_DEFAULTS.clickRoleGainsDb });
    setBpmFontKey(ADVANCED_DEFAULTS.bpmFontKey);
    setBpmDialFontSize(ADVANCED_DEFAULTS.bpmDialFontSize);
    setBpmNumberStrongColor(ADVANCED_DEFAULTS.bpmNumberStrongColor);
    setBpmNumberWeight(ADVANCED_DEFAULTS.bpmNumberWeight);
    setBpmNumberSize(ADVANCED_DEFAULTS.bpmNumberSize);
    setBpmRowDialOffset(ADVANCED_DEFAULTS.bpmRowDialOffset);
    setAppHeaderName(ADVANCED_DEFAULTS.appHeaderName);
    setAppHeaderNamesCsv(ADVANCED_DEFAULTS.appHeaderNamesCsv);
    // Not part of ADVANCED_DEFAULTS/PersistedAppState (see the state
    // declaration above) -- reset directly for consistency with every other
    // Advanced toggle this button resets.
    handleConsoleLoggingEnabledChange(false);
  }

  function handleOpenColorExplorer() {
    setSettingsSheetOpen(false);
    explorer.begin({ main: hueTheme, anim: savedAnimationHue ?? hueTheme, theme });
  }

  // Keeps the combination on screen as the tester's own Color + Animation Color
  // (the Theme setting stays as it was), then closes the explorer.
  function handleUseExplorerCombination() {
    const c = explorer.current;
    if (c) {
      setHueTheme(c.main);
      setAnimationHue(c.anim === c.main ? 'match' : c.anim);
    }
    handleCloseColorExplorer();
  }

  function handleCloseColorExplorer() {
    setExplorerSheetOpen(false);
    explorer.end();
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

  // Shared by the swipe gesture below and the stopped-state chevron nav
  // buttons (see main-screen__nav-btn) -- same wraparound stepping either
  // way.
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

  const { tap, toast: tapToast, undo: undoTap } = useTapTempo(tapTempoAlpha, bpm, setBpm);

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

  // Plays immediately (not through the scheduler -- see playTapClick) so it
  // feels instant regardless of whether the metronome itself is playing.
  // Always on -- the former Settings > Tap Click toggle is gone; hearing
  // your own tap is the whole point of Tap Tempo, so there's no case for
  // silencing it. Deliberately never awaits/depends on audio being unlocked
  // -- tap() (the actual BPM-estimation timing) must stay instant regardless
  // of AudioContext state; the click sound is best-effort feedback on top
  // (see BPMDial.tsx's own Tap button for the click-tied resumeAudioContext()
  // attempt that fixes the click going silent on a first-ever tap).
  const handleTap = useCallback(() => {
    const state = getAudioContext().state;
    if (state !== 'running') {
      info('[MainScreen] tap pressed while AudioContext not running, state=', state);
    }
    playTapClick(getAudioContext(), volume);
    tap();
  }, [tap, volume]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Tapping along to a beat shouldn't require focusing anything; only
      // fire from the "nothing focused" state so other controls' own
      // space-to-activate behavior isn't hijacked.
      if (e.code === 'Space' && document.activeElement === document.body) {
        e.preventDefault();
        handleTap();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTap]);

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
  const queueLog = useQueueLog(getScheduler, queueDebugOverlay);

  return (
    <div className="main-screen">
      {/* Left-aligned so its own left edge lines up with the frame's left
          border below (both come from this same 16px), in the BPM Font
          picker's font and the BPM display's own text color -- see
          MainScreen.css. A button, not static text: tapping it cycles
          through whichever App Name Candidates (Settings > Advanced > Fonts &
          Header) are in the candidates list, and swiping it right jumps
          straight to that editor instead -- see appHeaderNames.ts and
          onHeaderPointerUp above. */}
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

      <div
        className="main-screen__animation"
        onPointerDown={onAnimationPointerDown}
        onPointerUp={onAnimationPointerUp}
        onPointerCancel={onAnimationPointerCancel}
      >
        <div className="main-screen__animation-frame" data-anim-hue={shownAnimationHue}>
          {/* Only while stopped -- while playing, the animation itself is
              the point of focus and swiping is still the way to switch (see
              onAnimationPointerUp); these are a discoverable, tap-friendly
              alternative for a teacher who hasn't found the swipe gesture
              yet. Plain chevrons in a muted, low-opacity ghost circle --
              deliberately not a filled accent circle like the Play button
              (BpmStepperRow.css), so they don't read as another transport
              control. */}
          {!isPlaying && (
            <>
              <button
                type="button"
                className="main-screen__nav-btn main-screen__nav-btn--left"
                onClick={() => stepAnimation(-1)}
                aria-label="Previous animation"
              >
                <ChevronLeftIcon className="main-screen__nav-icon" />
              </button>
              <button
                type="button"
                className="main-screen__nav-btn main-screen__nav-btn--right"
                onClick={() => stepAnimation(1)}
                aria-label="Next animation"
              >
                <ChevronRightIcon className="main-screen__nav-icon" />
              </button>
            </>
          )}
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
              showArc
              arcWidthFraction={pendulumArcWidth}
              subdivision={gatedPattern.subdivision}
              swing={gatedPattern.swing}
              stopFallbackThreshold={pendulumStopFallbackThreshold}
            />
          )}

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
      />

      {/* BPMDial renders the .main-screen__dial-cluster surface itself (it owns
          the gesture handlers), with the BPM row above the ring inside it so
          a drag can start anywhere in the cluster but never over these controls. */}
      <BPMDial
        bpm={bpm}
        onChange={setBpm}
        onTap={handleTap}
        tapToast={tapToast}
        onTapUndo={undoTap}
        dialTickSpacing={dialTickSpacing}
        dialCutoutPercent={dialCutoutPercent}
        noStartRadius={noStartRadius}
        outerStartRadius={dialOuterStartRadius}
        dragMode={dialDragMode}
        doubleTapSet={dialDoubleTapSet}
        doubleTapGapMs={dialDoubleTapGapMs}
        doubleTapHints={dialDoubleTapHints}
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
            onOpenKeypad={(anchor) => {
              keypadAnchorRef.current = anchor;
              setKeypadOpen(true);
            }}
            startHold={startHold}
            clearHold={clearHold}
            isPlaying={isPlaying}
            onPlayStop={handlePlayStop}
            isHidden={isSettingsSheetOpen || isKeypadOpen || isExplorerSheetOpen}
            debugOverlay={dialDebugOverlay}
            startStopSide={startStopSide}
            startStopLook={startStopLook}
          />
        }
      />

      <FooterRow
        volume={volume}
        onVolumeChange={setVolume}
        onOpenSettings={() => setSettingsSheetOpen(true)}
        debugOverlay={dialDebugOverlay}
      />

      <Sheet isOpen={isSettingsSheetOpen} onClose={() => setSettingsSheetOpen(false)}>
        {(headerSlot) => (
          <SettingsSheet
            onClose={() => setSettingsSheetOpen(false)}
            headerSlot={headerSlot}
            isOpen={isSettingsSheetOpen}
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
            animationHue={animationHue}
            onAnimationHueChange={setAnimationHue}
            tapTempoAlpha={tapTempoAlpha}
            onTapTempoAlphaChange={setTapTempoAlpha}
            dialTickSpacing={dialTickSpacing}
            onDialTickSpacingChange={setDialTickSpacing}
            dialCutoutPercent={dialCutoutPercent}
            onDialCutoutPercentChange={setDialCutoutPercent}
            noStartRadius={noStartRadius}
            onNoStartRadiusChange={setNoStartRadius}
            dialOuterStartRadius={dialOuterStartRadius}
            onDialOuterStartRadiusChange={setDialOuterStartRadius}
            dialDragMode={dialDragMode}
            onDialDragModeChange={setDialDragMode}
            dialDoubleTapSet={dialDoubleTapSet}
            onDialDoubleTapSetChange={setDialDoubleTapSet}
            dialDoubleTapGapMs={dialDoubleTapGapMs}
            onDialDoubleTapGapMsChange={setDialDoubleTapGapMs}
            dialDoubleTapHints={dialDoubleTapHints}
            onDialDoubleTapHintsChange={setDialDoubleTapHints}
            startStopLook={startStopLook}
            onStartStopLookChange={setStartStopLook}
            dialDragGain={dialDragGain}
            onDialDragGainChange={setDialDragGain}
            dialDebugOverlay={dialDebugOverlay}
            onDialDebugOverlayChange={setDialDebugOverlay}
            queueDebugOverlay={queueDebugOverlay}
            onQueueDebugOverlayChange={setQueueDebugOverlay}
            pendulumArcWidth={pendulumArcWidth}
            onPendulumArcWidthChange={setPendulumArcWidth}
            pendulumStopFallbackThreshold={pendulumStopFallbackThreshold}
            onPendulumStopFallbackThresholdChange={setPendulumStopFallbackThreshold}
            beatBoxScale={beatBoxScale}
            onBeatBoxScaleChange={setBeatBoxScale}
            clickRoleGainsDb={clickRoleGainsDb}
            onClickRoleGainDbChange={(role, db) => setClickRoleGainsDb((gains) => ({ ...gains, [role]: db }))}
            startStopSide={startStopSide}
            onStartStopSideChange={setStartStopSide}
            bpmFontKey={bpmFontKey}
            onBpmFontKeyChange={setBpmFontKey}
            bpmDialFontSize={bpmDialFontSize}
            onBpmDialFontSizeChange={setBpmDialFontSize}
            bpmNumberStrongColor={bpmNumberStrongColor}
            onBpmNumberStrongColorChange={setBpmNumberStrongColor}
            bpmNumberWeight={bpmNumberWeight}
            onBpmNumberWeightChange={setBpmNumberWeight}
            bpmNumberSize={bpmNumberSize}
            onBpmNumberSizeChange={setBpmNumberSize}
            bpmRowDialOffset={bpmRowDialOffset}
            onBpmRowDialOffsetChange={setBpmRowDialOffset}
            appHeaderNamesCsv={appHeaderNamesCsv}
            onOpenAppNamesEditor={() => setAppNamesEditorOpen(true)}
            consoleLoggingEnabled={consoleLoggingEnabled}
            onConsoleLoggingEnabledChange={handleConsoleLoggingEnabledChange}
            onRestoreAdvancedDefaults={handleRestoreAdvancedDefaults}
            onOpenColorExplorer={handleOpenColorExplorer}
          />
        )}
      </Sheet>

      {explorer.active && <ColorExplorerStrip explorer={explorer} onOpenSheet={() => setExplorerSheetOpen(true)} />}
      <Sheet isOpen={isExplorerSheetOpen} onClose={() => setExplorerSheetOpen(false)}>
        {(headerSlot) => (
          <ColorExplorerSheet
            explorer={explorer}
            headerSlot={headerSlot}
            using={`${hueTheme}|${savedAnimationHue ?? hueTheme}|${theme}`}
            onUse={handleUseExplorerCombination}
            onExit={handleCloseColorExplorer}
            onClose={() => setExplorerSheetOpen(false)}
          />
        )}
      </Sheet>

      <BPMKeypadSheet
        isOpen={isKeypadOpen}
        currentBpm={bpm}
        anchorRef={keypadAnchorRef}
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
    </div>
  );
}
