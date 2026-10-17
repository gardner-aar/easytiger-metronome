import { useEffect, useRef, useState } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import { getAudioSessionState, getAudioSessionType } from '../audio/audioSession';
import { info } from '../debug/log';
import './DebugMarkButtons.css';

// TEMPORARY (2026-10-16): manual marks for the Dynamic Island investigation.
// Left: tap the moment the tiger (Now Playing) shows or goes. Right: tap just
// before locking the phone or switching apps, so the logs say what hid the
// page. Each tap writes one Info Log line with the play state, audio session
// and AudioContext state, and how long since the last Play/Stop, so it lines
// up with the [audioEngine] / [audioSession] lines around it. Remove with the
// investigation.

type Mark = 'shown' | 'gone' | 'lock' | 'switch';

const MESSAGES: Record<Mark, string> = {
  shown: 'tiger SHOWN',
  gone: 'tiger GONE',
  lock: 'about to LOCK the phone',
  switch: 'about to SWITCH apps',
};

const LABELS: Record<Mark, string> = {
  shown: '🐯 Shown',
  gone: '∅ Gone',
  lock: '🔒 Lock',
  switch: '↔ Switch',
};

export function DebugMarkButtons({ isPlaying }: { isPlaying: boolean }) {
  const changedAtRef = useRef(performance.now());
  const [counts, setCounts] = useState<Record<Mark, number>>({ shown: 0, gone: 0, lock: 0, switch: 0 });

  useEffect(() => {
    changedAtRef.current = performance.now();
  }, [isPlaying]);

  function mark(what: Mark) {
    const sinceMs = Math.round(performance.now() - changedAtRef.current);
    const n = counts[what] + 1;
    setCounts({ ...counts, [what]: n });
    info(`[mark] ${MESSAGES[what]} #${n}`, {
      playing: isPlaying,
      sinceLastPlayStopMs: sinceMs,
      session: getAudioSessionType(),
      sessionState: getAudioSessionState(),
      ctx: getAudioContext().state,
    });
  }

  const button = (what: Mark) => (
    <button type="button" className="debug-marks__button" onClick={() => mark(what)}>
      {LABELS[what]} {counts[what] || ''}
    </button>
  );

  return (
    <>
      <div className="debug-marks debug-marks--left">
        {button('shown')}
        {button('gone')}
      </div>
      <div className="debug-marks debug-marks--right">
        {button('lock')}
        {button('switch')}
      </div>
    </>
  );
}
