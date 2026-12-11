import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { useActivePattern } from '../audio/useActivePattern';
import { getAudioContext, resumeAudioContext } from '../audio/audioEngine';
import { setOutputDarken } from '../audio/outputBus';
import { preloadClickKits } from '../audio/sampleBank';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { SoundMode } from '../audio/scheduler';
import { BPMDial, type DialDebugInfo } from '../bpm/BPMDial';
import { DialDebugPanel } from './DialDebugPanel';
import { BPMKeypadSheet } from '../bpm/BPMKeypadSheet';
import { useTapSession } from '../bpm/useTapSession';
import { useHoldToSkipMM } from '../bpm/useHoldToSkipMM';
import { adjacentMMTick, clampBpm } from '../bpm/constants';
import { useKeyboardShortcuts } from '../keyboard/useKeyboardShortcuts';
import { ShortcutHelp } from '../keyboard/ShortcutHelp';
import { type ShortcutId, type ShortcutScope } from '../keyboard/shortcuts';
import { ShortcutHintsContext } from '../keyboard/shortcutHints';
import { requestUpdateKey } from '../pwa/updateKey';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { KaraokeAnimation } from '../animation/KaraokeAnimation';
import { TrainAnimation } from '../animation/TrainAnimation';
import { BeatCounter } from '../animation/BeatCounter';
import { useDownbeatFlash } from '../animation/useDownbeatFlash';
import type { DownbeatFlash } from '../animation/downbeatFlash';
import { ANIMATION_ORDER } from '../animation/animationList';
import { useTimedToast } from './useTimedToast';
import { SettingsSheet } from '../settings/SettingsSheet';
import { applyHue, applyTheme, THEME_OPTIONS, themeLabel, type Theme } from '../settings/theme';
import { paletteKey, type ColorName, type Vividness } from '../settings/explorerPalettes';
import {
  ADVANCED_DEFAULTS,
  ANIM_TAP_TOAST_MAX,
  loadPersistedState,
  restoredDefaults,
  savePersistedState,
  type AnimationKey,
  type PersistedAppState,
} from '../persistence/appState';
import { Sheet } from '../sheet/Sheet';
import { TopBar } from './TopBar';
import { BpmSoundRow } from './BpmSoundRow';
import { PlayButton, StepButton } from './DialButtons';
import { VolumeButton } from './VolumeButton';
import { VisualSheet } from './VisualSheet';
import { SoundSheet } from './SoundSheet';
import { soundPillParts, visualPillParts } from './pillLabels';
import { hasSoundPending, soundPending } from './soundPending';
import { usePendingTransition } from './usePendingTransition';
import { useQueueLog } from './useQueueLog';
import { DebugOverlay } from '../debug/overlay/DebugOverlay';
import { DISMISS_UPDATE_EVENT, PREVIEW_UPDATE_BANNER_EVENT } from '../pwa/checkForUpdate';
import { LogsPage } from '../debug/overlay/LogsPage';
import { QueuePage } from '../debug/overlay/QueuePage';
import { TipsPage, type ModalPreview, type TipCounter } from '../debug/overlay/TipsPage';
import { AudioSessionPage } from '../debug/overlay/AudioSessionPage';
import { CrashPage } from '../debug/overlay/CrashPage';
import { BackupRestore } from '../settings/BackupRestore';
import { error as logError, info, isConsoleLoggingEnabled, setConsoleLoggingEnabled } from '../debug/log';
import { AboutCard } from '../pwa/AboutCard';
import { InstallGuide } from '../pwa/InstallGuide';
import { WelcomeCard } from '../pwa/WelcomeCard';
import { DevTag } from '../pwa/DevTag';
import { getArrivalVia, getInstallContext, isDevSite, isPhoneBrowser, shareUrl } from '../pwa/installContext';
import { DESKTOP_PANEL_QUERY, useMediaQuery } from '../pwa/desktopPanels';
import { DesktopPanel } from '../pwa/DesktopPanel';
import { PwaUpdatePrompt } from '../pwa/PwaUpdatePrompt';
import { useScreenWakeLock } from '../pwa/screenWakeLock';
import { renderSynthKits } from '../audio/synthBank';
import { BrowserLandscapeNotice } from './BrowserLandscapeNotice';
import './MainScreen.css';

const SAVE_DEBOUNCE_MS = 400;

// Below this horizontal distance (px), a pointer down/up on the Animation
// Area doesn't count as a swipe -- lets a stray tap/wobble pass through
// without switching animations.
const SWIPE_THRESHOLD_PX = 60;

// Settings > Controls > Tap Animation to Start/Stop: a touch that stays
// within this many px and lifts within this many ms is a tap, not a swipe
// or a hold.
const ANIM_TAP_SLOP_PX = 10;
const ANIM_TAP_MAX_MS = 500;

// Swipe order for the Animation Area (see onAnimationPointerUp) is
// ANIMATION_ORDER (animationList.ts) -- swiping left advances, swiping right
// goes back, wrapping at either end.

// The volume keys' step -- coarser than VolumeSlider's own arrow step (2%,
// VolumeButton.tsx), which is for fine positioning once the slider has focus.
const VOLUME_KEY_STEP = 0.05;

// How long a shortcut's toast (Click Sound, Theme) stays up.
const MODE_TOAST_MS = 1500;

// The Theme shortcut's cycle, in Settings > Theme's order.
const THEME_ORDER: readonly Theme[] = THEME_OPTIONS.map((o) => o.key);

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
  // Bumped by each [ / ] press, so VolumeButton shows the new level.
  const [volumeKeyPresses, setVolumeKeyPresses] = useState(0);
  const [soundMode, setSoundMode] = useState<SoundMode>(persisted.soundMode);
  const [clickConfig, setClickConfig] = useState(persisted.clickConfig);
  const [drumGrooveKey, setDrumGrooveKey] = useState<DrumGrooveKey>(persisted.drumGrooveKey);
  const [theme, setTheme] = useState<Theme>(persisted.theme);
  const [mainColor, setMainColor] = useState<ColorName>(persisted.mainColor);
  const [animationColor, setAnimationColor] = useState<ColorName>(persisted.animationColor);
  const [colorVividness, setColorVividness] = useState<Vividness>(persisted.colorVividness);
  const [colorsChosen, setColorsChosen] = useState(persisted.colorsChosen);
  const [beatCounter, setBeatCounter] = useState(persisted.beatCounter);
  const [animTapToastsShown, setAnimTapToastsShown] = useState(persisted.animTapToastsShown);
  const [downbeatFlash, setDownbeatFlash] = useState<DownbeatFlash>(persisted.downbeatFlash);
  const [welcomeShown, setWelcomeShown] = useState(persisted.welcomeShown);
  // Where it's open (installContext.ts). A phone or tablet browser gets the
  // website's line at the bottom (versionMark). (Until 2026-11-04 the website
  // also opened to a post-install screen once "Yes, it's there" was tapped:
  // removed so every device and browser gets the same screens.)
  const [installContext] = useState(getInstallContext);
  const phoneBrowser = isPhoneBrowser(installContext);
  // The About card (AboutCard.tsx, 2026-11-04): from a tap on the tiger in
  // every version, and by itself only on arriving from one of our QR codes
  // (?via=, installContext.ts) -- never as a surprise on an ordinary visit.
  const [showAbout, setShowAbout] = useState(() => getArrivalVia() !== null);
  // The Debug Overlay's Tips page previews (2026-11-04): a modal on demand,
  // each variant forced, nothing saved. null: not previewing.
  const [aboutTipPreview, setAboutTipPreview] = useState<boolean | null>(null);
  const [welcomePreview, setWelcomePreview] = useState<{ autoLockNote: boolean } | null>(null);
  // The Home Screen version's first launch on a phone or tablet (a desktop
  // window has no Home Screen to point at).
  const [touchDevice] = useState(() => !window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  const [dialDebugOverlay, setDialDebugOverlay] = useState(persisted.dialDebugOverlay);
  // The Debug Overlay (src/debug/overlay/), toggled by the gear's corner swipe.
  const [isDebugOverlayOpen, setDebugOverlayOpen] = useState(false);
  const [clickRoleGainsDb, setClickRoleGainsDb] = useState(persisted.clickRoleGainsDb);
  const [darken, setDarken] = useState(persisted.darken);
  const [keyboardShortcuts, setKeyboardShortcuts] = useState(persisted.keyboardShortcuts);
  const [keyboardSeen, setKeyboardSeen] = useState(persisted.keyboardSeen);
  const [stayAwakeMinutes, setStayAwakeMinutes] = useState(persisted.stayAwakeMinutes);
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
  function openSettings() {
    setSettingsSheetOpen(true);
  }
  // The Visual and Sound pills' sheets.
  const [isVisualSheetOpen, setVisualSheetOpen] = useState(false);
  const [isSoundSheetOpen, setSoundSheetOpen] = useState(false);
  const [isKeypadOpen, setKeypadOpen] = useState(false);
  const keypadAnchorRef = useRef<HTMLElement | null>(null);
  // A digit key opens the keypad with that digit already typed.
  const [keypadInitialDigits, setKeypadInitialDigits] = useState('');
  const [isShortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  // The iOS Safari guide (InstallGuide.tsx), full screen: from Settings > Add
  // to Home Screen (Guides), over the sheet. (The other guides are a Settings
  // page.)
  const [isInstallGuideOpen, setInstallGuideOpen] = useState(false);

  // Settings > Color. data-anim-hue on the animation area; left unset when
  // it's the same Color as the page's, so it simply follows it.
  const hueTheme = paletteKey(mainColor, colorVividness);
  const animationHue = paletteKey(animationColor, colorVividness);
  const shownAnimationHue = animationHue === hueTheme ? undefined : animationHue;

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

  // Screen stays on while playing and stayAwakeMinutes after Stop.
  useScreenWakeLock(isPlaying, stayAwakeMinutes);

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
  // persisted kit first (see sampleBank.ts), and pre-render the synth kits
  // (synthBank.ts, an OfflineAudioContext -- no gesture needed either). Deliberately not awaited by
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
      void renderSynthKits(getAudioContext());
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
      mainColor,
      animationColor,
      colorVividness,
      colorsChosen,
      beatCounter,
      animTapToastsShown,
      downbeatFlash,
      welcomeShown,
      dialDebugOverlay,
      clickRoleGainsDb,
      darken,
      keyboardShortcuts,
      stayAwakeMinutes,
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
      mainColor,
      animationColor,
      colorVividness,
      colorsChosen,
      beatCounter,
      animTapToastsShown,
      downbeatFlash,
      welcomeShown,
      dialDebugOverlay,
      clickRoleGainsDb,
      darken,
      keyboardShortcuts,
      stayAwakeMinutes,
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

  // Settings > Advanced > Restore Defaults: everything, like iOS's Reset All
  // Settings (2026-11-05; until then only the Advanced page's own settings,
  // which looked like it did nothing). Kept: whether the welcome was seen (it
  // isn't a setting, and shouldn't pop up again) and keyboardSeen (a fact
  // about the device). Colors go back to where it's open (restoredDefaults).
  function handleRestoreDefaults() {
    const d = restoredDefaults();
    info('[settings] restore defaults');
    setBpm(d.bpm);
    setAnimationKey(d.animationKey);
    setVolume(d.volume);
    setSoundMode(d.soundMode);
    setClickConfig(d.clickConfig);
    setDrumGrooveKey(d.drumGrooveKey);
    setTheme(d.theme);
    setMainColor(d.mainColor);
    setAnimationColor(d.animationColor);
    setColorVividness(d.colorVividness);
    setColorsChosen(d.colorsChosen);
    setBeatCounter(d.beatCounter);
    setDownbeatFlash(d.downbeatFlash);
    setAnimTapToastsShown(d.animTapToastsShown);
    setDialDebugOverlay(d.dialDebugOverlay);
    setClickRoleGainsDb(d.clickRoleGainsDb);
    setDarken(d.darken);
    setKeyboardShortcuts(d.keyboardShortcuts);
    setStayAwakeMinutes(d.stayAwakeMinutes);
    // Not in PersistedAppState (see the state declaration above).
    handleConsoleLoggingEnabledChange(false);
  }

  // Every one-time tip, for the Debug Overlay's Tips page: a new tip adds its
  // counter here and to handleResetTipCounters.
  const tipCounters: TipCounter[] = [
    {
      name: 'Started / Stopped',
      description: '"Started · tap again to stop" when a tap on the animation area starts or stops the metronome.',
      shown: animTapToastsShown,
      max: ANIM_TAP_TOAST_MAX,
    },
    {
      name: 'Welcome',
      description: '"Success!": the Home Screen version\'s first launch on a phone or tablet.',
      shown: welcomeShown ? 1 : 0,
      max: 1,
    },
  ];

  // Every modal whose text depends on the device, one button per variant, for
  // the Debug Overlay's Tips page: a new special case adds its entries here.
  const modalPreviews: ModalPreview[] = [
    {
      label: 'Welcome + Auto-Lock note',
      description:
        "The Home Screen version's first launch on an iPhone before iOS 18.4 (the wake lock does nothing there).",
      onShow: () => {
        setDebugOverlayOpen(false);
        setWelcomePreview({ autoLockNote: true });
      },
    },
    {
      label: 'Welcome',
      description: "The Home Screen version's first launch on any other phone or tablet.",
      onShow: () => {
        setDebugOverlayOpen(false);
        setWelcomePreview({ autoLockNote: false });
      },
    },
    {
      label: 'About card + Home Screen FYI',
      description: 'In a phone or tablet browser (a tap on the tiger, or a QR arrival).',
      onShow: () => {
        setDebugOverlayOpen(false);
        setAboutTipPreview(true);
        setShowAbout(true);
      },
    },
    {
      label: 'New version banner',
      description:
        'When an update has downloaded (and not while Settings > Check for Update shows). Update Now here shows Updating… for a moment, with no reload.',
      onShow: () => {
        setDebugOverlayOpen(false);
        window.dispatchEvent(new Event(PREVIEW_UPDATE_BANNER_EVENT));
      },
    },
    {
      label: 'About card',
      description: 'In the Home Screen version and on a computer.',
      onShow: () => {
        setDebugOverlayOpen(false);
        setAboutTipPreview(false);
        setShowAbout(true);
      },
    },
  ];

  function handleResetTipCounters() {
    setAnimTapToastsShown(ADVANCED_DEFAULTS.animTapToastsShown);
    setWelcomeShown(false);
  }

  function handleConsoleLoggingEnabledChange(next: boolean) {
    setConsoleLoggingEnabled(next);
    setConsoleLoggingEnabledState(next);
  }

  const showWelcome = installContext === 'installed' && touchDevice && !welcomeShown;

  const closeAbout = useCallback(() => {
    setShowAbout(false);
    setAboutTipPreview(null);
  }, []);
  const closeWelcome = useCallback(() => setWelcomeShown(true), []);

  // Swipe left/right on the Animation Area to switch animations. Deliberately
  // the simplest possible gesture handling: track only the down/up points
  // (no per-move drag-following, no crossfade) so the old animation's rAF
  // loop unmounts and the new one mounts on the same frame, with the two
  // never running -- or being drawn -- at once.
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  // Set by a tap that just played/stopped, for that same tap's click (below).
  const animTapClickRef = useRef(false);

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
    swipeStartRef.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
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
    const isTap =
      Math.abs(dx) <= ANIM_TAP_SLOP_PX && Math.abs(dy) <= ANIM_TAP_SLOP_PX && e.timeStamp - start.t <= ANIM_TAP_MAX_MS;
    if (isTap) {
      if (e.button === 0) animTapPlayStopNow();
      return;
    }
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
    stepAnimation(dx < 0 ? 1 : -1);
  }

  // A tap acts on pointerup -- a completed gesture, which iOS Safari's audio
  // unlock wants anyway, and it can't be the start of a swipe until then.
  // Shows "Started"/"Stopped" the first ANIM_TAP_TOAST_MAX times, so a
  // surprised student or teacher learns what happened.
  function animTapPlayStopNow() {
    const wasPlaying = isPlaying;
    animTapClickRef.current = true;
    void handlePlayStop();
    if (animTapToastsShown < ANIM_TAP_TOAST_MAX) {
      showAnimToast(wasPlaying ? 'Stopped · tap again to start' : 'Started · tap again to stop');
      setAnimTapToastsShown(animTapToastsShown + 1);
    }
  }

  // The same tap's click: a second, independent resume() (CLAUDE.md
  // "AudioContext autoplay unlock"), only resuming, never toggling again.
  function onAnimationClick() {
    if (!animTapClickRef.current) return;
    animTapClickRef.current = false;
    void resumeAudioContext();
  }

  function onAnimationPointerCancel() {
    swipeStartRef.current = null;
  }

  const { startHold, clearHold } = useHoldToSkipMM(bpm, setBpm);

  // The dial's Tap button (see useTapSession.ts): from the TAP_MIN_TAPS-th
  // tap on, each tap sets the live BPM, and any other control ends the session.
  const {
    state: tapSession,
    tap,
    endSession: endTapSession,
    tapButtonRef,
  } = useTapSession({
    volume,
    setBpm,
  });

  // Feedback above the Sound pill for shortcut changes with no other clear
  // trace on screen (Theme).
  const [modeToast, showModeToast] = useTimedToast(MODE_TOAST_MS);
  // The same, for the animation area (its tap to start/stop): drawn in the
  // area's top third.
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
      : isSettingsSheetOpen || isVisualSheetOpen || isSoundSheetOpen || isInstallGuideOpen || showAbout || showWelcome || welcomePreview !== null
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
        // Settings handles its own Esc (back a page, then close). On the main
        // screen it's also the update banner's Later (a no-op without one).
        if (isShortcutHelpOpen) setShortcutHelpOpen(false);
        else if (shortcutScope === 'main') window.dispatchEvent(new Event(DISMISS_UPDATE_EVENT));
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
      case 'soundSheet':
        setSoundSheetOpen(true);
        break;
      case 'visualSheet':
        setVisualSheetOpen(true);
        break;
      case 'volumeUp':
      case 'volumeDown': {
        const step = id === 'volumeUp' ? VOLUME_KEY_STEP : -VOLUME_KEY_STEP;
        setVolume((v) => Math.round(Math.min(1, Math.max(0, v + step)) * 100) / 100);
        setVolumeKeyPresses((n) => n + 1);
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
        showModeToast(`Theme: ${themeLabel(next)}`);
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
      case 'debugOverlay':
        setDebugOverlayOpen((open) => !open);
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
  const hintsActive = keyboardShortcuts && (finePointer || keyboardSeen);
  // On a roomy desktop a panel beside the card says what the app is for,
  // hands it to a phone and, with hints on, points to the shortcuts
  // (DesktopPanel.tsx).
  const desktopPanelRoom = useMediaQuery(DESKTOP_PANEL_QUERY);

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

  // Bounce (key 'karaoke') shows the whole bar itself (Count off: the heart and
  // the Sub's syllables), so the Beat Counter strip is hidden there and the
  // Visual sheet's Beat Counter switch is unavailable, whatever the setting.
  const karaokeShowsCount = animationKey === 'karaoke';

  const pendingTransition = usePendingTransition(getScheduler, isPlaying);

  // Flash Downbeat (the Visual sheet), written straight onto the root, so the
  // animation frame and the Top bar both see it.
  const screenRef = useRef<HTMLDivElement | null>(null);
  useDownbeatFlash(screenRef, getScheduler, isPlaying, downbeatFlash);
  const queueLog = useQueueLog(getScheduler, isDebugOverlayOpen);

  // The Beat Counter needs a Count or a Sub: with Count off it's just the
  // Sub's dots, restarting every beat (2026-10-09; hidden with Count off
  // 2026-10-06 to 10-09), and with both off it would be a lone dot. Drums
  // always have a Count.
  const beatCounterNA = karaokeShowsCount
    ? 'N/A because Bounce shows count & subdiv already'
    : liveCount === null && liveSubdivision === null
      ? 'N/A because Count and Subdivision are off'
      : null;
  const beatCounterAvailable = beatCounterNA === null;
  const pendingSound = soundPending(pendingTransition);
  const visualParts = visualPillParts(
    animationKey,
    beatCounter,
    beatCounterAvailable,
    downbeatFlash,
    liveCount,
    liveSubdivision,
  );
  const soundParts = soundPillParts(soundMode, clickConfig, drumGrooveKey);

  return (
    <ShortcutHintsContext value={hintsActive}>
    {/* The "new version" banner: position: fixed, so its place in the DOM
        doesn't move it -- before the main screen so it's first in the Tab
        order (a Tab press reaches Update Now), and inside the hints context
        for its key hints. It never takes focus itself: it comes up on its
        own, maybe mid-lesson, and Space must stay Play / Stop. */}
    <PwaUpdatePrompt />
    <div ref={screenRef} className="main-screen" data-flash-style={downbeatFlash}>
      {/* The top row (2026-09-30, the "big buttons" wireframe): the Visual
          pill, the gear, and the logo's corner. */}
      <TopBar
        visualParts={visualParts}
        onOpenVisual={() => setVisualSheetOpen(true)}
        animHue={shownAnimationHue}
        onOpenSettings={() => openSettings()}
        onGearCornerSwipe={() => setDebugOverlayOpen((open) => !open)}
        onLogoTap={() => setShowAbout(true)}
      />

      <div
        className="main-screen__animation"
        onPointerDown={onAnimationPointerDown}
        onPointerUp={onAnimationPointerUp}
        onPointerCancel={onAnimationPointerCancel}
        onClick={onAnimationClick}
      >
        <div className="main-screen__animation-frame" data-anim-hue={shownAnimationHue}>
          {/* Not with Count and Sub both off (beatCounterNA above). The gated
              pattern, so it goes and comes back when the audio does. */}
          {beatCounter && (gatedPattern.count !== null || gatedPattern.subdivision !== null) && !karaokeShowsCount && (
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
            />
          ) : animationKey === 'train' ? (
            <TrainAnimation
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
              bpm={bpm}
            />
          )}
          </div>

          {/* On top of everything in the area (DevTag: only off production). */}
          <DevTag className="main-screen__dev-tag" />
          {animToast && (
            <div key={animToast.id} className="main-screen__anim-toast" role="status">
              {animToast.text}
            </div>
          )}
        </div>
        {/* Flash Downbeat > Top: a bar that hangs from the animation area's
            top edge. An element rather than a pseudo-element so it can carry
            the animation's Color, like the frame's flashes (MainScreen.css). */}
        {downbeatFlash === 'line' && (
          <span className="main-screen__flash-line" data-anim-hue={shownAnimationHue} />
        )}
        {dialDebugOverlay && <DialDebugPanel info={dialDebugInfo} />}
        {isDebugOverlayOpen && (
          <DebugOverlay
            onClose={() => setDebugOverlayOpen(false)}
            pages={[
              {
                tab: 'Logs',
                content: (
                  <LogsPage
                    consoleLoggingEnabled={consoleLoggingEnabled}
                    onConsoleLoggingEnabledChange={handleConsoleLoggingEnabledChange}
                  />
                ),
              },
              {
                tab: 'Queue',
                content: (
                  <QueuePage
                    queueLog={queueLog}
                    bpm={bpm}
                    dialDebugOverlay={dialDebugOverlay}
                    onDialDebugOverlayChange={setDialDebugOverlay}
                  />
                ),
              },
              { tab: 'Backup', content: <BackupRestore current={persistedSnapshot} /> },
              { tab: 'Tips', content: <TipsPage tips={tipCounters} onReset={handleResetTipCounters} previews={modalPreviews} /> },
              {
                tab: 'Session',
                content: <AudioSessionPage isPlaying={isPlaying} />,
              },
              { tab: 'Crash', content: <CrashPage /> },
            ]}
          />
        )}
      </div>

      {/* BPMDial renders the .main-screen__dial-cluster surface itself (it owns
          the gesture handlers), with the BPM/Sound row above the ring and the
          buttons in its center and corners inside it, so a drag can start
          anywhere in the cluster but never on one of those controls. */}
      <BPMDial
        bpm={bpm}
        onChange={setBpm}
        tapSession={tapSession}
        onTap={tap}
        tapButtonRef={tapButtonRef}
        debugOverlay={dialDebugOverlay}
        onDebugInfoChange={dialDebugOverlay ? setDialDebugInfo : undefined}
        topRow={
          <BpmSoundRow
            bpm={bpm}
            onOpenKeypad={(anchor) => openKeypad(anchor, '')}
            soundParts={soundParts}
            onOpenSound={() => setSoundSheetOpen(true)}
            soundPending={hasSoundPending(pendingSound)}
            getScheduler={getScheduler}
            toast={modeToast}
            debugOverlay={dialDebugOverlay}
          />
        }
        center={<PlayButton isPlaying={isPlaying} onPlayStop={handlePlayStop} debugOverlay={dialDebugOverlay} />}
        cornerTopLeft={
          <StepButton
            direction={-1}
            bpm={bpm}
            onChange={setBpm}
            startHold={startHold}
            clearHold={clearHold}
            debugOverlay={dialDebugOverlay}
          />
        }
        cornerTopRight={
          <StepButton
            direction={1}
            bpm={bpm}
            onChange={setBpm}
            startHold={startHold}
            clearHold={clearHold}
            debugOverlay={dialDebugOverlay}
          />
        }
        cornerBottomRight={
          <VolumeButton
            volume={volume}
            onVolumeChange={setVolume}
            keyPresses={volumeKeyPresses}
            debugOverlay={dialDebugOverlay}
          />
        }
      />

      <Sheet
        isOpen={isVisualSheetOpen}
        onClose={() => setVisualSheetOpen(false)}
        backdrop="light"
        animHue={shownAnimationHue}
      >
        {(headerSlot) => (
          <VisualSheet
            isOpen={isVisualSheetOpen}
            onClose={() => setVisualSheetOpen(false)}
            headerSlot={headerSlot}
            animationKey={animationKey}
            onAnimationKeyChange={setAnimationKey}
            beatCounter={beatCounter}
            onBeatCounterChange={setBeatCounter}
            beatCounterNA={beatCounterNA}
            downbeatFlash={downbeatFlash}
            flashAvailable={liveCount !== null}
            onDownbeatFlashChange={setDownbeatFlash}
          />
        )}
      </Sheet>

      <Sheet
        isOpen={isSoundSheetOpen}
        onClose={() => setSoundSheetOpen(false)}
        backdrop="light"
        panelClassName="sound-sheet-panel"
      >
        {(headerSlot) => (
          <SoundSheet
            isOpen={isSoundSheetOpen}
            onClose={() => setSoundSheetOpen(false)}
            headerSlot={headerSlot}
            isPlaying={isPlaying}
            volume={volume}
            clickRoleGainsDb={clickRoleGainsDb}
            soundMode={soundMode}
            onSoundModeChange={setSoundMode}
            clickConfig={clickConfig}
            onClickConfigChange={setClickConfig}
            drumGrooveKey={drumGrooveKey}
            onDrumGrooveChange={setDrumGrooveKey}
            pending={pendingSound}
          />
        )}
      </Sheet>

      <Sheet isOpen={isSettingsSheetOpen} onClose={() => setSettingsSheetOpen(false)}>
        {(headerSlot) => (
          <SettingsSheet
            onClose={() => setSettingsSheetOpen(false)}
            headerSlot={headerSlot}
            isOpen={isSettingsSheetOpen}
            guideOpen={isInstallGuideOpen}
            theme={theme}
            onThemeChange={setTheme}
            mainColor={mainColor}
            onMainColorChange={(c) => {
              setMainColor(c);
              setColorsChosen(true);
            }}
            animationColor={animationColor}
            onAnimationColorChange={(c) => {
              setAnimationColor(c);
              setColorsChosen(true);
            }}
            colorVividness={colorVividness}
            onColorVividnessChange={setColorVividness}
            stayAwakeMinutes={stayAwakeMinutes}
            onStayAwakeMinutesChange={setStayAwakeMinutes}
            clickRoleGainsDb={clickRoleGainsDb}
            isPlaying={isPlaying}
            volume={volume}
            clickKit={clickConfig.clickKit}
            darken={darken}
            onDarkenChange={setDarken}
            onClickRoleGainDbChange={(role, db) => setClickRoleGainsDb((gains) => ({ ...gains, [role]: db }))}
            keyboardLikely={finePointer || keyboardSeen}
            keyboardShortcuts={keyboardShortcuts}
            onKeyboardShortcutsChange={setKeyboardShortcuts}
            onRestoreDefaults={handleRestoreDefaults}
            onOpenSafariGuide={() => setInstallGuideOpen(true)}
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
      {desktopPanelRoom && (
        <DesktopPanel showKeys={hintsActive} onOpenHelp={() => setShortcutHelpOpen(true)} />
      )}

      {isInstallGuideOpen && <InstallGuide onClose={() => setInstallGuideOpen(false)} />}
      {welcomePreview ? (
        <WelcomeCard autoLockNote={welcomePreview.autoLockNote} onDone={() => setWelcomePreview(null)} />
      ) : (
        showWelcome && <WelcomeCard onDone={closeWelcome} />
      )}
      {showAbout && (
        <AboutCard
          shareUrl={shareUrl(installContext, touchDevice)}
          onClose={closeAbout}
          homeScreenTip={aboutTipPreview ?? phoneBrowser}
        />
      )}

      {/* Which version this is, at a glance (2026-10-28): the Home Screen
          version says so under the dial; the website has a hairline at the
          page's bottom edge, just above Safari's toolbar. */}
      {installContext === 'installed' && <p className="version-mark version-mark--home">Home Screen Version</p>}
      {phoneBrowser && (
        <div className={`version-mark version-mark--website${isDevSite() ? ' version-mark--dev' : ''}`} aria-hidden="true" />
      )}

      <BrowserLandscapeNotice isPlaying={isPlaying} onStop={() => void handlePlayStop()} />
    </div>
    </ShortcutHintsContext>
  );
}
