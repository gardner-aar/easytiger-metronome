import { useEffect, useState } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { SoundMode } from '../audio/scheduler';
import { BPMDial } from '../bpm/BPMDial';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { DEFAULT_CLICK_CONFIG, formatClickSummary } from '../clickConfig/types';
import { SoundConfigSheet } from '../soundConfig/SoundConfigSheet';
import { SettingsSheet } from '../settings/SettingsSheet';
import { applyTheme, type Theme } from '../settings/theme';
import { Sheet } from '../sheet/Sheet';
import { PlayButtonRow } from './PlayButtonRow';
import { FooterRow } from './FooterRow';
import './MainScreen.css';

const DEFAULT_TAP_TEMPO_ALPHA = 0.2;

export function MainScreen() {
  const [bpm, setBpm] = useState(120);
  const [soundMode, setSoundMode] = useState<SoundMode>('click');
  const [clickConfig, setClickConfig] = useState(DEFAULT_CLICK_CONFIG);
  const [drumGrooveKey, setDrumGrooveKey] = useState<DrumGrooveKey>('popRock');
  const [isSoundSheetOpen, setSoundSheetOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>('system');
  const [tapTempoAlpha, setTapTempoAlpha] = useState(DEFAULT_TAP_TEMPO_ALPHA);
  const [isSettingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const {
    isPlaying,
    play,
    stop,
    setBpm: setEngineBpm,
    setPattern,
    setSoundType,
    setSoundMode: setEngineSoundMode,
    setGroove,
    getScheduler,
  } = useMetronomeEngine(bpm);

  useEffect(() => {
    setEngineBpm(bpm);
  }, [bpm, setEngineBpm]);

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

  async function handlePlayStop() {
    if (isPlaying) {
      stop();
    } else {
      await play();
    }
  }

  const soundModeLabel = soundMode === 'click' ? formatClickSummary(clickConfig) : `Drums - ${DRUM_GROOVES[drumGrooveKey].label}`;

  return (
    <div className="main-screen">
      <div className="main-screen__animation">
        <PendulumAnimation isPlaying={isPlaying} getScheduler={getScheduler} />
      </div>

      <PlayButtonRow
        isPlaying={isPlaying}
        onPlayStop={handlePlayStop}
        soundModeLabel={soundModeLabel}
        onOpenSoundConfig={() => setSoundSheetOpen(true)}
        isHidden={isSoundSheetOpen || isSettingsSheetOpen}
      />

      <div className="main-screen__dial">
        <BPMDial bpm={bpm} onChange={setBpm} tapTempoAlpha={tapTempoAlpha} />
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
          theme={theme}
          onThemeChange={setTheme}
          tapTempoAlpha={tapTempoAlpha}
          onTapTempoAlphaChange={setTapTempoAlpha}
        />
      </Sheet>
    </div>
  );
}
