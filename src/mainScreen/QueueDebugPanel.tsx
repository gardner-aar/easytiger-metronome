import { DRUM_GROOVES } from '../audio/drumGrooves';
import { SCHEDULE_AHEAD_SEC, type PlaybackSpec, type QueueLogEntry } from '../audio/scheduler';
import { formatCountSub } from '../clickConfig/types';
import './QueueDebugPanel.css';

interface QueueDebugPanelProps {
  log: readonly QueueLogEntry[];
  bpm: number;
}

const MAX_ROWS = 6;

function formatSpec(spec: PlaybackSpec): string {
  if (spec.soundMode === 'drums') return DRUM_GROOVES[spec.grooveKey].label;
  return formatCountSub(spec.pattern);
}

function pct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

// The Debug Overlay's Queue page (Settings > Advanced > Queue Debug Overlay
// until 2026-10-17): shows, in real time on-device,
// exactly why a Count/Subdivision/Groove/Mode change lands on the beat it
// does -- see scheduler.ts's QueueLogEntry and the SCHEDULE_AHEAD_SEC
// comment. A request arriving inside the last SCHEDULE_AHEAD_SEC of a beat
// used to always miss that beat's commit and land one beat later than a
// tester would expect ("+2 beats" below instead of "+1") -- tryApplyEarly
// (scheduler.ts) now cancels that already-committed-but-unsounded beat and
// redoes the transition against it instead, so a dead-zone request should
// normally read "+1 beat (on time)" too. A genuine "+2 beats (LATE)" here is
// now a real signal worth investigating, not the expected dead-zone outcome.
export function QueueDebugPanel({ log, bpm }: QueueDebugPanelProps) {
  const secondsPerBeat = 60 / bpm;
  const deadZonePct = Math.round((SCHEDULE_AHEAD_SEC / secondsPerBeat) * 100);
  const rows = log.slice(-MAX_ROWS).reverse();

  return (
    <div className="queue-debug-panel">
      <div className="queue-debug-panel__row queue-debug-panel__header">
        {bpm} BPM · beat {Math.round(secondsPerBeat * 1000)}ms · lookahead {Math.round(SCHEDULE_AHEAD_SEC * 1000)}ms ·
        dead zone: last {deadZonePct}% of each beat
      </div>
      {rows.length === 0 && <div className="queue-debug-panel__row">no changes requested yet</div>}
      {rows.map((entry, i) => {
        const late = entry.appliedBeatsLater !== null && entry.appliedBeatsLater > 1;
        const status =
          entry.appliedAt === null
            ? 'queued…'
            : entry.appliedBeatsLater === 1
              ? '+1 beat (on time)'
              : `+${entry.appliedBeatsLater} beats (LATE)`;
        return (
          <div
            key={i}
            className={late ? 'queue-debug-panel__entry queue-debug-panel__entry--late' : 'queue-debug-panel__entry'}
          >
            <div className="queue-debug-panel__row">
              {formatSpec(entry.from)} → {formatSpec(entry.to)}
            </div>
            <div className="queue-debug-panel__row">
              req @ {pct(entry.requestedFractionOfBeat)} of beat · {status}
            </div>
          </div>
        );
      })}
    </div>
  );
}
