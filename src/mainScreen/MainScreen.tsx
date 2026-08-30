import { useEffect, useState } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { SoundMode } from '../audio/scheduler';
import { BPMDial } from '../bpm/BPMDial';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { DEFAULT_CLICK_CONFIG, formatClickSummary } from '../clickConfig/types';
import { SoundConfigSheet } from '../soundConfig/SoundConfigSheet';
import { Sheet } from '../sheet/Sheet';
import { PlayButtonRow } from './PlayButtonRow';
import { FooterRow } from './FooterRow';
import './MainScreen.css';

export function MainScreen() {
  const [bpm, setBpm] = useState(120);
  const [soundMode, setSoundMode] = useState<SoundMode>('click');
  const [clickConfig, setClickConfig] = useState(DEFAULT_CLICK_CONFIG);
  const [drumGrooveKey, setDrumGrooveKey] = useState<DrumGrooveKey>('popRock');
  const [isSoundSheetOpen, setSoundSheetOpen] = useState(false);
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
        isHidden={isSoundSheetOpen}
      />

      <div className="main-screen__dial">
        <BPMDial bpm={bpm} onChange={setBpm} />
      </div>

      <FooterRow
        onOpenSettings={() => {
          if (import.meta.env.DEV) console.log('[MainScreen] Settings Sheet not built yet');
        }}
      />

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
    </div>
  );
}
