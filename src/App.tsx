import { useEffect, useRef, useState } from 'react';
import { getAudioContext } from './audio/audioEngine';
import { useMetronomeEngine } from './audio/useMetronomeEngine';
import './App.css';

const MIN_BPM = 40;
const MAX_BPM = 240;
const FLASH_WINDOW_SEC = 0.1;

function App() {
  const [bpm, setBpmValue] = useState(120);
  const { isPlaying, play, stop, setBpm, getScheduler } = useMetronomeEngine(bpm);
  const flashRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setBpm(bpm);
  }, [bpm, setBpm]);

  // Beat flash reads the audio clock directly each frame rather than reacting
  // to React state, per CLAUDE.md's animation-sync rule — this is a stand-in
  // for the real Pendulum animation, proving the same sync pattern it'll use.
  useEffect(() => {
    let rafId: number;

    function frame() {
      const flashEl = flashRef.current;
      if (flashEl) {
        const now = getAudioContext().currentTime;
        const beats = getScheduler().getRecentBeats();
        let sinceLastBeat = Infinity;
        for (const beat of beats) {
          if (beat.time <= now) {
            sinceLastBeat = now - beat.time;
          }
        }
        flashEl.style.opacity = sinceLastBeat < FLASH_WINDOW_SEC ? '1' : '0.15';
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  function handleBpmChange(next: number) {
    setBpmValue(Math.min(MAX_BPM, Math.max(MIN_BPM, next)));
  }

  async function handlePlayStop() {
    if (isPlaying) {
      stop();
    } else {
      await play();
    }
  }

  return (
    <div className="engine-test">
      <p className="engine-test__label">Audio scheduler test harness — not final UI</p>

      <div ref={flashRef} className="engine-test__flash" />

      <div className="engine-test__bpm">
        <button type="button" onClick={() => handleBpmChange(bpm - 1)} aria-label="Decrease BPM">
          −
        </button>
        <span className="engine-test__bpm-value">{bpm}</span>
        <button type="button" onClick={() => handleBpmChange(bpm + 1)} aria-label="Increase BPM">
          +
        </button>
      </div>

      <button type="button" className="engine-test__play" onClick={handlePlayStop}>
        {isPlaying ? 'Stop' : 'Play'}
      </button>
    </div>
  );
}

export default App;
