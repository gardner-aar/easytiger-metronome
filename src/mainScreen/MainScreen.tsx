import { useEffect, useState } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { BPMDial } from '../bpm/BPMDial';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { ClickConfigSheet } from '../clickConfig/ClickConfigSheet';
import { DEFAULT_CLICK_CONFIG, formatClickSummary } from '../clickConfig/types';
import { Sheet } from '../sheet/Sheet';
import { PlayButtonRow } from './PlayButtonRow';
import { FooterRow } from './FooterRow';
import './MainScreen.css';

export function MainScreen() {
  const [bpm, setBpm] = useState(120);
  const [clickConfig, setClickConfig] = useState(DEFAULT_CLICK_CONFIG);
  const [isClickSheetOpen, setClickSheetOpen] = useState(false);
  const { isPlaying, play, stop, setBpm: setEngineBpm, setPattern, setSoundType, getScheduler } =
    useMetronomeEngine(bpm);

  useEffect(() => {
    setEngineBpm(bpm);
  }, [bpm, setEngineBpm]);

  useEffect(() => {
    setPattern({ count: clickConfig.count, subdivision: clickConfig.subdivision, swing: clickConfig.swing });
    setSoundType(clickConfig.soundType);
  }, [clickConfig, setPattern, setSoundType]);

  async function handlePlayStop() {
    if (isPlaying) {
      stop();
    } else {
      await play();
    }
  }

  return (
    <div className="main-screen">
      <div className="main-screen__animation">
        <PendulumAnimation isPlaying={isPlaying} getScheduler={getScheduler} />
      </div>

      <PlayButtonRow
        isPlaying={isPlaying}
        onPlayStop={handlePlayStop}
        soundModeLabel={formatClickSummary(clickConfig)}
        onOpenSoundConfig={() => setClickSheetOpen(true)}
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
        isOpen={isClickSheetOpen}
        onClose={() => setClickSheetOpen(false)}
        bpm={bpm}
        isPlaying={isPlaying}
        onPlayStop={handlePlayStop}
      >
        <ClickConfigSheet config={clickConfig} onChange={setClickConfig} />
      </Sheet>
    </div>
  );
}
