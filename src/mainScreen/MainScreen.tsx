import { useEffect, useRef, useState } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { SoundMode } from '../audio/scheduler';
import { BPMDial, type DialDebugInfo } from '../bpm/BPMDial';
import { DialDebugPanel } from './DialDebugPanel';
import { BPMKeypadSheet } from '../bpm/BPMKeypadSheet';
import { useTapTempo } from '../bpm/useTapTempo';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { formatClickSummary } from '../clickConfig/types';
import { SoundConfigSheet } from '../soundConfig/SoundConfigSheet';
import { SettingsSheet } from '../settings/SettingsSheet';
import { applyTheme, type Theme } from '../settings/theme';
import { ADVANCED_DEFAULTS, loadPersistedState, savePersistedState, type AnimationKey } from '../persistence/appState';
import { Sheet } from '../sheet/Sheet';
import { PlayButtonRow } from './PlayButtonRow';
import { FooterRow } from './FooterRow';
import './MainScreen.css';

const SAVE_DEBOUNCE_MS = 400;

export function MainScreen() {
  const [persisted] = useState(loadPersistedState);

  const [bpm, setBpm] = useState(persisted.bpm);
  const [animationKey] = useState<AnimationKey>(persisted.animationKey);
  const [volume, setVolume] = useState(persisted.volume);
  const [soundMode, setSoundMode] = useState<SoundMode>(persisted.soundMode);
  const [clickConfig, setClickConfig] = useState(persisted.clickConfig);
  const [drumGrooveKey, setDrumGrooveKey] = useState<DrumGrooveKey>(persisted.drumGrooveKey);
  const [theme, setTheme] = useState<Theme>(persisted.theme);
  const [tapTempoAlpha, setTapTempoAlpha] = useState(persisted.tapTempoAlpha);
  const [dialTickSpacing, setDialTickSpacing] = useState(persisted.dialTickSpacing);
  const [mmLabelSpacing, setMmLabelSpacing] = useState(persisted.mmLabelSpacing);
  const [dialCutoutPercent, setDialCutoutPercent] = useState(persisted.dialCutoutPercent);
  const [deadZoneRadius, setDeadZoneRadius] = useState(persisted.deadZoneRadius);
  const [tapRejectRadius, setTapRejectRadius] = useState(persisted.tapRejectRadius);
  const [dialTapSnapsToMM, setDialTapSnapsToMM] = useState(persisted.dialTapSnapsToMM);
  const [dialDebugOverlay, setDialDebugOverlay] = useState(persisted.dialDebugOverlay);
  const [showPendulumArc, setShowPendulumArc] = useState(persisted.showPendulumArc);
  const [pendulumArcWidth, setPendulumArcWidth] = useState(persisted.pendulumArcWidth);
  const [pendulumStopFallbackThreshold, setPendulumStopFallbackThreshold] = useState(
    persisted.pendulumStopFallbackThreshold,
  );
  // Ephemeral, not persisted -- just the latest live reading while debugging.
  const [dialDebugInfo, setDialDebugInfo] = useState<DialDebugInfo | null>(null);

  const [isSoundSheetOpen, setSoundSheetOpen] = useState(false);
  const [isSettingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const [isKeypadOpen, setKeypadOpen] = useState(false);

  const {
    isPlaying,
    play,
    stop,
    setBpm: setEngineBpm,
    setVolume: setEngineVolume,
    setPattern,
    setSoundType,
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
    setSoundType(clickConfig.soundType);
  }, [clickConfig, setPattern, setSoundType]);

  useEffect(() => {
    setGroove(drumGrooveKey);
  }, [drumGrooveKey, setGroove]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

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
        tapTempoAlpha,
        dialTickSpacing,
        mmLabelSpacing,
        dialCutoutPercent,
        deadZoneRadius,
        tapRejectRadius,
        dialTapSnapsToMM,
        dialDebugOverlay,
        showPendulumArc,
        pendulumArcWidth,
        pendulumStopFallbackThreshold,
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
    tapTempoAlpha,
    dialTickSpacing,
    mmLabelSpacing,
    dialCutoutPercent,
    deadZoneRadius,
    tapRejectRadius,
    dialTapSnapsToMM,
    dialDebugOverlay,
    showPendulumArc,
    pendulumArcWidth,
    pendulumStopFallbackThreshold,
  ]);

  async function handlePlayStop() {
    if (isPlaying) {
      stop();
    } else {
      await play();
    }
  }

  function handleRestoreAdvancedDefaults() {
    setTapTempoAlpha(ADVANCED_DEFAULTS.tapTempoAlpha);
    setDialTickSpacing(ADVANCED_DEFAULTS.dialTickSpacing);
    setMmLabelSpacing(ADVANCED_DEFAULTS.mmLabelSpacing);
    setDialCutoutPercent(ADVANCED_DEFAULTS.dialCutoutPercent);
    setDeadZoneRadius(ADVANCED_DEFAULTS.deadZoneRadius);
    setTapRejectRadius(ADVANCED_DEFAULTS.tapRejectRadius);
    setDialDebugOverlay(ADVANCED_DEFAULTS.dialDebugOverlay);
    setPendulumArcWidth(ADVANCED_DEFAULTS.pendulumArcWidth);
    setPendulumStopFallbackThreshold(ADVANCED_DEFAULTS.pendulumStopFallbackThreshold);
  }

  const tap = useTapTempo(tapTempoAlpha, setBpm);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Tapping along to a beat shouldn't require focusing anything; only
      // fire from the "nothing focused" state so other controls' own
      // space-to-activate behavior isn't hijacked.
      if (e.code === 'Space' && document.activeElement === document.body) {
        e.preventDefault();
        tap();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tap]);

  const soundModeLabel = soundMode === 'click' ? formatClickSummary(clickConfig) : `Drums - ${DRUM_GROOVES[drumGrooveKey].label}`;

  // What's actually sounding right now -- in 'drums' mode the Click
  // Config Sheet's count/subdivision/swing aren't in effect, the selected
  // Groove's are (see scheduler.ts). The Pendulum's arc/tick geometry needs
  // to match whichever pattern is really driving the clicks.
  const activeGroove = DRUM_GROOVES[drumGrooveKey];
  const pendulumSubdivision = soundMode === 'drums' ? activeGroove.subdivision : clickConfig.subdivision;
  const pendulumSwing = soundMode === 'drums' ? activeGroove.swing : clickConfig.swing;

  return (
    <div className="main-screen">
      <div className="main-screen__animation">
        <PendulumAnimation
          isPlaying={isPlaying}
          getScheduler={getScheduler}
          showArc={showPendulumArc}
          arcWidthFraction={pendulumArcWidth}
          subdivision={pendulumSubdivision}
          swing={pendulumSwing}
          stopFallbackThreshold={pendulumStopFallbackThreshold}
        />
        {dialDebugOverlay && <DialDebugPanel info={dialDebugInfo} />}
      </div>

      <div className="main-screen__dial-cluster">
        <PlayButtonRow
          bpm={bpm}
          onOpenKeypad={() => setKeypadOpen(true)}
          soundModeLabel={soundModeLabel}
          onOpenSoundConfig={() => setSoundSheetOpen(true)}
          isHidden={isSoundSheetOpen || isSettingsSheetOpen || isKeypadOpen}
        />

        <BPMDial
          bpm={bpm}
          onChange={setBpm}
          isPlaying={isPlaying}
          onPlayStop={handlePlayStop}
          onTap={tap}
          dialTickSpacing={dialTickSpacing}
          mmLabelSpacing={mmLabelSpacing}
          dialCutoutPercent={dialCutoutPercent}
          deadZoneRadius={deadZoneRadius}
          tapRejectRadius={tapRejectRadius}
          tapSnapsToMM={dialTapSnapsToMM}
          debugOverlay={dialDebugOverlay}
          onDebugInfoChange={dialDebugOverlay ? setDialDebugInfo : undefined}
        />
      </div>

      <FooterRow onOpenSettings={() => setSettingsSheetOpen(true)} />

      <Sheet
        isOpen={isSoundSheetOpen}
        onClose={() => setSoundSheetOpen(false)}
        bpm={bpm}
        isPlaying={isPlaying}
        onPlayStop={handlePlayStop}
      >
        <SoundConfigSheet
          soundMode={soundMode}
          onSoundModeChange={setSoundMode}
          clickConfig={clickConfig}
          onClickConfigChange={setClickConfig}
          drumGrooveKey={drumGrooveKey}
          onDrumGrooveChange={setDrumGrooveKey}
        />
      </Sheet>

      <Sheet
        isOpen={isSettingsSheetOpen}
        onClose={() => setSettingsSheetOpen(false)}
        bpm={bpm}
        isPlaying={isPlaying}
        onPlayStop={handlePlayStop}
      >
        <SettingsSheet
          volume={volume}
          onVolumeChange={setVolume}
          theme={theme}
          onThemeChange={setTheme}
          dialTapSnapsToMM={dialTapSnapsToMM}
          onDialTapSnapsToMMChange={setDialTapSnapsToMM}
          tapTempoAlpha={tapTempoAlpha}
          onTapTempoAlphaChange={setTapTempoAlpha}
          dialTickSpacing={dialTickSpacing}
          onDialTickSpacingChange={setDialTickSpacing}
          mmLabelSpacing={mmLabelSpacing}
          onMmLabelSpacingChange={setMmLabelSpacing}
          dialCutoutPercent={dialCutoutPercent}
          onDialCutoutPercentChange={setDialCutoutPercent}
          deadZoneRadius={deadZoneRadius}
          onDeadZoneRadiusChange={setDeadZoneRadius}
          tapRejectRadius={tapRejectRadius}
          onTapRejectRadiusChange={setTapRejectRadius}
          dialDebugOverlay={dialDebugOverlay}
          onDialDebugOverlayChange={setDialDebugOverlay}
          showPendulumArc={showPendulumArc}
          onShowPendulumArcChange={setShowPendulumArc}
          pendulumArcWidth={pendulumArcWidth}
          onPendulumArcWidthChange={setPendulumArcWidth}
          pendulumStopFallbackThreshold={pendulumStopFallbackThreshold}
          onPendulumStopFallbackThresholdChange={setPendulumStopFallbackThreshold}
          onRestoreAdvancedDefaults={handleRestoreAdvancedDefaults}
        />
      </Sheet>

      <BPMKeypadSheet isOpen={isKeypadOpen} onClose={() => setKeypadOpen(false)} onCommit={setBpm} />
    </div>
  );
}
