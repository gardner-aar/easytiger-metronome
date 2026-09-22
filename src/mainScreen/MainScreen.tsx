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
import { BpmKeypadRow } from '../bpm/BpmKeypadRow';
import { useTapTempo } from '../bpm/useTapTempo';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { BoxDotsAnimation } from '../animation/BoxDotsAnimation';
import { OrbitAnimation } from '../animation/OrbitAnimation';
import { PatternControlsRow } from '../patternControls/PatternControlsRow';
import { SettingsSheet } from '../settings/SettingsSheet';
import { applyHue, applyTheme, resolveAnimationHue, type AnimationHue, type HueTheme, type Theme } from '../settings/theme';
import { ADVANCED_DEFAULTS, loadPersistedState, savePersistedState, type AnimationKey } from '../persistence/appState';
import { digitBoxEm, ensureTestFontLoaded, testFontByKey } from '../settings/testFonts';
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

// The header row's tap/double-tap gestures (see onHeaderPointerUp): how long
// a single tap waits to see whether a second one follows (it has to, since
// unlike a swipe a single tap has a real, visible effect here -- cycling the
// name -- so it can't just fire immediately the way the BPM dial's relative
// mode gets away with, where a lone tap is a no-op), how far a touch may
// drift and still count as "a tap" at all, and how far apart two taps may
// land and still count as the same double-tap. Deliberately its own small,
// simple check rather than reusing the BPM dial's double-tap machinery
// (relativeDrag.ts) -- there's no drag-hold continuation here, just "was
// there a recent tap nearby". Swipe-to-cycle was tried and dropped (too
// awkward on this short row, 2026-09-21 feedback) in favor of the original
// tap-to-cycle, kept alongside the double-tap-to-edit shortcut added after it.
const HEADER_DOUBLE_TAP_MAX_GAP_MS = 300;
const HEADER_TAP_MAX_TRAVEL_PX = 10;
const HEADER_DOUBLE_TAP_MAX_DIST_PX = 40;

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
  // Bumped on the header's double-tap gesture (see onHeaderPointerUp) --
  // a one-shot "open Settings on the App Name Candidates editor" signal for
  // SettingsSheet, which otherwise stays on whatever page it last showed.
  // Ephemeral, not persisted.
  const [appNamesEditorRequest, setAppNamesEditorRequest] = useState(0);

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
  }, [bpmFontKey]);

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
  // in Settings > Advanced > Fonts & Header -- see appHeaderNames.ts); a
  // double-tap (two clean taps close together) instead opens Settings
  // straight onto that editor -- a shortcut for the same row there, which
  // stays in place either way. Swipe-to-cycle was tried and dropped (too
  // awkward on this short row, 2026-09-21 feedback) in favor of this. Because
  // a single tap here has a real, visible effect (unlike the BPM dial's
  // relative mode, where a lone tap is a no-op and can fire the moment it
  // qualifies), it can't commit immediately -- it has to wait out
  // HEADER_DOUBLE_TAP_MAX_GAP_MS first, in case a second tap turns it into a
  // double-tap instead. headerSingleTapTimerRef holds that pending timer;
  // headerLastTapRef holds the previous tap's time/place for the double-tap
  // check. Deliberately not the BPM dial's double-tap machinery
  // (relativeDrag.ts), which also has to handle a hold-and-drag continuation
  // that doesn't apply here.
  const headerRef = useRef<HTMLButtonElement | null>(null);
  const headerTapStartRef = useRef<{ x: number; y: number } | null>(null);
  const headerLastTapRef = useRef<{ t: number; x: number; y: number } | null>(null);
  const headerSingleTapTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(headerSingleTapTimerRef.current), []);

  // A real double-tap gesture is exactly what provokes iOS Safari's own
  // native double-tap-to-zoom, independent of our own JS handling of it --
  // see the BPM dial cluster's identical guard (BPMDial.tsx) for the same
  // problem there ("iOS Safari zoom on double-tap-and-hold kept appearing
  // despite touch-action: none"). Same fix: a non-passive native touchstart
  // listener that preventDefault()s (React's own touchstart is passive, so
  // this can't be done as a normal prop), plus cancelling gesturestart/
  // gesturechange. No interactive-target exemption needed here, unlike the
  // dial cluster -- the whole button is the gesture surface.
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
      // captured -- the tap still works from plain down/up coordinates.
    }
  }

  function onHeaderPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const start = headerTapStartRef.current;
    headerTapStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (Math.hypot(dx, dy) > HEADER_TAP_MAX_TRAVEL_PX) {
      // Drifted too far to be a clean tap (e.g. a stray drag) -- ignore it,
      // and don't let it complete a pending double-tap either.
      headerLastTapRef.current = null;
      return;
    }

    // A clean tap. Is it the second half of a double-tap?
    const now = performance.now();
    const prevTap = headerLastTapRef.current;
    const isDoubleTap =
      !!prevTap &&
      now - prevTap.t <= HEADER_DOUBLE_TAP_MAX_GAP_MS &&
      Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= HEADER_DOUBLE_TAP_MAX_DIST_PX;

    if (isDoubleTap) {
      // Cancel the pending single-tap cycle the FIRST tap scheduled below --
      // it must not also fire -- and open the editor instead.
      window.clearTimeout(headerSingleTapTimerRef.current);
      headerLastTapRef.current = null;
      setSettingsSheetOpen(true);
      setAppNamesEditorRequest((n) => n + 1);
      return;
    }

    // Could be a lone tap, or the first half of a double-tap that hasn't
    // arrived yet -- wait out the window before committing to the single-tap
    // action, so a real double-tap never also cycles the name on its way in.
    headerLastTapRef.current = { t: now, x: e.clientX, y: e.clientY };
    window.clearTimeout(headerSingleTapTimerRef.current);
    headerSingleTapTimerRef.current = window.setTimeout(() => {
      headerLastTapRef.current = null;
      setAppHeaderName((prev) => nextAppHeaderName(prev, appHeaderNamesCsv));
    }, HEADER_DOUBLE_TAP_MAX_GAP_MS);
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
          Header) are in the candidates list, and double-tapping it jumps
          straight to that editor instead -- see appHeaderNames.ts and
          onHeaderPointerUp above. */}
      <button
        ref={headerRef}
        type="button"
        className="main-screen__header-row"
        onPointerDown={onHeaderPointerDown}
        onPointerUp={onHeaderPointerUp}
        onPointerCancel={onHeaderPointerCancel}
        aria-label="App name -- tap to cycle, double-tap to edit candidates"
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

      {/* BpmKeypadRow takes over this exact slot while BPM entry is active,
          instead of PatternControlsRow -- never both. See its own comment
          for why this is a plain inline swap, not an overlay. */}
      {isKeypadOpen ? (
        <BpmKeypadRow
          bpm={bpm}
          onCommit={(next) => {
            setBpm(next);
            setKeypadOpen(false);
          }}
          onCancel={() => setKeypadOpen(false)}
          startStopSide={startStopSide}
        />
      ) : (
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
      )}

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
        debugOverlay={dialDebugOverlay}
        onDebugInfoChange={dialDebugOverlay ? setDialDebugInfo : undefined}
        topRow={
          <BpmStepperRow
            bpm={bpm}
            onChange={setBpm}
            onOpenKeypad={() => setKeypadOpen(true)}
            isPlaying={isPlaying}
            onPlayStop={handlePlayStop}
            // isKeypadOpen deliberately NOT included here (unlike the old
            // BPMKeypadSheet, which was a covering overlay) -- BpmKeypadRow's
            // whole design depends on the real BPM number staying visible
            // right below it, connected by its arrow. See BpmKeypadRow.tsx.
            isHidden={isSettingsSheetOpen || isExplorerSheetOpen}
            debugOverlay={dialDebugOverlay}
            startStopSide={startStopSide}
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
            appHeaderNamesCsv={appHeaderNamesCsv}
            onAppHeaderNamesCsvChange={setAppHeaderNamesCsv}
            openAppNamesEditorRequest={appNamesEditorRequest}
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
    </div>
  );
}
