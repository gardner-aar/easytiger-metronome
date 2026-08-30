import { useEffect, useState } from 'react';
import { useMetronomeEngine } from '../audio/useMetronomeEngine';
import { BPMDial } from '../bpm/BPMDial';
import { PendulumAnimation } from '../animation/PendulumAnimation';
import { PlayButtonRow } from './PlayButtonRow';
import { FooterRow } from './FooterRow';
import './MainScreen.css';

export function MainScreen() {
  const [bpm, setBpm] = useState(120);
  const { isPlaying, play, stop, setBpm: setEngineBpm, getScheduler } = useMetronomeEngine(bpm);

  useEffect(() => {
    setEngineBpm(bpm);
  }, [bpm, setEngineBpm]);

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
        soundModeLabel="Click"
        onOpenSoundConfig={() => {
          if (import.meta.env.DEV) console.log('[MainScreen] Click Config Sheet not built yet');
        }}
      />

      <div className="main-screen__dial">
        <BPMDial bpm={bpm} onChange={setBpm} />
      </div>

      <FooterRow
        onOpenSettings={() => {
          if (import.meta.env.DEV) console.log('[MainScreen] Settings Sheet not built yet');
        }}
      />
    </div>
  );
}
