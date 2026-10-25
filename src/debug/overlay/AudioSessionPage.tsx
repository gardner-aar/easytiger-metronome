import { useEffect, useRef, useState } from 'react';
import { getAudioContext, resumeAudioContext } from '../../audio/audioEngine';
import {
  FIRST_CLICK_LEAD_RANGE,
  getAudioSessionState,
  getAudioSessionType,
  getFirstClickLeadMs,
  isAudioSessionSupported,
  setAudioSessionType,
  setFirstClickLeadMs,
  type AudioSessionType,
} from '../../audio/audioSession';
import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import { useLogBuffer } from '../../mainScreen/useLogBuffer';
import { LookSlider } from '../../settings/settingsParts';
import { error } from '../log';

// The Session page (the Session Lab of the Dynamic Island investigation,
// 2026-10-17; its experiment switches removed 2026-10-24): live readouts of
// what the audio is doing, buttons to change it by hand, the first click's
// lead after a resume (a tuning knob, saved), and the recent audio events.
// Every button writes an Info Log line. docs/dynamic-island-investigation.md.

// Fast enough to see a state flip as it happens; the page is only mounted
// while the Debug Overlay is open.
const POLL_MS = 100;

// The log prefixes shown in the event list.
const EVENT_PREFIX = /^\[(audioEngine|audioSession|useMetronomeEngine)\]/;
const EVENT_ROWS = 8;

const SESSION_CHIPS: readonly Chip<AudioSessionType>[] = [
  { value: 'playback', label: 'playback' },
  { value: 'ambient', label: 'ambient' },
  { value: 'auto', label: 'auto' },
];

interface Snapshot {
  ctxState: string;
  clock: number;
  ticking: boolean;
  sessionType: string | null;
  sessionState: string | null;
  visibility: string;
}

function takeSnapshot(prevClock: number): Snapshot {
  const ctx = getAudioContext();
  return {
    ctxState: ctx.state,
    clock: ctx.currentTime,
    ticking: ctx.currentTime !== prevClock,
    sessionType: getAudioSessionType(),
    sessionState: getAudioSessionState(),
    visibility: document.visibilityState,
  };
}

// Live, polled: the context and the session have events, but not for
// everything (the clock, iOS's missing session state), so one poll covers all.
function useSnapshot(): Snapshot {
  const prevClockRef = useRef(-1);
  const [snap, setSnap] = useState(() => takeSnapshot(-1));
  useEffect(() => {
    const id = setInterval(() => {
      const next = takeSnapshot(prevClockRef.current);
      prevClockRef.current = next.clock;
      setSnap(next);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);
  return snap;
}

function clockTime(at: number): string {
  const d = new Date(at);
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0').slice(0, 1)}`;
}

export function AudioSessionPage({ isPlaying }: { isPlaying: boolean }) {
  const snap = useSnapshot();
  const supported = isAudioSessionSupported();
  const [leadMs, setLeadMs] = useState(getFirstClickLeadMs);
  const events = useLogBuffer(true)
    .filter((entry) => EVENT_PREFIX.test(entry.message))
    .slice(-EVENT_ROWS)
    .reverse();

  return (
    <>
      <div className="session-lab__status">
        <span className="session-lab__label">Audio</span>
        <span className="session-lab__badge" data-state={snap.ctxState}>
          {snap.ctxState}
        </span>
        <span className="session-lab__label">Clock</span>
        <span className="session-lab__value">
          {snap.clock.toFixed(1)}s {snap.ticking ? '▲ ticking' : '■ frozen'}
        </span>
        <span className="session-lab__label">Session</span>
        <span className="session-lab__value">
          {supported ? `${snap.sessionType} · state ${snap.sessionState ?? '?'}` : 'n/a (Safari 17+)'}
        </span>
        <span className="session-lab__label">Metronome</span>
        <span className="session-lab__value">
          {isPlaying ? '▶ playing' : '■ stopped'} · {snap.visibility}
        </span>
      </div>

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Session type</h3>
        <ChipRow
          label="Audio session type"
          chips={SESSION_CHIPS}
          selected={(snap.sessionType ?? '') as AudioSessionType}
          onSelect={(type) => setAudioSessionType(type)}
        />
      </div>

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">AudioContext</h3>
        <div className="debug-overlay__actions">
          <button type="button" className="debug-overlay__btn" onClick={() => void getAudioContext().suspend()}>
            Suspend
          </button>
          {/* In this tap's own handler, so iOS lets it start the audio. */}
          <button
            type="button"
            className="debug-overlay__btn"
            onClick={() => resumeAudioContext().catch((err) => error('[audioSession] Resume failed', err))}
          >
            Resume
          </button>
        </div>
      </div>

      {/* Saved, so it holds across the kills a fresh-launch test needs. */}
      <LookSlider
        label="First click after a resume"
        value={leadMs}
        display={`${leadMs}ms`}
        range={FIRST_CLICK_LEAD_RANGE}
        scale={['50ms (usual)', '300ms']}
        onChange={(ms) => {
          setFirstClickLeadMs(ms);
          setLeadMs(ms);
        }}
      />

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Audio events (newest first)</h3>
        <ol className="session-lab__events">
          {events.length === 0 && <li>none yet</li>}
          {events.map((entry, i) => (
            <li key={`${entry.at}-${i}`}>
              <span className="session-lab__event-time">{clockTime(entry.at)}</span>{' '}
              {entry.message.replace(EVENT_PREFIX, '').trim()}
              {entry.data === undefined ? '' : ` ${typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data)}`}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
