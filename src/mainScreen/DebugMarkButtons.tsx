import { useEffect, useRef, useState } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import { getAudioSessionState, getAudioSessionType } from '../audio/audioSession';
import { info } from '../debug/log';
import './DebugMarkButtons.css';

// TEMPORARY (2026-10-16): manual marks for the Dynamic Island investigation --
// does the tiger (Now Playing artwork) show on Play, and when does it go?
// Tap a button the moment you see it; each tap writes one Info Log line with
// the play state, audio session and AudioContext state, and how long since
// the last Play/Stop (plus the session's own state), so it lines up with the [audioEngine] / [audioSession]
// lines around it. Remove with the investigation.

type Mark = 'shown' | 'gone';

export function DebugMarkButtons({ isPlaying }: { isPlaying: boolean }) {
  const changedAtRef = useRef(performance.now());
  const [counts, setCounts] = useState<Record<Mark, number>>({ shown: 0, gone: 0 });

  useEffect(() => {
    changedAtRef.current = performance.now();
  }, [isPlaying]);

  function mark(what: Mark) {
    const sinceMs = Math.round(performance.now() - changedAtRef.current);
    const n = counts[what] + 1;
    setCounts({ ...counts, [what]: n });
    info(`[mark] tiger ${what.toUpperCase()} #${n}`, {
      playing: isPlaying,
      sinceLastPlayStopMs: sinceMs,
      session: getAudioSessionType(),
      sessionState: getAudioSessionState(),
      ctx: getAudioContext().state,
    });
  }

  return (
    <div className="debug-marks">
      <button type="button" className="debug-marks__button" onClick={() => mark('shown')}>
        🐯 Shown {counts.shown || ''}
      </button>
      <button type="button" className="debug-marks__button" onClick={() => mark('gone')}>
        ∅ Gone {counts.gone || ''}
      </button>
    </div>
  );
}
