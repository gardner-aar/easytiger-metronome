import { useEffect, useRef, useState } from 'react';
import { getAudioContext, resumeAudioContext } from '../../audio/audioEngine';
import {
  getAudioSessionState,
  getAudioSessionType,
  isAmbientAfterSoundEnabled,
  isAmbientResumeEnabled,
  isAudioSessionSupported,
  setAmbientAfterSoundEnabled,
  setAmbientResumeEnabled,
  setAudioSessionType,
  type AudioSessionType,
} from '../../audio/audioSession';
import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import { useLogBuffer } from '../../mainScreen/useLogBuffer';
import {
  getNotchResetMode,
  NOTCH_RESET_MODES,
  setNotchResetMode,
  type NotchResetMode,
} from '../../pwa/mediaSession';
import { error } from '../log';
import {
  getLastStopAt,
  isSuspendAfterStopEnabled,
  isTapViaOutputBusEnabled,
  setSuspendAfterStopEnabled,
  setTapViaOutputBusEnabled,
} from '../sessionLab';

// The Session Lab (2026-10-17, the Dynamic Island investigation; replaced the
// Shown/Gone/Lock/Switch mark buttons): live readouts of what the audio is
// doing, buttons to change it by hand, and the recent audio events, so the
// Now Playing entry can be watched against them. Every button writes an Info
// Log line. Nothing here is saved -- a reload goes back to the defaults.
// (Settings > Advanced > Audio Session until 2026-10-17.)

// Fast enough to see a state flip as it happens; the page is only mounted
// while the Debug Overlay is open.
const POLL_MS = 100;

// The log prefixes shown in the event list.
const EVENT_PREFIX = /^\[(audioEngine|audioSession|useMetronomeEngine|sessionLab)\]/;
const EVENT_ROWS = 8;

// The ~15s window (findings 6): under it the entry has come back on Play,
// past ~19s it hasn't.
const WINDOW_SEC = 15;

const SESSION_CHIPS: readonly Chip<AudioSessionType>[] = [
  { value: 'playback', label: 'playback' },
  { value: 'ambient', label: 'ambient' },
  { value: 'auto', label: 'auto' },
];

const ON_OFF: readonly Chip<boolean>[] = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' },
];

const NOTCH_RESET_CHIPS: readonly Chip<NotchResetMode>[] = NOTCH_RESET_MODES.map((mode) => ({
  value: mode,
  label: { none: 'None', afterStart: '1s after Play', onStop: 'On Stop' }[mode],
}));

interface Snapshot {
  ctxState: string;
  clock: number;
  ticking: boolean;
  sessionType: string | null;
  sessionState: string | null;
  sinceStopSec: number | null;
  visibility: string;
}

function takeSnapshot(prevClock: number): Snapshot {
  const ctx = getAudioContext();
  const stopAt = getLastStopAt();
  return {
    ctxState: ctx.state,
    clock: ctx.currentTime,
    ticking: ctx.currentTime !== prevClock,
    sessionType: getAudioSessionType(),
    sessionState: getAudioSessionState(),
    sinceStopSec: stopAt === null ? null : (performance.now() - stopAt) / 1000,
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
  const [ambientResume, setAmbientResume] = useState(isAmbientResumeEnabled);
  const [suspendAfterStop, setSuspendAfterStop] = useState(isSuspendAfterStopEnabled);
  const [ambientAfterSound, setAmbientAfterSound] = useState(isAmbientAfterSoundEnabled);
  const [tapViaOutputBus, setTapViaOutputBus] = useState(isTapViaOutputBusEnabled);
  const [notchReset, setNotchReset] = useState(getNotchResetMode);
  const events = useLogBuffer(true)
    .filter((entry) => EVENT_PREFIX.test(entry.message))
    .slice(-EVENT_ROWS)
    .reverse();

  const since = snap.sinceStopSec;
  const sinceZone = since === null ? 'none' : since < WINDOW_SEC ? 'inside' : 'outside';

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
        <span className="session-lab__label">Since Stop</span>
        <span className="session-lab__value session-lab__since" data-zone={sinceZone}>
          {since === null ? '--' : `${since.toFixed(1)}s`}
          {since !== null && (sinceZone === 'inside' ? ` (< ${WINDOW_SEC}s)` : ` (≥ ${WINDOW_SEC}s)`)}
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
            onClick={() => resumeAudioContext().catch((err) => error('[sessionLab] Resume failed', err))}
          >
            Resume
          </button>
        </div>
      </div>

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Resume under ambient</h3>
        <ChipRow
          label="Resume under ambient"
          chips={ON_OFF}
          selected={ambientResume}
          onSelect={(on) => {
            setAmbientResumeEnabled(on);
            setAmbientResume(on);
          }}
        />
      </div>

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Suspend 1.5s after Stop</h3>
        <ChipRow
          label="Suspend after Stop"
          chips={ON_OFF}
          selected={suspendAfterStop}
          onSelect={(on) => {
            setSuspendAfterStopEnabled(on);
            setSuspendAfterStop(on);
          }}
        />
      </div>

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Ambient 1s after Stop / last tap</h3>
        <ChipRow
          label="Ambient after sound"
          chips={ON_OFF}
          selected={ambientAfterSound}
          onSelect={(on) => {
            setAmbientAfterSoundEnabled(on);
            setAmbientAfterSound(on);
          }}
        />
      </div>

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Tap ping through output chain</h3>
        <ChipRow
          label="Tap ping through output chain"
          chips={ON_OFF}
          selected={tapViaOutputBus}
          onSelect={(on) => {
            setTapViaOutputBusEnabled(on);
            setTapViaOutputBus(on);
          }}
        />
      </div>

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

      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Notch Reset</h3>
        <ChipRow
          label="Notch Reset"
          chips={NOTCH_RESET_CHIPS}
          selected={notchReset}
          onSelect={(mode) => {
            setNotchResetMode(mode);
            setNotchReset(mode);
          }}
        />
      </div>
    </>
  );
}
