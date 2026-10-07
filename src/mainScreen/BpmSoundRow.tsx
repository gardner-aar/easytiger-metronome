import { ChevronRightIcon } from '../components/icons';
import { QueuedFill } from '../components/QueuedFill';
import type { MetronomeScheduler } from '../audio/scheduler';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import type { TimedToast } from './useTimedToast';
import { PillParts } from './PillParts';
import './BpmSoundRow.css';

interface BpmSoundRowProps {
  bpm: number;
  // Receives the BPM number button, so the keypad can line its display up
  // with it (see BPMKeypadSheet's anchorRef).
  onOpenKeypad: (anchor: HTMLElement) => void;
  // The Sound pill: what it says (pillLabels.ts) and the sheet it opens.
  soundParts: readonly string[];
  // Where the pill's italic parts start (PillParts): the Click Sound in
  // Click mode; none in Drums mode.
  soundItalicFrom?: number;
  onOpenSound: () => void;
  // A Count/Sub/mode/groove change waiting for the beat (soundPending.ts):
  // the pill shows QueuedFill's sweep until it lands.
  soundPending: boolean;
  getScheduler: () => MetronomeScheduler;
  // Feedback for shortcut changes with no other trace on screen (Click Sound,
  // Theme), above the Sound pill. A new id replays it.
  toast?: TimedToast | null;
  debugOverlay?: boolean;
}

// Above the dial (2026-09-30, the "big buttons" wireframe): three equal
// columns, the BPM number in the first under a small "BPM" caption, and the
// Sound pill across the other two (its "Sound" caption went 2026-10-01). The number opens the BPM Keypad;
// the pill opens the Sound sheet (Click/Drums, Count, Sub, Click Sound,
// Groove, Filter). Its buttons sit inside the dial cluster, whose touches they
// own (BPMDial.tsx INTERACTIVE_SELECTOR).
export function BpmSoundRow({
  bpm,
  onOpenKeypad,
  soundParts,
  soundItalicFrom,
  onOpenSound,
  soundPending,
  getScheduler,
  toast,
  debugOverlay = false,
}: BpmSoundRowProps) {
  const bpmTitle = useShortcutTitle('Type a BPM', 'keypadDigit', 'keypadOpen');
  const soundTitle = useShortcutTitle('Sound', 'soundMode', 'countNext', 'subNext', 'kitNext');
  return (
    <div className="bpm-row">
      <span className="bpm-row__caption" aria-hidden="true">
        BPM
      </span>
      <div className="bpm-row__number-col">
        <button
          type="button"
          className={debugOverlay ? 'bpm-row__value-btn debug-hit-target' : 'bpm-row__value-btn'}
          onClick={(e) => onOpenKeypad(e.currentTarget)}
          title={bpmTitle}
          aria-label={`BPM ${bpm}, tap to type a new one`}
        >
          <span className="bpm-row__value">
            {/* Each digit gets its own fixed-width box (BpmSoundRow.css) so a
                proportional fallback font's digits don't shift sideways as
                the value changes; tabular-nums alone depends on the font. */}
            {String(bpm)
              .split('')
              .map((digit, i) => (
                <span key={i} className="bpm-row__digit">
                  {digit}
                </span>
              ))}
          </span>
        </button>
      </div>
      <div className="bpm-row__sound-col">
        <button
          type="button"
          className={debugOverlay ? 'sound-pill debug-hit-target' : 'sound-pill'}
          onClick={onOpenSound}
          title={soundTitle}
          aria-label={`Sound: ${soundParts.join(', ')}`}
          aria-haspopup="dialog"
        >
          <QueuedFill active={soundPending} getScheduler={getScheduler} />
          <PillParts parts={soundParts} className="sound-pill__text" italicFrom={soundItalicFrom} />
          <ChevronRightIcon className="sound-pill__chevron" />
        </button>
        {toast && (
          <div key={toast.id} className="bpm-row__toast" role="status">
            {toast.text}
          </div>
        )}
      </div>
    </div>
  );
}
